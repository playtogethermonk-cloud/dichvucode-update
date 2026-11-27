import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { smmQaDispatchSettlementEvidenceIntact } from '../src/lib/smm/dispatch-settlement-fence.ts'

const orderId='a'.repeat(24), userId='b'.repeat(24), providerId='c'.repeat(24)
const token='59c1639e-614d-4acb-9ab7-26c20a4b9494'
const claimedAt=new Date('2026-11-22T01:00:00.000Z')
const endedAt=new Date('2026-11-22T01:01:00.000Z')
const row=(kind,amountVnd=2000)=>({orderId,userId,
  businessKey:`smm:${orderId}:${kind==='REFUND'?'REFUND:terminal':kind}`,
  kind,amountVnd,status:'APPLIED'})
const fresh={
  orderId,userId,providerId,attemptOrderId:orderId,attemptUserId:userId,
  attemptProviderId:providerId,attemptToken:token,attemptPhase:'PREPARED',
  workerState:'PENDING',workerClaimToken:null,workerClaimedAt:null,
  workerFinalizedAt:null,resultRecordedAt:null,supplierRequestSent:false,
  orderStatus:'SUBMITTING',reservedVnd:2000,chargedVnd:0,refundedVnd:0,
  qaSandbox:true,hasUpstreamId:false,pollPausedForReview:true,nextProviderPollAt:null,
  walletReservationMatches:true,reserveRows:[row('RESERVE')],settlementRows:[],outcome:'ACCEPTED',
}
const settled={...fresh,attemptPhase:'ACCEPTED',workerState:'DONE',
  resultRecordedAt:endedAt,workerFinalizedAt:endedAt,
  orderStatus:'PROCESSING',chargedVnd:2000,settlementRows:[row('CAPTURE')]}
const read=(path)=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8')

test('P33 intact fresh held QA order is eligible for a single settlement',()=>{
  assert.equal(smmQaDispatchSettlementEvidenceIntact(fresh),true)
  assert.equal(smmQaDispatchSettlementEvidenceIntact({...fresh,outcome:'REJECTED'}),true)
  assert.equal(smmQaDispatchSettlementEvidenceIntact({...fresh,outcome:'UNKNOWN'}),true)
})
test('P33 claimed worker must pass its immutable claim token',()=>{
  const claimed={...fresh,workerState:'CLAIMED',workerClaimToken:token,
    workerClaimedAt:claimedAt,providedWorkerClaimToken:token}
  assert.equal(smmQaDispatchSettlementEvidenceIntact(claimed),true)
  for(const change of [
    {providedWorkerClaimToken:'wrong'}, {providedWorkerClaimToken:undefined},
    {workerClaimToken:null}, {workerClaimedAt:null},
    {workerClaimToken:'not-a-uuid'}, {workerState:'REVIEW_REQUIRED'},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...claimed,...change}),false)
})
test('P33 rejects foreign owner/provider/order and bogus send intent identity',()=>{
  for(const change of [
    {attemptOrderId:userId},{attemptUserId:orderId},{attemptProviderId:userId},
    {attemptToken:'fake'}, {orderId:'bad'}, {qaSandbox:false},
    {supplierRequestSent:true},{hasUpstreamId:true},
    {pollPausedForReview:false},{nextProviderPollAt:new Date()},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...fresh,...change}),false)
})
test('P33 rejects missing/duplicated/foreign RESERVE ledger and wrong status/amount',()=>{
  for(const change of [
    {reserveRows:[]},{reserveRows:[row('RESERVE'),row('RESERVE')]},
    {reserveRows:[{...row('RESERVE'),userId:providerId}]},
    {reserveRows:[{...row('RESERVE'),orderId:providerId}]},
    {reserveRows:[{...row('RESERVE'),businessKey:'other'}]},
    {reserveRows:[{...row('RESERVE'),amountVnd:2001}]},
    {reserveRows:[{...row('RESERVE'),status:'PENDING'}]},
    {walletReservationMatches:false},{reservedVnd:-1},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...fresh,...change}),false)
})
test('P33 prevents fresh settlement when a terminal money row already exists',()=>{
  for(const change of [
    {settlementRows:[row('CAPTURE')]},{settlementRows:[row('RELEASE')]},
    {settlementRows:[row('REFUND',500)]},{chargedVnd:2000},
    {refundedVnd:1},{workerFinalizedAt:endedAt},{resultRecordedAt:endedAt},
    {orderStatus:'PROCESSING'},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...fresh,...change}),false)
})
test('P33 accepted result idempotency must prove exactly one valid CAPTURE',()=>{
  assert.equal(smmQaDispatchSettlementEvidenceIntact(settled),true)
  for(const change of [
    {settlementRows:[]},{settlementRows:[row('CAPTURE'),row('CAPTURE')]},
    {settlementRows:[row('CAPTURE',1999)]},
    {settlementRows:[{...row('CAPTURE'),userId:providerId}]},
    {settlementRows:[{...row('CAPTURE'),businessKey:'foreign'}]},
    {settlementRows:[row('RELEASE')]}, {workerState:'CLAIMED'},
    {workerFinalizedAt:null},{resultRecordedAt:null}, {chargedVnd:0},
    {walletReservationMatches:false},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...settled,...change}),false)
})
test('P33 rejected result must prove RELEASE but never CAPTURE or REFUND',()=>{
  const rejected={...settled,attemptPhase:'REJECTED',outcome:'REJECTED',
    orderStatus:'REJECTED',chargedVnd:0,settlementRows:[row('RELEASE')]}
  assert.equal(smmQaDispatchSettlementEvidenceIntact(rejected),true)
  for(const change of [
    {settlementRows:[]},{settlementRows:[row('CAPTURE')]},
    {settlementRows:[row('RELEASE'),row('REFUND',100)]},
    {settlementRows:[row('RELEASE',100)]}, {orderStatus:'CANCELED'},
    {chargedVnd:2000},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...rejected,...change}),false)
})
test('P33 unknown remains held, retry is read-only, cannot carry prior settlement',()=>{
  const unknown={...settled,attemptPhase:'UNKNOWN',outcome:'UNKNOWN',
    workerState:'REVIEW_REQUIRED',orderStatus:'UNKNOWN_UPSTREAM',
    chargedVnd:0,settlementRows:[]}
  assert.equal(smmQaDispatchSettlementEvidenceIntact(unknown),true)
  for(const change of [
    {workerState:'PENDING'},{settlementRows:[row('CAPTURE')]},
    {settlementRows:[row('RELEASE')]},{chargedVnd:2000},
    {orderStatus:'SUBMITTING'},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...unknown,...change}),false)
})
test('P33 accepted terminal PARTIAL/CANCELED must include exact refund and original CAPTURE',()=>{
  const partial={...settled,orderStatus:'PARTIAL',refundedVnd:500,
    settlementRows:[row('CAPTURE'),row('REFUND',500)]}
  const canceled={...settled,orderStatus:'CANCELED',refundedVnd:2000,
    settlementRows:[row('CAPTURE'),row('REFUND',2000)]}
  assert.equal(smmQaDispatchSettlementEvidenceIntact(partial),true)
  assert.equal(smmQaDispatchSettlementEvidenceIntact(canceled),true)
  assert.equal(smmQaDispatchSettlementEvidenceIntact({...settled,orderStatus:'COMPLETED'}),true)
  for(const change of [
    {settlementRows:[row('CAPTURE')]},{settlementRows:[row('CAPTURE'),row('REFUND',499)]},
    {settlementRows:[row('CAPTURE'),row('REFUND',500),row('REFUND',500)]},
    {settlementRows:[row('CAPTURE'),row('RELEASE'),row('REFUND',500)]},
    {refundedVnd:2000},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...partial,...change}),false)
  assert.equal(smmQaDispatchSettlementEvidenceIntact({...canceled,refundedVnd:500}),false)
})
test('P33 completed worker history requires coherent claim and result timestamps',()=>{
  const result={...settled,workerClaimToken:token,workerClaimedAt:claimedAt}
  assert.equal(smmQaDispatchSettlementEvidenceIntact(result),true)
  for(const change of [
    {workerClaimedAt:new Date('2026-11-22T01:02:00Z')},
    {resultRecordedAt:new Date('2026-11-22T01:02:00Z')},
    {workerClaimToken:'invalid'}, {workerClaimedAt:null},
    {providedWorkerClaimToken:token},
  ]) assert.equal(smmQaDispatchSettlementEvidenceIntact({...result,...change}),false)
})
test('P33 fence runs within sandbox settlement transaction and never opens public route or provider HTTP',()=>{
  const service=read('src/services/smm/dispatch-qa.service.ts')
  assert.match(service,/const decision = smmQaDispatchResult/)
  assert.match(service,/SmmWalletOperation\.find\(\{ orderId, kind: "RESERVE" \}\)/)
  assert.match(service,/SmmWalletOperation\.find\(\{\s*orderId, kind: \{ \$in: \["CAPTURE", "RELEASE", "REFUND"\]/)
  assert.match(service,/smmQaDispatchSettlementEvidenceIntact\(\{/)
  assert.match(service,/\.session\(session\)/)
  assert.match(service,/if \(decision\.idempotent\)/)
  assert.ok(service.indexOf('smmQaDispatchSettlementEvidenceIntact({') < service.indexOf('if (decision.idempotent)'))
  for(const route of ['src/trpc/routers/smm.router.ts','src/trpc/routers/admin-smm.router.ts',
    'src/app/api/v2/route.ts','src/services/smm/status-scheduler.service.ts']){
    assert.doesNotMatch(read(route),/qaSimulateSmmDispatchResult|smmQaDispatchSettlementEvidenceIntact/)
  }
  assert.match(read('.env.example'),/SMM_DISPATCH_QA_ENABLED=false/)
  assert.match(read('.env.example'),/SMM_CHECKOUT_ENABLED=false/)
  assert.match(read('src/services/smm/provider-client.ts'),/action !== "services" && action !== "balance"/)
})

test('P33 staging integration smoke requires opt-in, records no provider traffic and checks idempotency',()=>{
  const pkg=JSON.parse(read('package.json'))
  assert.equal(pkg.scripts['smm:smoke:dispatch-evidence:staging'],
    'tsx scripts/smm-p33-dispatch-evidence-smoke.ts')
  assert.match(read('.env.example'),/SMM_P33_EVIDENCE_SMOKE_ACK=false/)
  const script=read('scripts/smm-p33-dispatch-evidence-smoke.ts')
  assert.match(script,/STAGING_P33_EVIDENCE_OK/)
  assert.match(script,/process\.argv\[2\] !== "--execute"/)
  assert.match(script,/assertDispatchQaGate\(\)/)
  assert.match(script,/qaSimulateSmmDispatchResult\(request\)/)
  assert.match(script,/afterCompletion\.idempotent/)
  assert.match(script,/auditSmmQaLedger\(/)
  assert.match(script,/qaApproveUnknownSmmResolution\(/)
  assert.doesNotMatch(script,/(?:^|\n)\s*(?:import|const|await|return)\s+[^\n]*(?:provider-client|callSmmProvider|https\.request|http\.request|fetch\(|axios\.)/m)
})
