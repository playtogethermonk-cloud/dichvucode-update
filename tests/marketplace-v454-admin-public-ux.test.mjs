import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = p => readFileSync(p, 'utf8')

test('V4.5.4 Admin sidebar renders MARKETPLACE and COMMUNITY groups', () => {
  const src = read('src/components/admin/admin-menu-config.ts')
  assert.match(src, /adminNavGroups = \["MAIN", "MARKETPLACE", "COMMUNITY"/)
  for (const path of ['seller-applications','suppliers','stores','products','settings','features','orders','finance','risk','safety','reports','review-flags','quality','appearance','activity','analytics','ranking','promotions','flash']) {
    assert.match(src, new RegExp('/adminPanel/marketplace/' + path + '"'))
  }
})
test('public commerce and community use real VNHost avatar header with no landing footer', () => {
  const shell = read('src/components/marketplace/vnhost-public-shell.tsx')
  assert.match(shell, /<DashboardHeader publicMode/)
  assert.match(shell, /AuthSessionProvider session/)
  assert.doesNotMatch(shell, /LandingPage|<footer/)
  for (const page of ['marketplace','shops','shop','community'])
    assert.match(read(`src/app/${page}/layout.tsx`), /VnhostPublicShell/)
})
test('landing removes hamburger and Community moves after inbox in avatar utilities', () => {
  const landing = read('src/components/landing/LandingPage.tsx')
  const avatar = read('src/components/dashboard/user-dropdown.tsx')
  assert.doesNotMatch(landing, /mobileMenuOpen|vnhost-mobile-navigation|Mở menu/)
  assert.ok(avatar.indexOf('label: "Tin nhắn"') < avatar.indexOf('label: "Cộng đồng"'))
  assert.match(avatar, /href: "\/community"/)
})
test('catalog does not expose Supplier API mechanics in buyer filters', () => {
  const catalog = read('src/components/marketplace/public-market.tsx')
  assert.doesNotMatch(catalog, /Giao qua API|So sánh sản phẩm|Gian hàng Seller<\/Link>|Theo dõi đơn<\/Link>/)
  assert.match(catalog, /marketplacePresentation\.public/)
  assert.match(read('src/app/shops/page.tsx'), /marketplacePresentation\.public/)
})
test('seller/store & product moderation use Admin-only procedures, transaction and audit', () => {
  const router = read('src/trpc/routers/marketplace-admin-catalog.router.ts')
  assert.match(router, /stores: adminProcedure/)
  assert.match(router, /products: adminProcedure/)
  assert.match(router, /setStoreStatus: adminProcedure/)
  assert.match(router, /moderateProduct: adminProcedure/)
  assert.match(router, /ownerType: "SELLER"/)
  assert.match(router, /withMarketTransaction/)
  assert.match(router, /MarketOperationAudit\.create/)
  assert.match(router, /"PAUSED"/)
})
test('public copy configurable through MongoDB and admin-controlled API', () => {
  const router = read('src/trpc/routers/marketplace-presentation.router.ts')
  assert.match(router, /public: loggedProcedure/)
  assert.match(router, /save: adminProcedure/)
  assert.match(router, /withMarketTransaction/)
  assert.match(read('src/app/adminPanel/marketplace/appearance/page.tsx'), /marketplacePresentation\.save/)
})
test('production secrets and supplier purchasing permissions are not weakened', () => {
  const adminSupplier = read('src/trpc/routers/marketplace-admin-api.router.ts')
  const security = read('src/lib/jwt-secret.ts')
  assert.match(adminSupplier, /adminProcedure/)
  assert.match(security, /JWT_SECRET/)
  assert.match(read('src/features/marketplace/supplier-purchase.ts'), /MARKETPLACE_ENABLE_LIVE_API_PURCHASES/)
})
