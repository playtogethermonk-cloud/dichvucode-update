import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8')

/** Compare meaningful source code fragments independent of formatting, keeping runtime guards mandatory. */
const hasCode = (source, fragment) => assert.ok(source.replace(/\s+/g, '').includes(fragment.replace(/\s+/g, '')), `Missing code fragment: ${fragment}`)

describe('Additional Marketplace completion safeguards', () => {
  it('Seller quotes and bundles are scoped to Seller store rather than unpersisted product ownerType', () => {
    const quote = read('src/trpc/routers/marketplace-extensions.router.ts')
    const bundles = read('src/trpc/routers/marketplace-bundles.router.ts')
    assert.match(quote, /const \{ store \} = await requireStoreRole\(myId\(ctx\)\)/)
    assert.match(quote, /_id: input\.productId, storeId: store\._id/)
    assert.doesNotMatch(quote, /_id: input\.productId, storeId: store\._id, ownerType: "SELLER"/)
    hasCode(bundles,'ownerType: "SELLER"')
    assert.match(bundles, /_id: \{ \$in: productIds \}, storeId, status: "ACTIVE"/)
    assert.doesNotMatch(bundles, /ownerType: "SELLER", deliveryMode/)
    hasCode(bundles,'checkoutMarketCart(ctx.user._id, input.idempotencyKey')
  })
  it('Quote upsert does not set OFFERED twice on conflicting update paths', () => {
    const quote = read('src/trpc/routers/marketplace-extensions.router.ts')
    assert.match(quote, /\$setOnInsert: \{ requestId: req\._id, storeId: store\._id, sellerId: ctx\.user\._id \}/)
    assert.doesNotMatch(quote, /\$setOnInsert: \{ requestId: req\._id, storeId: store\._id, sellerId: ctx\.user\._id, status:/)
  })
  it('Never disclose manual partial delivery evidence twice after final delivery', () => {
    const buyer = read('src/trpc/routers/marketplace.router.ts')
    assert.match(buyer, /partialDelivery: protectedProcedure/)
    assert.match(buyer, /paymentStatus: "RESERVED", deliveredQuantity: \{ \$gt: 0 \}/)
    const finance = read('src/features/marketplace/finance.ts')
    assert.match(finance, /order\.refundedAmount = billable/)
  })
  it('Risk cases are opened by Admin and resolved with a rationale; Seller can appeal', () => {
    const router = read('src/trpc/routers/marketplace-risk.router.ts')
    const model = read('src/features/marketplace/risk-case-models.ts')
    assert.match(router, /openCase: adminProcedure/)
    assert.match(router, /resolveCase: adminProcedure/)
    hasCode(router,'respondCase: protectedProcedure')
    hasCode(router,'appealCase: protectedProcedure')
    assert.match(router, /isOwner/)
    hasCode(router,'resolvedAt: { $gte: sevenDays }')
    assert.match(model, /MarketplaceRiskCase/)
    assert.match(model, /events:/)
    assert.doesNotMatch(router, /MarketSellerBalance\.updateOne/)
    assert.doesNotMatch(router, /\$set:\{status:"SUSPENDED"/)
  })
  it('Risk case forms use native VNHost components and are registered with indexes', () => {
    const admin = read('src/app/adminPanel/marketplace/risk/page.tsx')
    const seller = read('src/app/seller/risk/page.tsx')
    const entry = read('src/trpc/routers/_app.ts')
    const index = read('scripts/marketplace-create-indexes.ts')
    for (const ui of [admin, seller]) {
      assert.match(ui, /@\/components\/ui\/card/)
      assert.match(ui, /@\/components\/ui\/button/)
      assert.doesNotMatch(ui, /bg-\[#/)
    }
    assert.match(entry, /sellerMarketplaceRisk: sellerMarketplaceRiskRouter/)
    assert.match(index, /MarketRiskCase/)
  })
})
