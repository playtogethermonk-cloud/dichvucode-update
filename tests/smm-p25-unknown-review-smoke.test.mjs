import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit.ts"
import { smmCanApproveUnknownReview, smmCanReviewUnknown } from "../src/lib/smm/unknown-review-qa.ts"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const reserve = {kind:"RESERVE", amountVnd:2400,status:"APPLIED"}
const capture = {kind:"CAPTURE", amountVnd:2400,status:"APPLIED"}
const release = {kind:"RELEASE", amountVnd:2400,status:"APPLIED"}
const order = {qaSandbox:true,status:"UNKNOWN_UPSTREAM",reservedVnd:2400,chargedVnd:0,refundedVnd:0}
const hold = {amount:2400,status:"reserved"}
const consumed = {amount:2400,status:"consumed"}
const released = {amount:2400,status:"released"}
const attempt = phase => ({phase,supplierRequestSent:false})
const first = "aaaaaaaaaaaaaaaaaaaaaaaa", second = "bbbbbbbbbbbbbbbbbbbbbbbb"
const review = (decision, state="APPROVED") => ({decision,state})
test("P25: synthetic timeout holds money until two-person review", () => {
  assert.deepEqual(auditSmmQaLedger(order, [reserve], hold, attempt("UNKNOWN"), review("ACCEPTED","PENDING")), [])
  assert.equal(smmCanReviewUnknown({status:order.status,qaSandbox:true,attemptPhase:"UNKNOWN",
    supplierRequestSent:false,reservedVnd:2400,chargedVnd:0,refundedVnd:0,hasUpstreamId:false}),true)
  assert.ok(auditSmmQaLedger(order,[reserve,capture],hold,attempt("UNKNOWN"),review("ACCEPTED","PENDING")).includes("JOURNAL_CAPTURE"))
})
test("P25: exactly one capture or release after independent approval", () => {
  assert.deepEqual(auditSmmQaLedger({...order,status:"COMPLETED",chargedVnd:2400},[reserve,capture],consumed,attempt("ACCEPTED"),review("ACCEPTED")),[])
  assert.deepEqual(auditSmmQaLedger({...order,status:"REJECTED"},[reserve,release],released,attempt("REJECTED"),review("REJECTED")),[])
  const doubleCapture = auditSmmQaLedger({...order,status:"COMPLETED",chargedVnd:2400},[reserve,capture,capture],consumed,attempt("ACCEPTED"),review("ACCEPTED"))
  assert.ok(doubleCapture.includes("JOURNAL_CAPTURE"))
  const wrongDecision = auditSmmQaLedger({...order,status:"COMPLETED",chargedVnd:2400},[reserve,capture],consumed,attempt("ACCEPTED"),review("REJECTED"))
  assert.ok(wrongDecision.includes("REVIEW_APPROVED_MISMATCH"))
})
test("P25: rejects the proposing admin and evidence/decision drift", () => {
  const base = {proposerId:first,approverId:second,state:"PENDING",savedDecision:"ACCEPTED",
    confirmedDecision:"ACCEPTED",savedEvidenceRef:"QA-FAKESTAGING_2026",confirmedEvidenceRef:"QA-FAKESTAGING_2026"}
  assert.equal(smmCanApproveUnknownReview(base),true)
  for(const changes of [{approverId:first},{confirmedDecision:"REJECTED"},{confirmedEvidenceRef:"QA-OTHER_2026"},{state:"APPROVED"}]) {
    assert.equal(smmCanApproveUnknownReview({...base,...changes}),false)
  }
})
test("P25: DB smoke requires an explicit acknowledgement before any connect", () => {
  const source=read("scripts/smm-p25-unknown-review-smoke.ts")
  assert.match(source,/SMM_P25_UNKNOWN_ACK/)
  assert.match(source,/STAGING_DUAL_REVIEW_MUTATIONS_ARE_OK/)
  assert.ok(source.indexOf("SMM_P25_UNKNOWN_ACK")<source.indexOf("await assertDispatchQaGate()"))
  assert.match(source,/qaReserveSmmOrder/)
  assert.match(source,/qaPrepareSmmDispatch/)
  assert.match(source,/scenario: "TIMEOUT"/)
  assert.match(source,/qaProposeUnknownSmmResolution/)
  assert.match(source,/qaApproveUnknownSmmResolution/)
  assert.match(source,/auditSmmQaLedger/)
  assert.doesNotMatch(source,/callSmmProvider|https\.request|fetch\(|axios\.|\.post\(/)
})
test("P25: public API/router/cron and source provider adapter cannot invoke review QA", () => {
  for (const path of ["src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts",
    "src/app/api/v2/route.ts", "src/services/smm/status-scheduler.service.ts"]) {
    assert.doesNotMatch(read(path), /qaApproveUnknownSmmResolution|smm-p25-unknown-review-smoke/)
  }
  const provider=read("src/services/smm/provider-client.ts")
  assert.match(provider,/action !== "services" && action !== "balance"/)
})
test("P25: explicit script command is present without changing default flags", () => {
  const pkg=JSON.parse(read("package.json"))
  assert.equal(pkg.scripts["smm:smoke:unknown:staging"],"tsx scripts/smm-p25-unknown-review-smoke.ts")
  const env=read(".env.example")
  assert.match(env,/SMM_CHECKOUT_ENABLED=false/)
  assert.match(env,/SMM_UNKNOWN_REVIEW_QA_ENABLED=false/)
})
