const db = require("../db/pool");

async function list({ admin = false } = {}) {
  const where = admin ? "" : "WHERE active=true";
  const { rows } = await db.query(`SELECT * FROM faqs ${where} ORDER BY sort_order ASC, created_at DESC`);
  return rows;
}

async function create(body) {
  const { rows } = await db.query(
    "INSERT INTO faqs (question, answer, active, sort_order) VALUES ($1,$2,$3,$4) RETURNING *",
    [body.question, body.answer, body.active !== false, body.sort_order || 0],
  );
  return rows[0];
}

async function update(id, body) {
  const { rows } = await db.query(
    "UPDATE faqs SET question=$1, answer=$2, active=$3, sort_order=$4 WHERE id=$5 RETURNING *",
    [body.question, body.answer, body.active !== false, body.sort_order || 0, id],
  );
  return rows[0];
}

async function remove(id) {
  const { rows } = await db.query("DELETE FROM faqs WHERE id=$1 RETURNING *", [id]);
  return rows[0];
}

module.exports = { list, create, update, remove };
