const db = require("../db/pool");
const Order = require("../models/Order");
const asyncHandler = require("../utils/asyncHandler");
const { publicUser } = require("../services/authService");
const env = require("../config/env");

const me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: publicUser(req.user) });
});

const orders = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await Order.customerOrders(req.user.id) });
});

const downloads = asyncHandler(async (req, res) => {
  const { rows } = await db.query(
    `SELECT dt.token, dt.expires_at, o.order_number, oi.product_name
     FROM download_tokens dt
     JOIN orders o ON o.id = dt.order_id
     JOIN order_items oi ON oi.order_id = dt.order_id AND oi.product_id = dt.product_id
     WHERE dt.customer_id=$1 AND (o.payment_status='paid' OR o.order_status IN ('paid','completed'))
     ORDER BY dt.created_at DESC`,
    [req.user.id],
  );

  res.json({
    success: true,
    data: rows.map((row) => ({
      ...row,
      url: `${env.clientUrl}/download/${row.token}`,
    })),
  });
});

module.exports = { me, orders, downloads };
