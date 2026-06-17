const db = require("../db/pool");
const asyncHandler = require("../utils/asyncHandler");
const { badRequest } = require("../utils/httpError");
const { getUploadConfig } = require("../middleware/upload");
const { uploadToCloudinary } = require("../services/cloudinaryService");

const uploadFile = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest("No file uploaded.");
  const type = req.body.type || req.query.type || "product-image";
  const config = getUploadConfig(type);
  const uploaded = await uploadToCloudinary(req.file, type, config);
  const { rows } = await db.query(
    `INSERT INTO uploads (original_name, file_name, file_path, public_url, mime_type, size, upload_type, visibility)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [
      uploaded.originalName,
      uploaded.fileName,
      uploaded.filePath,
      uploaded.publicUrl,
      uploaded.mimeType,
      uploaded.size,
      uploaded.uploadType,
      uploaded.visibility,
    ],
  );
  res.status(201).json({ success: true, data: { ...rows[0], cloudinary: uploaded.cloudinary } });
});

const listUploads = asyncHandler(async (req, res) => {
  const { rows } = await db.query("SELECT * FROM uploads ORDER BY created_at DESC LIMIT 100");
  res.json({ success: true, data: rows });
});

module.exports = { uploadFile, listUploads };
