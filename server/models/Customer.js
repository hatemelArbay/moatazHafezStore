const db = require("../db/pool");

async function findByEmail(email, client = db) {
  const { rows } = await client.query("SELECT * FROM customers WHERE LOWER(email)=LOWER($1)", [email]);
  return rows[0] || null;
}

async function findById(id) {
  const { rows } = await db.query("SELECT * FROM customers WHERE id=$1", [id]);
  return rows[0] || null;
}

async function createOrUpdateGuest({ name, email, phone, city, address }, client = db) {
  const existing = await findByEmail(email, client);
  if (existing) {
    const { rows } = await client.query(
      "UPDATE customers SET name=$1, phone=$2, city=$3, address=$4 WHERE id=$5 RETURNING *",
      [name, phone, city, address, existing.id],
    );
    return rows[0];
  }
  const { rows } = await client.query(
    "INSERT INTO customers (name,email,phone,city,address) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [name, email, phone, city, address],
  );
  return rows[0];
}

module.exports = { findByEmail, findById, createOrUpdateGuest };
