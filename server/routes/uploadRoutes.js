const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { upload } = require("../middleware/upload");
const { listUploads, uploadFile } = require("../controllers/uploadController");

const router = express.Router();

router.get("/", requireAuth("admin"), listUploads);
router.post("/", requireAuth("admin"), upload.single("file"), uploadFile);

module.exports = router;
