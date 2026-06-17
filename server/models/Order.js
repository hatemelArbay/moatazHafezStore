const db = require("../db/pool");

function mapOrder(row) {
  if (!row) return null;
  return {
    ...row,
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    total: Number(row.total),
  };
}

async function findById(id, client = db) {
  const { rows } = await client.query("SELECT * FROM orders WHERE id=$1", [id]);
  return mapOrder(rows[0]);
}

async function findByNumber(orderNumber, client = db) {
  const { rows } = await client.query("SELECT * FROM orders WHERE order_number=$1", [orderNumber]);
  return mapOrder(rows[0]);
}

async function items(orderId, client = db) {
  const { rows } = await client.query("SELECT * FROM order_items WHERE order_id=$1 ORDER BY id", [orderId]);
  return rows.map((row) => ({
    ...row,
    unit_price: Number(row.unit_price),
    discount_price: row.discount_price === null ? null : Number(row.discount_price),
    total: Number(row.total),
  }));
}

async function list({ search, status } = {}) {
  const clauses = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(order_number ILIKE $${params.length} OR customer_name ILIKE $${params.length} OR customer_email ILIKE $${params.length})`);
  }
  if (status) {
    params.push(status);
    clauses.push(`order_status = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const { rows } = await db.query(`SELECT * FROM orders ${where} ORDER BY created_at DESC`, params);
  return rows.map(mapOrder);
}

async function customerOrders(customerId) {
  const { rows } = await db.query("SELECT * FROM orders WHERE customer_id=$1 ORDER BY created_at DESC", [customerId]);
  return rows.map(mapOrder);
}

module.exports = { mapOrder, findById, findByNumber, items, list, customerOrders };
