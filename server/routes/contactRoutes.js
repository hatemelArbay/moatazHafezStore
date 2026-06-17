const express = require("express");
const { body } = require("express-validator");
const { validateRequest } = require("../middleware/errorHandler");
const { submitContact } = require("../controllers/contactController");

const router = express.Router();

const contactValidation = [
  body("name").trim().notEmpty().withMessage("Name is required.").isLength({ max: 160 }),
  body("email").isEmail().withMessage("A valid email is required.").normalizeEmail(),
  body("subject").trim().notEmpty().withMessage("Subject is required.").isLength({ max: 180 }),
  body("message").trim().notEmpty().withMessage("Message is required.").isLength({ max: 5000 }),
];

router.post("/", contactValidation, validateRequest, submitContact);

module.exports = router;
