const assert = require("node:assert/strict");
const test = require("node:test");
const { getUploadConfig, getUploadType } = require("../middleware/upload");

test("detects a PDF before later multipart fields have been parsed", () => {
  const request = { query: {}, body: {} };
  const file = { mimetype: "application/pdf", originalname: "guide.pdf" };

  assert.equal(getUploadType(request, file), "ebook-file");
  assert.deepEqual(getUploadConfig(getUploadType(request, file)), {
    visibility: "private",
    folder: "ebooks",
    resourceType: "raw",
    deliveryType: "authenticated",
  });
});

test("uses an explicit multipart upload type when it is already available", () => {
  const request = { query: {}, body: { type: "hero-image" } };
  const file = { mimetype: "image/png", originalname: "hero.png" };

  assert.equal(getUploadType(request, file), "hero-image");
});
