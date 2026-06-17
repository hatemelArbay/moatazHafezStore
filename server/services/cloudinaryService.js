const path = require("path");
const { randomUUID } = require("crypto");
const { v2: cloudinary } = require("cloudinary");
const env = require("../config/env");
const { badRequest } = require("../utils/httpError");

function compactObject(value) {
  return Object.entries(value).reduce((next, [key, item]) => {
    if (item !== undefined && item !== null && item !== "") next[key] = item;
    return next;
  }, {});
}

cloudinary.config(
  compactObject({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: env.cloudinary.secure,
  }),
);

function ensureConfigured() {
  const config = cloudinary.config();
  if (!config.cloud_name || !config.api_key || !config.api_secret) {
    throw badRequest("Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.");
  }
}

function cleanFolderPart(value) {
  return String(value || "")
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-zA-Z0-9/_-]/g, "-");
}

function folderFor(config) {
  return [env.cloudinary.folder, config.folder].map(cleanFolderPart).filter(Boolean).join("/");
}

function fileBaseName(originalName) {
  const parsed = path.parse(originalName || "upload");
  return (parsed.name || "upload").replace(/[^a-zA-Z0-9_-]/g, "-");
}

function publicIdForFile(file, config) {
  const extension = config.resourceType === "raw" ? path.extname(file.originalname || "").toLowerCase() : "";
  return `${Date.now()}-${randomUUID()}-${fileBaseName(file.originalname)}${extension}`;
}

function appendFormat(publicId, format) {
  if (!format || publicId.toLowerCase().endsWith(`.${format.toLowerCase()}`)) return publicId;
  return `${publicId}.${format}`;
}

function buildCloudinaryLocator(result, deliveryType) {
  const publicId = appendFormat(result.public_id, result.format);
  return `cloudinary://${result.resource_type}/${deliveryType}/${publicId}`;
}

function parseCloudinaryLocator(value) {
  const match = /^cloudinary:\/\/(image|raw|video)\/([^/]+)\/(.+)$/.exec(value || "");
  if (!match) return null;

  const [, resourceType, deliveryType, publicIdWithFormat] = match;
  const ext = path.extname(publicIdWithFormat);
  return {
    resourceType,
    deliveryType,
    publicId: resourceType === "raw" || !ext ? publicIdWithFormat : publicIdWithFormat.slice(0, -ext.length),
    format: ext ? ext.slice(1) : undefined,
  };
}

function parseCloudinaryUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (url.hostname !== "res.cloudinary.com") return null;

    const parts = url.pathname.split("/").filter(Boolean);
    const resourceIndex = parts.findIndex((part) => ["image", "raw", "video"].includes(part));
    if (resourceIndex < 0 || !parts[resourceIndex + 1]) return null;

    const resourceType = parts[resourceIndex];
    const deliveryType = parts[resourceIndex + 1];
    const versionIndex = parts.findIndex((part, index) => index > resourceIndex + 1 && /^v\d+$/.test(part));
    const publicIdParts = parts.slice(versionIndex >= 0 ? versionIndex + 1 : resourceIndex + 2);
    if (!publicIdParts.length) return null;

    const publicIdWithFormat = decodeURIComponent(publicIdParts.join("/"));
    const ext = path.extname(publicIdWithFormat);
    return {
      resourceType,
      deliveryType,
      publicId: resourceType === "raw" || !ext ? publicIdWithFormat : publicIdWithFormat.slice(0, -ext.length),
      format: ext ? ext.slice(1) : undefined,
    };
  } catch (error) {
    return null;
  }
}

function uploadToCloudinary(file, uploadType, config) {
  ensureConfigured();

  const options = {
    folder: folderFor(config),
    public_id: publicIdForFile(file, config),
    resource_type: config.resourceType,
    type: config.deliveryType,
    use_filename: true,
    unique_filename: true,
    overwrite: false,
  };

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
      if (error) return reject(error);
      resolve({
        originalName: file.originalname,
        fileName: appendFormat(result.public_id.split("/").pop(), result.format),
        filePath: buildCloudinaryLocator(result, config.deliveryType),
        publicUrl: config.visibility === "public" ? result.secure_url : null,
        mimeType: file.mimetype,
        size: file.size,
        uploadType,
        visibility: config.visibility,
        cloudinary: {
          asset_id: result.asset_id,
          public_id: result.public_id,
          resource_type: result.resource_type,
          type: result.type,
          format: result.format,
          secure_url: result.secure_url,
        },
      });
    });

    stream.end(file.buffer);
  });
}

async function deleteFromCloudinary({ publicId, resourceType = "image", deliveryType = "upload" }) {
  if (!publicId) return { result: "not found" };
  ensureConfigured();

  const result = await cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
    type: deliveryType,
    invalidate: resourceType === "image",
  });

  if (!["ok", "not found"].includes(result?.result)) {
    throw new Error(`Cloudinary deletion returned "${result?.result || "unknown"}".`);
  }

  return result;
}

function createPrivateDownloadUrl(locator, fileName) {
  ensureConfigured();

  const parsed = parseCloudinaryLocator(locator);
  if (!parsed) return null;

  const expiresAt = Math.floor(Date.now() / 1000) + env.cloudinary.pdfUrlTtlSeconds;
  return cloudinary.utils.private_download_url(parsed.publicId, parsed.format || "pdf", {
    resource_type: parsed.resourceType,
    type: parsed.deliveryType,
    attachment: Boolean(fileName),
    expires_at: expiresAt,
  });
}

module.exports = {
  createPrivateDownloadUrl,
  deleteFromCloudinary,
  parseCloudinaryLocator,
  parseCloudinaryUrl,
  uploadToCloudinary,
};
