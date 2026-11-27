/** VNHost Marketplace V4.3: thời hạn escrow là ảnh chụp theo đơn, không phụ thuộc cấu hình hiện tại. */
export const DEFAULT_ESCROW_HOURS = 168
export const ESCROW_POLICY_VERSION = 2
export const HOUR_MS = 3_600_000

/** @param {Date} deliveredAt @param {number} hours */
export function escrowDeadline(deliveredAt, hours = DEFAULT_ESCROW_HOURS) {
  if (!(deliveredAt instanceof Date) || !Number.isFinite(deliveredAt.getTime()) ||
      !Number.isInteger(hours) || hours < 1 || hours > 720) throw new RangeError('INVALID_ESCROW_POLICY')
  return new Date(deliveredAt.getTime() + hours * HOUR_MS)
}

/** Legacy fallback is for DISPLAY / dispute access only; missing snapshots never auto-settle. */
export function displayEscrowDeadline(order) {
  if (order.reviewDeadlineAt) {
    const stamp = new Date(order.reviewDeadlineAt)
    return Number.isFinite(stamp.getTime()) ? stamp : null
  }
  return order.deliveredAt ? escrowDeadline(new Date(order.deliveredAt)) : null
}

/** @param {{status:string, paymentStatus:string, deliveredAt?:Date, reviewDeadlineAt?:Date, now:number}} order */
export function canOpenEscrowDispute(order) {
  if (order.status !== 'DELIVERED' || order.paymentStatus !== 'CHARGED') return false
  const deadline = displayEscrowDeadline(order)
  return !!(deadline && Number.isFinite(order.now) && order.now < deadline.getTime())
}
