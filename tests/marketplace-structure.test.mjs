import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const root = process.cwd()
const src = path => readFileSync(join(root, path), 'utf8')

describe('Buyer / Seller / Admin routes and legacy VNHost services', () => {
  it('preserves each original service menu and its purchase/history URL', () => {
    const sidebar = src('src/components/app-sidebar.tsx')
    for (const [label, buy, history] of [
      ['Mã Nguồn','/source-code','/customer/history/code'],
      ['Tên Miền','/domain','/customer/history/domain'],
      ['Cronjob','/cronjob','/customer/history/cronjob'],
      ['Tạo Logo','/create-logo','/customer/history/logo'],
      ['Tạo Website','/create-website','/customer/history/website'],
      ['Hosting nvme','/hosting','/customer/history/hosting'],
      ['Cloud vps việt','/vps','/customer/history/vps'],
      ['Proxy IPv4','/proxy','/customer/history/proxy'],
    ]) {
      assert.ok(sidebar.includes(`label: "${label}"`), `Missing parent ${label}`)
      assert.ok(sidebar.includes(`href: "${buy}"`), `Missing buy route ${buy}`)
      assert.ok(sidebar.includes(`href: "${history}"`), `Missing history route ${history}`)
    }
  })
  it('has the core mobile-first buyer, seller and admin screens', () => {
    for (const file of [
      'src/app/dashboard/page.tsx','src/app/marketplace/page.tsx','src/app/marketplace/product/[slug]/page.tsx',
      'src/app/cart/page.tsx','src/app/customer/orders/page.tsx',
      'src/app/seller/register/page.tsx','src/app/seller/application/page.tsx',
      'src/app/seller/products/page.tsx','src/app/seller/inventory/page.tsx',
      'src/app/seller/orders/page.tsx','src/app/seller/finance/page.tsx',
      'src/app/adminPanel/marketplace/seller-applications/page.tsx',
      'src/app/adminPanel/marketplace/suppliers/page.tsx',
      'src/app/adminPanel/marketplace/finance/page.tsx',
      'src/app/adminPanel/marketplace/reports/page.tsx',
    ]) assert.ok(existsSync(join(root,file)), `Missing route file ${file}`)
  })
  it('does not expose API supplier endpoints in Seller routers', () => {
    for (const file of ['src/trpc/routers/marketplace-seller.router.ts',
      'src/trpc/routers/marketplace-seller-products.router.ts']) {
      assert.doesNotMatch(src(file), /readShopclone7|processSupplierOrder|MarketSupplierAttempt|buyOnce/)
    }
    const seller = src('src/trpc/routers/marketplace-seller-products.router.ts')
    assert.match(seller, /INSTANT_STOCK/)
    assert.match(seller, /MANUAL/)
    assert.match(src('src/trpc/routers/marketplace-admin-api.router.ts'), /adminProcedure/)
    assert.doesNotMatch(src('src/trpc/routers/marketplace-admin-api.router.ts'), /protectedProcedure/)
  })
  it('keeps API purchases disabled by default and supplier worker server-side', () => {
    assert.match(src('.env.example'), /MARKETPLACE_ENABLE_LIVE_API_PURCHASES=false/)
    assert.match(src('src/features/marketplace/supplier-purchase.ts'), /MARKETPLACE_ENABLE_LIVE_API_PURCHASES/)
    assert.match(src('src/app/api/internal/marketplace/process/route.ts'), /MARKETPLACE_WORKER_TOKEN/)
    assert.match(src('src/trpc/routers/marketplace.router.ts'), /checkoutMarketCart/)
  })
})
