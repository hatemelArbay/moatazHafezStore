const asyncHandler = require("../utils/asyncHandler");
const { sendContactEmails } = require("../services/emailService");

const submitContact = asyncHandler(async (req, res) => {
  const { name, email, subject, message } = req.body;

  await sendContactEmails({ name, email, subject, message });

  return res.status(200).json({
    success: true,
    message: "Thanks. Your message has been sent.",
    data: { name, email, subject },
  });
});

module.exports = { submitContact };
