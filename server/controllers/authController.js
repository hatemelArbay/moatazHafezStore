const { body } = require("express-validator");
const AdminUser = require("../models/AdminUser");
const Customer = require("../models/Customer");
const db = require("../db/pool");
const asyncHandler = require("../utils/asyncHandler");
const { badRequest, unauthorized } = require("../utils/httpError");
const { comparePassword, hashPassword, publicUser, signToken } = require("../services/authService");

const adminLoginValidation = [
  body("email").isEmail().normalizeEmail(),
  body("password").isString().isLength({ min: 6 }),
];

const customerAuthValidation = [
  body("email").isEmail().normalizeEmail(),
  body("password").isString().isLength({ min: 6 }),
];

const adminPasswordValidation = [
  body("currentPassword")
    .exists({ checkFalsy: true })
    .withMessage("Current password is required.")
    .bail()
    .isString()
    .withMessage("Current password is required."),
  body("newPassword")
    .exists({ checkFalsy: true })
    .withMessage("New password is required.")
    .bail()
    .isString()
    .withMessage("New password is required.")
    .bail()
    .isLength({ min: 8 })
    .withMessage("New password must be at least 8 characters."),
  body("confirmNewPassword")
    .exists({ checkFalsy: true })
    .withMessage("Confirm new password is required.")
    .bail()
    .isString()
    .withMessage("Confirm new password is required.")
    .bail()
    .custom((value, { req }) => value === req.body.newPassword)
    .withMessage("New password and confirmation do not match."),
];

const customerRegisterValidation = [
  ...customerAuthValidation,
  body("name").trim().notEmpty(),
  body("phone").optional({ nullable: true, checkFalsy: true }).isString(),
];

const adminLogin = asyncHandler(async (req, res) => {
  const admin = await AdminUser.findByEmail(req.body.email);
  if (!admin || !(await comparePassword(req.body.password, admin.password_hash))) {
    throw unauthorized("Invalid admin email or password.");
  }
  const token = signToken({ id: admin.id, role: "admin", email: admin.email });
  res.json({
    success: true,
    token,
    user: { id: admin.id, name: admin.name, email: admin.email, role: "admin" },
  });
});

const customerRegister = asyncHandler(async (req, res) => {
  const existing = await Customer.findByEmail(req.body.email);
  if (existing && existing.password_hash) {
    throw badRequest("An account already exists for this email.");
  }

  const passwordHash = await hashPassword(req.body.password);
  const { rows } = existing
    ? await db.query(
        "UPDATE customers SET name=$1, phone=$2, city=$3, address=$4, password_hash=$5 WHERE id=$6 RETURNING *",
        [req.body.name, req.body.phone || null, req.body.city || null, req.body.address || null, passwordHash, existing.id],
      )
    : await db.query(
        "INSERT INTO customers (name,email,phone,city,address,password_hash) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *",
        [req.body.name, req.body.email, req.body.phone || null, req.body.city || null, req.body.address || null, passwordHash],
      );

  const customer = rows[0];
  const token = signToken({ id: customer.id, role: "customer", email: customer.email });
  res.status(201).json({ success: true, token, user: publicUser(customer) });
});

const customerLogin = asyncHandler(async (req, res) => {
  const customer = await Customer.findByEmail(req.body.email);
  if (!customer || !(await comparePassword(req.body.password, customer.password_hash))) {
    throw unauthorized("Invalid email or password.");
  }
  const token = signToken({ id: customer.id, role: "customer", email: customer.email });
  res.json({ success: true, token, user: publicUser(customer) });
});

const changeAdminPassword = asyncHandler(async (req, res) => {
  if (!req.auth || req.auth.role !== "admin" || !req.user) {
    throw unauthorized("Admin login required.");
  }

  const currentPasswordMatches = await comparePassword(req.body.currentPassword, req.user.password_hash);
  if (!currentPasswordMatches) {
    throw unauthorized("Current password is incorrect.");
  }

  const passwordHash = await hashPassword(req.body.newPassword);
  await db.query("UPDATE admin_users SET password_hash=$1 WHERE id=$2", [passwordHash, req.user.id]);

  res.json({ success: true, message: "Admin password changed successfully." });
});

const logout = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Logged out." });
});

module.exports = {
  adminLoginValidation,
  adminPasswordValidation,
  customerAuthValidation,
  customerRegisterValidation,
  adminLogin,
  changeAdminPassword,
  customerRegister,
  customerLogin,
  logout,
};
