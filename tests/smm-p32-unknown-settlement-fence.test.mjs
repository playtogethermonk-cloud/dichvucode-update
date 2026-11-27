import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  smmUnknownSettlementEvidenceIntact,
  smmUnknownPriorSettlementIntact,
} from '../src/lib/smm/unknown-review-qa.ts'

const orderId = 'a'.repeat(24), userId = 'b'.repeat(24), providerId = 'c'.repeat(24)
const token = '59c1639e-614d-4acb-9ab7-26c20a4b9494'
const start = new Date('2026-11-22T01:00:00Z')
const finish = new Date('2026-11-22T01:00:03Z')
const base = {
  orderId, userId, providerId,
  attemptOrderId: orderId, attemptUserId: userId, attemptProviderId: providerId,
  attemptToken: token, attemptPhase: 'UNKNOWN', workerState: 'REVIEW_REQUIRED',
  supplierRequestSent: false, resultRecordedAt: finish, workerFinalizedAt: finish,
  workerClaimToken: null, workerClaimedAt: null, pollPausedForReview: true,
  nextProviderPollAt: null, existingSettlementRows: 0,
}
const prior = {
  decision: 'ACCEPTED', orderId, userId, providerId,
  attemptOrderId: orderId, attemptUserId: userId, attemptProviderId: providerId,
  attemptPhase: 'ACCEPTED', workerState: 'DONE', supplierRequestSent: false,
  journalOrderId: orderId, journalUserId: userId,
  journalKey: `smm:${orderId}:CAPTURE`, journalKind: 'CAPTURE',
  journalStatus: 'APPLIED', journalAmount: 2000, reservedVnd: 2000,
  captureOrReleaseRows: 1,
}
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('P32 manual synthetic timeout may settle only with intact, completed UNKNOWN intent', () => {
  assert.equal(smmUnknownSettlementEvidenceIntact(base), true)
})
test('P32 completed/quarantined one-shot worker may settle with its original claim', () => {
  assert.equal(smmUnknownSettlementEvidenceIntact({...base,workerClaimToken: token,workerClaimedAt: start}),true)
})
test('P32 rejects foreign order, wallet owner or NCC identity', () => {
  for(const change of [
    {attemptOrderId: providerId}, {attemptUserId:orderId}, {attemptProviderId:userId},
    {attemptOrderId:''}, {providerId:'bad-id'},
  ]) assert.equal(smmUnknownSettlementEvidenceIntact({...base,...change}),false)
})
test('P32 blocks stale/claimed/unrecorded worker and any unsent-intent mismatch', () => {
  for(const change of [
    {workerState:'CLAIMED'}, {workerState:'PENDING'}, {workerState:'DONE'},
    {attemptPhase:'PREPARED'}, {supplierRequestSent:true},
    {resultRecordedAt:null}, {workerFinalizedAt:null},
    {attemptToken:'foreign'}, {pollPausedForReview:false},
    {nextProviderPollAt:new Date()}, {existingSettlementRows:1},
  ]) assert.equal(smmUnknownSettlementEvidenceIntact({...base,...change}),false)
})
test('P32 rejects partial, invalid and backward-going worker claim evidence', () => {
  for(const change of [
    {workerClaimToken:token}, {workerClaimedAt:start},
    {workerClaimToken:'broken',workerClaimedAt:start},
    {workerClaimToken:token,workerClaimedAt:new Date('2026-11-22T02:00:00Z')},
    {workerClaimToken:token,workerClaimedAt:new Date('invalid')},
  ]) assert.equal(smmUnknownSettlementEvidenceIntact({...base,...change}),false)
})
test('P32 repeated approved ACCEPTED is safe only if CAPTURE journal belongs to exact order and wallet', () => {
  assert.equal(smmUnknownPriorSettlementIntact(prior),true)
  for(const change of [
    {attemptOrderId:providerId},{attemptUserId:providerId},{attemptProviderId:userId},
    {attemptPhase:'UNKNOWN'},{workerState:'REVIEW_REQUIRED'},{supplierRequestSent:true},
    {journalOrderId:providerId},{journalUserId:providerId},{journalKey:'fake'},
    {journalKind:'RELEASE'},{journalStatus:'PENDING'},{journalAmount:1999},
    {reservedVnd:0}, {captureOrReleaseRows:0}, {captureOrReleaseRows:2},
  ]) assert.equal(smmUnknownPriorSettlementIntact({...prior,...change}),false)
})
test('P32 repeated approved REJECTED requires RELEASE journal, never CAPTURE', () => {
  const released={...prior,decision:'REJECTED',attemptPhase:'REJECTED',journalKind:'RELEASE',
    journalKey:`smm:${orderId}:RELEASE`}
  assert.equal(smmUnknownPriorSettlementIntact(released),true)
  assert.equal(smmUnknownPriorSettlementIntact({...released,journalKind:'CAPTURE'}),false)
  assert.equal(smmUnknownPriorSettlementIntact({...released,journalKey:`smm:${orderId}:CAPTURE`}),false)
})
test('P32 QA review service fences both fresh and repeated settlement within a transaction',()=>{
  const source=read('src/services/smm/unknown-review-qa.service.ts')
  assert.match(source,/smmUnknownSettlementEvidenceIntact\(/)
  assert.match(source,/smmUnknownPriorSettlementIntact\(/)
  assert.match(source,/existingSettlementRows = await SmmWalletOperation\.countDocuments/)
  assert.match(source,/kind: \{ \$in: \["CAPTURE", "RELEASE", "REFUND"\] \}/)
  assert.match(source,/\.session\(session\)/)
  assert.match(source,/wallet\.reservedMoney < order\.reservedVnd/)
  assert.match(source,/review\.state === "APPROVED"/)
  assert.match(source,/journal = await SmmWalletOperation\.findOne/)
  assert.match(source,/captureOrReleaseRows = await SmmWalletOperation\.countDocuments/)
  assert.match(source,/session\.withTransaction\(/)
  assert.doesNotMatch(source,/callSmmProvider\(|fetch\(|axios\.|https\.request/)
})
test('P32 opt-in still defaults off; customer/API/cron cannot invoke settlement QA',()=>{
  assert.match(read('.env.example'),/SMM_UNKNOWN_REVIEW_QA_ENABLED=false/)
  assert.match(read('.env.example'),/SMM_CHECKOUT_ENABLED=false/)
  for(const path of [
    'src/trpc/routers/smm.router.ts', 'src/trpc/routers/admin-smm.router.ts',
    'src/app/api/v2/route.ts', 'src/services/smm/status-scheduler.service.ts',
  ]) assert.doesNotMatch(read(path),/qaApproveUnknownSmmResolution|qaProposeUnknownSmmResolution/)
})
