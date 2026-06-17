const { body } = require("express-validator");
const Product = require("../models/Product");
const PromoCode = require("../models/PromoCode");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
const db = require("../db/pool");
const { withTransaction } = require("../db/transaction");
const asyncHandler = require("../utils/asyncHandler");
const { badRequest, notFound } = require("../utils/httpError");
const { activePrice, roundMoney } = require("../utils/money");
const env = require("../config/env");
const {
  createHostedCheckout,
  callbackUrl: paymobCallbackUrl,
  paymentStatus,
  providerIds,
  validatePaymobHmac,
  webhookUrl: paymobWebhookUrl,
} = require("../services/paymobService");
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

function generateOrderNumber() {
  return `MH-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
}

async function buildOrderTotals(items, promoCode, client) {
  const normalized = [];
  let subtotal = 0;

  for (const item of items) {
    const product = await Product.findById(item.product_id || item.id, client);
    if (!product || product.status !== "active") {
      throw badRequest("One or more products are unavailable.");
    }
    const quantity = Math.max(1, Number(item.quantity || 1));
    const unitPrice = activePrice(product);
    const lineTotal = roundMoney(unitPrice * quantity);
    subtotal = roundMoney(subtotal + lineTotal);
    normalized.push({ product, quantity, unitPrice, lineTotal });
  }

  let promo = null;
  let discount = 0;
  if (promoCode) {
    promo = await PromoCode.findByCode(promoCode, client);
    const promoResult = PromoCode.validatePromo(promo, subtotal);
    if (!promoResult.valid) throw badRequest(promoResult.message);
    discount = promoResult.discount;
  }

  return {
    items: normalized,
    promo,
    subtotal,
    discount,
    total: roundMoney(Math.max(0, subtotal - discount)),
  };
}

const checkout = asyncHandler(async (req, res) => {
  const customerInput = req.body.customer;
  const paymentMethod = req.body.payment_method || "paymob";

  const created = await withTransaction(async (client) => {
    const customer = await Customer.createOrUpdateGuest(customerInput, client);
    const totals = await buildOrderTotals(req.body.items, req.body.promo_code, client);
    const orderNumber = generateOrderNumber();
    const status = paymentMethod === "paymob" ? "initiated" : "pending";

    const orderResult = await client.query(
      `INSERT INTO orders
        (order_number, customer_id, customer_name, customer_email, customer_phone, city, address, notes,
         payment_method, payment_status, order_status, subtotal, discount, total, promo_code_id, promo_code)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        orderNumber,
        customer.id,
        customerInput.name,
        customerInput.email,
        customerInput.phone,
        customerInput.city || null,
        customerInput.address || null,
        req.body.notes || null,
        paymentMethod,
        status,
        status,
        totals.subtotal,
        totals.discount,
        totals.total,
        totals.promo?.id || null,
        totals.promo?.code || null,
      ],
    );

    const order = orderResult.rows[0];
    for (const item of totals.items) {
      await client.query(
        `INSERT INTO order_items
          (order_id, product_id, product_name, quantity, unit_price, discount_price, total, download_link_snapshot, ebook_file_path_snapshot)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          order.id,
          item.product.id,
          item.product.name,
          item.quantity,
          item.product.price,
          item.product.discount_price,
          item.lineTotal,
          item.product.download_link,
          item.product.ebook_file_path,
        ],
      );
    }

    if (totals.promo) await PromoCode.upsertUsage(totals.promo.id, client);
    return { order: Order.mapOrder(order), customer, items: totals.items.map((item) => ({
      product_name: item.product.name,
      quantity: item.quantity,
      total: item.lineTotal,
    })) };
  });

  let paymentUrl = null;
  if (paymentMethod === "paymob") {
    const checkoutSession = await createHostedCheckout(created.order, created.customer, created.items);
    await db.query(
      "UPDATE orders SET paymob_order_id=$1, paymob_payment_key=$2 WHERE id=$3",
      [checkoutSession.providerOrderId, checkoutSession.paymentKey, created.order.id],
    );
    logPaymob("hosted checkout created", {
      orderId: created.order.id,
      orderNumber: created.order.order_number,
      providerOrderId: checkoutSession.providerOrderId,
      expectedRedirectUrl: paymobCallbackUrl(),
      expectedWebhookUrl: paymobWebhookUrl(),
    });
    paymentUrl = checkoutSession.paymentUrl;
  } else {
    await sendOrderCreatedEmails(created.order.id);
  }

  res.status(201).json({
    success: true,
    message: paymentUrl ? "Order created. Redirect to payment." : "Order created. Awaiting manual payment confirmation.",
    data: { order: created.order, payment_url: paymentUrl },
  });
});

async function findOrderFromPaymobPayload(payload) {
  const ids = providerIds(payload);
  if (ids.merchantOrderId) return Order.findByNumber(ids.merchantOrderId);

  if (ids.providerOrderId) {
    const { rows } = await db.query("SELECT * FROM orders WHERE paymob_order_id=$1", [String(ids.providerOrderId)]);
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
         paymob_transaction_id=COALESCE($4, paymob_transaction_id)
     WHERE id=$5 RETURNING *`,
    [paymentStatusValue, orderStatusValue, ids.providerOrderId ? String(ids.providerOrderId) : null, ids.providerTransactionId ? String(ids.providerTransactionId) : null, order.id],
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

const paymobCallback = asyncHandler(async (req, res) => {
  const payload = { ...req.query, ...req.body };
  logPaymob("callback received", compactPaymobDetails(payload));
  const order = await findOrderFromPaymobPayload(payload);
  if (!order) throw notFound("Order not found.");

  if (!validatePaymobHmac(payload)) {
    logPaymob("callback HMAC validation failed", compactPaymobDetails(payload));
    throw badRequest("Invalid Paymob signature.");
  }

  const { status, updatedOrder, links } = await completePaymobOrder(order, payload, "callback");
  if (status === "paid") {
    const redirectUrl = buildSuccessRedirect(updatedOrder, links);
    logPaymob("redirecting successful callback", {
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.order_number,
      redirectUrl,
    });
    return res.redirect(redirectUrl);
  }
  if (status === "pending") {
    const redirectUrl = clientUrl(`/checkout?pending=${encodeURIComponent(order.order_number)}`);
    logPaymob("redirecting pending callback", { orderId: order.id, redirectUrl });
    return res.redirect(redirectUrl);
  }
  const redirectUrl = clientUrl(`/checkout?failed=${encodeURIComponent(order.order_number)}`);
  logPaymob("redirecting failed callback", { orderId: order.id, redirectUrl });
  return res.redirect(redirectUrl);
});

const paymobFinalize = asyncHandler(async (req, res) => {
  const payload = req.body || {};
  logPaymob("frontend finalize received", compactPaymobDetails(payload));
  const order = await findOrderFromPaymobPayload(payload);
  if (!order) throw notFound("Order not found.");

  if (!validatePaymobHmac(payload)) {
    logPaymob("frontend finalize HMAC validation failed", compactPaymobDetails(payload));
    throw badRequest("Invalid Paymob signature.");
  }

  const { status, updatedOrder, links } = await completePaymobOrder(order, payload, "frontend-finalize");
  if (status === "paid") {
    const redirectUrl = buildSuccessRedirect(updatedOrder, links);
    logPaymob("frontend finalize redirect ready", {
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.order_number,
      redirectUrl,
    });
    return res.json({ success: true, data: { redirect_url: redirectUrl } });
  }

  if (status === "pending") {
    return res.json({
      success: true,
      data: { redirect_url: clientUrl(`/checkout?pending=${encodeURIComponent(order.order_number)}`) },
    });
  }

  return res.json({
    success: true,
    data: { redirect_url: clientUrl(`/checkout?failed=${encodeURIComponent(order.order_number)}`) },
  });
});

const paymobWebhook = asyncHandler(async (req, res) => {
  const payload = req.body;
  logPaymob("webhook received", compactPaymobDetails(payload));
  const order = await findOrderFromPaymobPayload(payload);
  if (!order) throw notFound("Order not found.");
  if (!validatePaymobHmac(payload)) {
    logPaymob("webhook HMAC validation failed", compactPaymobDetails(payload));
    throw badRequest("Invalid Paymob signature.");
  }

  const { status, updatedOrder } = await completePaymobOrder(order, payload, "webhook");
  logPaymob("webhook processed", { orderId: updatedOrder.id, orderNumber: updatedOrder.order_number, status });
  res.json({ success: true });
});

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
  paymobCallback,
  paymobFinalize,
  paymobWebhook,
  listOrders,
  getOrder,
  updateOrderStatus,
  dashboardStats,
  recordPayment,
  completePaymobOrder,
  buildSuccessRedirect,
};
