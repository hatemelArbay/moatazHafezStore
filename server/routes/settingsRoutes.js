const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { getPublicSettings, updateSettings } = require("../controllers/settingsController");

const router = express.Router();

router.get("/public", getPublicSettings);
router.get("/", requireAuth("admin"), getPublicSettings);
router.put("/", requireAuth("admin"), updateSettings);

module.exports = router;
