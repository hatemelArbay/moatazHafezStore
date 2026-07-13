const express = require("express");
const { validateRequest } = require("../middleware/errorHandler");
const {
  createPaymobIntention,
  paymobIntentionValidation,
  paymobReturn,
  paymobWebhook,
} = require("../controllers/paymentController");

const router = express.Router();

router.post("/paymob/create-intention", paymobIntentionValidation, validateRequest, createPaymobIntention);
router.get("/paymob/callback", paymobReturn);
router.post("/paymob/callback", paymobReturn);
router.post("/paymob/webhook", paymobWebhook);

module.exports = router;
