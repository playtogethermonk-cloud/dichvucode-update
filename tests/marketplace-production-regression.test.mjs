import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { requestSupplierJson } from '../src/features/marketplace/supplier-network.mjs'
import { canPurchaseSupplierProduct } from '../src/features/marketplace/policies.mjs'
const code = path => readFileSync(new URL('../'+path, import.meta.url),'utf8')

describe('Production API integration, admin permissions and official store', () => {
  it('rejects insecure, local and private supplier destination URLs', async () => {
    for (const url of ['http://8.8.8.8/api/profile.php','https://127.0.0.1/api/profile.php',
      'https://169.254.169.254/','https://localhost/api/profile.php','https://10.0.0.1/api/profile.php']) {
      await assert.rejects(requestSupplierJson(url), undefined, url)
    }
  })
  it('API authorization follows SYSTEM store, not a fixed Admin ID', () => {
    assert.equal(canPurchaseSupplierProduct({storeSlug:'vnhost-official',storeType:'SYSTEM',ownerMatches:true,deliveryMode:'SUPPLIER_API'}),true)
    assert.equal(canPurchaseSupplierProduct({storeSlug:'vnhost-official',storeType:'SELLER',ownerMatches:true,deliveryMode:'SUPPLIER_API'}),false)
    assert.equal(canPurchaseSupplierProduct({storeSlug:'seller',storeType:'SYSTEM',ownerMatches:true,deliveryMode:'SUPPLIER_API'}),false)
    assert.equal(code('src/features/marketplace/official-store.ts').includes('process.env.MARKETPLACE_OFFICIAL_OWNER_ID'),false)
  })
  it('provider admin management checks privileges server side and encrypts keys', () => {
    const admin=code('src/trpc/routers/marketplace-admin-api.router.ts')
    assert.equal(admin.includes('protectedProcedure'),false)
    assert.match(admin,/adminProcedure/)
    assert.match(admin,/testConnection:/)
    assert.match(admin,/update:/)
    assert.match(admin,/encryptValue\(input.apiKey\)/)
    assert.doesNotMatch(code('src/features/marketplace/supplier.ts'),/MARKETPLACE_API_ALLOWED_HOSTS/)
  })
  it('API worker is scheduled in production server without retries of uncertain purchases', () => {
    const server=code('server.ts')
    const purchase=code('src/features/marketplace/supplier-purchase.ts')
    assert.match(server,/MARKETPLACE_WORKER_AUTO_START/)
    assert.match(purchase,/UNCONFIRMED_AFTER_WORKER_CRASH/)
    assert.match(purchase,/RECONCILING/)
  })
})
