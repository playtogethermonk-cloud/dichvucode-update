import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = path => readFileSync(resolve(import.meta.dirname, '..', path), 'utf8')

describe('VNHost admin-managed SEO regression', () => {
  it('keeps the original admin SEO page, its admin-only router and database-backed service', () => {
    assert.match(read('src/app/adminPanel/seo/page.tsx'), /adminSeo\.list/)
    assert.match(read('src/trpc/routers/admin-seo.router.ts'), /adminProcedure/)
    assert.match(read('src/services/admin-seo.service.ts'), /PageSeo\.updateOne/)
    assert.match(read('src/services/admin-seo.service.ts'), /invalidatePageSeoCache/)
  })
  it('restores dynamic home metadata controlled by the original home SEO key', () => {
    const page = read('src/app/page.tsx')
    assert.match(page, /generateMetadata/)
    assert.match(page, /getPageSeo\("home"\)/)
    assert.match(page, /getCachedGeneralSettings/)
    assert.doesNotMatch(page, /export const metadata\s*=/)
    // The native VNHost landing component is retained in current sources (not the obsolete wrapper names).
    assert.match(page, /import \{ LandingPage \} from "@\/components\/landing\/LandingPage"/)
    assert.match(page, /return <LandingPage site=\{site\}/)
    assert.doesNotMatch(page, /<MarketplaceHomepage/)

  })
  it('retains the legacy SEO catalog and adds four marketplace keys', () => {
    const config = read('src/lib/seo-config.ts')
    for (const key of ['home','source-code','domain','cronjob','create-website','create-logo',
      'blogs','contact','document-api','vps','hosting','cloud-vps-platinum',
      'auth-login','auth-register','auth-forgot-password','auth-reset-password',
      'marketplace','marketplace-shops','marketplace-product','marketplace-store']) {
      assert.ok(config.includes(`key: "${key}"`), `missing SEO key ${key}`)
    }
    assert.match(read('src/app/marketplace/page.tsx'), /getPageSeo\("marketplace"\)/)
    assert.match(read('src/app/shops/layout.tsx'), /getPageSeo\("marketplace-shops"\)/)
  })
  it('templates support admin overrides, social metadata and safe noindex fallbacks', () => {
    const helper = read('src/lib/marketplace-seo.ts')
    const product = read('src/app/marketplace/product/[slug]/layout.tsx')
    const shop = read('src/app/shop/[slug]/layout.tsx')
    assert.match(helper, /getPageSeo\(key\)/)
    assert.match(helper, /name\|shop\|category/)
    assert.match(helper, /openGraph/)
    assert.match(helper, /twitter/)
    assert.match(product, /status: "ACTIVE"/)
    assert.match(shop, /status: "ACTIVE"/)
    assert.match(product, /index: false/)
    assert.match(shop, /index: false/)
  })
  it('extends the sitemap without dropping original legacy routes', () => {
    const sitemap = read('src/app/sitemap.ts')
    for (const route of ['/source-code', '/create-website', '/create-logo', '/domain', '/blogs',
      '/marketplace', '/shops', '/marketplace/product/', '/shop/']) {
      assert.ok(sitemap.includes(route), `missing sitemap route ${route}`)
    }
    assert.match(sitemap, /status: "ACTIVE"/)
  })
})
