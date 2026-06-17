const crypto = require("crypto");
const env = require("../config/env");

const HMAC_FIELDS = [
  "amount_cents",
  "created_at",
  "currency",
  "error_occured",
  "has_parent_transaction",
  "id",
  "integration_id",
  "is_3d_secure",
  "is_auth",
  "is_capture",
  "is_refunded",
  "is_standalone_payment",
  "is_voided",
  "order.id",
  "owner",
  "pending",
  "source_data.pan",
  "source_data.sub_type",
  "source_data.type",
  "success",
];

function requiredConfig() {
  const missing = [];
  if (!env.paymob.apiKey) missing.push("PAYMOB_API_KEY");
  if (!env.paymob.integrationId) missing.push("PAYMOB_INTEGRATION_ID");
  if (!env.paymob.iframeId) missing.push("PAYMOB_IFRAME_ID");
  if (missing.length) throw new Error(`Missing Paymob configuration: ${missing.join(", ")}`);
}

function amountToCents(amount) {
  return Math.round(Number(amount || 0) * 100);
}

function splitName(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || "Customer",
    lastName: parts.slice(1).join(" ") || parts[0] || "Customer",
  };
}

function billingData(order, customer = {}) {
  const { firstName, lastName } = splitName(order.customer_name || customer.name);
  return {
    apartment: "NA",
    email: order.customer_email || customer.email,
    floor: "NA",
    first_name: firstName,
    street: order.address || customer.address || "NA",
    building: "NA",
    phone_number: order.customer_phone || customer.phone,
    shipping_method: "NA",
    postal_code: "NA",
    city: order.city || customer.city || "NA",
    country: env.paymob.country,
    last_name: lastName,
    state: order.city || customer.city || "NA",
  };
}

async function paymobPost(path, body) {
  const response = await fetch(`${env.paymob.baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.detail || data.message || data.error || "Paymob request failed.";
    const error = new Error(message);
    error.status = response.status;
    error.response = data;
    throw error;
  }
  return data;
}

async function authenticate() {
  requiredConfig();
  const data = await paymobPost("/api/auth/tokens", { api_key: env.paymob.apiKey });
  if (!data.token) throw new Error("Paymob did not return an auth token.");
  return data.token;
}

async function createPaymobOrder(authToken, order, items = []) {
  const amountCents = amountToCents(order.total);
  const data = await paymobPost("/api/ecommerce/orders", {
    auth_token: authToken,
    delivery_needed: false,
    amount_cents: amountCents,
    currency: env.paymob.currency,
    merchant_order_id: order.order_number,
    items: items.map((item) => ({
      name: item.product_name,
      amount_cents: amountToCents(item.total),
      description: item.product_name,
      quantity: item.quantity,
    })),
  });
  if (!data.id) throw new Error("Paymob did not return an order id.");
  return data;
}

function callbackUrl() {
  return `${env.clientUrl.replace(/\/$/, "")}/payment/paymob/callback`;
}

function webhookUrl() {
  return `${env.apiUrl.replace(/\/$/, "")}/api/orders/paymob/webhook`;
}

async function createPaymentKey(authToken, order, customer, paymobOrder) {
  const data = await paymobPost("/api/acceptance/payment_keys", {
    auth_token: authToken,
    amount_cents: amountToCents(order.total),
    expiration: env.paymob.paymentKeyExpiration,
    order_id: paymobOrder.id,
    billing_data: billingData(order, customer),
    currency: env.paymob.currency,
    integration_id: Number(env.paymob.integrationId),
    lock_order_when_paid: false,
    redirection_url: callbackUrl(),
  });
  if (!data.token) throw new Error("Paymob did not return a payment key.");
  return data.token;
}

function buildIframeUrl(paymentKey) {
  const params = new URLSearchParams({
    payment_token: paymentKey,
    redirect_url: callbackUrl(),
    redirection_url: callbackUrl(),
  });
  return `${env.paymob.baseUrl}/api/acceptance/iframes/${env.paymob.iframeId}?${params.toString()}`;
}

async function createHostedCheckout(order, customer, items = []) {
  const authToken = await authenticate();
  const paymobOrder = await createPaymobOrder(authToken, order, items);
  const paymentKey = await createPaymentKey(authToken, order, customer, paymobOrder);
  return {
    paymentUrl: buildIframeUrl(paymentKey),
    providerOrderId: String(paymobOrder.id),
    paymentKey,
  };
}

function valueAt(payload, path) {
  if (payload[path] !== undefined) return payload[path];
  if (path === "order.id" && payload.order !== undefined) {
    if (payload.order && typeof payload.order === "object") return payload.order.id;
    return payload.order;
  }
  return path.split(".").reduce((value, key) => (value && value[key] !== undefined ? value[key] : undefined), payload);
}

function normalizeHmacValue(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

function timingSafeEqualHex(left, right) {
  if (!left || !right || left.length !== right.length) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function validatePaymobHmac(payload) {
  const hmac = payload.hmac || payload.HMAC;
  if (!hmac || !env.paymob.hmacSecret) return false;
  const source = payload.obj || payload;
  const concatenated = HMAC_FIELDS.map((field) => normalizeHmacValue(valueAt(source, field))).join("");
  const signature = crypto.createHmac("sha512", env.paymob.hmacSecret).update(concatenated).digest("hex");
  return timingSafeEqualHex(signature, String(hmac));
}

function asBoolean(value) {
  return value === true || String(value).toLowerCase() === "true";
}

function paymentStatus(payload) {
  const source = payload.obj || payload;
  if (asBoolean(valueAt(source, "success"))) return "paid";
  if (asBoolean(valueAt(source, "pending"))) return "pending";
  if (asBoolean(valueAt(source, "is_voided")) || String(valueAt(source, "txn_response_code") || "").toLowerCase() === "cancelled") {
    return "cancelled";
  }
  return "failed";
}

function providerIds(payload) {
  const source = payload.obj || payload;
  return {
    providerOrderId: valueAt(source, "order.id") || valueAt(source, "order") || valueAt(source, "order_id"),
    providerTransactionId: valueAt(source, "id") || valueAt(source, "transaction_id"),
    merchantOrderId: valueAt(source, "order.merchant_order_id") || valueAt(source, "merchant_order_id") || payload.merchant_order_id,
  };
}

module.exports = {
  amountToCents,
  createHostedCheckout,
  callbackUrl,
  paymentStatus,
  providerIds,
  validatePaymobHmac,
  webhookUrl,
};
