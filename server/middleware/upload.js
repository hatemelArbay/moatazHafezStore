const multer = require("multer");
const { badRequest } = require("../utils/httpError");

const publicTypes = new Set(["product-image", "gallery-image", "logo", "hero-image", "testimonial-image"]);
const privateTypes = new Set(["ebook-file"]);

const imageMimes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const pdfMimes = new Set(["application/pdf"]);
const imageFields = new Set(["image"]);
const pdfFields = new Set(["ebook"]);

function getUploadType(req, file) {
  const looksLikePdf = file?.mimetype === "application/pdf" || file?.originalname?.toLowerCase().endsWith(".pdf");
  return req.query.type || req.body.type || (looksLikePdf ? "ebook-file" : "product-image");
}

function looksLikePdf(file) {
  return pdfMimes.has(file.mimetype) || (file.mimetype === "application/octet-stream" && file.originalname?.toLowerCase().endsWith(".pdf"));
}

function getUploadConfig(type = "product-image") {
  const visibility = privateTypes.has(type) ? "private" : "public";
  const folder = visibility === "private" ? "ebooks" : type.includes("testimonial") ? "testimonials" : type.includes("logo") || type.includes("hero") ? "settings" : "products";
  const resourceType = visibility === "private" ? "raw" : "image";
  const deliveryType = visibility === "private" ? "authenticated" : "upload";
  return { visibility, folder, resourceType, deliveryType };
}

const storage = multer.memoryStorage();

function fileFilter(req, file, cb) {
  const type = getUploadType(req, file);
  if (!publicTypes.has(type) && !privateTypes.has(type)) {
    return cb(badRequest("Invalid upload type."));
  }
  if (privateTypes.has(type) && !looksLikePdf(file)) {
    return cb(badRequest("Only PDF files are allowed for e-book uploads."));
  }
  if (publicTypes.has(type) && !imageMimes.has(file.mimetype)) {
    return cb(badRequest("Only image files are allowed for this upload type."));
  }
  return cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
});

function productFileFilter(req, file, cb) {
  if (imageFields.has(file.fieldname) && imageMimes.has(file.mimetype)) return cb(null, true);
  if (
    pdfFields.has(file.fieldname) &&
    (pdfMimes.has(file.mimetype) || (file.mimetype === "application/octet-stream" && file.originalname.toLowerCase().endsWith(".pdf")))
  ) {
    return cb(null, true);
  }
  if (imageFields.has(file.fieldname)) return cb(badRequest("Product images must be JPEG, PNG, WebP, or GIF files."));
  if (pdfFields.has(file.fieldname)) return cb(badRequest("The e-book file must be a PDF."));
  return cb(badRequest("Unexpected product upload field."));
}

const productUpload = multer({
  storage,
  fileFilter: productFileFilter,
  limits: {
    files: 2,
    fileSize: 25 * 1024 * 1024,
  },
}).fields([
  { name: "image", maxCount: 1 },
  { name: "ebook", maxCount: 1 },
]);

function isValidImageBuffer(buffer) {
  if (!buffer || buffer.length < 12) return false;
  const signature = buffer.subarray(0, 12);
  return (
    signature.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    signature.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    signature.subarray(0, 6).toString("ascii") === "GIF87a" ||
    signature.subarray(0, 6).toString("ascii") === "GIF89a" ||
    (signature.subarray(0, 4).toString("ascii") === "RIFF" && signature.subarray(8, 12).toString("ascii") === "WEBP")
  );
}

function validateProductFiles(req, res, next) {
  const image = req.files?.image?.[0];
  const ebook = req.files?.ebook?.[0];

  if (image && image.size > 10 * 1024 * 1024) {
    return next(badRequest("Product images must be 10 MB or smaller."));
  }
  if (image && !isValidImageBuffer(image.buffer)) {
    return next(badRequest("The selected product image is not a valid image file."));
  }
  if (ebook && !ebook.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    return next(badRequest("The selected e-book is not a valid PDF file."));
  }
  return next();
}

module.exports = {
  upload,
  getUploadConfig,
  getUploadType,
  productUpload,
  validateProductFiles,
};
