import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  smmAftercareQaAllowed, canPrepareSmmQaAftercare,
  parseSmmAftercareAck, syntheticSmmAftercareReply, reconcileSmmAftercareQaResult,
} from "../src/lib/smm/aftercare-protocol.ts"
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
const config = { nodeEnv: "development", smmMode: "mock", checkoutFlag: "false",
  financeFlag: "STAGING_ONLY_I_ACCEPT", dispatchFlag: "STAGING_ONLY_I_ACCEPT",
  stagingDbName: "vnhost_smm_staging", connectedDbName: "vnhost_smm_staging",
  aftercareFlag: "STAGING_ONLY_I_ACCEPT", aftercareAck: "STAGING_P28_AFTERCARE_WRITES_ARE_OK" }
const order = { kind: "CANCEL", qaSandbox: true, orderStatus: "PROCESSING", hasUpstreamId: false,
  supplierRequestSent: false, dispatchPhase: "ACCEPTED", canCancel: true, canRefill: true,
  reservedVnd: 1200, chargedVnd: 1200, refundedVnd: 0 }

test("P28: isolated staging mode only, all gates required", () => {
  assert.equal(smmAftercareQaAllowed(config), true)
  assert.equal(smmAftercareQaAllowed({}), false)
  for (const change of [ {nodeEnv:"production"}, {smmMode:"live"}, {checkoutFlag:"true"},
    {financeFlag:"false"}, {dispatchFlag:"false"}, {aftercareFlag:"false"},
    {aftercareAck:"false"}, {connectedDbName:"vnhost_prod"}, {stagingDbName:"prod"} ]) {
    assert.equal(smmAftercareQaAllowed({...config,...change}), false)
  }
})
test("P28: cancel eligible only for captured synthetic PROCESSING", () => {
  assert.equal(canPrepareSmmQaAftercare(order), true)
  for (const change of [{qaSandbox:false},{orderStatus:"COMPLETED"}, {hasUpstreamId:true},
    {supplierRequestSent:true}, {dispatchPhase:"UNKNOWN"}, {canCancel:false},
    {reservedVnd:0}, {chargedVnd:0}, {chargedVnd:1199}, {refundedVnd:-1},
    {refundedVnd:1201}, {refundedVnd:1.2}]) {
    assert.equal(canPrepareSmmQaAftercare({...order,...change}), false)
  }
})
test("P28: refill requires a completed/partial captured QA order with capability", () => {
  assert.equal(canPrepareSmmQaAftercare({...order,kind:"REFILL",orderStatus:"COMPLETED"}),true)
  assert.equal(canPrepareSmmQaAftercare({...order,kind:"REFILL",orderStatus:"PARTIAL",refundedVnd:300}),true)
  assert.equal(canPrepareSmmQaAftercare({...order,kind:"REFILL",orderStatus:"PROCESSING"}),false)
  assert.equal(canPrepareSmmQaAftercare({...order,kind:"REFILL",orderStatus:"COMPLETED",canRefill:false}),false)
  assert.equal(canPrepareSmmQaAftercare({...order,kind:"UNKNOWN",orderStatus:"COMPLETED"}),false)
})
test("P28: recognize only explicit cancel/refill acknowledgments", () => {
  assert.deepEqual(parseSmmAftercareAck("CANCEL",{cancel:1}),{result:"ACCEPTED",reference:null})
  assert.deepEqual(parseSmmAftercareAck("CANCEL",{cancel:"1"}),{result:"ACCEPTED",reference:null})
  assert.deepEqual(parseSmmAftercareAck("CANCEL",{cancel:true}),{result:"ACCEPTED",reference:null})
  assert.deepEqual(parseSmmAftercareAck("REFILL",{refill:22}),{result:"ACCEPTED",reference:"22"})
  assert.deepEqual(parseSmmAftercareAck("REFILL",{refill:" 123 "}),{result:"ACCEPTED",reference:"123"})
})
test("P28: provider error, malformed, ambiguous and secret-like IDs are UNKNOWN", () => {
  for (const raw of [null, [], "OK", {}, {cancel:0}, {cancel:"ok"},
    {error:"error"}, {error:"error",cancel:1}, {error:"error",refill:123},
    {refill:0}, {refill:"01"}, {refill:-1}, {refill:1.2},
    {refill:"123<script>"}, {refill:"1".repeat(21)}]) {
    for (const kind of ["CANCEL","REFILL"]) {
      const parsed=parseSmmAftercareAck(kind,raw)
      if (raw && typeof raw==="object" && "refill" in raw && raw.refill===0) {
        assert.equal(parsed.result,"UNKNOWN")
      } else assert.equal(parsed.result,"UNKNOWN")
      assert.equal(parsed.reference,null)
    }
  }
})
test("P28: outcomes from timeout/provider error always UNKNOWN, no speculative refund", () => {
  for(const kind of ["CANCEL","REFILL"]){
    assert.equal(syntheticSmmAftercareReply(kind,"ACCEPTED").result,"ACCEPTED")
    assert.equal(syntheticSmmAftercareReply(kind,"REJECTED_BEFORE_SEND").result,"REJECTED_BEFORE_SEND")
    for(const scenario of ["TIMEOUT","PANEL_ERROR","MALFORMED"]){
      assert.equal(syntheticSmmAftercareReply(kind,scenario).result,"UNKNOWN")
    }
  }
})
test("P28: a prepared outcome is one-way and any conflicting retry is rejected", () => {
  for(const outcome of ["ACCEPTED","REJECTED_BEFORE_SEND","UNKNOWN"]){
    assert.deepEqual(reconcileSmmAftercareQaResult("PREPARED",outcome),{phase:outcome,idempotent:false,retry:false})
    assert.deepEqual(reconcileSmmAftercareQaResult(outcome,outcome),{phase:outcome,idempotent:true,retry:false})
    for(const other of ["ACCEPTED","REJECTED_BEFORE_SEND","UNKNOWN"].filter(x=>x!==outcome)) {
      assert.throws(()=>reconcileSmmAftercareQaResult(outcome,other),/đối soát/)
    }
  }
})
test("P28: DB unique intent per kind/order, and CAS on PREPARED", () => {
  const model=read("src/models/smm-aftercare-qa-attempt.model.ts")
  const service=read("src/services/smm/aftercare-qa.service.ts")
  assert.match(model,/schema\.index\(\{ orderId: 1, kind: 1 \}, \{ unique: true \}\)/)
  assert.match(model,/schema\.index\(\{ attemptToken: 1 \}, \{ unique: true \}\)/)
  assert.match(model,/immutable: true, default: false/)
  assert.match(service,/SmmAftercareQaAttempt\.findOneAndUpdate/)
  assert.match(service,/phase: "PREPARED", supplierRequestSent: false/)
  assert.match(service,/session\.withTransaction/)
  assert.match(service,/assertDispatchQaGate/)
  assert.match(service,/SmmWalletOperation\.findOne/)
  assert.match(service,/SmmDispatchAttempt\.findOne/)
})
test("P28: no provider call, no order change, no money mutation, no public routes", () => {
  const service=read("src/services/smm/aftercare-qa.service.ts")
  const script=read("scripts/smm-p28-aftercare-smoke.ts")
  for(const src of [service,script]){
    assert.doesNotMatch(src,/(?:^|\n)\s*(?:import\s|await\s|return\s|const\s)[^\n]*(?:callSmmProvider|provider-client|https\.request|fetch\(|axios\.)/m)
  }
  assert.doesNotMatch(service,/order\.save|SmmOrder\.findOneAndUpdate|SmmWalletOperation\.create|LogBalance\.create|\$inc:|User\.findOneAndUpdate/)
  for(const route of ["src/trpc/routers/smm.router.ts","src/trpc/routers/admin-smm.router.ts", "src/app/api/v2/route.ts"]){
    assert.doesNotMatch(read(route),/qaPrepareSmmAftercareIntent|qaApplySyntheticSmmAftercareReply|aftercare-qa\.service/)
  }
  assert.match(read(".env.example"),/SMM_AFTERCARE_QA_ENABLED=false/)
  assert.match(read(".env.example"),/SMM_P28_AFTERCARE_ACK=false/)
  assert.match(read("src/services/smm/provider-client.ts"),/action !== "services" && action !== "balance"/)
})
