/** Marketplace vouchers are seller-funded and must never make a unit free/negative. */
export function normalizeVoucherCode(value) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : ''
  if (code && !/^[A-Z0-9_-]{4,24}$/.test(code)) throw new Error('INVALID_VOUCHER_CODE')
  return code
}
export function isVoucherEligible(voucher, now, subtotal) {
  if (!voucher || !voucher.active || !Number.isSafeInteger(subtotal) || subtotal < 1000) return false
  if (!Number.isInteger(voucher.percent) || voucher.percent < 1 || voucher.percent > 80) return false
  if (subtotal < voucher.minSubtotal) return false
  const start = new Date(voucher.startsAt).getTime(), end = new Date(voucher.endsAt).getTime()
  return Number.isFinite(start) && Number.isFinite(end) && start <= now && now < end && start < end &&
    Number.isInteger(voucher.maxUses) && voucher.maxUses > 0 && voucher.usedCount < voucher.maxUses
}
export function discountVoucherUnit(unitPrice, percent) {
  if (!Number.isSafeInteger(unitPrice) || unitPrice < 1000 || !Number.isInteger(percent) || percent < 1 || percent > 80) throw new Error('INVALID_DISCOUNT')
  return Math.max(1000, unitPrice - Math.floor(unitPrice * percent / 100))
}
