/** Pure invariants, testable without Next.js, MongoDB or real money. */
export function canOpenWarranty({ status, paymentStatus, deliveredAt, warrantyHours, now }) {
  return ["DELIVERED", "COMPLETED"].includes(status) && paymentStatus === "CHARGED" &&
    deliveredAt instanceof Date && Number.isInteger(warrantyHours) && warrantyHours > 0 &&
    now >= deliveredAt.getTime() && now <= deliveredAt.getTime() + warrantyHours * 3600000
}
export function validReplacement(quantity, lines) {
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= 50 &&
    Array.isArray(lines) && lines.length === quantity &&
    lines.every(s => typeof s === "string" && s.trim().length > 0 && s.length <= 3000) &&
    new Set(lines).size === lines.length
}
export function effectiveMarketPrice(product, now = Date.now()) {
  const original = product?.price
  const discounted = product?.salePrice
  if (!Number.isSafeInteger(original) || original < 1000) throw new Error("INVALID_BASE_PRICE")
  if (!Number.isSafeInteger(discounted) || discounted < 1000 || discounted >= original) return original
  const start = product?.saleStartsAt ? new Date(product.saleStartsAt).getTime() : NaN
  const end = product?.saleEndsAt ? new Date(product.saleEndsAt).getTime() : NaN
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || now < start || now >= end) return original
  return discounted
}
export function needsSecondWithdrawalApproval(amount, threshold, preparerId, reviewerId) {
  return Number.isSafeInteger(amount) && Number.isSafeInteger(threshold) && threshold > 0 &&
    amount >= threshold && String(preparerId) === String(reviewerId)
}
