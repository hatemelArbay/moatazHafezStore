const Product = require("../models/Product");
const PromoCode = require("../models/PromoCode");
const Customer = require("../models/Customer");
const Order = require("../models/Order");
const { withTransaction } = require("../db/transaction");
const { badRequest } = require("../utils/httpError");
const { activePrice, roundMoney } = require("../utils/money");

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

async function createCheckoutOrder(input, paymentMethod = "paymob") {
  const customerInput = input.customer;

  return withTransaction(async (client) => {
    const customer = await Customer.createOrUpdateGuest(customerInput, client);
    const totals = await buildOrderTotals(input.items, input.promo_code, client);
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
        input.notes || null,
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

    return {
      order: Order.mapOrder(order),
      customer,
      items: totals.items.map((item) => ({
        product_name: item.product.name,
        quantity: item.quantity,
        total: item.lineTotal,
      })),
    };
  });
}

module.exports = {
  buildOrderTotals,
  createCheckoutOrder,
  generateOrderNumber,
};
