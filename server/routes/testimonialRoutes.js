const express = require("express");
const { validateRequest } = require("../middleware/errorHandler");
const { attachUser, requireAuth } = require("../middleware/auth");
const {
  createTestimonial,
  deleteTestimonial,
  listTestimonials,
  testimonialValidation,
  updateTestimonial,
} = require("../controllers/testimonialController");

const router = express.Router();

router.get("/", attachUser, listTestimonials);
router.post("/", requireAuth("admin"), testimonialValidation, validateRequest, createTestimonial);
router.put("/:id", requireAuth("admin"), testimonialValidation, validateRequest, updateTestimonial);
router.delete("/:id", requireAuth("admin"), deleteTestimonial);

module.exports = router;
