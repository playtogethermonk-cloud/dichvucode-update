import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { calculateSettlement, cartFingerprint, canPurchaseSupplierProduct, canSettleOrder } from '../src/features/marketplace/policies.mjs'
const P1 = '0123456789abcdef01234567', P2 = 'fedcba9876543210fedcba98'

describe('Marketplace finance / amount invariants', () => {
  it('commission is deterministic and never exceeds the gross', () => {
    assert.deepEqual(calculateSettlement(100_000, 500, false), { fee: 5_000, net: 95_000, appliedFeeBps: 500 })
    assert.deepEqual(calculateSettlement(100_000, 500, true), { fee: 0, net: 100_000, appliedFeeBps: 0 })
    assert.deepEqual(calculateSettlement(1001, 500, false).fee, 50)
  })
  it('rejects negative, floating, overflowing amounts and invalid rates', () => {
    for (const [a,b] of [[0,500],[-1,500],[1.5,500],[Number.MAX_SAFE_INTEGER+1,500],[500,-1],[1000,4000]])
      assert.throws(() => calculateSettlement(a,b), RangeError)
  })
  it('holds money at least 168 hours after delivery; acknowledgement and Admin release cannot bypass it', () => {
    const before = { status: 'DELIVERED', paymentStatus: 'CHARGED',
      deliveredAt: new Date('2026-11-17T00:00:00Z'),
      reviewDeadlineAt: new Date('2026-11-24T00:00:00Z') }
    assert.equal(canSettleOrder({ ...before, now: new Date('2026-11-23T23:59:59Z').getTime() }), false)
    assert.equal(canSettleOrder({ ...before, now: new Date('2026-11-24T00:00:00Z').getTime() }), true)
    assert.equal(canSettleOrder({ ...before, status: 'DISPUTED', now: new Date('2026-11-25T00:00:00Z').getTime() }), false)
    assert.equal(canSettleOrder({ ...before, forceRelease: true, now: new Date('2026-11-18T00:00:00Z').getTime() }), false)
    assert.equal(canSettleOrder({ ...before, status: 'DISPUTED', forceRelease: true, now: new Date('2026-11-25T00:00:00Z').getTime() }), false)
    assert.equal(canSettleOrder({ ...before, reviewDeadlineAt: null, now: new Date('2026-11-30T00:00:00Z').getTime() }), false)
    assert.equal(canSettleOrder({ ...before, paymentStatus: 'RESERVED', now: new Date('2026-11-25T00:00:00Z').getTime() }), false)
  })
})

describe('Cart idempotency', () => {
  it('same products in different order produce the same fingerprint', () => {
    assert.equal(cartFingerprint([{productId:P1,quantity:2},{productId:P2,quantity:1}]),
      cartFingerprint([{productId:P2,quantity:1},{productId:P1,quantity:2}]))
  })
  it('a changed quantity produces a different fingerprint', () => {
    assert.notEqual(cartFingerprint([{productId:P1,quantity:1}]), cartFingerprint([{productId:P1,quantity:2}]))
  })
  it('rejects duplicate products, malformed IDs, and oversized batches', () => {
    assert.throws(() => cartFingerprint([{productId:P1,quantity:1},{productId:P1.toUpperCase(),quantity:2}]))
    assert.throws(() => cartFingerprint([{productId:'invalid',quantity:1}]))
    assert.throws(() => cartFingerprint([{productId:P1,quantity:21}]))
    assert.throws(() => cartFingerprint([]))
  })
})

describe('Admin-only supplier purchase', () => {
  const baseline = { storeSlug: 'vnhost-official', storeType: 'SYSTEM', ownerMatches: true, deliveryMode: 'SUPPLIER_API' }
  it('accepts a system-owned official API product only', () => assert.equal(canPurchaseSupplierProduct(baseline), true))
  it('rejects sellers, spoofed ownership and manual products', () => {
    assert.equal(canPurchaseSupplierProduct({ ...baseline, storeSlug: 'seller-shop' }), false)
    assert.equal(canPurchaseSupplierProduct({ ...baseline, storeType: 'SELLER' }), false)
    assert.equal(canPurchaseSupplierProduct({ ...baseline, ownerMatches: false }), false)
    assert.equal(canPurchaseSupplierProduct({ ...baseline, deliveryMode: 'MANUAL' }), false)
  })
})
