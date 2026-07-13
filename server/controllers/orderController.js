const { body } = require("express-validator");
const Order = require("../models/Order");
const db = require("../db/pool");
const { withTransaction } = require("../db/transaction");
const asyncHandler = require("../utils/asyncHandler");
const { badRequest, notFound } = require("../utils/httpError");
const env = require("../config/env");
const {
  paymentStatus,
  providerIds,
} = require("../services/paymobService");
const { createCheckoutOrder } = require("../services/checkoutService");
const {
  sendOrderCreatedEmails,
  sendOwnerPurchaseEmailIfNeeded,
  sendCustomerCompletedEmailIfNeeded,
} = require("../services/orderEmailWorkflow");
const { createDownloadTokens } = require("./downloadController");

function logPaymob(message, details = {}) {
  console.log(`[paymob] ${message}`, details);
}

function compactPaymobDetails(payload = {}) {
  const ids = providerIds(payload);
  return {
    merchantOrderId: ids.merchantOrderId || null,
    providerOrderId: ids.providerOrderId ? String(ids.providerOrderId) : null,
    providerTransactionId: ids.providerTransactionId ? String(ids.providerTransactionId) : null,
    success: payload.obj?.success ?? payload.success,
    pending: payload.obj?.pending ?? payload.pending,
  };
}

function clientUrl(pathname = "/") {
  return `${env.clientUrl.replace(/\/$/, "")}${pathname}`;
}

function buildSuccessRedirect(order, links = []) {
  if (links.length === 1 && links[0].token) {
    return clientUrl(`/download/${encodeURIComponent(links[0].token)}`);
  }

  const url = new URL("/order-success", env.clientUrl);
  url.searchParams.set("order", order.order_number);
  url.searchParams.set("paid", "1");
  links.forEach((link) => {
    if (link.token) url.searchParams.append("download", link.token);
  });
  return url.toString();
}

const checkoutValidation = [
  body("customer.name").trim().notEmpty(),
  body("customer.email").isEmail().normalizeEmail(),
  body("customer.phone").trim().notEmpty(),
  body("items").isArray({ min: 1 }),
  body("payment_method").optional().isIn(["paymob", "instapay", "vodafone_cash"]),
];

const checkout = asyncHandler(async (req, res) => {
  const paymentMethod = req.body.payment_method || "paymob";
  if (paymentMethod === "paymob") {
    throw badRequest("Use /api/payments/paymob/create-intention for Paymob checkout.");
  }

  const created = await createCheckoutOrder(req.body, paymentMethod);
  await sendOrderCreatedEmails(created.order.id);

  res.status(201).json({
    success: true,
    message: "Order created. Awaiting manual payment confirmation.",
    data: { order: created.order },
  });
});

async function findOrderFromPaymobPayload(payload) {
  const ids = providerIds(payload);
  if (ids.merchantOrderId) return Order.findByNumber(ids.merchantOrderId);

  if (ids.providerOrderId) {
    const { rows } = await db.query("SELECT * FROM orders WHERE paymob_order_id=$1", [String(ids.providerOrderId)]);
    return Order.mapOrder(rows[0]);
  }

  if (ids.intentionId) {
    const { rows } = await db.query("SELECT * FROM orders WHERE paymob_intention_id=$1", [String(ids.intentionId)]);
    return Order.mapOrder(rows[0]);
  }

  return null;
}

function amountFromPaymobPayload(payload, fallback) {
  const source = payload.obj || payload;
  const amountCents = source.amount_cents || payload.amount_cents;
  if (amountCents !== undefined && amountCents !== null && amountCents !== "") return Number(amountCents) / 100;
  if (source.amount !== undefined && source.amount !== null && source.amount !== "") return Number(source.amount);
  return Number(fallback);
}

async function recordPayment(order, payload, status, client = db) {
  const ids = providerIds(payload);
  const paymentStatusValue = status === "paid" ? "paid" : status;
  const orderStatusValue = status === "paid" ? "completed" : status === "pending" ? "pending" : "cancelled";
  logPaymob("updating payment status", {
    orderId: order.id,
    orderNumber: order.order_number,
    status,
    paymentStatusValue,
    orderStatusValue,
    ...compactPaymobDetails(payload),
  });
  const updated = await client.query(
    `UPDATE orders
     SET payment_status = CASE
           WHEN payment_status='paid' THEN payment_status
           WHEN $1='paid' THEN 'paid'
           ELSE $1
         END,
         order_status = CASE
           WHEN $1='paid' THEN 'completed'
           WHEN payment_status='paid' OR order_status='completed' THEN order_status
           ELSE $2
         END,
         paymob_order_id=COALESCE($3, paymob_order_id),
         paymob_transaction_id=COALESCE($4, paymob_transaction_id),
         paymob_intention_id=COALESCE($5, paymob_intention_id)
     WHERE id=$6 RETURNING *`,
    [
      paymentStatusValue,
      orderStatusValue,
      ids.providerOrderId ? String(ids.providerOrderId) : null,
      ids.providerTransactionId ? String(ids.providerTransactionId) : null,
      ids.intentionId ? String(ids.intentionId) : null,
      order.id,
    ],
  );

  const paymentValues = [
    order.id,
    ids.providerOrderId ? String(ids.providerOrderId) : null,
    ids.providerTransactionId ? String(ids.providerTransactionId) : null,
    amountFromPaymobPayload(payload, order.total),
    payload.currency || payload.obj?.currency || "EGP",
    status,
    JSON.stringify(payload),
  ];

  if (ids.providerTransactionId) {
    await client.query(
      `INSERT INTO payments (order_id, provider, provider_order_id, provider_transaction_id, amount, currency, status, raw_payload)
       VALUES ($1,'paymob',$2,$3,$4,$5,$6,$7)
       ON CONFLICT (provider, provider_transaction_id) WHERE provider = 'paymob' AND provider_transaction_id IS NOT NULL
       DO UPDATE SET
         status=EXCLUDED.status,
         raw_payload=EXCLUDED.raw_payload`,
      paymentValues,
    );
  } else {
    const existing = await client.query(
      "SELECT id FROM payments WHERE provider='paymob' AND order_id=$1 AND provider_order_id=$2 AND status=$3 LIMIT 1",
      [order.id, ids.providerOrderId ? String(ids.providerOrderId) : null, status],
    );
    if (!existing.rows[0]) {
      await client.query(
        `INSERT INTO payments (order_id, provider, provider_order_id, provider_transaction_id, amount, currency, status, raw_payload)
         VALUES ($1,'paymob',$2,$3,$4,$5,$6,$7)`,
        paymentValues,
      );
    }
  }
  return Order.mapOrder(updated.rows[0]);
}

async function completePaymobOrder(order, payload, source) {
  const status = paymentStatus(payload);
  const result = await withTransaction(async (client) => {
    const updatedOrder = await recordPayment(order, payload, status, client);
    const links = status === "paid" ? await createDownloadTokens(updatedOrder, client) : [];
    if (status === "paid") {
      logPaymob("download tokens ensured", {
        source,
        orderId: updatedOrder.id,
        orderNumber: updatedOrder.order_number,
        tokenCount: links.length,
      });
    }
    return { updatedOrder, links };
  });

  if (status === "paid") {
    await sendOwnerPurchaseEmailIfNeeded(result.updatedOrder.id);
    await sendCustomerCompletedEmailIfNeeded(result.updatedOrder.id);
  }

  return { status, ...result };
}

const listOrders = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await Order.list({ search: req.query.search, status: req.query.status }) });
});

const getOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) throw notFound("Order not found.");
  res.json({ success: true, data: { ...order, items: await Order.items(order.id) } });
});

const updateOrderStatus = asyncHandler(async (req, res) => {
  const allowed = ["pending", "paid", "completed", "cancelled", "refunded"];
  if (!allowed.includes(req.body.order_status)) throw badRequest("Invalid order status.");

  const order = await Order.findById(req.params.id);
  if (!order) throw notFound("Order not found.");

  const paymentStatus = req.body.order_status === "paid" || req.body.order_status === "completed" ? "paid" : req.body.order_status;
  const { rows } = await db.query(
    "UPDATE orders SET order_status=$1, payment_status=$2 WHERE id=$3 RETURNING *",
    [req.body.order_status, paymentStatus, req.params.id],
  );

  const updated = Order.mapOrder(rows[0]);
  if (["paid", "completed"].includes(updated.order_status)) {
    await sendCustomerCompletedEmailIfNeeded(updated.id);
  }

  res.json({ success: true, data: updated });
});

const dashboardStats = asyncHandler(async (req, res) => {
  const [products, orders, revenue, recent, promo] = await Promise.all([
    db.query("SELECT COUNT(*)::int AS count FROM products"),
    db.query("SELECT COUNT(*)::int AS count FROM orders"),
    db.query("SELECT COALESCE(SUM(total),0)::float AS total FROM orders WHERE payment_status='paid'"),
    db.query("SELECT * FROM orders ORDER BY created_at DESC LIMIT 5"),
    db.query("SELECT COUNT(*)::int AS count FROM promo_codes WHERE active=true"),
  ]);
  res.json({
    success: true,
    data: {
      totalProducts: products.rows[0].count,
      totalOrders: orders.rows[0].count,
      totalRevenue: revenue.rows[0].total,
      recentOrders: recent.rows.map(Order.mapOrder),
      activePromoCodes: promo.rows[0].count,
    },
  });
});

module.exports = {
  checkoutValidation,
  checkout,
  listOrders,
  getOrder,
  updateOrderStatus,
  dashboardStats,
  recordPayment,
  completePaymobOrder,
  findOrderFromPaymobPayload,
  buildSuccessRedirect,
};
