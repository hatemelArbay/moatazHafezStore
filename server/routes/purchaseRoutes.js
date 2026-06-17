const express = require("express");
const { processPurchase } = require("../controllers/purchaseController");

const router = express.Router();

router.post("/", processPurchase);

module.exports = router;
