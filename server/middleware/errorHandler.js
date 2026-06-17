const { validationResult } = require("express-validator");

function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      success: false,
      message: "Validation failed.",
      errors: errors.array(),
    });
  }
  return next();
}

function notFoundHandler(req, res) {
  res.status(404).json({ success: false, message: "Route not found." });
}

function errorHandler(error, req, res, next) {
  let status = error.status || 500;
  let message = error.message || "Server error.";

  if (error.name === "MulterError") {
    status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    message = error.code === "LIMIT_FILE_SIZE"
      ? "The selected file is too large."
      : "The uploaded files could not be processed.";
  }
  if (error.code === "23505") {
    status = 409;
    message = error.constraint?.includes("slug") ? "A product with this slug already exists." : "This record already exists.";
  }

  if (status >= 500) {
    console.error(error);
  }

  res.status(status).json({
    success: false,
    message,
    details: error.details,
  });
}

module.exports = { validateRequest, notFoundHandler, errorHandler };
