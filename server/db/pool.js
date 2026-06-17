const { Pool } = require("pg");
const env = require("../config/env");

function shouldUseSsl() {
  if (env.databaseSsl === "true" || env.databaseSsl === "require") return true;
  return /supabase\.(co|com)|pooler\.supabase\.com/.test(env.databaseUrl);
}

const pool = new Pool({
  connectionString: env.databaseUrl,
  ssl: shouldUseSsl() ? { rejectUnauthorized: false } : false,
});

pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  getClient: () => pool.connect(),
  pool,
};
