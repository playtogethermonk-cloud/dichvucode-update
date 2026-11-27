import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  smmQaHasFullUniqueIndex,
  smmQaUnknownReviewMissingIndex,
} from '../src/lib/smm/unknown-review-index-fence.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const idx = (...keys) => ({ key: Object.fromEntries(keys.map(k => [k,1])), unique: true })
const complete = {
  reviews: [idx('orderId')],
  attempts: [idx('orderId'), idx('attemptToken')],
  walletOperations: [idx('businessKey')],
}
const service = read('src/services/smm/unknown-review-qa.service.ts')
const smoke = read('scripts/smm-p36-unknown-review-race-rollback-smoke.ts')

test('P36: full unique index fence accepts actual review, intent and journal indexes', () => {
  assert.equal(smmQaUnknownReviewMissingIndex(complete), null)
  assert.equal(smmQaHasFullUniqueIndex([idx('userId','clientIdempotencyKey')],
    ['userId','clientIdempotencyKey']), true)
})
test('P36: no index or a non-unique index cannot authorize a two-admin settlement', () => {
  for (const section of ['reviews','attempts','walletOperations']) {
    assert.notEqual(smmQaUnknownReviewMissingIndex({...complete, [section]: []}), null)
  }
  assert.equal(smmQaHasFullUniqueIndex([{key:{orderId:1}}], ['orderId']), false)
})
test('P36: partial and sparse unique indexes do not protect ALL order journals', () => {
  for (const bad of [
    {...idx('orderId'), sparse:true},
    {...idx('orderId'), partialFilterExpression:{ state:'PENDING' }},
  ]) assert.equal(smmQaHasFullUniqueIndex([bad], ['orderId']), false)
})
test('P36: wrong direction, extra fields or reversed compound keys fail closed', () => {
  for (const key of [{orderId:-1},{orderId:1, state:1},{state:1,orderId:1}]) {
    assert.equal(smmQaHasFullUniqueIndex([{key,unique:true}], ['orderId']), false)
  }
  assert.equal(smmQaHasFullUniqueIndex([idx('clientIdempotencyKey','userId')],
    ['userId','clientIdempotencyKey']), false)
})
test('P36: each missing required actual index is identified independently', () => {
  assert.equal(smmQaUnknownReviewMissingIndex({...complete, reviews:[]}), 'reviews.orderId')
  assert.equal(smmQaUnknownReviewMissingIndex({...complete, attempts:[idx('orderId')]}), 'attempts.attemptToken')
  assert.equal(smmQaUnknownReviewMissingIndex({...complete, walletOperations:[]}), 'walletOperations.businessKey')
})
test('P36: approval preflight reads actual database indexes without creating any', () => {
  assert.match(service, /smmQaUnknownReviewMissingIndex\(\{ reviews, attempts, walletOperations \}\)/)
  assert.match(service, /db\.collection\("smm_dispatch_reviews"\)\.listIndexes\(\)/)
  assert.match(service, /db\.collection\("smm_dispatch_attempts"\)\.listIndexes\(\)/)
  assert.match(service, /db\.collection\("smm_wallet_operations"\)\.listIndexes\(\)/)
  assert.doesNotMatch(service, /createIndex\(|syncIndexes\(|ensureIndexes\(/)
})
test('P36: forced settlement rollback is guarded by separate development-only ACK', () => {
  assert.match(service, /input\.qaAbortAfterSettlementWrites &&[\s\S]*NODE_ENV !== "development"/)
  assert.match(service, /SMM_P36_SETTLEMENT_ROLLBACK_ACK !== "STAGING_P36_SETTLEMENT_ROLLBACK_IS_OK"/)
  assert.match(service, /P36_FORCED_ROLLBACK_AFTER_SETTLEMENT_WRITES/)
  assert.ok(service.indexOf('await review.save({ session })') <
    service.indexOf('throw new Error("P36_FORCED_ROLLBACK_AFTER_SETTLEMENT_WRITES")'))
  assert.match(service, /session\.withTransaction\(/)
})
test('P36: smoke tests two distinct approvers on both decisions', () => {
  assert.match(smoke, /qaApproveUnknownSmmResolution\(\{ \.\.\.proposal, adminId: approverB \}\)/)
  assert.match(smoke, /qaApproveUnknownSmmResolution\(\{ \.\.\.proposal, adminId: approverC \}\)/)
  assert.match(smoke, /Promise\.allSettled\(/)
  assert.match(smoke, /competingApproversExactlyOneWinner: true/)
  assert.match(smoke, /"ACCEPTED"\)/)
  assert.match(smoke, /"REJECTED"\)/)
})
test('P36: smoke proves fault rollback of wallet, journal, order, intent and review', () => {
  assert.match(smoke, /qaAbortAfterSettlementWrites: true/)
  assert.match(smoke, /same\(aborted\.wallet, prior\.wallet/)
  assert.match(smoke, /same\(aborted\.ops\.map/)
  assert.match(smoke, /aborted\.attempt\.phase === "UNKNOWN"/)
  assert.match(smoke, /aborted\.review\.state === "PENDING"/)
  assert.match(smoke, /LogBalance\.countDocuments/)
  assert.match(smoke, /auditSmmQaLedger\(/)
})
test('P36: no script connects before explicit staging flags and five fixture IDs', () => {
  assert.ok(smoke.indexOf('SMM_P36_RACE_ACK') < smoke.indexOf('await assertDispatchQaGate()'))
  assert.match(smoke, /process\.argv\[2\] !== "--execute"/)
  assert.match(smoke, /SMM_CHECKOUT_ENABLED === "false"/)
  assert.match(smoke, /new Set\(\[proposerId, approverB, approverC\]/)
  assert.match(smoke, /size === 3/)
  assert.match(smoke, /supplierCalls: 0/)
})
test('P36: no public route, NCC client or default checkout change', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.scripts['smm:smoke:review-race:staging'],
    'tsx scripts/smm-p36-unknown-review-race-rollback-smoke.ts')
  assert.match(read('.env.example'), /SMM_CHECKOUT_ENABLED=false/)
  assert.match(read('.env.example'), /SMM_UNKNOWN_REVIEW_QA_ENABLED=false/)
  for (const p of ['src/trpc/routers/smm.router.ts','src/trpc/routers/admin-smm.router.ts',
    'src/app/api/v2/route.ts']) {
    assert.doesNotMatch(read(p), /qaAbortAfterSettlementWrites|P36_FORCED_ROLLBACK/)
  }
  assert.doesNotMatch(smoke, /callSmmProvider|fetch\(|axios\.|https\.request/)
})
