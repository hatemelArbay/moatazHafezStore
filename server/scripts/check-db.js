const db = require("../db/pool");

async function checkDb() {
  const version = await db.query("SELECT current_database() AS database, current_user AS user, version()");
  const tables = await db.query(
    `SELECT COUNT(*)::int AS table_count
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const products = await db.query("SELECT COUNT(*)::int AS product_count FROM products");

  console.log({
    database: version.rows[0].database,
    user: version.rows[0].user,
    tableCount: tables.rows[0].table_count,
    productCount: products.rows[0].product_count,
  });
  await db.pool.end();
}

checkDb().catch(async (error) => {
  console.error(error);
  await db.pool.end();
  process.exit(1);
});
