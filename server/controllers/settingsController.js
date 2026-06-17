const WebsiteSettings = require("../models/WebsiteSettings");
const asyncHandler = require("../utils/asyncHandler");

const getPublicSettings = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await WebsiteSettings.get() });
});

const updateSettings = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await WebsiteSettings.update(req.body) });
});

module.exports = { getPublicSettings, updateSettings };
