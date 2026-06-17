const db = require("../db/pool");
const { verifyToken } = require("../services/authService");
const { unauthorized, forbidden } = require("../utils/httpError");

async function attachUser(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return next();

  try {
    const payload = verifyToken(token);
    req.auth = payload;
  } catch (error) {
    return next();
  }

  return next();
}

function requireAuth(role) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : null;
      if (!token) throw unauthorized("Login required.");

      const payload = verifyToken(token);
      if (role && payload.role !== role) throw forbidden("You do not have access to this resource.");

      const table = payload.role === "admin" ? "admin_users" : "customers";
      const { rows } = await db.query(`SELECT * FROM ${table} WHERE id = $1`, [payload.id]);
      if (!rows[0]) throw unauthorized("Account no longer exists.");

      req.auth = payload;
      req.user = rows[0];
      next();
    } catch (error) {
      next(error.status ? error : unauthorized("Invalid or expired token."));
    }
  };
}

module.exports = { attachUser, requireAuth };
