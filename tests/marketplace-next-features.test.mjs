import {describe,it} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { normalizeVoucherCode, isVoucherEligible, discountVoucherUnit } from '../src/features/marketplace/voucher-policy.mjs'
import { searchMatchesProduct } from '../src/features/marketplace/search-alert-policy.mjs'
import { readXlsxProductImport } from '../src/lib/marketplace-xlsx.mjs'

function singleSheetXlsx(rows) {
  // Minimal STORE-compressed ZIP XLSX (no extra NPM packages), sufficient for parser tests.
  const xml = '<?xml version="1.0"?><worksheet><sheetData>'+rows.map((r,i)=>
    `<row r="${i+1}">`+r.map((v,j)=>`<c r="${String.fromCharCode(65+j)}${i+1}" t="inlineStr"><is><t>${v.replaceAll('&','&amp;').replaceAll('<','&lt;')}</t></is></c>`).join('')+'</row>'
  ).join('')+'</sheetData></worksheet>'
  const name=Buffer.from('xl/worksheets/sheet1.xml'), contents=Buffer.from(xml)
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(contents.length,18);local.writeUInt32LE(contents.length,22);local.writeUInt16LE(name.length,26)
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt32LE(contents.length,20);central.writeUInt32LE(contents.length,24);central.writeUInt16LE(name.length,28)
  const localPart=Buffer.concat([local,name,contents]),centralPart=Buffer.concat([central,name]),end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(centralPart.length,12);end.writeUInt32LE(localPart.length,16)
  return Buffer.concat([localPart,centralPart,end])
}


/** Compare meaningful source code fragments independent of formatting, keeping runtime guards mandatory. */
const hasCode = (source, fragment) => assert.ok(source.replace(/\s+/g, '').includes(fragment.replace(/\s+/g, '')), `Missing code fragment: ${fragment}`)

describe('Marketplace seller voucher rules',()=>{
 it('normalizes code but rejects delimiters, Unicode spoofing and too-short codes',()=>{
  assert.equal(normalizeVoucherCode('  seller-30 '),'SELLER-30')
  assert.throws(()=>normalizeVoucherCode('B@D!'),/INVALID_VOUCHER_CODE/)
  assert.throws(()=>normalizeVoucherCode('giảmgiá'),/INVALID_VOUCHER_CODE/)
 })
 it('validates time, budget, inventory and rate bounds',()=>{
  const v={active:true,percent:20,minSubtotal:50000,usedCount:1,maxUses:2,startsAt:new Date('2026-10-01'),endsAt:new Date('2026-12-31')}
  assert.equal(isVoucherEligible(v,Date.parse('2026-11-17'),100000),true)
  assert.equal(isVoucherEligible(v,Date.parse('2026-11-17'),49999),false)
  assert.equal(isVoucherEligible({...v,usedCount:2},Date.parse('2026-11-17'),100000),false)
  assert.equal(isVoucherEligible(v,Date.parse('2027-01-01'),100000),false)
 })
 it('discount always yields integer and never gives away free stock',()=>{
  assert.equal(discountVoucherUnit(100000,15),85000)
  assert.equal(discountVoucherUnit(1000,80),1000)
  assert.throws(()=>discountVoucherUnit(100000,110),/INVALID_DISCOUNT/)
 })
})
describe('Saved search matching',()=>{
 it('matches case-insensitively within scope and exact category',()=>{
  const product={name:'License Key chính hãng',description:'Tài nguyên MMO',category:'Software',scope:'SELLER'}
  assert.equal(searchMatchesProduct({phrase:'KEY',category:'Software',scope:'SELLER'},product),true)
  assert.equal(searchMatchesProduct({phrase:'KEY',category:'Game',scope:'SELLER'},product),false)
  assert.equal(searchMatchesProduct({phrase:'KEY',category:'Software',scope:'OFFICIAL'},product),false)
 })
 it('does not evaluate regex injected through a user query',()=>{
  assert.equal(searchMatchesProduct({phrase:'(.*)',scope:'SELLER'}, {name:'License',scope:'SELLER'}),false)
 })
})
describe('Seller XLSX import',()=>{
 it('decodes a real ZIP-backed XLSX without adding browser dependencies',()=>{
  const rows=readXlsxProductImport(singleSheetXlsx([
   ['name','category','price','deliveryMode','description','warrantyHours'],
   ['License Key','Software','25000','INSTANT_STOCK','Legitimate software license key in digital inventory','72'],
  ]))
  assert.equal(rows.length,1)
  assert.equal(rows[0].price,25000)
  assert.equal(rows[0].deliveryMode,'INSTANT_STOCK')
 })
 it('rejects invalid input and prohibited Seller supplier API mode',()=>{
  assert.throws(()=>readXlsxProductImport(Buffer.from('not a zip')),/XLSX_SIZE_INVALID|INVALID_XLSX_ZIP/)
  assert.throws(()=>readXlsxProductImport(singleSheetXlsx([['name','category','price','deliveryMode','description'],['Test','Game','25000','SUPPLIER_API','Prohibited supplier purchase mode for seller']])),/ROW_1_INVALID/)
 })
})
describe('Backend checkout integration regression guards',()=>{
 const checkout=fs.readFileSync(path.resolve('src/features/marketplace/cart.ts'),'utf8')
 const routes=fs.readFileSync(path.resolve('src/trpc/routers/marketplace-extensions.router.ts'),'utf8')
 it('quotes and vouchers are bound to checkout fingerprints and finance transaction',()=>{
  assert.match(checkout,/cartFingerprint\(rows\).*voucherCode/)
  assert.match(checkout,/MarketVoucherRedemption\.create/)
  assert.match(checkout,/MarketQuote\.updateOne/)
  assert.match(checkout,/withMarketTransaction/)
  assert.match(checkout,/if \(quoteId &&/)
 })
 it('buyer is checked before accepting a quote; seller cannot use API',()=>{
  hasCode(routes,'buyerId: ctx.user._id, status: "OPEN"')
  assert.match(routes,/requireStoreRole\(myId\(ctx\)\)/)
  assert.match(routes,/store\.status !== "ACTIVE"/)
  assert.match(routes,/deliveryMode: \{ \$in: \["MANUAL", "INSTANT_STOCK"\] \}/)
 })
 it('realtime events include only order identifiers',()=>{
  assert.match(routes,/emitToUser\(member, "market:order-message", \{ orderId: oid\(order\._id\) \}\)/)
 })
})
describe('Quote lifecycle safeguards',()=>{
 const checkout=fs.readFileSync(path.resolve('src/features/marketplace/cart.ts'),'utf8')
 const route=fs.readFileSync(path.resolve('src/trpc/routers/marketplace-extensions.router.ts'),'utf8')
 it('a quote checkout is single-item, cannot combine voucher, and must belong to buyer',()=>{
  hasCode(checkout,'rows.length !== 1')
  assert.match(checkout,/voucherInput\.trim\(\)/)
  hasCode(checkout,'buyerId, status: "ACCEPTED", acceptedQuoteId')
  hasCode(checkout,'cartGroupId: { $exists: false }')
 })
 it('seller binds a quote to an owned active manually fulfillable product',()=>{
  assert.match(route,/_id: input\.productId, storeId: store\._id/)
  assert.match(route,/requireStoreRole\(myId\(ctx\)\)/)
  assert.match(route,/deliveryMode: \{ \$in: \["MANUAL", "INSTANT_STOCK"\] \}/)
  assert.match(route,/input\.amount > req\.budget/)
 })
 it('only the buying account can accept or reopen a quote in a transaction',()=>{
  assert.match(route,/acceptQuote: protectedProcedure/)
  assert.match(route,/reopenBuyerRequest: protectedProcedure/)
  hasCode(route,'buyerId: ctx.user._id, status: "ACCEPTED"')
  assert.match(route,/withMarketTransaction/)
 })
})
