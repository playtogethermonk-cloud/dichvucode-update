import {describe,it} from 'node:test'
import assert from 'node:assert/strict'
import {parseMarketDelimited,decodeMarketProductImport} from '../src/lib/marketplace-import.mjs'
describe('Seller CSV/TSV product import',()=>{
  it('supports CSV fields with escaped quotes and commas',()=>{
    assert.deepEqual(parseMarketDelimited('"name, A","He said ""yes"""'),[['name, A','He said "yes"']])
  })
  it('ignores header and parses actual products without mock values',()=>{
    const rows=decodeMarketProductImport('name,category,price,deliveryMode,description,warrantyHours\n"Key X",Software,25000,INSTANT_STOCK,"Digital license delivered via VNHost",72')
    assert.equal(rows.length,1);assert.equal(rows[0].warrantyHours,72);assert.equal(rows[0].price,25000)
  })
  it('rejects invalid rows and unclosed quotes',()=>{
    assert.throws(()=>parseMarketDelimited('"unclosed'),/UNCLOSED_QUOTE/)
    assert.throws(()=>decodeMarketProductImport('Bad,Category,0,MANUAL,bad'),/ROW_1_INVALID/)
    assert.throws(()=>decodeMarketProductImport('x,Cat,25000,SUPPLIER_API,description'),/ROW_1_INVALID/)
  })
})
