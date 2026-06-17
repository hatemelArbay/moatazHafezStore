const assert = require("node:assert/strict");
const test = require("node:test");

process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
process.env.CLOUDINARY_API_KEY = "test-key";
process.env.CLOUDINARY_API_SECRET = "test-secret";

const { v2: cloudinary } = require("cloudinary");
const {
  deleteFromCloudinary,
  parseCloudinaryLocator,
  parseCloudinaryUrl,
  uploadToCloudinary,
} = require("../services/cloudinaryService");

const originalUploadStream = cloudinary.uploader.upload_stream;
const originalDestroy = cloudinary.uploader.destroy;

test.afterEach(() => {
  cloudinary.uploader.upload_stream = originalUploadStream;
  cloudinary.uploader.destroy = originalDestroy;
});

test("uploads PDFs as authenticated raw assets with their extension", async () => {
  let capturedOptions;
  cloudinary.uploader.upload_stream = (options, callback) => {
    capturedOptions = options;
    return {
      end() {
        callback(null, {
          asset_id: "pdf-asset",
          public_id: `${options.folder}/${options.public_id}`,
          resource_type: options.resource_type,
          type: options.type,
          secure_url: "https://res.cloudinary.com/test-cloud/raw/authenticated/v1/moataz/ebooks/book.pdf",
        });
      },
    };
  };

  const result = await uploadToCloudinary(
    {
      originalname: "Nutrition Guide.pdf",
      mimetype: "application/pdf",
      size: 100,
      buffer: Buffer.from("%PDF-1.4"),
    },
    "ebook-file",
    {
      visibility: "private",
      folder: "ebooks",
      resourceType: "raw",
      deliveryType: "authenticated",
    },
  );

  assert.equal(capturedOptions.resource_type, "raw");
  assert.equal(capturedOptions.type, "authenticated");
  assert.match(capturedOptions.public_id, /\.pdf$/);
  assert.match(result.filePath, /^cloudinary:\/\/raw\/authenticated\/.+\.pdf$/);
  assert.equal(result.publicUrl, null);
  assert.equal(result.cloudinary.resource_type, "raw");
});

test("uploads product images as public image assets", async () => {
  let capturedOptions;
  cloudinary.uploader.upload_stream = (options, callback) => {
    capturedOptions = options;
    return {
      end() {
        callback(null, {
          asset_id: "image-asset",
          public_id: `${options.folder}/${options.public_id}`,
          resource_type: "image",
          type: "upload",
          format: "png",
          secure_url: "https://res.cloudinary.com/test-cloud/image/upload/v1/moataz/products/cover.png",
        });
      },
    };
  };

  const result = await uploadToCloudinary(
    {
      originalname: "Cover.png",
      mimetype: "image/png",
      size: 100,
      buffer: Buffer.from("image"),
    },
    "product-image",
    {
      visibility: "public",
      folder: "products",
      resourceType: "image",
      deliveryType: "upload",
    },
  );

  assert.equal(capturedOptions.resource_type, "image");
  assert.equal(capturedOptions.type, "upload");
  assert.doesNotMatch(capturedOptions.public_id, /\.png$/);
  assert.equal(result.publicUrl, "https://res.cloudinary.com/test-cloud/image/upload/v1/moataz/products/cover.png");
  assert.equal(result.cloudinary.public_id.includes("moataz/products/"), true);
});

test("deletes raw authenticated assets with the stored Cloudinary identity", async () => {
  let captured;
  cloudinary.uploader.destroy = async (publicId, options) => {
    captured = { publicId, options };
    return { result: "ok" };
  };

  await deleteFromCloudinary({
    publicId: "moataz/ebooks/guide.pdf",
    resourceType: "raw",
    deliveryType: "authenticated",
  });

  assert.equal(captured.publicId, "moataz/ebooks/guide.pdf");
  assert.equal(captured.options.resource_type, "raw");
  assert.equal(captured.options.type, "authenticated");
});

test("parses stored locators and generated Cloudinary image URLs", () => {
  assert.deepEqual(
    parseCloudinaryLocator("cloudinary://raw/authenticated/moataz/ebooks/guide.pdf"),
    {
      resourceType: "raw",
      deliveryType: "authenticated",
      publicId: "moataz/ebooks/guide.pdf",
      format: "pdf",
    },
  );
  assert.deepEqual(
    parseCloudinaryUrl("https://res.cloudinary.com/demo/image/upload/v123/moataz/products/cover.webp"),
    {
      resourceType: "image",
      deliveryType: "upload",
      publicId: "moataz/products/cover",
      format: "webp",
    },
  );
});
