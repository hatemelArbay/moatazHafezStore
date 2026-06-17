const { body } = require("express-validator");
const PromoCode = require("../models/PromoCode");
const asyncHandler = require("../utils/asyncHandler");
const { notFound } = require("../utils/httpError");

const promoValidation = [
  body("code").trim().notEmpty(),
  body("name").trim().notEmpty(),
  body("discount_type").isIn(["percentage", "fixed"]),
  body("discount_value").isFloat({ min: 0.01 }),
  body("minimum_order_amount").optional({ nullable: true, checkFalsy: true }).isFloat({ min: 0 }),
];

const validatePromo = asyncHandler(async (req, res) => {
  const subtotal = Number(req.body.subtotal || 0);
  const promo = await PromoCode.findByCode(req.body.code || "");
  const result = PromoCode.validatePromo(promo, subtotal);
  res.status(result.valid ? 200 : 400).json({
    success: result.valid,
    message: result.valid ? "Promo code applied." : result.message,
    data: result.valid ? { promo, discount: result.discount } : null,
  });
});

const listPromoCodes = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await PromoCode.list() });
});

const createPromoCode = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await PromoCode.create(req.body) });
});

const updatePromoCode = asyncHandler(async (req, res) => {
  const promo = await PromoCode.update(req.params.id, req.body);
  if (!promo) throw notFound("Promo code not found.");
  res.json({ success: true, data: promo });
});

const deletePromoCode = asyncHandler(async (req, res) => {
  const promo = await PromoCode.remove(req.params.id);
  if (!promo) throw notFound("Promo code not found.");
  res.json({ success: true, data: promo });
});

module.exports = {
  promoValidation,
  validatePromo,
  listPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
};
