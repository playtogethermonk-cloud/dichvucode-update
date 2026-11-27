import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const read = f => readFileSync(resolve(import.meta.dirname, '..', f), 'utf8')
describe('VNHost-native Marketplace UX and switches', () => {
  it('reuses VNHost account header and removes landing footer for public commerce routes', () => {
    const landing = read('src/components/landing/LandingPage.tsx')
    const shell = read('src/components/marketplace/vnhost-public-shell.tsx')
    assert.match(landing, /children !== undefined/)
    assert.match(shell, /<DashboardHeader publicMode/)
    assert.doesNotMatch(shell, /<LandingPage|<footer/)
    for (const route of ['marketplace','shops','shop']) {
      assert.match(read(`src/app/${route}/layout.tsx`), /VnhostPublicShell/)
    }
    assert.doesNotMatch(read('src/components/marketplace/public-market.tsx'), /PublicMarketShell/)
  })
  it('uses exactly three ordered MMO menu items and no Seller group', () => {
    const menu = read('src/components/app-sidebar.tsx')
    const i = menu.indexOf('label: "Mua tài nguyên"')
    const j = menu.indexOf('label: "Khám phá gian hàng"')
    const k = menu.indexOf('label: "Lịch sử mua"')
    assert.ok(i >= 0 && i < j && j < k)
    assert.doesNotMatch(menu, /label: "Người bán"/)
    assert.match(read('src/components/dashboard/user-dropdown.tsx'), /Trở thành người bán/)
  })
  it('persists switches in MongoDB and checks sales inside checkout transaction', () => {
    const schema=read('src/features/marketplace/finance-models.ts')
    for (const key of ['marketplaceEnabled','officialSalesEnabled','sellerDiscoveryEnabled',
      'sellerSalesEnabled','sellerRegistrationEnabled','adminApiPurchasesEnabled','showPurchaseHistoryMenu'])
      assert.match(schema,new RegExp(`${key}:`))
    const cart=read('src/features/marketplace/cart.ts')
    assert.match(cart,/getMarketplaceFlags\(session\)/)
    assert.match(cart,/canBuyFromStore/)
    assert.match(read('src/trpc/routers/marketplace-seller.router.ts'),/canApplySeller/)
    assert.match(read('src/trpc/routers/marketplace-config.router.ts'),/MarketSettingsAudit/)
  })
  it('does not remove old orders on channel switches', () => {
    const router=read('src/trpc/routers/marketplace.router.ts')
    assert.match(router,/myOrders: protectedProcedure/)
    assert.match(router,/order: protectedProcedure/)
    assert.match(router,/dispute: protectedProcedure/)
    assert.doesNotMatch(router.slice(router.indexOf('myOrders:'),router.indexOf('cancelOverdue:')),/marketplaceEnabled/)
  })
})
