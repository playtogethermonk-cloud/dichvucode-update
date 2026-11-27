import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULT_MARKET_WARRANTY_HOURS, reputationScore, sanctionEffect, sanctionBlocks, proRataRefundQuote } from '../src/features/marketplace/trust-safety-policy.mjs'
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

describe('V4.4 Seller reputation rules', () => {
  it('defaults to 100 and does not auto freeze or confiscate funds', () => {
    assert.deepEqual(reputationScore(), { points: 100, tier: 'STANDARD', requiresHumanReview: false })
    assert.equal(DEFAULT_MARKET_WARRANTY_HOURS, 24)
  })
  it('awards and deducts per grounded event', () => {
    assert.deepEqual(reputationScore({ completed: 8, fiveStars: 3, lowStars: 1, late: 1, sellerLostDisputes: 1, manualDelta: -2 }),
      { points: 94, tier: 'STANDARD', requiresHumanReview: false })
  })
  it('handles distinct human review thresholds and never self-executes restrictions', () => {
    assert.equal(reputationScore({ manualDelta: -30 }).tier, 'STANDARD')
    assert.equal(reputationScore({ manualDelta: -31 }).tier, 'WATCH')
    assert.equal(reputationScore({ manualDelta: -51 }).tier, 'CRITICAL')
    assert.equal(reputationScore({ completed: 400 }).tier, 'ESTABLISHED')
  })
  it('rejects corrupt counters and fractional deltas', () => {
    assert.throws(() => reputationScore({ completed: -1 }))
    assert.throws(() => reputationScore({ fiveStars: 0.5 }))
    assert.throws(() => reputationScore({ manualDelta: NaN }))
  })
})
describe('V4.4 sanctions are scoped, time-bound and human-reviewed', () => {
  const today = new Date('2026-12-01T00:00:00Z')
  const active = (effect, expiresAt) => ({ status: 'ACTIVE', effect, expiresAt })
  it('maps level 1–4 to harmless warnings and scoped sales gates', () => {
    assert.deepEqual([1,2,3,4].map(sanctionEffect), ['WARNING','LISTING_PAUSE','SELLING_PAUSE','SELLING_PAUSE'])
    assert.equal(sanctionEffect(9), null)
  })
  it('listing pause does not stop existing orders or block purchases', () => {
    assert.equal(sanctionBlocks('LIST', [active('LISTING_PAUSE')], today), true)
    assert.equal(sanctionBlocks('SELL', [active('LISTING_PAUSE')], today), false)
  })
  it('selling pause blocks new purchases but expired/revoked restrictions do not', () => {
    assert.equal(sanctionBlocks('SELL', [active('SELLING_PAUSE')], today), true)
    assert.equal(sanctionBlocks('SELL', [active('SELLING_PAUSE', '2026-11-30T00:00:00Z')], today), false)
    assert.equal(sanctionBlocks('SELL', [{ status: 'REVOKED', effect: 'SELLING_PAUSE' }], today), false)
  })
})
describe('V4.4 pro-rata refund proposal, not money movement', () => {
  const period = { paidVnd: 300000, durationDays: 30, startedAt: '2026-11-01T00:00:00Z', endAt: '2026-12-01T00:00:00Z' }
  it('proposes refund of unused days precisely', () => {
    assert.equal(proRataRefundQuote({ ...period, now: '2026-11-11T00:00:00Z' }).suggestedVnd, 200000)
  })
  it('never suggests refund after expiry or more than unrecovered payment', () => {
    assert.equal(proRataRefundQuote({ ...period, now: '2026-12-12T00:00:00Z' }).suggestedVnd, 0)
    assert.equal(proRataRefundQuote({ ...period, now: '2026-11-01T00:00:00Z', alreadyRefunded: 200000 }).suggestedVnd, 100000)
  })
  it('rejects invalid terms and backwards service dates', () => {
    for (const change of [{ paidVnd: -100 }, { durationDays: 0 }, { alreadyRefunded: 300001 }, { endAt: '2026-10-01' }])
      assert.throws(() => proRataRefundQuote({ ...period, ...change }))
  })
})
describe('V4.4 core integration checks', () => {
  it('guards Seller checkout in a DB transaction and product write operations', () => {
    const cart = source('src/features/marketplace/cart.ts')
    const products = source('src/trpc/routers/marketplace-seller-products.router.ts')
    assert.match(cart, /assertMarketplaceSellerAction\(shop\._id, "SELL", session\)/)
    assert.ok((products.match(/assertMarketplaceSellerAction\(store\._id, "LIST"\)/g) || []).length >= 3)
  })
  it('evidence is restricted to participants and only encrypted own attachments can be linked', () => {
    const router = source('src/trpc/routers/marketplace-safety.router.ts')
    assert.match(router, /requireOrderParticipant\(input\.orderId, String\(ctx\.user\._id\)\)/)
    assert.match(router, /senderId: ctx\.user\._id/)
    assert.match(router, /HUMAN_REVIEW_CONFIRMED/)
    assert.doesNotMatch(router, /(?:creditWallet|logBalanceChange|withdrawBalance)/)
  })
  it('retains escrow 7 days and snapshots service terms when buying', () => {
    assert.match(source('src/features/marketplace/cart.ts'), /serviceDurationDays: p\.serviceDurationDays/)
    assert.match(source('src/features/marketplace/cart.ts'), /escrowHours: escrowPolicy\.reviewHours/)
    assert.match(source('src/features/marketplace/escrow-policy.mjs'), /168/)
  })
})
