import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { auditSmmQaLedger } from '../src/lib/smm/staging-ledger-audit.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const oid = '111111111111111111111111'
const uid = '222222222222222222222222'
const pid = '333333333333333333333333'
const admin1 = '444444444444444444444444'
const admin2 = '555555555555555555555555'
const identity = { orderId: oid, userId: uid, providerId: pid }
const order = { qaSandbox: true, status: 'PROCESSING', reservedVnd: 500, chargedVnd: 500, refundedVnd: 0 }
const row = (kind, amountVnd = 500) => ({ kind, amountVnd, status: 'APPLIED', orderId: oid,
  userId: uid, businessKey: `smm:${oid}:${kind === 'REFUND' ? 'REFUND:terminal' : kind}` })
const attempt = { orderId: oid, userId: uid, providerId: pid, phase: 'ACCEPTED',
  attemptToken: 'immutable-attempt', workerState: 'DONE', supplierRequestSent: false }
const approval = { orderId: oid, state: 'APPROVED', decision: 'ACCEPTED',
  attemptToken: attempt.attemptToken, proposedBy: admin1, approvedBy: admin2 }
const snapshot = (ops = [row('RESERVE'),row('CAPTURE')], send = attempt, review = approval) =>
  auditSmmQaLedger(order, ops, { amount: 500, status: 'consumed' }, send, review, identity)

test('P31 valid immutable QA journal + two separate administrators passes strict audit', () => {
  assert.deepEqual(snapshot(), [])
})
test('P31 rejects a reserve journal row borrowed from another order', () => {
  const errors = snapshot([{...row('RESERVE'),orderId:admin1},row('CAPTURE')])
  assert.ok(errors.includes('JOURNAL_ORDER_OWNER_MISMATCH'))
})
test('P31 rejects a CAPTURE row from a different wallet owner', () => {
  assert.ok(snapshot([row('RESERVE'), {...row('CAPTURE'),userId:admin1}])
    .includes('JOURNAL_USER_OWNER_MISMATCH'))
})
test('P31 detects corrupt or absent immutable business keys, including a fake refund', () => {
  assert.ok(snapshot([row('RESERVE'), {...row('CAPTURE'),businessKey:`smm:${oid}:REFUND:terminal`}])
    .includes('JOURNAL_BUSINESS_KEY_MISMATCH'))
  assert.ok(snapshot([row('RESERVE'), {...row('CAPTURE'),businessKey:undefined}])
    .includes('JOURNAL_BUSINESS_KEY_MISMATCH'))
  const canceled = { ...order, status: 'CANCELED', refundedVnd: 500 }
  const ops = [row('RESERVE'),row('CAPTURE'),{...row('REFUND'),businessKey:`smm:${oid}:REFUND:other`}]
  assert.ok(auditSmmQaLedger(canceled,ops,{amount:500,status:'consumed'},attempt,approval,identity)
    .includes('JOURNAL_BUSINESS_KEY_MISMATCH'))
})
test('P31 rejects mismatched supplier intent ownership and missing identity', () => {
  assert.ok(snapshot(undefined,{...attempt,providerId:admin1}).includes('DISPATCH_OWNER_MISMATCH'))
  assert.ok(snapshot(undefined,{...attempt,orderId:admin1}).includes('DISPATCH_OWNER_MISMATCH'))
  assert.ok(snapshot(undefined,{...attempt,userId:admin1}).includes('DISPATCH_OWNER_MISMATCH'))
  assert.ok(snapshot(undefined,attempt,approval).length===0)
  const missing = snapshot(undefined,attempt,{...approval,orderId:undefined})
  assert.ok(missing.includes('REVIEW_ORDER_MISMATCH'))
})
test('P31 rejects a review tied to a different worker attempt, or self-approval', () => {
  assert.ok(snapshot(undefined,attempt,{...approval,attemptToken:'other'})
    .includes('REVIEW_ATTEMPT_TOKEN_MISMATCH'))
  assert.ok(snapshot(undefined,attempt,{...approval,approvedBy:admin1})
    .includes('REVIEW_TWO_ADMIN_MISMATCH'))
  assert.ok(snapshot(undefined,attempt,{...approval,approvedBy:null})
    .includes('REVIEW_TWO_ADMIN_MISMATCH'))
  assert.ok(snapshot(undefined,attempt,{...approval,proposedBy:undefined})
    .includes('REVIEW_PROPOSER_MISSING'))
})
test('P31 pending review must have proposer but not approver', () => {
  const waiting = {...order,status:'UNKNOWN_UPSTREAM',chargedVnd:0}
  const held = {amount:500,status:'reserved'}
  const unknown = {...attempt,phase:'UNKNOWN',workerState:'REVIEW_REQUIRED'}
  const pending = {...approval,state:'PENDING',approvedBy:null}
  assert.deepEqual(auditSmmQaLedger(waiting,[row('RESERVE')],held,unknown,pending,identity),[])
  assert.ok(auditSmmQaLedger(waiting,[row('RESERVE')],held,unknown,
    {...pending,approvedBy:admin2},identity).includes('REVIEW_PENDING_HAS_APPROVER'))
})
test('P31 read-only staging preflight explicitly selects evidence, fences missing indexes, and disables auto-indexing', () => {
  const source = read('scripts/smm-p23-staging-ledger-preflight.ts')
  assert.match(source,/mongoose\.set\("autoIndex", false\)/)
  assert.match(source,/mongoose\.set\("autoCreate", false\)/)
  assert.match(source,/listIndexes\(\)/)
  assert.match(source,/"businessKey"/)
  assert.match(source,/select\("kind amountVnd status orderId userId businessKey"\)/)
  assert.match(source,/workerClaimToken workerClaimedAt attemptToken orderId userId providerId/)
  assert.match(source,/proposedBy approvedBy attemptToken orderId/)
  assert.match(source,/auditSmmQaLedger\(order, journal, reservation, dispatch, approval, identity\)/)
  assert.match(source,/JOURNAL_TOO_MANY_ROWS/)
  assert.doesNotMatch(source, /\.updateMany\(|\.updateOne\(|\.bulkWrite\(|\.createIndex\(|\.insertMany\(|callSmmProvider/)
})
test('P31 old quick finance auditor also checks immutable row evidence and refuses production', () => {
  const source = read('scripts/smm-finance-staging-audit.ts')
  assert.match(source,/smmFinanceQaAllowed/)
  assert.match(source,/mongoose\.set\("autoIndex", false\)/)
  assert.match(source,/select\("kind amountVnd status orderId userId businessKey"\)/)
  assert.match(source,/JOURNAL_TOO_MANY_ROWS/)
  assert.match(source,/nodeEnv: process\.env\.NODE_ENV/)
  assert.doesNotMatch(source, /\.updateMany\(|\.updateOne\(|\.bulkWrite\(|\.createIndex\(/)
})
