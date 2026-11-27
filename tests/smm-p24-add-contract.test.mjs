import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  canonicalSmmUpstreamOrderId, classifySmmAddResponse,
  classifySmmAddTransportFailure, smmMockAddClassification,
} from "../src/lib/smm/upstream-add-protocol.ts"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")

test("P24: valid add responses are recognized, no unsafe retries", () => {
  for (const raw of [123, "123", " 123 ", "Upstream_24"] ) {
    assert.equal(classifySmmAddResponse({ order: raw }).outcome, "ACCEPTED")
    assert.equal(classifySmmAddResponse({ order: raw }).mayRetry, false)
  }
  assert.equal(canonicalSmmUpstreamOrderId(9007199254740992), null)
})

test("P24: malformed responses and invalid IDs MUST NOT be called rejected", () => {
  for (const raw of [null, {}, [], "OK", { order: 0 }, { order: -1 },
    { order: 1.5 }, { order: "0" }, { order: "../../etc/passwd" },
    { order: "1", error: "possibly accepted" }, { error: "order maybe created" },
    { status: "success" }]) {
    const result = classifySmmAddResponse(raw)
    assert.equal(result.outcome, "UNKNOWN")
    assert.equal(result.mayRetry, false)
  }
})

test("P24: transport timeout is UNKNOWN without passing through untrusted provider details", () => {
  const result = classifySmmAddTransportFailure(new Error("API-KEY=SECRET / private URL"))
  assert.deepEqual(result, { outcome: "UNKNOWN", reason: "TRANSPORT_FAILURE", mayRetry: false })
  assert.equal(JSON.stringify(result).includes("SECRET"), false)
})

test("P24: mock upstream never pretends an HTTP request was made", () => {
  for (const scenario of ["PANEL_ERROR", "MALFORMED", "TIMEOUT"]) {
    assert.equal(smmMockAddClassification(scenario).outcome, "UNKNOWN")
  }
  assert.equal(smmMockAddClassification("ACCEPTED").outcome, "ACCEPTED")
  assert.equal(smmMockAddClassification("REJECTED_BEFORE_SEND").outcome, "REJECTED")
})

test("P24: synthetic upstream bridge is staging-only; client/cron cannot import it", () => {
  const qa = read("src/services/smm/mock-add-qa.service.ts")
  assert.match(qa, /await assertDispatchQaGate\(\)/)
  assert.match(qa, /qaSimulateSmmDispatchResult/)
  assert.doesNotMatch(qa, /callSmmProvider|fetch\(|https\.request|\.post\(/)
  for (const path of ["src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts",
    "src/app/api/v2/route.ts", "src/services/smm/status-scheduler.service.ts"]) {
    assert.doesNotMatch(read(path), /mock-add-qa\.service|qaApplySyntheticSmmAddReply/)
  }
  const client = read("src/services/smm/provider-client.ts")
  assert.match(client, /action !== "services" && action !== "balance"/)
})

test("P24: e2e staging transaction runner is opt-in, never targets production or supplier HTTP", () => {
  const script = read("scripts/smm-p24-staging-smoke.ts")
  assert.match(script, /STAGING_MUTATIONS_ARE_OK/)
  assert.match(script, /await assertDispatchQaGate\(\)/)
  assert.match(script, /qaReserveSmmOrder/)
  assert.match(script, /qaPrepareSmmDispatch/)
  assert.match(script, /qaApplySyntheticSmmAddReply/)
  assert.match(script, /auditSmmQaLedger/)
  assert.doesNotMatch(script, /callSmmProvider|https\.request|fetch\(|axios/)
})
