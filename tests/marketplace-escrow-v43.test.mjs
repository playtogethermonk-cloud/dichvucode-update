import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { DEFAULT_ESCROW_HOURS, ESCROW_POLICY_VERSION, escrowDeadline, displayEscrowDeadline, canOpenEscrowDispute } from '../src/features/marketplace/escrow-policy.mjs'
import { canSettleOrder } from '../src/features/marketplace/policies.mjs'

describe('V4.3 single 7-day escrow policy', () => {
  const deliveredAt = new Date('2026-11-18T03:00:00.000Z')
  const deadline = escrowDeadline(deliveredAt)
  it('has a 168 hour default and versioned policy', () => {
    assert.equal(DEFAULT_ESCROW_HOURS, 168)
    assert.equal(ESCROW_POLICY_VERSION, 2)
    assert.equal(deadline.toISOString(), '2026-11-25T03:00:00.000Z')
    assert.throws(() => escrowDeadline(deliveredAt, 721), RangeError)
  })
  it('never settles before deadline, even when forceRelease is attempted', () => {
    const o = { deliveredAt, reviewDeadlineAt: deadline, status: 'DELIVERED', paymentStatus: 'CHARGED' }
    assert.equal(canSettleOrder({ ...o, forceRelease: true, now: deadline.getTime() - 1 }), false)
    assert.equal(canSettleOrder({ ...o, now: deadline.getTime() }), true)
    assert.equal(canSettleOrder({ ...o, status: 'DISPUTED', now: deadline.getTime() + 1 }), false)
    assert.equal(canSettleOrder({ ...o, reviewDeadlineAt: undefined, now: deadline.getTime() + 1 }), false)
  })
  it('keeps Buyer complaint access for legacy rows but refuses legacy auto settlement', () => {
    const old = { deliveredAt, status: 'DELIVERED', paymentStatus: 'CHARGED' }
    assert.equal(displayEscrowDeadline(old).toISOString(), deadline.toISOString())
    assert.equal(canOpenEscrowDispute({ ...old, now: deadline.getTime() - 1 }), true)
    assert.equal(canOpenEscrowDispute({ ...old, now: deadline.getTime() }), false)
    assert.equal(canSettleOrder({ ...old, now: deadline.getTime() + 1 }), false)
  })
  it('records fixed deadlines across all completed-delivery paths', () => {
    const files = [
      'src/features/marketplace/cart.ts',
      'src/features/marketplace/recovery.ts',
      'src/features/marketplace/supplier-purchase.ts',
      'src/features/marketplace/finance.ts',
      'src/trpc/routers/marketplace-seller-products.router.ts',
    ]
    for (const file of files) assert.match(fs.readFileSync(file, 'utf8'), /reviewDeadlineAt.*escrowDeadline\(/s, file)
  })
  it('does not expose a buyer early-settlement action and worker uses snapshots', () => {
    const buyer = fs.readFileSync('src/trpc/routers/marketplace.router.ts', 'utf8')
    const worker = fs.readFileSync('src/app/api/internal/marketplace/process/route.ts', 'utf8')
    const admin = fs.readFileSync('src/trpc/routers/marketplace-finance.router.ts', 'utf8')
    assert.doesNotMatch(buyer, /settleMarketOrder\(/)
    assert.match(worker, /reviewDeadlineAt: \{ \$lte: now \}/)
    assert.doesNotMatch(admin, /settleMarketOrder\(input\.id, true\)/)
  })
})
