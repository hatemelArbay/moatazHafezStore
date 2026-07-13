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
  if (!env.paymob.secretKey) missing.push("PAYMOB_SECRET_KEY");
  if (!env.paymob.publicKey) missing.push("PAYMOB_PUBLIC_KEY");
  if (!env.paymob.integrationId) missing.push("PAYMOB_INTEGRATION_ID");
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
    headers: {
      "Content-Type": "application/json",
      Authorization: `Token ${env.paymob.secretKey}`,
    },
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

function callbackUrl() {
  return `${env.apiUrl.replace(/\/$/, "")}/api/payments/paymob/callback`;
}

function webhookUrl() {
  return `${env.apiUrl.replace(/\/$/, "")}/api/payments/paymob/webhook`;
}

function buildCheckoutUrl(clientSecret) {
  const params = new URLSearchParams({
    publicKey: env.paymob.publicKey,
    clientSecret,
  });
  return `${env.paymob.baseUrl.replace(/\/$/, "")}/unifiedcheckout/?${params.toString()}`;
}

async function createIntention(order, customer, items = []) {
  requiredConfig();
  const billing = billingData(order, customer);
  const data = await paymobPost("/v1/intention/", {
    amount: amountToCents(order.total),
    currency: env.paymob.currency,
    payment_methods: [Number(env.paymob.integrationId)],
    items: items.map((item) => ({
      name: item.product_name,
      amount: amountToCents(item.total),
      description: item.product_name,
      quantity: item.quantity,
    })),
    billing_data: billing,
    customer: {
      first_name: billing.first_name,
      last_name: billing.last_name,
      email: order.customer_email || customer.email,
      phone_number: order.customer_phone || customer.phone,
    },
    extras: {
      merchant_order_id: order.order_number,
      local_order_id: String(order.id),
    },
    special_reference: order.order_number,
    merchant_order_id: order.order_number,
    notification_url: webhookUrl(),
    redirection_url: callbackUrl(),
  });

  if (!data.client_secret) throw new Error("Paymob did not return a client secret.");
  return {
    checkoutUrl: buildCheckoutUrl(data.client_secret),
    clientSecret: data.client_secret,
    intentionId: data.id ? String(data.id) : null,
    providerOrderId: data.intention_order_id || data.order?.id || data.order_id ? String(data.intention_order_id || data.order?.id || data.order_id) : null,
    raw: data,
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
    providerOrderId: valueAt(source, "order.id") || valueAt(source, "order") || valueAt(source, "order_id") || valueAt(source, "intention_order_id"),
    providerTransactionId: valueAt(source, "id") || valueAt(source, "transaction_id"),
    intentionId: valueAt(source, "intention.id") || valueAt(source, "intention_id") || valueAt(source, "payment_key_claims.intention_id"),
    merchantOrderId:
      valueAt(source, "order.merchant_order_id") ||
      valueAt(source, "merchant_order_id") ||
      valueAt(source, "special_reference") ||
      valueAt(source, "extras.merchant_order_id") ||
      valueAt(source, "payment_key_claims.extra.merchant_order_id") ||
      payload.merchant_order_id,
  };
}

module.exports = {
  amountToCents,
  createIntention,
  callbackUrl,
  paymentStatus,
  providerIds,
  validatePaymobHmac,
  webhookUrl,
};
