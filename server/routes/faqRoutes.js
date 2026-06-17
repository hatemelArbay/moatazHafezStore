const express = require("express");
const { validateRequest } = require("../middleware/errorHandler");
const { attachUser, requireAuth } = require("../middleware/auth");
const { createFaq, deleteFaq, faqValidation, listFaqs, updateFaq } = require("../controllers/faqController");

const router = express.Router();

router.get("/", attachUser, listFaqs);
router.post("/", requireAuth("admin"), faqValidation, validateRequest, createFaq);
router.put("/:id", requireAuth("admin"), faqValidation, validateRequest, updateFaq);
router.delete("/:id", requireAuth("admin"), deleteFaq);

module.exports = router;
