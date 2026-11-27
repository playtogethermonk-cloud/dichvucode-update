import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  smmQaWorkerAllowed, smmQaWorkerMayClaim, smmQaWorkerMayRecover, SMM_QA_WORKER_STALE_MS,
} from "../src/lib/smm/dispatch-worker-qa.ts"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const staging = { nodeEnv:"development", smmMode:"mock", financeFlag:"STAGING_ONLY_I_ACCEPT",
  checkoutFlag:"false", stagingDbName:"vnhost_smm_staging", connectedDbName:"vnhost_smm_staging",
  dispatchFlag:"STAGING_ONLY_I_ACCEPT", workerFlag:"STAGING_ONLY_I_ACCEPT",
  workerAck:"STAGING_P27_WRITES_ARE_OK" }
const eligible = { qaSandbox:true, orderStatus:"SUBMITTING", attemptPhase:"PREPARED",
  workerState:"PENDING", supplierRequestSent:false, hasUpstreamId:false, pollPausedForReview:true }
test("P27: worker opt-in requires isolated staging finance/dispatch AND worker acknowledgment",()=>{
  assert.equal(smmQaWorkerAllowed(staging),true)
  assert.equal(smmQaWorkerAllowed({}),false)
  for(const change of [{nodeEnv:"production"},{smmMode:"live"},{checkoutFlag:"true"},
    {financeFlag:"false"},{dispatchFlag:"false"},{workerFlag:"false"},
    {workerAck:"false"},{stagingDbName:"production"},{connectedDbName:"prod"}]){
    assert.equal(smmQaWorkerAllowed({...staging,...change}),false)
  }
})
test("P27: only unclaimed intact sandbox send-intent can be processed",()=>{
  assert.equal(smmQaWorkerMayClaim(eligible),true)
  for(const change of [{qaSandbox:false},{orderStatus:"RESERVED"}, {orderStatus:"UNKNOWN_UPSTREAM"},
    {attemptPhase:"UNKNOWN"},{attemptPhase:"ACCEPTED"},{workerState:"CLAIMED"},
    {workerState:"DONE"},{workerState:"REVIEW_REQUIRED"},{supplierRequestSent:true},
    {hasUpstreamId:true},{pollPausedForReview:false}]){
    assert.equal(smmQaWorkerMayClaim({...eligible,...change}),false)
  }
})
test("P27: stale claim must remain waiting until ten minutes; time travel backwards is rejected",()=>{
  const now=new Date("2026-11-22T12:00:00Z")
  const base={workerState:"CLAIMED",attemptPhase:"PREPARED",orderStatus:"SUBMITTING",now}
  assert.equal(smmQaWorkerMayRecover({...base,claimedAt:new Date(now.getTime()-SMM_QA_WORKER_STALE_MS)}),true)
  assert.equal(smmQaWorkerMayRecover({...base,claimedAt:new Date(now.getTime()-SMM_QA_WORKER_STALE_MS+1)}),false)
  assert.equal(smmQaWorkerMayRecover({...base,claimedAt:new Date(now.getTime()+1000)}),false)
  for(const change of [{workerState:"PENDING"},{workerState:"REVIEW_REQUIRED"},
    {workerState:"DONE"},{attemptPhase:"ACCEPTED"},{orderStatus:"UNKNOWN_UPSTREAM"},
    {claimedAt:null}]){
    assert.equal(smmQaWorkerMayRecover({...base,claimedAt:new Date(now.getTime()-1000000),...change}),false)
  }
})
test("P27: claim fenced by atomic CAS and never reset to PENDING",()=>{
  const src=read("src/services/smm/dispatch-worker-qa.service.ts")
  assert.match(src,/SmmDispatchAttempt\.findOneAndUpdate\(\{/)
  assert.match(src,/phase: "PREPARED", workerState: "PENDING", supplierRequestSent: false/)
  assert.match(src,/workerState: "CLAIMED", workerClaimToken, workerClaimedAt: new Date\(\)/)
  assert.doesNotMatch(src,/\$set: \{ workerState: "PENDING"/)
  assert.match(src,/SmmWalletOperation\.exists/)
  assert.match(src,/User\.exists/)
})
test("P27: no new network calls, no provider client and no public invocation",()=>{
  const src=read("src/services/smm/dispatch-worker-qa.service.ts")
  const smoke=read("scripts/smm-p27-worker-smoke.ts")
  for(const source of [src,smoke]) assert.doesNotMatch(source,/(?:^|\n)\s*(?:import|const|await|return)\s+[^\n]*(?:callSmmProvider|provider-client|https\.request|http\.request|fetch\(|axios\.)/m)
  for(const route of ["src/trpc/routers/smm.router.ts","src/trpc/routers/admin-smm.router.ts",
    "src/app/api/v2/route.ts","src/services/smm/status-scheduler.service.ts"]){
    assert.doesNotMatch(read(route),/qaRunOneSyntheticSmmDispatch|qaClaimOnePreparedSmmDispatch|dispatch-worker-qa\.service/)
  }
  assert.match(read("src/services/smm/provider-client.ts"),/action !== "services" && action !== "balance"/)
})
test("P27: worker claim token is checked within money settlement transaction",()=>{
  const src=read("src/services/smm/dispatch-qa.service.ts")
  assert.match(src,/if \(attempt\.workerState === "CLAIMED"\)/)
  assert.match(src,/attempt\.workerClaimToken !== input\.workerClaimToken/)
  assert.match(src,/attempt\.workerState === "REVIEW_REQUIRED"/)
  assert.match(src,/attempt\.workerState = input\.outcome === "UNKNOWN" \? "REVIEW_REQUIRED" : "DONE"/)
  assert.match(src,/await attempt\.save\(\{ session \}\)/)
  assert.match(src,/session\.withTransaction/)
})
test("P27: quarantine is transactionally UNKNOWN, holds money, and needs manual review",()=>{
  const src=read("src/services/smm/dispatch-worker-qa.service.ts")
  assert.match(src,/session\.withTransaction/)
  assert.match(src,/workerState: "CLAIMED",\s*workerClaimToken: claimToken/)
  assert.match(src,/phase: "UNKNOWN", workerState: "REVIEW_REQUIRED"/)
  assert.match(src,/order\.status = "UNKNOWN_UPSTREAM"/)
  assert.match(src,/requiresTwoAdminReview: true/)
  assert.match(src,/SmmWalletOperation\.exists/)
  assert.doesNotMatch(src,/LogBalance\.create|\$inc: \{ money|SmmWalletOperation\.create/)
})
test("P27: both worker and two-admin review close the same durable state safely",()=>{
  const model=read("src/models/smm-dispatch-attempt.model.ts")
  const review=read("src/services/smm/unknown-review-qa.service.ts")
  assert.match(model,/workerClaimToken/)
  assert.match(model,/workerState: \{ type: String/)
  assert.match(review,/attempt\.workerState = "DONE"/)
  assert.match(review,/attempt\.workerFinalizedAt = new Date\(\)/)
})
test("P27: staging smoke exercises competing workers, crash, aging and manual review",()=>{
  const smoke=read("scripts/smm-p27-worker-smoke.ts")
  assert.match(smoke,/Promise\.all\(\[/)
  assert.match(smoke,/competing\.filter\(r => r\.claimed\)\.length === 1/)
  assert.match(smoke,/qaCrashAfterClaim: true/)
  assert.match(smoke,/qaQuarantineStaleSmmWorkerClaim/)
  assert.match(smoke,/qaProposeUnknownSmmResolution/)
  assert.match(smoke,/qaApproveUnknownSmmResolution/)
  assert.match(smoke,/auditSmmQaLedger/)
  assert.match(smoke,/SMM_P27_CRASH_PROBE_ACK/)
})
test("P27: smoke and release toggles default disabled",()=>{
  const pkg=JSON.parse(read("package.json"))
  assert.equal(pkg.scripts["smm:smoke:worker:staging"],"tsx scripts/smm-p27-worker-smoke.ts")
  const env=read(".env.example")
  assert.match(env,/SMM_DISPATCH_WORKER_QA_ENABLED=false/)
  assert.match(env,/SMM_P27_WORKER_ACK=false/)
  assert.match(env,/SMM_P27_CRASH_PROBE_ACK=false/)
  assert.match(env,/SMM_CHECKOUT_ENABLED=false/)
})

test("P27: audit catches malformed worker claim and mismatched finalization",async()=>{
  const { auditSmmQaLedger }=await import("../src/lib/smm/staging-ledger-audit.ts")
  const order={qaSandbox:true,status:"SUBMITTING",reservedVnd:500,chargedVnd:0,refundedVnd:0}
  const ops=[{kind:"RESERVE",amountVnd:500,status:"APPLIED"}]
  const reservation={amount:500,status:"reserved"}
  const base={phase:"PREPARED",supplierRequestSent:false}
  assert.deepEqual(auditSmmQaLedger(order,ops,reservation,{...base,workerState:"PENDING"}),[])
  assert.deepEqual(auditSmmQaLedger(order,ops,reservation,{...base,workerState:"CLAIMED",
    workerClaimToken:"claim-1",workerClaimedAt:new Date()}),[])
  assert.ok(auditSmmQaLedger(order,ops,reservation,{...base,workerState:"CLAIMED"}).includes("WORKER_CLAIM_MISMATCH"))
  assert.ok(auditSmmQaLedger(order,ops,reservation,{...base,workerState:"DONE"}).includes("WORKER_DONE_MISMATCH"))
  assert.ok(auditSmmQaLedger(order,ops,reservation,{...base,workerState:"REVIEW_REQUIRED"}).includes("WORKER_REVIEW_MISMATCH"))
  assert.deepEqual(auditSmmQaLedger({...order,status:"UNKNOWN_UPSTREAM"},ops,reservation,
    {...base,phase:"UNKNOWN",workerState:"REVIEW_REQUIRED"}),[])
})
