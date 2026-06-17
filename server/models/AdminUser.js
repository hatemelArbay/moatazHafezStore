const db = require("../db/pool");

async function findByEmail(email) {
  const { rows } = await db.query("SELECT * FROM admin_users WHERE LOWER(email)=LOWER($1)", [email]);
  return rows[0] || null;
}

module.exports = { findByEmail };
