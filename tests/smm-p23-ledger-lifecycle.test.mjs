import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { auditSmmQaLedger } from '../src/lib/smm/staging-ledger-audit.ts'

const root = new URL('../', import.meta.url)
const order = { status: 'RESERVED', reservedVnd: 1200, chargedVnd: 0, refundedVnd: 0, qaSandbox: true }
const hold = { amount: 1200, status: 'reserved' }
const consumed = { amount: 1200, status: 'consumed' }
const released = { amount: 1200, status: 'released' }
const reserve = { kind: 'RESERVE', amountVnd: 1200, status: 'APPLIED' }
const capture = { kind: 'CAPTURE', amountVnd: 1200, status: 'APPLIED' }
const release = { kind: 'RELEASE', amountVnd: 1200, status: 'APPLIED' }
const attempt = phase => ({ phase, supplierRequestSent: false })

const check = (status, ops, res, phase = null, review = null, chargedVnd = 0, refundedVnd = 0) =>
  auditSmmQaLedger({ ...order, status, chargedVnd, refundedVnd }, ops, res, phase && attempt(phase), review)

test('P23: preparing a QA submission keeps the hold; PREPARED matches SUBMITTING', () => {
  assert.deepEqual(check('SUBMITTING', [reserve], hold, 'PREPARED'), [])
  assert.ok(check('SUBMITTING', [reserve], hold).includes('DISPATCH_PHASE_MISMATCH'))
  assert.ok(check('SUBMITTING', [reserve], null, 'PREPARED').includes('MISSING_ACTIVE_RESERVATION'))
  assert.ok(check('SUBMITTING', [reserve, capture], hold, 'PREPARED').includes('JOURNAL_CAPTURE'))
})

test('P23: UNKNOWN remains held, review pending; cannot treat it as accepted', () => {
  const pending = { state: 'PENDING', decision: 'ACCEPTED' }
  assert.deepEqual(check('UNKNOWN_UPSTREAM', [reserve], hold, 'UNKNOWN', pending), [])
  assert.ok(check('UNKNOWN_UPSTREAM', [reserve], consumed, 'UNKNOWN').includes('RESERVED_MISMATCH'))
  assert.ok(check('UNKNOWN_UPSTREAM', [reserve], hold, 'ACCEPTED').includes('DISPATCH_PHASE_MISMATCH'))
  assert.ok(check('UNKNOWN_UPSTREAM', [reserve, capture], hold, 'UNKNOWN').includes('JOURNAL_CAPTURE'))
})

test('P23: rejected provider response releases hold, never captures funds', () => {
  assert.deepEqual(check('REJECTED', [reserve, release], released, 'REJECTED'), [])
  assert.ok(check('REJECTED', [reserve], released, 'REJECTED').includes('JOURNAL_RELEASE'))
  assert.ok(check('REJECTED', [reserve, release], hold, 'REJECTED').includes('REJECTED_MISMATCH'))
})

test('P23: a two-person approval matches acceptance/rejection ledger exactly', () => {
  assert.deepEqual(check('PROCESSING', [reserve,capture], consumed, 'ACCEPTED',
    { state: 'APPROVED', decision: 'ACCEPTED' }, 1200), [])
  assert.deepEqual(check('REJECTED', [reserve, release], released, 'REJECTED',
    { state: 'APPROVED', decision: 'REJECTED' }), [])
  assert.ok(check('PROCESSING', [reserve,capture], consumed, 'ACCEPTED',
    { state: 'PENDING', decision: 'ACCEPTED' }, 1200).includes('REVIEW_PENDING_MISMATCH'))
  assert.ok(check('PROCESSING', [reserve,capture], consumed, 'ACCEPTED',
    { state: 'APPROVED', decision: 'REJECTED' }, 1200).includes('REVIEW_APPROVED_MISMATCH'))
})

test('P23: QA must never imply supplier submission; duplicate journal prohibited', () => {
  const errors = auditSmmQaLedger({ ...order, status: 'SUBMITTING' }, [reserve,reserve], hold,
    { phase: 'PREPARED', supplierRequestSent: true })
  assert.ok(errors.includes('UNSAFE_SUPPLIER_SIDE_EFFECT'))
  assert.ok(errors.includes('JOURNAL_RESERVE'))
})

test('P23: staging auditor is read-only and fail-closed, no production route imports it', () => {
  const script = readFileSync(new URL('scripts/smm-p23-staging-ledger-preflight.ts', root), 'utf8')
  assert.match(script, /STAGING_READ_ONLY/)
  assert.match(script, /withTransaction/)
  assert.match(script, /auditSmmQaLedger/)
  assert.match(script, /SMM_FINANCE_STAGING_DB_NAME/)
  assert.doesNotMatch(script, /\.updateOne\(|\.updateMany\(|\.create\(|\.bulkWrite\(|callSmmProvider|https\.request|findOneAndUpdate/)
  for (const path of ['src/app/api/v2/route.ts', 'src/trpc/routers/smm.router.ts',
    'src/trpc/routers/admin-smm.router.ts']) {
    const source = readFileSync(new URL(path, root), 'utf8')
    assert.doesNotMatch(source, /smm-p23-staging-ledger-preflight|auditSmmQaLedger/)
  }
})

test('P23: terminal refund retains consumed reservation and exactly one refund', () => {
  const refunded = { kind:'REFUND', amountVnd:500, status:'APPLIED' }
  assert.deepEqual(check('PARTIAL', [reserve,capture,refunded], consumed, 'ACCEPTED', null, 1200, 500), [])
  assert.ok(check('PARTIAL', [reserve,capture,refunded,refunded], consumed, 'ACCEPTED', null, 1200, 500).includes('JOURNAL_REFUND'))
})

test('P23: approved reviews and expired/pruned completed holds are coherent', () => {
  assert.deepEqual(check('COMPLETED', [reserve,capture], null, 'ACCEPTED',
    {state:'APPROVED',decision:'ACCEPTED'},1200), [])
  assert.ok(check('RESERVED', [reserve], hold, 'PREPARED').includes('UNEXPECTED_DISPATCH_ATTEMPT'))
  assert.ok(check('REJECTED', [reserve,release], null, 'REJECTED',
    {state:'APPROVED',decision:'REJECTED'}).length === 0)
})
