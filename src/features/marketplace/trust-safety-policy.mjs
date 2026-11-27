/** VNHost V4.4 — deterministic, auditable *advisory* trust and refund rules.
 * These pure functions never move funds, freeze wallets or ban accounts.
 */
export const DEFAULT_MARKET_WARRANTY_HOURS = 24
export const REPUTATION_BASELINE = 100

export function reputationScore({ completed = 0, fiveStars = 0, lowStars = 0, late = 0, sellerLostDisputes = 0, manualDelta = 0 } = {}) {
  for (const value of [completed, fiveStars, lowStars, late, sellerLostDisputes]) {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('INVALID_REPUTATION_COUNT')
  }
  if (!Number.isSafeInteger(manualDelta)) throw new Error('INVALID_REPUTATION_ADJUSTMENT')
  const points = REPUTATION_BASELINE + completed + 2 * fiveStars - 3 * lowStars - 5 * late - 10 * sellerLostDisputes + manualDelta
  return { points, tier: points >= 500 ? 'ESTABLISHED' : points < 50 ? 'CRITICAL' : points < 70 ? 'WATCH' : 'STANDARD',
    requiresHumanReview: points < 70 }
}
export function sanctionEffect(level) {
  return ({ 1: 'WARNING', 2: 'LISTING_PAUSE', 3: 'SELLING_PAUSE', 4: 'SELLING_PAUSE' })[level] || null
}
export function sanctionBlocks(action, sanctions, now = new Date()) {
  if (!['LIST', 'SELL'].includes(action)) throw new Error('INVALID_ACTION')
  return sanctions.some(s => s.status === 'ACTIVE' && (!s.expiresAt || new Date(s.expiresAt) > now) &&
    (s.effect === 'SELLING_PAUSE' || (action === 'LIST' && s.effect === 'LISTING_PAUSE')))
}
/** Round down, to avoid offering an overpayment based on partial days. No automatic refund. */
export function proRataRefundQuote({ paidVnd, durationDays, startedAt, endAt, now = new Date(), alreadyRefunded = 0 }) {
  if (!Number.isSafeInteger(paidVnd) || paidVnd <= 0 || !Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 3660 ||
      !Number.isSafeInteger(alreadyRefunded) || alreadyRefunded < 0 || alreadyRefunded > paidVnd) throw new Error('INVALID_REFUND_TERMS')
  const start = new Date(startedAt).getTime(); const end = new Date(endAt).getTime(); const at = new Date(now).getTime()
  if (![start,end,at].every(Number.isFinite) || end <= start || end - start > (durationDays + 1) * 86400000 ||
      end - start < (durationDays - 1) * 86400000) throw new Error('INVALID_SERVICE_PERIOD')
  const remainingFraction = Math.max(0, Math.min(1, (end - Math.max(start, at)) / (end - start)))
  const suggestedVnd = Math.max(0, Math.min(paidVnd - alreadyRefunded, Math.floor(paidVnd * remainingFraction)))
  return { suggestedVnd, refundableMaximum: paidVnd - alreadyRefunded, remainingFraction,
    note: 'Số tham khảo, cần Admin xác minh lỗi dịch vụ và duyệt theo chính sách; không tự chuyển tiền.' }
}
