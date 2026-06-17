const db = require("../db/pool");
const slugify = require("../utils/slugify");

function normalizeProductInput(body) {
  let galleryImages = body.gallery_images || body.galleryImages || [];
  if (typeof galleryImages === "string") {
    try {
      galleryImages = JSON.parse(galleryImages);
    } catch (error) {
      galleryImages = [];
    }
  }

  return {
    name: body.name,
    slug: body.slug || slugify(body.name),
    description: body.description || "",
    short_description: body.short_description || body.shortDescription || "",
    price: Number(body.price || 0),
    discount_price: body.discount_price || body.discountPrice
      ? Number(body.discount_price || body.discountPrice)
      : null,
    category: body.category || "Nutrition",
    gallery_images: Array.isArray(galleryImages) ? galleryImages : [],
    download_link: body.download_link || body.downloadLink || null,
    status: body.status || "active",
    featured: body.featured === true || body.featured === "true" || body.featured === "1" || body.featured === "on",
    stock_type: body.stock_type || body.stockType || "unlimited",
    stock_quantity: body.stock_quantity || body.stockQuantity
      ? Number(body.stock_quantity || body.stockQuantity)
      : null,
    product_type: body.product_type || body.productType || "digital",
  };
}

function mapProduct(row) {
  if (!row) return null;
  return {
    ...row,
    price: Number(row.price),
    discount_price: row.discount_price === null ? null : Number(row.discount_price),
    gallery_images: Array.isArray(row.gallery_images) ? row.gallery_images : [],
  };
}

async function list({ admin = false, search, category, featured } = {}) {
  const clauses = [];
  const params = [];
  if (!admin) clauses.push("status = 'active'");
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(name ILIKE $${params.length} OR short_description ILIKE $${params.length})`);
  }
  if (category) {
    params.push(category);
    clauses.push(`category = $${params.length}`);
  }
  if (featured !== undefined) {
    params.push(featured);
    clauses.push(`featured = $${params.length}`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const columns = admin
    ? "*"
    : `id, name, slug, description, short_description, price, discount_price, category,
       image_url, gallery_images, status, featured, stock_type, stock_quantity, product_type,
       created_at, updated_at`;
  const { rows } = await db.query(`SELECT ${columns} FROM products ${where} ORDER BY featured DESC, created_at DESC`, params);
  return rows.map(mapProduct);
}

async function findBySlug(slug, { admin = false } = {}) {
  const params = [slug];
  const statusClause = admin ? "" : "AND status = 'active'";
  const columns = admin
    ? "*"
    : `id, name, slug, description, short_description, price, discount_price, category,
       image_url, gallery_images, status, featured, stock_type, stock_quantity, product_type,
       created_at, updated_at`;
  const { rows } = await db.query(`SELECT ${columns} FROM products WHERE slug = $1 ${statusClause}`, params);
  return mapProduct(rows[0]);
}

async function findById(id, client = db) {
  const { rows } = await client.query("SELECT * FROM products WHERE id = $1", [id]);
  return mapProduct(rows[0]);
}

async function create(body, assets = {}) {
  const product = normalizeProductInput(body);
  const { rows } = await db.query(
    `INSERT INTO products
      (name, slug, description, short_description, price, discount_price, category, image_url, image_public_id,
       gallery_images, ebook_file_path, ebook_public_id, download_link, status, featured, stock_type, stock_quantity, product_type)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     RETURNING *`,
    [
      product.name,
      product.slug,
      product.description,
      product.short_description,
      product.price,
      product.discount_price,
      product.category,
      assets.image_url || null,
      assets.image_public_id || null,
      JSON.stringify(product.gallery_images),
      assets.ebook_file_path || null,
      assets.ebook_public_id || null,
      product.download_link,
      product.status,
      product.featured,
      product.stock_type,
      product.stock_quantity,
      product.product_type,
    ],
  );
  return mapProduct(rows[0]);
}

async function update(id, body, assets = {}) {
  const product = normalizeProductInput(body);
  const { rows } = await db.query(
    `UPDATE products SET
      name=$1, slug=$2, description=$3, short_description=$4, price=$5, discount_price=$6,
      category=$7, image_url=$8, image_public_id=$9, gallery_images=$10, ebook_file_path=$11,
      ebook_public_id=$12, download_link=$13, status=$14, featured=$15, stock_type=$16,
      stock_quantity=$17, product_type=$18
     WHERE id=$19
     RETURNING *`,
    [
      product.name,
      product.slug,
      product.description,
      product.short_description,
      product.price,
      product.discount_price,
      product.category,
      assets.image_url || null,
      assets.image_public_id || null,
      JSON.stringify(product.gallery_images),
      assets.ebook_file_path || null,
      assets.ebook_public_id || null,
      product.download_link,
      product.status,
      product.featured,
      product.stock_type,
      product.stock_quantity,
      product.product_type,
      id,
    ],
  );
  return mapProduct(rows[0]);
}

async function remove(id) {
  const { rows } = await db.query("DELETE FROM products WHERE id=$1 RETURNING *", [id]);
  return mapProduct(rows[0]);
}

module.exports = { list, findBySlug, findById, create, update, remove, mapProduct };
