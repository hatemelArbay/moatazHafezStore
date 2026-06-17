const express = require("express");
const { validateRequest } = require("../middleware/errorHandler");
const { requireAuth } = require("../middleware/auth");
const {
  checkout,
  checkoutValidation,
  dashboardStats,
  getOrder,
  listOrders,
  paymobCallback,
  paymobFinalize,
  paymobWebhook,
  updateOrderStatus,
} = require("../controllers/orderController");

const router = express.Router();

router.post("/checkout", checkoutValidation, validateRequest, checkout);
router.get("/paymob/callback", paymobCallback);
router.post("/paymob/callback", paymobCallback);
router.post("/paymob/finalize", paymobFinalize);
router.post("/paymob/webhook", paymobWebhook);
router.get("/admin/stats", requireAuth("admin"), dashboardStats);
router.get("/", requireAuth("admin"), listOrders);
router.get("/:id", requireAuth("admin"), getOrder);
router.patch("/:id/status", requireAuth("admin"), updateOrderStatus);

module.exports = router;
