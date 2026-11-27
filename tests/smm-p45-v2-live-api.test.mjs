import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  parseSmmV2Request, smmV2WriteApiEnabled, smmV2KeyCanWrite,
  smmV2MaxOrderVnd, classifySmmV2LiveError,
} from '../src/lib/smm/api-v2-live.ts'

const key = 'smm_' + 'a'.repeat(64)
const service = 'b'.repeat(24)
const add = {
  key, action: 'add', service, quantity: '100',
  link: 'https://www.example.com/user#fragment', expected_total_vnd: '750',
  request_id: 'vendorOrder_00001',
}
const form = fields => new URLSearchParams(fields)
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')

test('P45.6 preserves all P42 read-only actions and scoped quote is a pure request', () => {
  assert.deepEqual(parseSmmV2Request(form({key, action:'balance'})), { key, action: 'balance' })
  assert.deepEqual(parseSmmV2Request(form({key, action:'services'})), { key, action: 'services' })
  assert.deepEqual(parseSmmV2Request(form({key, action:'status', order:'1'.repeat(24)})), {
    key, action:'status', orderIds:['1'.repeat(24)], multiple:false,
  })
  assert.deepEqual(parseSmmV2Request(form({key, action:'quote', service, quantity:'1000'})), {
    key, action:'quote', serviceId:service, quantity:1000,
  })
})

test('P45.6 add validates service, price, request id and HTTPS link before authentication', () => {
  assert.deepEqual(parseSmmV2Request(form(add)), {
    action:'add', key, serviceId:service, quantity:100,
    targetLink:'https://www.example.com/user', expectedTotalVnd:750,
    clientIdempotencyKey:'vendorOrder_00001',
  })
  assert.equal(parseSmmV2Request(form({...add, quantity:'1000000000'})).quantity, 1_000_000_000)
  for (const patch of [
    {quantity:'0'}, {quantity:'01'}, {quantity:'1.3'}, {quantity:'1000000001'},
    {quantity:'-1'}, {service:'not-objectid'}, {service:'c'.repeat(25)},
    {expected_total_vnd:'0'}, {expected_total_vnd:'1.1'},
    {expected_total_vnd:'1000000000001'}, {request_id:'tiny'},
    {request_id:'a'.repeat(101)}, {link:'http://example.com/user'},
    {link:'https://127.0.0.1/path'}, {link:'https://user:pass@example.com/user'},
    {link:'https://localhost/path'},
  ]) assert.throws(() => parseSmmV2Request(form({...add, ...patch})), /API không hợp lệ/)
})

test('P45.6 blocks extra, duplicate and missing fields before DB writes', () => {
  for (const name of ['key','action','service','quantity','link','expected_total_vnd','request_id']) {
    const duplicated = form(add); duplicated.append(name, duplicated.get(name))
    assert.throws(() => parseSmmV2Request(duplicated), /Yêu cầu API/)
    const missing = form(add); missing.delete(name)
    assert.throws(() => parseSmmV2Request(missing))
  }
  for (const name of ['userId','admin','debug','__proto__','coupon']) {
    const extra = form(add); extra.append(name,'yes')
    assert.throws(() => parseSmmV2Request(extra), /Yêu cầu API/)
  }
  for (const patch of [{service:'x'}, {quantity:'-1'}, {key:'wrong'}]) {
    assert.throws(() => parseSmmV2Request(form({...add, action:'quote', ...patch})))
  }
  assert.throws(() => parseSmmV2Request(form({...add, action:'cancel'})), /Action không được hỗ trợ/)
  assert.throws(() => parseSmmV2Request(form({...add, action:'refill'})), /Action không được hỗ trợ/)
})

test('P45.6 requires the independent production API write switch exactly true', () => {
  const full = {mode:'live',flag:'true',checkout:'true',send:'true',nodeEnv:'production'}
  assert.equal(smmV2WriteApiEnabled(full),true)
  for (const patch of [{mode:'mock'}, {mode:'disabled'}, {flag:'false'}, {flag:true},
    {checkout:'false'}, {send:'false'}, {nodeEnv:'development'}]) {
    assert.equal(smmV2WriteApiEnabled({...full,...patch}),false)
  }
})

test('P45.6 old API keys without scopes stay read-only even when write API is enabled', () => {
  for (const scopes of [undefined, null, [], ['read'], '*', ['*'], ['read','*']]) {
    assert.equal(smmV2KeyCanWrite(scopes),false)
  }
  assert.equal(smmV2KeyCanWrite(['read','orders.write']), true)
  assert.equal(smmV2KeyCanWrite(['orders.write']), true)
  assert.equal(smmV2KeyCanWrite(['orders.write','admin']), false)
  const model = read('src/models/smm-api-key.model.ts')
  const auth = read('src/services/smm/api-key.service.ts')
  const route = read('src/app/api/v2/route.ts')
  assert.match(model, /default: \["read"\]/)
  assert.match(auth, /scope === "orders.write"/)
  assert.match(auth, /key\.scopes\?\.length \? key\.scopes : \["read"\]/)
  assert.match(route, /smmV2KeyCanWrite\(scopes\)/)
})

test('P45.6 maximum VND per reseller request is independently bounded and fail-closed', () => {
  assert.equal(smmV2MaxOrderVnd(undefined),1_000_000)
  assert.equal(smmV2MaxOrderVnd('2000000'),2_000_000)
  for (const raw of ['0','-1','1.5','NaN','1000000000001',12345]) {
    assert.throws(() => smmV2MaxOrderVnd(raw))
  }
})

test('P45.6 maps documented errors to HTTP without leaking supplier/DB internals', () => {
  assert.deepEqual(classifySmmV2LiveError(new Error('Khóa API không có quyền đặt đơn')),
    {status:403,message:'Khóa API không có quyền đặt đơn'})
  assert.deepEqual(classifySmmV2LiveError(new Error('Số tiền đặt qua API vượt hạn mức')),
    {status:409,message:'Số tiền đặt qua API vượt hạn mức'})
  assert.deepEqual(classifySmmV2LiveError(new Error('Giá vừa thay đổi; vui lòng lấy báo giá mới')),
    {status:409,message:'Giá vừa thay đổi; vui lòng lấy báo giá mới'})
  assert.equal(classifySmmV2LiveError(new Error('Mongo URI: mongodb://secret')) ,null)
})

test('P45.6 route writes only through existing transactional outbox, never supplier HTTP directly', () => {
  const route = read('src/app/api/v2/route.ts')
  const service = read('src/services/smm/live-checkout.service.ts')
  const keyService = read('src/services/smm/api-key.service.ts')
  assert.ok(route.indexOf('parseSmmV2Request(form)') < route.indexOf('await authenticateSmmApiKey('))
  assert.ok(route.indexOf('smmV2KeyCanWrite(scopes)') < route.indexOf('reserveLiveSmmOrder({'))
  assert.match(route, /queued: order.status === "RESERVED"/)
  assert.match(route, /qaSandbox: false/)
  assert.match(route, /idempotent: order.idempotent/)
  assert.match(service, /session\.withTransaction/)
  assert.match(service, /SmmLiveDispatch\.create/)
  assert.match(service, /clientIdempotencyKey/)
  assert.match(service, /matchingRequest\(existing\)/)
  assert.match(service, /matchingRequest\(previous\)/)
  assert.match(service, /matchingRequest\(row\)/)
  assert.match(service, /row\.reservedVnd === input\.expectedTotalVnd/)
  assert.doesNotMatch(route, /\b(callSmmProvider|sendLiveProviderWrite|SmmWalletOperation|SmmOrder\.create)\b/)
  assert.match(keyService, /scope === "orders.write"/)
  assert.doesNotMatch(keyService, /from ["']@\/models\/api-key\.model["']/)
})

test('P45.6 key issue for money writes requires validated proxy header and an explicit trusted IP list', () => {
  const apiKey = read('src/services/smm/api-key.service.ts')
  const userRouter = read('src/trpc/routers/smm.router.ts')
  const ui = read('src/app/smm/api/page.tsx')
  assert.match(apiKey, /ipWhitelist\.length === 0/)
  assert.match(apiKey, /SMM_TRUSTED_CLIENT_IP_HEADER/)
  assert.match(apiKey, /isIP\(ip\) === 0/)
  assert.match(apiKey, /new Set\(ipWhitelist\)\.size !== ipWhitelist\.length/)
  assert.match(apiKey, /rateLimitPerMin: scope === "orders.write" \? 20 : 60/)
  assert.match(userRouter, /ipWhitelist: z\.array/)
  assert.match(ui, /allowedIps/)
  assert.match(ui, /orders\.write/)
  assert.match(read('src/models/smm-api-key.model.ts'), /scopes: \{ type: \[String\]/)
})
