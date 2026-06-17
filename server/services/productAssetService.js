const db = require("../db/pool");
const { getUploadConfig } = require("../middleware/upload");
const {
  deleteFromCloudinary,
  parseCloudinaryLocator,
  parseCloudinaryUrl,
  uploadToCloudinary,
} = require("./cloudinaryService");
const { badRequest } = require("../utils/httpError");

const assetTypes = {
  image: {
    uploadType: "product-image",
    productUrlField: "image_url",
    productPublicIdField: "image_public_id",
  },
  ebook: {
    uploadType: "ebook-file",
    productUrlField: "ebook_file_path",
    productPublicIdField: "ebook_public_id",
  },
};

function descriptorFromUpload(uploaded) {
  return {
    publicId: uploaded.cloudinary.public_id,
    resourceType: uploaded.cloudinary.resource_type,
    deliveryType: uploaded.cloudinary.type,
  };
}

function currentProductAssets(product) {
  const imageParsed = parseCloudinaryUrl(product?.image_url);
  const ebookParsed = parseCloudinaryLocator(product?.ebook_file_path) || parseCloudinaryUrl(product?.ebook_file_path);

  return {
    image: product?.image_public_id || imageParsed?.publicId
      ? {
          publicId: product?.image_public_id || imageParsed.publicId,
          resourceType: imageParsed?.resourceType || "image",
          deliveryType: imageParsed?.deliveryType || "upload",
        }
      : null,
    ebook: product?.ebook_public_id || ebookParsed?.publicId
      ? {
          publicId: product?.ebook_public_id || ebookParsed.publicId,
          resourceType: ebookParsed?.resourceType || "raw",
          deliveryType: ebookParsed?.deliveryType || "authenticated",
        }
      : null,
  };
}

async function queueCleanup(asset, error) {
  if (!asset?.publicId) return;
  await db.query(
    `INSERT INTO cloudinary_cleanup_jobs (public_id, resource_type, delivery_type, attempts, last_error)
     VALUES ($1,$2,$3,1,$4)
     ON CONFLICT (public_id, resource_type, delivery_type) WHERE completed_at IS NULL
     DO UPDATE SET attempts=cloudinary_cleanup_jobs.attempts + 1, last_error=EXCLUDED.last_error`,
    [asset.publicId, asset.resourceType, asset.deliveryType, error.message],
  );
}

async function deleteWithRetry(asset, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await deleteFromCloudinary(asset);
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

async function deleteAssets(assets, { queueFailures = true } = {}) {
  const entries = Object.entries(assets || {}).filter(([, asset]) => asset?.publicId);
  const results = await Promise.allSettled(entries.map(([, asset]) => deleteWithRetry(asset)));
  const warnings = [];

  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    if (result.status === "fulfilled") continue;

    const [name, asset] = entries[index];
    if (queueFailures) {
      try {
        await queueCleanup(asset, result.reason);
      } catch (queueError) {
        console.error("Could not queue Cloudinary cleanup:", queueError);
      }
    }
    warnings.push(`The old ${name} could not be removed immediately and was queued for cleanup.`);
  }

  return warnings;
}

async function uploadProductFiles(files = {}) {
  const requested = Object.entries(assetTypes)
    .map(([name, definition]) => ({
      name,
      definition,
      file: files[name]?.[0],
    }))
    .filter((item) => item.file);

  const results = await Promise.allSettled(
    requested.map(({ definition, file }) => {
      const config = getUploadConfig(definition.uploadType);
      return uploadToCloudinary(file, definition.uploadType, config);
    }),
  );

  const uploaded = {};
  let failure;
  results.forEach((result, index) => {
    const { name } = requested[index];
    if (result.status === "fulfilled") uploaded[name] = result.value;
    else failure = failure || { name, error: result.reason };
  });

  if (failure) {
    const cleanupAssets = Object.fromEntries(
      Object.entries(uploaded).map(([name, value]) => [name, descriptorFromUpload(value)]),
    );
    await deleteAssets(cleanupAssets);
    throw badRequest(
      `The ${failure.name === "ebook" ? "PDF" : "image"} upload failed. Please try again.`,
      failure.error?.message,
    );
  }

  return uploaded;
}

function productAssetFields(existing, uploaded) {
  const fields = {
    image_url: existing?.image_url || null,
    image_public_id: existing?.image_public_id || null,
    ebook_file_path: existing?.ebook_file_path || null,
    ebook_public_id: existing?.ebook_public_id || null,
  };

  Object.entries(uploaded).forEach(([name, value]) => {
    const definition = assetTypes[name];
    fields[definition.productUrlField] = name === "image" ? value.publicUrl : value.filePath;
    fields[definition.productPublicIdField] = value.cloudinary.public_id;
  });

  return fields;
}

function uploadedAssetDescriptors(uploaded) {
  return Object.fromEntries(
    Object.entries(uploaded).map(([name, value]) => [name, descriptorFromUpload(value)]),
  );
}

async function processPendingCleanup(limit = 10) {
  const { rows } = await db.query(
    `SELECT * FROM cloudinary_cleanup_jobs
     WHERE completed_at IS NULL
     ORDER BY created_at
     LIMIT $1`,
    [limit],
  );

  for (const job of rows) {
    const asset = {
      publicId: job.public_id,
      resourceType: job.resource_type,
      deliveryType: job.delivery_type,
    };
    try {
      await deleteWithRetry(asset);
      await db.query(
        "UPDATE cloudinary_cleanup_jobs SET completed_at=NOW(), attempts=attempts + 1, last_error=NULL WHERE id=$1",
        [job.id],
      );
    } catch (error) {
      await db.query(
        "UPDATE cloudinary_cleanup_jobs SET attempts=attempts + 1, last_error=$2 WHERE id=$1",
        [job.id, error.message],
      );
    }
  }
}

function startCleanupWorker() {
  const run = () => processPendingCleanup().catch((error) => console.error("Cloudinary cleanup worker failed:", error));
  const timer = setInterval(run, 5 * 60 * 1000);
  timer.unref();
  setTimeout(run, 5000).unref();
}

module.exports = {
  currentProductAssets,
  deleteAssets,
  productAssetFields,
  processPendingCleanup,
  startCleanupWorker,
  uploadedAssetDescriptors,
  uploadProductFiles,
};
