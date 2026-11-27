import test from 'node:test'
import assert from 'node:assert/strict'
import {validateWholesaleTiers,wholesaleUnitPrice,checkPriceBounds,nextRecurringDate} from '../src/features/marketplace/v4-policy.mjs'

test('wholesale prices must decrease as quantities increase',()=>{
  assert.equal(validateWholesaleTiers([{minQuantity:10,unitPrice:9000},{minQuantity:50,unitPrice:8000}],10000),true)
  assert.equal(validateWholesaleTiers([{minQuantity:10,unitPrice:9000},{minQuantity:8,unitPrice:8000}],10000),false)
  assert.equal(validateWholesaleTiers([{minQuantity:10,unitPrice:9000},{minQuantity:20,unitPrice:9500}],10000),false)
})
test('wholesale pricing remains deterministic and never uses client totals',()=>{
  const tiers=[{minQuantity:10,unitPrice:9000},{minQuantity:50,unitPrice:8000}]
  assert.equal(wholesaleUnitPrice(10000,1,tiers),10000)
  assert.equal(wholesaleUnitPrice(10000,10,tiers),9000)
  assert.equal(wholesaleUnitPrice(10000,49,tiers),9000)
  assert.equal(wholesaleUnitPrice(10000,50,tiers),8000)
})
test('pricing automation refuses prices outside Seller bounds',()=>{
  assert.equal(checkPriceBounds(2000,1000,3000),true)
  assert.equal(checkPriceBounds(5000,1000,3000),false)
  assert.equal(checkPriceBounds(1000,1500,3000),false)
})
test('next recurring occurrence advances by explicit days without a debit',()=>{
  assert.equal(nextRecurringDate('2026-11-17T00:00:00.000Z',7).toISOString(),'2026-11-24T00:00:00.000Z')
  assert.throws(()=>nextRecurringDate('2026-11-17T00:00:00.000Z',0))
})
