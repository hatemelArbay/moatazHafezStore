const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const requiredInProduction = ["DATABASE_URL", "JWT_SECRET", "API_URL", "CLIENT_URL"];
const port = process.env.PORT || 5051;
const apiUrl = process.env.API_URL || `http://localhost:${port}`;
const smtpPort = Number(process.env.SMTP_PORT || 587);
const smtpSecure = process.env.SMTP_SECURE
  ? String(process.env.SMTP_SECURE).toLowerCase() === "true"
  : smtpPort === 465;
const defaultMailFrom = process.env.SMTP_USER
  ? `Moataz Hafez <${process.env.SMTP_USER}>`
  : "Moataz Hafez <no-reply@moatazhafez.com>";

if (process.env.NODE_ENV === "production") {
  requiredInProduction.forEach((key) => {
    if (!process.env[key]) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
  });
}

module.exports = {
  env: process.env.NODE_ENV || "development",
  port,
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  apiUrl,
  databaseUrl: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/moataz_store",
  databaseSsl: String(process.env.DATABASE_SSL || process.env.PGSSLMODE || "").toLowerCase(),
  jwtSecret: process.env.JWT_SECRET || "development_only_change_me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  adminSeedName: process.env.ADMIN_SEED_NAME || "Store Admin",
  adminSeedEmail: process.env.ADMIN_SEED_EMAIL || "admin@moatazhafez.com",
  adminSeedPassword: process.env.ADMIN_SEED_PASSWORD || "ChangeMe123!",
  mail: {
    host: process.env.SMTP_HOST,
    port: smtpPort,
    secure: smtpSecure,
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
    from: process.env.MAIL_FROM || process.env.SMTP_FROM || defaultMailFrom,
    ownerEmail:
      process.env.OWNER_EMAIL ||
      process.env.CONTACT_EMAIL ||
      process.env.MAIL_TO ||
      process.env.MAIL_OWNER ||
      process.env.ADMIN_EMAIL ||
      process.env.SMTP_USER ||
      process.env.ADMIN_SEED_EMAIL ||
      "admin@moatazhafez.com",
  },
  paymob: {
    baseUrl: process.env.PAYMOB_BASE_URL || "https://accept.paymob.com",
    apiKey: process.env.PAYMOB_API_KEY || "",
    integrationId: process.env.PAYMOB_INTEGRATION_ID || "",
    iframeId: process.env.PAYMOB_IFRAME_ID || "",
    hmacSecret: process.env.PAYMOB_HMAC_SECRET || "",
    currency: process.env.PAYMOB_CURRENCY || "EGP",
    country: process.env.PAYMOB_COUNTRY || "EG",
    paymentKeyExpiration: Number(process.env.PAYMOB_PAYMENT_KEY_EXPIRATION || 3600),
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
    folder: process.env.CLOUDINARY_FOLDER || "moataz",
    secure: String(process.env.CLOUDINARY_SECURE || "true") !== "false",
    pdfUrlTtlSeconds: Number(process.env.CLOUDINARY_PDF_URL_TTL_SECONDS || 300),
  },
};
