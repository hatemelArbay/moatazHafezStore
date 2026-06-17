function toNumber(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function roundMoney(value) {
  return Math.round(toNumber(value) * 100) / 100;
}

function activePrice(product) {
  return roundMoney(product.discount_price || product.price);
}

module.exports = { toNumber, roundMoney, activePrice };
