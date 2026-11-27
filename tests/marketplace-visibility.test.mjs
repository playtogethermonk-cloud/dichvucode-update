import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const require = createRequire(import.meta.url)
let ts
try { ts = require('typescript') } catch { ts = require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript') }
// Execute the unchanged pure policy functions extracted from their actual TS module.
// DB-dependent getMarketplaceFlags is deliberately excluded.
const source = readFileSync(resolve(import.meta.dirname,'../src/features/marketplace/visibility.ts'),'utf8')
const pure = source.slice(source.indexOf('export function canBrowseOfficial'))
const js = ts.transpileModule(pure, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const obj={exports:{}}
new Function('module','exports',js)(obj,obj.exports)
const {canBrowseOfficial, canBrowseSellers, canBuyFromStore, canApplySeller}=obj.exports
const defaults={ marketplaceEnabled:true, officialSalesEnabled:true, sellerDiscoveryEnabled:true,
  sellerSalesEnabled:true, sellerRegistrationEnabled:true, adminApiPurchasesEnabled:true,
  showPurchaseHistoryMenu:true }
describe('Marketplace channel permissions',()=>{
  it('all switches on allows each channel independently',()=>{
    assert.ok(canBrowseOfficial(defaults)); assert.ok(canBrowseSellers(defaults));
    assert.ok(canBuyFromStore(defaults,'SYSTEM','SUPPLIER_API')); assert.ok(canBuyFromStore(defaults,'SELLER','MANUAL'));
    assert.ok(canApplySeller(defaults))
  })
  it('official switched off blocks only new official sales',()=>{
    const flags={...defaults,officialSalesEnabled:false};
    assert.equal(canBrowseOfficial(flags),false);
    assert.equal(canBuyFromStore(flags,'SYSTEM','INSTANT_STOCK'),false);
    assert.ok(canBuyFromStore(flags,'SELLER','MANUAL'))
  })
  it('API switched off blocks new supplier orders but not existing stock orders',()=>{
    const flags={...defaults,adminApiPurchasesEnabled:false};
    assert.equal(canBuyFromStore(flags,'SYSTEM','SUPPLIER_API'),false);
    assert.ok(canBuyFromStore(flags,'SYSTEM','INSTANT_STOCK'))
  })
  it('seller registration, discovery and sales are independent',()=>{
    const flags={...defaults,sellerRegistrationEnabled:false,sellerDiscoveryEnabled:true,sellerSalesEnabled:false};
    assert.equal(canApplySeller(flags),false)
    assert.ok(canBrowseSellers(flags))
    assert.equal(canBuyFromStore(flags,'SELLER','MANUAL'),false)
  })
  it('global switch blocks all new sales and applications',()=>{
    const flags={...defaults,marketplaceEnabled:false};
    assert.equal(canBrowseOfficial(flags),false)
    assert.equal(canBrowseSellers(flags),false)
    assert.equal(canBuyFromStore(flags,'SYSTEM','SUPPLIER_API'),false)
    assert.equal(canBuyFromStore(flags,'SELLER','MANUAL'),false)
    assert.equal(canApplySeller(flags),false)
  })
})
