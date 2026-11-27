import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { smmQaWorkerRecoveryAssessment } from '../src/lib/smm/worker-recovery-evidence.ts'
import { SMM_QA_WORKER_STALE_MS } from '../src/lib/smm/dispatch-worker-qa.ts'

const orderId='a'.repeat(24), userId='b'.repeat(24), providerId='c'.repeat(24)
const token='b2c103e4-5bb7-4d2b-8098-9abbbfa42224'
const claimToken='c10c7d3f-3284-4115-a80b-917e854dc021'
const now=new Date('2026-11-22T10:00:00Z')
const row=(kind='RESERVE',amountVnd=3200)=>({
  orderId,userId,kind,status:'APPLIED',amountVnd,
  businessKey:`smm:${orderId}:${kind==='REFUND'?'REFUND:terminal':kind}`,
})
const base={
  now,orderId,userId,providerId,attemptOrderId:orderId,attemptUserId:userId,
  attemptProviderId:providerId,attemptToken:token,attemptPhase:'PREPARED',
  workerState:'CLAIMED',workerClaimToken:claimToken,
  workerClaimedAt:new Date(now.getTime()-SMM_QA_WORKER_STALE_MS-1),
  workerFinalizedAt:null,resultRecordedAt:null,supplierRequestSent:false,
  orderStatus:'SUBMITTING',reservedVnd:3200,chargedVnd:0,refundedVnd:0,
  qaSandbox:true,hasUpstreamId:false,pollPausedForReview:true,nextProviderPollAt:null,
  walletReservationMatches:true,reserveRows:[row()],settlementRows:[],
}
const assess=(change={})=>smmQaWorkerRecoveryAssessment({...base,...change})
const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8')

test('P34 accepts only stale verified synthetic claim for QUARANTINE, never retry',()=>{
  assert.equal(assess(),'READY_TO_QUARANTINE')
  assert.equal(assess({workerClaimedAt:new Date(now.getTime()-SMM_QA_WORKER_STALE_MS)}),'READY_TO_QUARANTINE')
})
test('P34 refuses fresh claims, even if all financial data is intact',()=>{
  assert.equal(assess({workerClaimedAt:new Date(now.getTime()-SMM_QA_WORKER_STALE_MS+1)}),'NOT_STALE')
  assert.equal(assess({workerClaimedAt:now}),'NOT_STALE')
})
test('P34 invalid/future timestamps are never treated as stale',()=>{
  for(const workerClaimedAt of [null,undefined,new Date('x'),new Date(now.getTime()+1)]){
    assert.equal(assess({workerClaimedAt}),'INVALID_CLAIM_TIME')
  }
  assert.equal(assess({now:new Date('invalid')}),'INVALID_CLAIM_TIME')
})
test('P34 no worker requeue, quarantine, or second review of completed claims',()=>{
  for(const workerState of ['PENDING','DONE','REVIEW_REQUIRED']){
    assert.equal(assess({workerState}),'NOT_ACTIVE_CLAIM')
  }
  assert.equal(assess({attemptPhase:'UNKNOWN'}),'EVIDENCE_MISMATCH')
  assert.equal(assess({orderStatus:'UNKNOWN_UPSTREAM'}),'EVIDENCE_MISMATCH')
})
test('P34 rejects claimed worker without immutable valid UUID intent and claim',()=>{
  for(const change of [{attemptToken:'bad'},{workerClaimToken:'bad'},
    {workerClaimToken:null},{workerClaimToken:undefined},
    {workerFinalizedAt:now},{resultRecordedAt:now}]){
    assert.equal(assess(change),'EVIDENCE_MISMATCH')
  }
})
test('P34 rejects foreign user/order/provider in supplier intent',()=>{
  for(const change of [{attemptOrderId:providerId},{attemptUserId:orderId},
    {attemptProviderId:userId},{orderId:'bad'}, {qaSandbox:false},
    {hasUpstreamId:true},{supplierRequestSent:true}]){
    assert.equal(assess(change),'EVIDENCE_MISMATCH')
  }
})
test('P34 refuses missing, duplicate or cross-owner RESERVE operation',()=>{
  for(const change of [{reserveRows:[]},{reserveRows:[row(),row()]},
    {reserveRows:[{...row(),userId:providerId}]},
    {reserveRows:[{...row(),orderId:providerId}]},
    {reserveRows:[{...row(),businessKey:'foreign'}]},
    {reserveRows:[{...row(),amountVnd:1}]},
    {reserveRows:[{...row(),status:'FAILED'}]}]){
    assert.equal(assess(change),'EVIDENCE_MISMATCH')
  }
})
test('P34 refuses ANY terminal money operation before quarantine',()=>{
  for(const kind of ['CAPTURE','RELEASE','REFUND']){
    assert.equal(assess({settlementRows:[row(kind)]}),'EVIDENCE_MISMATCH')
  }
  assert.equal(assess({chargedVnd:3200}),'EVIDENCE_MISMATCH')
  assert.equal(assess({refundedVnd:100}),'EVIDENCE_MISMATCH')
})
test('P34 refuses false held wallet, unauthorized status polling and invalid reserved amount',()=>{
  for(const change of [{walletReservationMatches:false},
    {reservedVnd:-1},{reservedVnd:100},{orderStatus:'PROCESSING'},
    {pollPausedForReview:false},{nextProviderPollAt:new Date()}]){
    assert.equal(assess(change),'EVIDENCE_MISMATCH')
  }
})
test('P34 worker quarantine revalidates finance evidence within transaction before CAS',()=>{
  const source=read('src/services/smm/dispatch-worker-qa.service.ts')
  const recovery=source.slice(source.indexOf('export async function qaQuarantineStaleSmmWorkerClaim'))
  assert.match(recovery,/session\.withTransaction/)
  assert.match(recovery,/SmmWalletOperation\.find\(\{ orderId \}\)/)
  assert.match(recovery,/operations\.filter\(r => r\.kind !== "RESERVE"\)/)
  assert.match(recovery,/User\.exists/)
  assert.match(recovery,/reservedMoney: \{ \$gte: order\.reservedVnd \}/)
  assert.match(recovery,/smmQaWorkerRecoveryAssessment\(\{/)
  assert.match(recovery,/if \(assessment !== "READY_TO_QUARANTINE"\)/)
  assert.ok(recovery.indexOf('smmQaWorkerRecoveryAssessment({') < recovery.indexOf('SmmDispatchAttempt.updateOne({'))
  assert.match(recovery,/workerClaimToken: claimToken, workerClaimedAt: attempt\.workerClaimedAt/)
  assert.match(recovery,/resultRecordedAt: null, workerFinalizedAt: null/)
  assert.match(recovery,/workerState: "REVIEW_REQUIRED"/)
  assert.match(recovery,/order\.status = "UNKNOWN_UPSTREAM"/)
  assert.doesNotMatch(recovery,/SmmWalletOperation\.create|LogBalance\.create|\$inc: \{ money/)
})
test('P34 inspector is bounded and strictly read only; mutation needs one-order ack',()=>{
  const source=read('scripts/smm-p34-stale-worker-recovery.ts')
  const pkg=JSON.parse(read('package.json'))
  assert.equal(pkg.scripts['smm:worker:recovery:staging'],'tsx scripts/smm-p34-stale-worker-recovery.ts')
  assert.match(source,/SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY"/)
  assert.match(source,/SMM_P34_MANUAL_QUARANTINE_ACK === "STAGING_P34_ONE_ORDER_OK"/)
  assert.match(source,/process\.argv\.length === 4 && oid\(process\.argv\[3\]/)
  assert.match(source,/\.limit\(limit \+ 1\)/)
  assert.match(source,/readPreference: "primary"/)
  assert.match(source,/autoIndex", false/)
  assert.match(source,/autoCreate", false/)
  assert.match(source,/readOnly: true, quarantined: 0, retried: 0, providerCalls: 0/)
  assert.doesNotMatch(source,/(?:^|\n)\s*(?:import|const|await|return)\s+[^\n]*(?:callSmmProvider|provider-client|https\.request|http\.request|fetch\(|axios\.)/m)
  assert.match(read('.env.example'),/SMM_P34_MANUAL_QUARANTINE_ACK=false/)
  assert.match(read('.env.example'),/SMM_CHECKOUT_ENABLED=false/)
})
test('P34 never exposes recovery through SMM customer/admin/cron HTTP routes',()=>{
  for(const path of ['src/trpc/routers/smm.router.ts','src/trpc/routers/admin-smm.router.ts',
    'src/app/api/v2/route.ts','src/services/smm/status-scheduler.service.ts']){
    assert.doesNotMatch(read(path),/qaQuarantineStaleSmmWorkerClaim|smmQaWorkerRecoveryAssessment|smm-p34-stale-worker-recovery/)
  }
  assert.match(read('src/services/smm/provider-client.ts'),/action !== "services" && action !== "balance"/)
})
