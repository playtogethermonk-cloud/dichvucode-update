/**
 * Pure Marketplace rules. Kept dependency-free so financial/permissions cases
 * can be unit tested without a database, secrets, or a live supplier API.
 */
import { createHash } from 'node:crypto'
import { DEFAULT_ESCROW_HOURS } from './escrow-policy.mjs'

/** @param {number} gross @param {number} feeBps @param {boolean} official */
export function calculateSettlement(gross, feeBps, official = false) {
  if (!Number.isSafeInteger(gross) || gross < 1 ||
      !Number.isInteger(feeBps) || feeBps < 0 || feeBps > 3000)
    throw new RangeError('INVALID_MARKETPLACE_SETTLEMENT')
  const appliedFeeBps = official ? 0 : feeBps
  const fee = Math.floor(gross * appliedFeeBps / 10000)
  const net = gross - fee
  if (!Number.isSafeInteger(net) || net < 1) throw new RangeError('INVALID_MARKETPLACE_SETTLEMENT')
  return { fee, net, appliedFeeBps }
}

/** @typedef {{productId: string, quantity: number}} CartRow */
/** @param {CartRow[]} rows */
export function cartFingerprint(rows) {
  if (rows.length < 1 || rows.length > 10 || rows.some(r =>
    !/^[0-9a-f]{24}$/i.test(r.productId) || !Number.isSafeInteger(r.quantity) || r.quantity < 1 || r.quantity > 20) ||
    rows.reduce((sum, r) => sum + r.quantity, 0) > 100) throw new RangeError('INVALID_MARKETPLACE_CART')
  const normalized = rows.map(r => [r.productId.toLowerCase(), r.quantity])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
  if (new Set(normalized.map(r => r[0])).size !== normalized.length)
    throw new RangeError('DUPLICATE_CART_PRODUCT')
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex')
}

/** @param {{storeSlug: string, storeType: string, ownerMatches: boolean, deliveryMode: string}} input */
export function canPurchaseSupplierProduct(input) {
  return input.storeSlug === 'vnhost-official' && input.storeType === 'SYSTEM' &&
    input.ownerMatches && input.deliveryMode === 'SUPPLIER_API'
}

/**
 * All money releases require the per-order immutable deadline. Buyer acknowledgement,
 * Admin dispute resolution and changes to global settings can NEVER bypass the hold.
 * Orders lacking the snapshot require the reviewed V4.3 migration before settlement.
 * @param {{status:string, paymentStatus:string, deliveredAt?:Date|null, reviewDeadlineAt?:Date|null, now:number, forceRelease?:boolean}} input
 */
export function canSettleOrder(input) {
  const deadline = input.reviewDeadlineAt ? new Date(input.reviewDeadlineAt) : null
  return input.status === 'DELIVERED' && input.paymentStatus === 'CHARGED' &&
    !!input.deliveredAt && !!deadline && Number.isFinite(deadline.getTime()) &&
    Number.isFinite(input.now) && input.now >= deadline.getTime()
}
export { DEFAULT_ESCROW_HOURS }
