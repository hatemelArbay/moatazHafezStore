const express = require("express");
const { validateRequest } = require("../middleware/errorHandler");
const { requireAuth } = require("../middleware/auth");
const {
  adminLogin,
  adminLoginValidation,
  adminPasswordValidation,
  changeAdminPassword,
  customerLogin,
  customerRegister,
  customerAuthValidation,
  customerRegisterValidation,
  logout,
} = require("../controllers/authController");

const router = express.Router();

router.post("/admin/login", adminLoginValidation, validateRequest, adminLogin);
router.put("/admin/password", requireAuth("admin"), adminPasswordValidation, validateRequest, changeAdminPassword);
router.post("/customer/register", customerRegisterValidation, validateRequest, customerRegister);
router.post("/customer/login", customerAuthValidation, validateRequest, customerLogin);
router.post("/logout", logout);

module.exports = router;
