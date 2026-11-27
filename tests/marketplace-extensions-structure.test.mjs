import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(path,'utf8')

test('warranty order snapshots must be returned to the Buyer UI, not just stored', () => {
  const router=read('src/trpc/routers/marketplace.router.ts')
  const cart=read('src/features/marketplace/cart.ts')
  assert.match(cart, /warrantyHours:\s*p\.warrantyHours/)
  assert.match(cart, /productDescription:\s*p\.description/)
  assert.match(router, /productDescription:\s*o\.productDescription/)
  assert.match(router, /warrantyHours:\s*o\.warrantyHours/)
})
test('seller role and API isolation retained in extended source', () => {
  const seller=read('src/trpc/routers/marketplace-seller-products.router.ts')
  const admin=read('src/trpc/routers/marketplace-admin-api.router.ts')
  assert.match(seller,/z\.enum\(\["INSTANT_STOCK", "MANUAL"\]\)/)
  assert.doesNotMatch(seller,/SUPPLIER_API"\s*,\s*"MANUAL/)
  assert.match(admin,/adminProcedure/)
})
test('new collections included in explicit index setup', () => {
  const indexes=read('scripts/marketplace-create-indexes.ts')
  for(const name of ['MarketWarranty','MarketDeliveryRevision','MarketOrderMessage','MarketFavorite',
    'MarketFollow','MarketRestockWatch','MarketStaff','MarketBuyerRequest','MarketQuote','MarketFeatureAudit']) {
      assert.match(indexes, new RegExp('\\b'+name+'\\b'))
  }
})
test('native VNHost UI, seller signup permissions, stable MMO sidebar order preserved', () => {
  const shell=read('src/components/marketplace/vnhost-public-shell.tsx')
  const sidebar=read('src/components/app-sidebar.tsx')
  assert.match(shell,/DashboardHeader/)
  const buy=sidebar.indexOf('Mua tài nguyên'), shops=sidebar.indexOf('Khám phá gian hàng'), history=sidebar.indexOf('Lịch sử mua')
  assert.ok(buy>=0 && buy<shops && shops<history)
  assert.ok(!/label:\s*"Người bán"/.test(sidebar))
})
test('new finance large payout must require reviewer different from preparer', () => {
  const finance=read('src/features/marketplace/finance.ts')
  assert.match(finance,/needsSecondWithdrawalApproval\(w\.amount/)
  assert.match(finance,/w\.paidApprovedBy\s*=\s*input\.adminId/)
})
