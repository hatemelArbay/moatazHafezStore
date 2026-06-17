const { body } = require("express-validator");
const Testimonial = require("../models/Testimonial");
const asyncHandler = require("../utils/asyncHandler");
const { notFound } = require("../utils/httpError");

const testimonialValidation = [
  body("customer_name").trim().notEmpty(),
  body("review_text").trim().notEmpty(),
  body("rating").optional().isInt({ min: 1, max: 5 }),
];

const listTestimonials = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await Testimonial.list({ admin: req.auth?.role === "admin" && req.query.admin === "true" }) });
});

const createTestimonial = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await Testimonial.create(req.body) });
});

const updateTestimonial = asyncHandler(async (req, res) => {
  const item = await Testimonial.update(req.params.id, req.body);
  if (!item) throw notFound("Testimonial not found.");
  res.json({ success: true, data: item });
});

const deleteTestimonial = asyncHandler(async (req, res) => {
  const item = await Testimonial.remove(req.params.id);
  if (!item) throw notFound("Testimonial not found.");
  res.json({ success: true, data: item });
});

module.exports = { testimonialValidation, listTestimonials, createTestimonial, updateTestimonial, deleteTestimonial };
