const express = require("express");
const { validateRequest } = require("../middleware/errorHandler");
const { requireAuth } = require("../middleware/auth");
const {
  createPromoCode,
  deletePromoCode,
  listPromoCodes,
  promoValidation,
  updatePromoCode,
  validatePromo,
} = require("../controllers/promoCodeController");

const router = express.Router();

router.post("/validate", validatePromo);
router.get("/", requireAuth("admin"), listPromoCodes);
router.post("/", requireAuth("admin"), promoValidation, validateRequest, createPromoCode);
router.put("/:id", requireAuth("admin"), promoValidation, validateRequest, updatePromoCode);
router.delete("/:id", requireAuth("admin"), deletePromoCode);

module.exports = router;
