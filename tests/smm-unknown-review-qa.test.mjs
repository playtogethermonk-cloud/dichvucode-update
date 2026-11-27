import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  smmUnknownReviewQaAllowed, smmValidateUnknownReviewEvidence,
  smmCanReviewUnknown, smmCanApproveUnknownReview,
} from "../src/lib/smm/unknown-review-qa.ts"
import { smmDispatchQaAllowed } from "../src/lib/smm/dispatch-qa.ts"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const validDispatch = {
  nodeEnv: "development", smmMode: "mock", financeFlag: "STAGING_ONLY_I_ACCEPT",
  checkoutFlag: "false", stagingDbName: "vnhost_smm_staging",
  connectedDbName: "vnhost_smm_staging", dispatchFlag: "STAGING_ONLY_I_ACCEPT",
}
const first = "aaaaaaaaaaaaaaaaaaaaaaaa", second = "bbbbbbbbbbbbbbbbbbbbbbbb"
const order = { status: "UNKNOWN_UPSTREAM", qaSandbox: true,
  attemptPhase: "UNKNOWN", supplierRequestSent: false,
  reservedVnd: 1000, chargedVnd: 0, refundedVnd: 0, hasUpstreamId: false }

test("UNKNOWN review QA requires BOTH dispatch finance gate and independent flag", () => {
  assert.equal(smmUnknownReviewQaAllowed({ reviewFlag: "STAGING_ONLY_I_ACCEPT", dispatchAllowed: true }), true)
  assert.equal(smmUnknownReviewQaAllowed({ reviewFlag: "true", dispatchAllowed: true }), false)
  assert.equal(smmUnknownReviewQaAllowed({ reviewFlag: "STAGING_ONLY_I_ACCEPT", dispatchAllowed: false }), false)
  for (const change of [ {nodeEnv:"production"}, {smmMode:"live"},
    {checkoutFlag:"true"}, {financeFlag:"false"}, {connectedDbName:"vnhost_live"} ]) {
    assert.equal(smmUnknownReviewQaAllowed({ reviewFlag: "STAGING_ONLY_I_ACCEPT",
      dispatchAllowed: smmDispatchQaAllowed({...validDispatch,...change}) }),false)
  }
})
test("only a synthetic QA evidence reference and definite outcome may be presented", () => {
  assert.doesNotThrow(() => smmValidateUnknownReviewEvidence("ACCEPTED", "QA-TESTCASE_2026_001"))
  assert.doesNotThrow(() => smmValidateUnknownReviewEvidence("REJECTED", "QA-SUPPLIER_FAKE42"))
  for (const [d,r] of [["UNKNOWN", "QA-TESTCASE_2026_001"], ["ACCEPTED", "https://provider.example.com"],
    ["REJECTED","QA-X"], ["ACCEPTED","QA-aabbccddeeff"], ["ACCEPTED"," "]]) {
    assert.throws(() => smmValidateUnknownReviewEvidence(d,r), /không hợp lệ|Chỉ mã/)
  }
})
test("only intact UNKNOWN sandbox orders with exactly one unsent UNKNOWN attempt are reviewable", () => {
  assert.equal(smmCanReviewUnknown(order),true)
  for (const patch of [
    {status:"SUBMITTING"},{status:"PROCESSING"},{qaSandbox:false},
    {attemptPhase:"ACCEPTED"},{supplierRequestSent:true},{reservedVnd:0},
    {reservedVnd:1.5},{chargedVnd:1000},{refundedVnd:1},{hasUpstreamId:true},
  ]) assert.equal(smmCanReviewUnknown({...order,...patch}),false)
})
test("two-person approval requires distinct admins and EXACT decision plus evidence", () => {
  const base = { proposerId:first,approverId:second,state:"PENDING",savedDecision:"ACCEPTED",
    confirmedDecision:"ACCEPTED",savedEvidenceRef:"QA-TESTCASE_2026_001",
    confirmedEvidenceRef:"QA-TESTCASE_2026_001" }
  assert.equal(smmCanApproveUnknownReview(base),true)
  for (const patch of [ {approverId:first}, {approverId:first.toUpperCase()},
    {state:"APPROVED"}, {confirmedDecision:"REJECTED"},
    {confirmedEvidenceRef:"QA-OTHER_CASE_2026"}, {approverId:"invalid"} ]) {
    assert.equal(smmCanApproveUnknownReview({...base,...patch}),false)
  }
})
test("review schema is one decision per order and has a two-person audit trail", () => {
  const source = read("src/models/smm-dispatch-review.model.ts")
  assert.match(source,/schema\.index\(\{ orderId: 1 \}, \{ unique: true \}\)/)
  for(const x of ["proposedBy", "approvedBy", "evidenceDigest", "resolvedAt", '"PENDING"', '"APPROVED"']) {
    assert.ok(source.includes(x), `missing ${x}`)
  }
})
test("review service verifies both users are admins, checks durable hold, then atomically updates settlement and audit", () => {
  const source = read("src/services/smm/unknown-review-qa.service.ts")
  for (const r of [/admin: 1, banned: 0/,/assertDispatchQaGate\(\)/, /smmUnknownReviewQaAllowed\(/,
    /withTransaction\(/, /requireUnknown\(/, /businessKey: `smm:\$\{orderId\}:RESERVE`/,
    /SmmWalletOperation\.create\(/, /LogBalance\.create\(/,
    /review\.approvedBy = adminId/, /order\.pollPausedForReview = true/,
    /review\.state = "APPROVED"/]) assert.match(source,r)
  assert.doesNotMatch(source, /callSmmProvider|fetch\(|https\.request|axios\./)
})
test("all QA settlement flags default off and no request handler imports review service", () => {
  assert.match(read(".env.example"),/SMM_UNKNOWN_REVIEW_QA_ENABLED=false/)
  const preflight = read("scripts/smm-unknown-review-qa-preflight.ts")
  assert.match(preflight,/STAGING_READ_ONLY/)
  assert.match(preflight,/smm_dispatch_reviews/)
  assert.doesNotMatch(preflight,/createIndex|insertOne|updateOne|deleteOne|dropIndex/)
  for (const file of [ "src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts",
    "src/app/api/v2/route.ts", "src/app/api/internal/smm/poll-status/route.ts",
    "src/services/smm/status-scheduler.service.ts" ]) {
    assert.doesNotMatch(read(file),/unknown-review-qa\.service|qaApproveUnknownSmmResolution|qaProposeUnknownSmmResolution/)
  }
})
