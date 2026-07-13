const { body } = require("express-validator");
const db = require("../db/pool");
const Order = require("../models/Order");
const asyncHandler = require("../utils/asyncHandler");
const { badRequest, notFound } = require("../utils/httpError");
const { createCheckoutOrder } = require("../services/checkoutService");
const {
  amountToCents,
  callbackUrl,
  createIntention,
  paymentStatus,
  providerIds,
  validatePaymobHmac,
  webhookUrl,
} = require("../services/paymobService");
const {
  buildSuccessRedirect,
  completePaymobOrder,
  findOrderFromPaymobPayload,
} = require("./orderController");

const paymobIntentionValidation = [
  body("customer.name").trim().notEmpty(),
  body("customer.email").isEmail().normalizeEmail(),
  body("customer.phone").trim().notEmpty(),
  body("items").isArray({ min: 1 }),
];

function logPaymob(message, details = {}) {
  console.log(`[paymob] ${message}`, details);
}

function compactPaymobDetails(payload = {}) {
  const ids = providerIds(payload);
  return {
    merchantOrderId: ids.merchantOrderId || null,
    providerOrderId: ids.providerOrderId ? String(ids.providerOrderId) : null,
    providerTransactionId: ids.providerTransactionId ? String(ids.providerTransactionId) : null,
    intentionId: ids.intentionId ? String(ids.intentionId) : null,
    success: payload.obj?.success ?? payload.success,
    pending: payload.obj?.pending ?? payload.pending,
  };
}

function callbackRedirect(pathname) {
  const env = require("../config/env");
  return `${env.clientUrl.replace(/\/$/, "")}${pathname}`;
}

function payloadAmountCents(payload) {
  const source = payload.obj || payload;
  const amountCents = source.amount_cents ?? payload.amount_cents;
  const amount = amountCents ?? source.amount ?? payload.amount;
  if (amount === undefined || amount === null || amount === "") return null;
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return null;
  return Math.round(numeric);
}

function assertPaymobAmountMatches(order, payload) {
  if (paymentStatus(payload) !== "paid") return;
  const expected = amountToCents(order.total);
  const received = payloadAmountCents(payload);
  if (received !== null && received !== expected) {
    logPaymob("amount mismatch", {
      orderId: order.id,
      orderNumber: order.order_number,
      expectedAmountCents: expected,
      receivedAmountCents: received,
      ...compactPaymobDetails(payload),
    });
    throw badRequest("Paymob amount does not match the local order.");
  }
}

const createPaymobIntention = asyncHandler(async (req, res) => {
  const created = await createCheckoutOrder({ ...req.body, payment_method: "paymob" }, "paymob");
  const intention = await createIntention(created.order, created.customer, created.items);

  await db.query(
    `UPDATE orders
     SET paymob_order_id=$1,
         paymob_intention_id=$2
     WHERE id=$3`,
    [intention.providerOrderId, intention.intentionId, created.order.id],
  );

  logPaymob("unified checkout intention created", {
    orderId: created.order.id,
    orderNumber: created.order.order_number,
    providerOrderId: intention.providerOrderId,
    intentionId: intention.intentionId,
    expectedRedirectUrl: callbackUrl(),
    expectedWebhookUrl: webhookUrl(),
  });

  res.status(201).json({
    success: true,
    message: "Order created. Redirect to Paymob checkout.",
    data: {
      order: created.order,
      checkout_url: intention.checkoutUrl,
      payment_url: intention.checkoutUrl,
    },
  });
});

const paymobReturn = asyncHandler(async (req, res) => {
  const payload = { ...req.query, ...req.body };
  logPaymob("return received", compactPaymobDetails(payload));

  const order = await findOrderFromPaymobPayload(payload);
  if (!order) return res.redirect(callbackRedirect("/checkout?failed=paymob"));

  if ((payload.hmac || payload.HMAC) && !validatePaymobHmac(payload)) {
    logPaymob("return HMAC validation failed", compactPaymobDetails(payload));
    return res.redirect(callbackRedirect(`/checkout?failed=${encodeURIComponent(order.order_number)}`));
  }

  const current = await Order.findById(order.id);
  if (current?.payment_status === "paid") {
    return res.redirect(buildSuccessRedirect(current));
  }

  return res.redirect(callbackRedirect(`/checkout?pending=${encodeURIComponent(order.order_number)}`));
});

const paymobWebhook = asyncHandler(async (req, res) => {
  const payload = req.body || {};
  logPaymob("webhook received", compactPaymobDetails(payload));

  if (!validatePaymobHmac(payload)) {
    logPaymob("webhook HMAC validation failed", compactPaymobDetails(payload));
    throw badRequest("Invalid Paymob signature.");
  }

  const order = await findOrderFromPaymobPayload(payload);
  if (!order) throw notFound("Order not found.");
  assertPaymobAmountMatches(order, payload);

  const { status, updatedOrder } = await completePaymobOrder(order, payload, "webhook");
  logPaymob("webhook processed", { orderId: updatedOrder.id, orderNumber: updatedOrder.order_number, status });
  res.json({ success: true });
});

module.exports = {
  createPaymobIntention,
  paymobIntentionValidation,
  paymobReturn,
  paymobWebhook,
};
