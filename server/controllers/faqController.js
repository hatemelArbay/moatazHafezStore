const { body } = require("express-validator");
const FAQ = require("../models/FAQ");
const asyncHandler = require("../utils/asyncHandler");
const { notFound } = require("../utils/httpError");

const faqValidation = [
  body("question").trim().notEmpty(),
  body("answer").trim().notEmpty(),
];

const listFaqs = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await FAQ.list({ admin: req.auth?.role === "admin" && req.query.admin === "true" }) });
});

const createFaq = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await FAQ.create(req.body) });
});

const updateFaq = asyncHandler(async (req, res) => {
  const item = await FAQ.update(req.params.id, req.body);
  if (!item) throw notFound("FAQ not found.");
  res.json({ success: true, data: item });
});

const deleteFaq = asyncHandler(async (req, res) => {
  const item = await FAQ.remove(req.params.id);
  if (!item) throw notFound("FAQ not found.");
  res.json({ success: true, data: item });
});

module.exports = { faqValidation, listFaqs, createFaq, updateFaq, deleteFaq };
