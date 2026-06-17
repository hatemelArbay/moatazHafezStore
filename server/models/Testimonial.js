const db = require("../db/pool");

async function list({ admin = false } = {}) {
  const where = admin ? "" : "WHERE active=true";
  const { rows } = await db.query(`SELECT * FROM testimonials ${where} ORDER BY sort_order ASC, created_at DESC`);
  return rows;
}

async function create(body) {
  const { rows } = await db.query(
    `INSERT INTO testimonials (customer_name, customer_image_url, review_text, role, rating, active, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [body.customer_name, body.customer_image_url || null, body.review_text, body.role || null, body.rating || 5, body.active !== false, body.sort_order || 0],
  );
  return rows[0];
}

async function update(id, body) {
  const { rows } = await db.query(
    `UPDATE testimonials SET customer_name=$1, customer_image_url=$2, review_text=$3, role=$4, rating=$5, active=$6, sort_order=$7
     WHERE id=$8 RETURNING *`,
    [body.customer_name, body.customer_image_url || null, body.review_text, body.role || null, body.rating || 5, body.active !== false, body.sort_order || 0, id],
  );
  return rows[0];
}

async function remove(id) {
  const { rows } = await db.query("DELETE FROM testimonials WHERE id=$1 RETURNING *", [id]);
  return rows[0];
}

module.exports = { list, create, update, remove };
