function processPurchase(req, res) {
  const { name, email, phone, product } = req.body;

  if (!name || !email || !phone || !product) {
    return res.status(400).json({
      success: false,
      message: "Name, email, phone, and selected product are required.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Purchase request received. Please complete payment through checkout.",
    data: {
      customer: { name, email, phone },
      product,
      paymentStatus: "pending",
    },
  });
}

module.exports = { processPurchase };
