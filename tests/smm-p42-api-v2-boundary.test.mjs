import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  isSmmV2FormContentType, parseSmmV2ReadOnlyForm,
  classifySmmV2ReadOnlyError, parseSmmOrderIds,
} from '../src/lib/smm/api-contract.ts'

const key = `smm_${'a'.repeat(64)}`
const order = '0123456789abcdef01234567'
const otherOrder = '0123456789abcdef01234568'
const form = (action, extra = {}) => new URLSearchParams({ key, action, ...extra })
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')

test('P42 form content type is exact, with optional UTF-8 charset only', () => {
  for (const input of ['application/x-www-form-urlencoded',
    'APPLICATION/X-WWW-FORM-URLENCODED', 'application/x-www-form-urlencoded; charset=UTF-8']) {
    assert.equal(isSmmV2FormContentType(input), true, input)
  }
  for (const input of [null, '', 'text/plain', 'multipart/form-data',
    'application/x-www-form-urlencoded-evil',
    'application/x-www-form-urlencoded; charset=iso-8859-1',
    'application/x-www-form-urlencoded; charset=utf-8; foo=bar']) {
    assert.equal(isSmmV2FormContentType(input), false, String(input))
  }
})

test('P42 accepts exactly two parameters for services/balance and never accepts writes', () => {
  assert.deepEqual(parseSmmV2ReadOnlyForm(form('services')), { action: 'services', key })
  assert.deepEqual(parseSmmV2ReadOnlyForm(form('balance')), { action: 'balance', key })
  for (const action of ['add', 'cancel', 'refill', 'refill_status', 'STATUS']) {
    assert.throws(() => parseSmmV2ReadOnlyForm(form(action)), /Action không được hỗ trợ/)
  }
})

test('P42 requires a single order for order= and accepts bulk orders= only when explicit', () => {
  assert.deepEqual(parseSmmV2ReadOnlyForm(form('status', { order })), {
    action: 'status', key, orderIds: [order], multiple: false,
  })
  assert.deepEqual(parseSmmV2ReadOnlyForm(form('status', { orders: `${order},${otherOrder}` })), {
    action: 'status', key, orderIds: [order, otherOrder], multiple: true,
  })
  assert.deepEqual(parseSmmV2ReadOnlyForm(form('status', { orders: order })), {
    action: 'status', key, orderIds: [order], multiple: true,
  })
  assert.throws(() => parseSmmOrderIds(`${order},${otherOrder}`, null), /Mã đơn/)
  assert.throws(() => parseSmmV2ReadOnlyForm(form('status', { order: `${order},${otherOrder}` })))
})

test('P42 invalid and missing keys fail before authentication or DB access', () => {
  for (const invalid of ['', 'smm_', `smm_${'g'.repeat(64)}`,
    `smm_${'A'.repeat(64)}`, 'smm_' + 'a'.repeat(63)]) {
    assert.throws(() => parseSmmV2ReadOnlyForm(form('services', { key: invalid })), /API key không hợp lệ/)
  }
  const missing = form('services'); missing.delete('key')
  assert.throws(() => parseSmmV2ReadOnlyForm(missing), /Yêu cầu API/)
})

test('P42 rejects duplicate key/action/status fields even if identical', () => {
  for (const name of ['key', 'action']) {
    const f = form('services'); f.append(name, f.get(name))
    assert.throws(() => parseSmmV2ReadOnlyForm(f), /Yêu cầu API/)
  }
  for (const name of ['order', 'orders']) {
    const f = form('status', { [name]: order }); f.append(name, order)
    assert.throws(() => parseSmmV2ReadOnlyForm(f), /Yêu cầu API/)
  }
})

test('P42 blocks all unknown fields on every read action (no silent extras)', () => {
  for (const action of ['services', 'balance', 'status']) {
    const extra = action === 'status' ? { order } : {}
    for (const name of ['foo', 'debug', 'userId', 'admin', '__proto__']) {
      const f = form(action, extra); f.append(name, '1')
      assert.throws(() => parseSmmV2ReadOnlyForm(f), /Yêu cầu API/, `${action}:${name}`)
    }
  }
  for (const action of ['services', 'balance']) {
    assert.throws(() => parseSmmV2ReadOnlyForm(form(action, { order })))
    assert.throws(() => parseSmmV2ReadOnlyForm(form(action, { orders: order })))
  }
})

test('P42 rejects missing, empty, conflicting and duplicated status IDs', () => {
  for (const f of [form('status'), form('status', { order: '' }),
    form('status', { orders: '' }), form('status', { order, orders: otherOrder }),
    form('status', { orders: `${order},${order}` }),
    form('status', { orders: `${order},${order.toUpperCase()}` }),
    form('status', { orders: [ ...Array(51)].map((_, i) => `${i}`.padStart(24, '0')).join(',') })]) {
    assert.throws(() => parseSmmV2ReadOnlyForm(f))
  }
})

test('P42 normalizes failures to documented HTTP statuses, without leaking internals', () => {
  const cases = [
    ['API key không hợp lệ', 401], ['IP không được phép', 401],
    ['Tài khoản không hợp lệ', 401], ['Vượt giới hạn API', 429],
    ['Action không được hỗ trợ hoặc chưa được mở', 403],
    ['API SMM chưa được kích hoạt', 403],
    ['Yêu cầu API không hợp lệ', 400], ['Chỉ nhận biểu mẫu POST hợp lệ', 400],
    ['Dữ liệu yêu cầu không phải UTF-8 hợp lệ', 400],
    ['Cần đúng một tham số order hoặc orders', 400],
    ['Mã đơn phải là ObjectId hợp lệ, duy nhất, tối đa 50 đơn', 400],
  ]
  for (const [message, status] of cases) {
    assert.deepEqual(classifySmmV2ReadOnlyError(new Error(message)), { status, message })
  }
  for (const error of [new Error('Internal Mongo URI mongodb://secret'),
    new Error('API key không hợp lệ: secret-suffix'), null,
    new Error('Hệ thống API tạm thời gián đoạn')]) {
    assert.deepEqual(classifySmmV2ReadOnlyError(error), {
      status: 503, message: 'Không thể xử lý yêu cầu',
    })
  }
})

test('P42 validation-before-lookup and no direct supplier writes remain intact after scoped P45.6 add', () => {
  const route = read('src/app/api/v2/route.ts')
  const parser = route.indexOf('const command = parseSmmV2Request(form)')
  const auth = route.indexOf('await authenticateSmmApiKey(')
  assert.ok(parser > 0 && auth > parser)
  assert.match(route, /classifySmmV2ReadOnlyError\(error\)/)
  assert.match(route, /smmV2KeyCanWrite\(scopes\)/)
  assert.match(route, /reserveLiveSmmOrder\(/)
  assert.match(route, /TextDecoder\("utf-8", \{ fatal: true \}\)/)
  assert.match(route, /SmmOrder\.find\(\{ userId, _id:/)
  assert.match(route, /"Cache-Control": "no-store"/)
  assert.doesNotMatch(route, /(SmmOrder\.create|SmmOrder\.update|SmmWalletOperation|callSmmProvider|deductBalance|refundBalance)/)
})

test('P42 rate-limit unique-key collision maps to 429 but unexpected DB errors map to 503', () => {
  const source = read('src/services/smm/api-key.service.ts')
  assert.match(source, /error\.code === 11000/)
  assert.match(source, /Hệ thống API tạm thời gián đoạn/)
  assert.doesNotMatch(source, /Vượt giới hạn API hoặc hệ thống giới hạn đang bận/)
})
