import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { smmV2MaxDailyVnd, smmV2UtcDayStart, classifySmmV2LiveError } from '../src/lib/smm/api-v2-live.ts'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('P45.7 UTC daily budget defaults fail-closed for invalid configuration', () => {
  assert.equal(smmV2MaxDailyVnd(undefined), 5_000_000)
  assert.equal(smmV2MaxDailyVnd('2000000'), 2_000_000)
  assert.equal(smmV2MaxDailyVnd('1000000000000'), 1_000_000_000_000)
  for (const raw of [null, 0, 100, '0', '-1', '001', 'NaN', '1.3', '1000000000001', {}, ' Infinity ']) {
    assert.throws(() => smmV2MaxDailyVnd(raw), /hạn mức ngày/)
  }
  assert.deepEqual(classifySmmV2LiveError(new Error('Đã vượt hạn mức chi tiêu API trong ngày')),
    { status: 409, message: 'Đã vượt hạn mức chi tiêu API trong ngày' })
})

test('P45.7 daily window resets at UTC midnight rather than server timezone', () => {
  assert.equal(smmV2UtcDayStart(new Date('2026-11-24T23:59:59.999Z')).toISOString(), '2026-11-24T00:00:00.000Z')
  assert.equal(smmV2UtcDayStart(new Date('2026-11-25T00:00:00.000Z')).toISOString(), '2026-11-25T00:00:00.000Z')
  assert.throws(() => smmV2UtcDayStart(new Date('not-a-date')), /Ngày đặt đơn/)
})

test('P45.7 reseller quota persists in same MongoDB transaction as RESERVE and provider outbox', () => {
  const checkout = source('src/services/smm/live-checkout.service.ts')
  const route = source('src/app/api/v2/route.ts')
  const model = source('src/models/smm-api-spend-window.model.ts')
  const migration = source('scripts/smm-p45-create-live-indexes.ts')
  assert.match(route, /apiDailyLimitVnd: smmV2MaxDailyVnd\(process\.env\.SMM_V2_MAX_DAILY_VND\)/)
  assert.match(checkout, /await assertP45ProductionDatabase\(input\.apiDailyLimitVnd !== undefined\)/)
  const transaction = checkout.slice(checkout.indexOf('session.withTransaction(async () =>'), checkout.indexOf('}, { readConcern:'))
  for (const pattern of [/SmmApiSpendWindow\.findOneAndUpdate/, /SmmOrder\.create/, /SmmWalletOperation\.create/, /SmmLiveDispatch\.create/, /User\.findOneAndUpdate/]) {
    assert.match(transaction, pattern)
  }
  assert.match(model, /schema\.index\(\{ userId: 1, dayStart: 1 \}, \{ unique: true \}\)/)
  assert.match(migration, /SmmApiSpendWindow\.collection\.createIndex/)
  assert.match(checkout, /idx\.partialFilterExpression\?\.upstreamOrderId\?\.\$type === "string"/)
})

test('P45.7 refuses supplier service remapping between price reservation and send', () => {
  const checkout = source('src/services/smm/live-checkout.service.ts')
  assert.match(checkout, /service\.externalId !== dispatch\.externalServiceId/)
  assert.ok(checkout.indexOf('service.externalId !== dispatch.externalServiceId') < checkout.indexOf('await sendLiveProviderWrite(provider'))
})

test('P45.7 wallet integration CI cannot connect to any production database or NCC', () => {
  const ci = source('scripts/smm-p45-wallet-interop-ci.ts')
  assert.match(ci, /SMM_P45_WALLET_INTEROP_CI_ACK/)
  assert.match(ci, /127\.0\.0\.1:27017\/\$\{DB\}/)
  assert.match(ci, /estimatedDocumentCount\(\)/)
  assert.match(ci, /deductCredit\(/)
  assert.match(ci, /Promise\.allSettled/)
  // P45.8 now runs the REAL finalization branch with a synthetic,
  // already-accepted upstream ID persisted before invoking runOne().
  // No supplier HTTP adapter is imported or invoked by this fixture.
  assert.doesNotMatch(ci, /\b(sendLiveProviderWrite|callSmmProvider)\s*\(/)
  assert.ok(ci.indexOf('state: \"UPSTREAM_ACCEPTED\"') < ci.indexOf('const settlement = await runOneLiveSmmDispatch()'))
  assert.match(ci, /actualSupplierCalls: 0/)
  assert.doesNotMatch(ci, /\b(dropDatabase|deleteMany|dropCollection)\s*\(/)
  assert.match(ci, /preflight\(\)\nmain\(\)/)
})
