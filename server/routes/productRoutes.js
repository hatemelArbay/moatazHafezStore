const express = require("express");
const { validateRequest } = require("../middleware/errorHandler");
const { attachUser, requireAuth } = require("../middleware/auth");
const { productUpload, validateProductFiles } = require("../middleware/upload");
const {
  adminCreateProduct,
  adminDeleteProduct,
  adminUpdateProduct,
  getProduct,
  listProducts,
  productValidation,
} = require("../controllers/productController");

const router = express.Router();

router.get("/", attachUser, listProducts);
router.get("/:slug", attachUser, getProduct);
router.post("/", requireAuth("admin"), productUpload, validateProductFiles, productValidation, validateRequest, adminCreateProduct);
router.put("/:id", requireAuth("admin"), productUpload, validateProductFiles, productValidation, validateRequest, adminUpdateProduct);
router.delete("/:id", requireAuth("admin"), adminDeleteProduct);

module.exports = router;
