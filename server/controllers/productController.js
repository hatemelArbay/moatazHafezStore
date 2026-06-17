const { body } = require("express-validator");
const Product = require("../models/Product");
const asyncHandler = require("../utils/asyncHandler");
const { badRequest, notFound } = require("../utils/httpError");
const {
  currentProductAssets,
  deleteAssets,
  productAssetFields,
  uploadedAssetDescriptors,
  uploadProductFiles,
} = require("../services/productAssetService");

const productValidation = [
  body("name").trim().notEmpty().withMessage("Product name is required."),
  body("description").trim().notEmpty().withMessage("Product description is required."),
  body("price").isFloat({ min: 0 }).withMessage("Price must be zero or greater."),
  body("discount_price").optional({ nullable: true, checkFalsy: true }).isFloat({ min: 0 }).withMessage("Discount price must be zero or greater."),
  body("status").optional().isIn(["active", "inactive"]).withMessage("Invalid product status."),
  body("stock_type").optional().isIn(["unlimited", "limited"]).withMessage("Invalid stock type."),
  body("stock_quantity").optional({ nullable: true, checkFalsy: true }).isInt({ min: 0 }).withMessage("Stock quantity must be zero or greater."),
  body("product_type").optional().isIn(["digital", "physical"]).withMessage("Invalid product type."),
];

const listProducts = asyncHandler(async (req, res) => {
  const products = await Product.list({
    admin: req.query.admin === "true" && req.auth?.role === "admin",
    search: req.query.search,
    category: req.query.category,
    featured: req.query.featured === undefined ? undefined : req.query.featured === "true",
  });
  res.json({ success: true, data: products });
});

const getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findBySlug(req.params.slug, { admin: req.auth?.role === "admin" });
  if (!product) throw notFound("Product not found.");
  res.json({ success: true, data: product });
});

const adminCreateProduct = asyncHandler(async (req, res) => {
  if (!req.files?.image?.[0]) throw badRequest("A product image is required.");
  if ((req.body.product_type || "digital") === "digital" && !req.files?.ebook?.[0] && !req.body.download_link) {
    throw badRequest("Upload an e-book PDF or provide an external download link.");
  }

  const uploaded = await uploadProductFiles(req.files);
  const assets = productAssetFields(null, uploaded);
  let product;
  try {
    product = await Product.create(req.body, assets);
  } catch (error) {
    await deleteAssets(uploadedAssetDescriptors(uploaded));
    throw error;
  }
  res.status(201).json({ success: true, data: product });
});

const adminUpdateProduct = asyncHandler(async (req, res) => {
  const existing = await Product.findById(req.params.id);
  if (!existing) throw notFound("Product not found.");
  if (
    (req.body.product_type || existing.product_type) === "digital" &&
    !req.files?.ebook?.[0] &&
    !existing.ebook_file_path &&
    !req.body.download_link
  ) {
    throw badRequest("Upload an e-book PDF or provide an external download link.");
  }

  const uploaded = await uploadProductFiles(req.files);
  const assets = productAssetFields(existing, uploaded);
  let product;
  try {
    product = await Product.update(req.params.id, req.body, assets);
  } catch (error) {
    await deleteAssets(uploadedAssetDescriptors(uploaded));
    throw error;
  }

  const previousAssets = currentProductAssets(existing);
  const replacedAssets = Object.fromEntries(
    Object.keys(uploaded).map((name) => [name, previousAssets[name]]),
  );
  const warnings = await deleteAssets(replacedAssets);
  res.json({ success: true, data: product, warnings });
});

const adminDeleteProduct = asyncHandler(async (req, res) => {
  const existing = await Product.findById(req.params.id);
  if (!existing) throw notFound("Product not found.");
  const product = await Product.remove(req.params.id);
  const warnings = await deleteAssets(currentProductAssets(existing));
  res.json({ success: true, data: product, warnings });
});

module.exports = {
  productValidation,
  listProducts,
  getProduct,
  adminCreateProduct,
  adminUpdateProduct,
  adminDeleteProduct,
};
