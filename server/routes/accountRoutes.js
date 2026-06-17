const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { downloads, me, orders } = require("../controllers/accountController");

const router = express.Router();

router.get("/me", requireAuth("customer"), me);
router.get("/orders", requireAuth("customer"), orders);
router.get("/downloads", requireAuth("customer"), downloads);

module.exports = router;
