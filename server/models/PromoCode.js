const db = require("../db/pool");
const { roundMoney } = require("../utils/money");

function mapPromo(row) {
  if (!row) return null;
  return {
    ...row,
    discount_value: Number(row.discount_value),
    minimum_order_amount: Number(row.minimum_order_amount),
  };
}

async function list() {
  const { rows } = await db.query("SELECT * FROM promo_codes ORDER BY created_at DESC");
  return rows.map(mapPromo);
}

async function findByCode(code, client = db) {
  const { rows } = await client.query("SELECT * FROM promo_codes WHERE UPPER(code) = UPPER($1)", [code]);
  return mapPromo(rows[0]);
}

function calculateDiscount(promo, subtotal) {
  if (!promo) return 0;
  if (promo.discount_type === "percentage") {
    return roundMoney(Math.min(subtotal, subtotal * (promo.discount_value / 100)));
  }
  return roundMoney(Math.min(subtotal, promo.discount_value));
}

function validatePromo(promo, subtotal) {
  const now = new Date();
  if (!promo) return { valid: false, message: "Promo code was not found." };
  if (!promo.active) return { valid: false, message: "Promo code is inactive." };
  if (promo.start_date && new Date(promo.start_date) > now) return { valid: false, message: "Promo code is not active yet." };
  if (promo.end_date && new Date(promo.end_date) < now) return { valid: false, message: "Promo code has expired." };
  if (promo.usage_limit !== null && promo.usage_count >= promo.usage_limit) return { valid: false, message: "Promo code usage limit has been reached." };
  if (Number(subtotal) < promo.minimum_order_amount) return { valid: false, message: `Minimum order amount is ${promo.minimum_order_amount} EGP.` };
  return { valid: true, discount: calculateDiscount(promo, subtotal), promo };
}

async function upsertUsage(id, client = db) {
  await client.query("UPDATE promo_codes SET usage_count = usage_count + 1 WHERE id = $1", [id]);
}

async function create(body) {
  const { rows } = await db.query(
    `INSERT INTO promo_codes (code, name, discount_type, discount_value, start_date, end_date, usage_limit, minimum_order_amount, active)
     VALUES (UPPER($1),$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [body.code, body.name, body.discount_type, body.discount_value, body.start_date || null, body.end_date || null, body.usage_limit || null, body.minimum_order_amount || 0, body.active !== false],
  );
  return mapPromo(rows[0]);
}

async function update(id, body) {
  const { rows } = await db.query(
    `UPDATE promo_codes SET code=UPPER($1), name=$2, discount_type=$3, discount_value=$4, start_date=$5, end_date=$6,
      usage_limit=$7, minimum_order_amount=$8, active=$9 WHERE id=$10 RETURNING *`,
    [body.code, body.name, body.discount_type, body.discount_value, body.start_date || null, body.end_date || null, body.usage_limit || null, body.minimum_order_amount || 0, body.active !== false, id],
  );
  return mapPromo(rows[0]);
}

async function remove(id) {
  const { rows } = await db.query("DELETE FROM promo_codes WHERE id=$1 RETURNING *", [id]);
  return mapPromo(rows[0]);
}

module.exports = { list, findByCode, validatePromo, calculateDiscount, upsertUsage, create, update, remove, mapPromo };
