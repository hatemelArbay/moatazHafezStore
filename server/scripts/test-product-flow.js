const assert = require("node:assert/strict");
const { v2: cloudinary } = require("cloudinary");
const db = require("../db/pool");
const env = require("../config/env");
const { signToken } = require("../services/authService");
const { createPrivateDownloadUrl, deleteFromCloudinary } = require("../services/cloudinaryService");

const apiUrl = process.env.TEST_API_URL || `http://localhost:${process.env.PORT || 5051}`;
const testSlug = `cloudinary-flow-${Date.now()}`;
const uploadedAssets = [];
let productId;

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const pdf = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
);

function productForm(name, suffix) {
  const data = new FormData();
  data.append("name", name);
  data.append("slug", testSlug);
  data.append("description", "Temporary end-to-end Cloudinary product test.");
  data.append("short_description", "Temporary test product.");
  data.append("price", "100");
  data.append("discount_price", "80");
  data.append("category", "Test");
  data.append("download_link", "");
  data.append("status", "active");
  data.append("featured", "false");
  data.append("stock_type", "unlimited");
  data.append("stock_quantity", "");
  data.append("product_type", "digital");
  data.append("gallery_images", "[]");
  data.append("image", new Blob([png], { type: "image/png" }), `cover-${suffix}.png`);
  data.append("ebook", new Blob([pdf], { type: "application/pdf" }), `ebook-${suffix}.pdf`);
  return data;
}

async function apiRequest(endpoint, { method = "GET", token, body } = {}) {
  const response = await fetch(`${apiUrl}${endpoint}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(`${method} ${endpoint} failed (${response.status}): ${data.message} ${data.details || ""}`.trim());
  }
  return data;
}

async function cloudinaryAssetExists(asset) {
  try {
    await cloudinary.api.resource(asset.publicId, {
      resource_type: asset.resourceType,
      type: asset.deliveryType,
    });
    return true;
  } catch (error) {
    if (error?.error?.http_code === 404 || error?.http_code === 404) return false;
    throw error;
  }
}

async function waitForDeletion(asset) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (!(await cloudinaryAssetExists(asset))) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.fail(`Cloudinary asset still exists: ${asset.resourceType}/${asset.deliveryType}/${asset.publicId}`);
}

function assetsFromProduct(product) {
  return {
    image: {
      publicId: product.image_public_id,
      resourceType: "image",
      deliveryType: "upload",
    },
    ebook: {
      publicId: product.ebook_public_id,
      resourceType: "raw",
      deliveryType: "authenticated",
    },
  };
}

async function run() {
  const { rows: admins } = await db.query("SELECT id, email FROM admin_users ORDER BY id LIMIT 1");
  assert.ok(admins[0], "An admin user is required for the product API test.");
  const token = signToken({ id: admins[0].id, role: "admin", email: admins[0].email });

  const createdResponse = await apiRequest("/api/products", {
    method: "POST",
    token,
    body: productForm("Cloudinary Flow Create", "create"),
  });
  const created = createdResponse.data;
  productId = created.id;
  const createdAssets = assetsFromProduct(created);
  uploadedAssets.push(...Object.values(createdAssets));

  assert.match(created.image_url, /^https:\/\/res\.cloudinary\.com\//);
  assert.match(created.ebook_file_path, /^cloudinary:\/\/raw\/authenticated\//);
  assert.ok(created.image_public_id);
  assert.match(created.ebook_public_id, /\.pdf$/);
  assert.equal(await cloudinaryAssetExists(createdAssets.image), true);
  assert.equal(await cloudinaryAssetExists(createdAssets.ebook), true);
  const downloadResponse = await fetch(createPrivateDownloadUrl(created.ebook_file_path, "test-ebook.pdf"));
  assert.equal(downloadResponse.ok, true);
  assert.equal((await downloadResponse.arrayBuffer()).byteLength, pdf.length);

  const { rows: createdRows } = await db.query(
    "SELECT image_url, image_public_id, ebook_file_path, ebook_public_id FROM products WHERE id=$1",
    [productId],
  );
  assert.equal(createdRows[0].image_public_id, created.image_public_id);
  assert.equal(createdRows[0].ebook_public_id, created.ebook_public_id);

  const updatedResponse = await apiRequest(`/api/products/${productId}`, {
    method: "PUT",
    token,
    body: productForm("Cloudinary Flow Updated", "update"),
  });
  const updated = updatedResponse.data;
  const updatedAssets = assetsFromProduct(updated);
  uploadedAssets.push(...Object.values(updatedAssets));

  assert.notEqual(updated.image_public_id, created.image_public_id);
  assert.notEqual(updated.ebook_public_id, created.ebook_public_id);
  await waitForDeletion(createdAssets.image);
  await waitForDeletion(createdAssets.ebook);
  assert.equal(await cloudinaryAssetExists(updatedAssets.image), true);
  assert.equal(await cloudinaryAssetExists(updatedAssets.ebook), true);

  const unchangedResponse = await apiRequest(`/api/products/${productId}`, {
    method: "PUT",
    token,
    body: (() => {
      const data = productForm("Cloudinary Flow Metadata Update", "unused");
      data.delete("image");
      data.delete("ebook");
      return data;
    })(),
  });
  assert.equal(unchangedResponse.data.image_public_id, updated.image_public_id);
  assert.equal(unchangedResponse.data.ebook_public_id, updated.ebook_public_id);

  const publicList = await apiRequest("/api/products");
  const publicProduct = publicList.data.find((item) => item.id === productId);
  assert.ok(publicProduct);
  assert.equal("ebook_file_path" in publicProduct, false);
  assert.equal("ebook_public_id" in publicProduct, false);
  assert.equal("image_public_id" in publicProduct, false);

  const publicDetails = await apiRequest(`/api/products/${testSlug}`);
  assert.equal(publicDetails.data.id, productId);
  assert.equal("ebook_file_path" in publicDetails.data, false);

  await apiRequest(`/api/products/${productId}`, { method: "DELETE", token });
  productId = null;
  await waitForDeletion(updatedAssets.image);
  await waitForDeletion(updatedAssets.ebook);

  const { rows: deletedRows } = await db.query("SELECT id FROM products WHERE slug=$1", [testSlug]);
  assert.equal(deletedRows.length, 0);
  const { rows: pendingCleanup } = await db.query(
    `SELECT public_id FROM cloudinary_cleanup_jobs
     WHERE completed_at IS NULL AND public_id = ANY($1::text[])`,
    [[created.image_public_id, created.ebook_public_id, updated.image_public_id, updated.ebook_public_id]],
  );
  assert.equal(pendingCleanup.length, 0);

  console.log({
    create: "passed",
    replaceImage: "passed",
    replacePdf: "passed",
    updateWithoutFiles: "passed",
    publicListingAndDetails: "passed",
    authenticatedPdfDownload: "passed",
    deleteAndCloudinaryCleanup: "passed",
  });
}

run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (productId) {
      await db.query("DELETE FROM products WHERE id=$1", [productId]).catch(() => {});
    }
    for (const asset of uploadedAssets) {
      await deleteFromCloudinary(asset).catch(() => {});
    }
    await db.pool.end();
  });
