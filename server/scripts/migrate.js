const fs = require("fs");
const path = require("path");
const db = require("../db/pool");

async function migrate() {
  const migrationsDir = path.resolve(__dirname, "../migrations");
  const files = fs.readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    console.log(`Running migration ${file}`);
    await db.query(sql);
  }

  await db.pool.end();
  console.log("Migrations complete.");
}

migrate().catch(async (error) => {
  console.error(error);
  await db.pool.end();
  process.exit(1);
});
