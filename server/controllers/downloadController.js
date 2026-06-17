const path = require("path");
const db = require("../db/pool");
const env = require("../config/env");
const asyncHandler = require("../utils/asyncHandler");
const { notFound, forbidden } = require("../utils/httpError");
const { createPrivateDownloadUrl, parseCloudinaryLocator } = require("../services/cloudinaryService");

async function createDownloadTokens(order, client = db) {
  const { rows: items } = await client.query(
    `SELECT oi.*, p.id AS product_id
     FROM order_items oi
     LEFT JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id=$1`,
    [order.id],
  );

  const links = [];
  for (const item of items) {
    if (!item.product_id) continue;
    const existing = await client.query(
      "SELECT token FROM download_tokens WHERE order_id=$1 AND product_id=$2 ORDER BY created_at DESC LIMIT 1",
      [order.id, item.product_id],
    );
    let token = existing.rows[0]?.token;
    if (!token) {
      const created = await client.query(
        "INSERT INTO download_tokens (order_id, product_id, customer_id, expires_at) VALUES ($1,$2,$3,NOW() + INTERVAL '30 days') RETURNING token",
        [order.id, item.product_id, order.customer_id],
      );
      token = created.rows[0].token;
    }
    links.push({
      productName: item.product_name,
      url: `${env.clientUrl}/download/${token}`,
      token,
    });
  }
  return links;
}

const downloadByToken = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT dt.*, o.payment_status, o.order_status, oi.product_name, oi.download_link_snapshot, oi.ebook_file_path_snapshot
     FROM download_tokens dt
     JOIN orders o ON o.id = dt.order_id
     JOIN order_items oi ON oi.order_id = dt.order_id AND oi.product_id = dt.product_id
     WHERE dt.token = $1`,
    [req.params.token],
  );
  const record = rows[0];
  if (!record) throw notFound("Download link not found.");
  if (new Date(record.expires_at) < new Date()) throw forbidden("This download link has expired.");
  if (!["paid", "completed"].includes(record.order_status) && record.payment_status !== "paid") {
    throw forbidden("This order is not paid yet.");
  }

  await db.query("UPDATE download_tokens SET used_at=NOW() WHERE id=$1", [record.id]);

  if (record.download_link_snapshot) {
    return res.redirect(record.download_link_snapshot);
  }
  if (!record.ebook_file_path_snapshot) {
    throw notFound("No download file is attached to this product.");
  }

  if (parseCloudinaryLocator(record.ebook_file_path_snapshot)) {
    const url = createPrivateDownloadUrl(record.ebook_file_path_snapshot, `${record.product_name}.pdf`);
    return res.redirect(url);
  }

  const safePath = path.resolve(__dirname, "..", record.ebook_file_path_snapshot);
  return res.download(safePath, `${record.product_name}.pdf`);
});

module.exports = { createDownloadTokens, downloadByToken };
