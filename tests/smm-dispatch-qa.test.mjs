import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  smmDispatchQaAllowed, smmQaCanPrepareDispatch, smmQaDispatchResult,
} from "../src/lib/smm/dispatch-qa.ts"
import { smmFinanceQaAllowed } from "../src/lib/smm/staging-finance.ts"

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const config = {
  nodeEnv: "development", smmMode: "mock",
  financeFlag: "STAGING_ONLY_I_ACCEPT", checkoutFlag: "false",
  stagingDbName: "vnhost_smm_staging", connectedDbName: "vnhost_smm_staging",
  dispatchFlag: "STAGING_ONLY_I_ACCEPT",
}

test("dispatch simulator denied unless staging finance AND dispatch flags are explicitly acknowledged", () => {
  assert.equal(smmDispatchQaAllowed({}), false)
  assert.equal(smmDispatchQaAllowed(config), true)
  for (const change of [
    { nodeEnv: "production" }, { smmMode: "live" }, { smmMode: "disabled" },
    { financeFlag: "true" }, { checkoutFlag: "true" },
    { stagingDbName: "vnhost_prod", connectedDbName: "vnhost_prod" },
    { stagingDbName: "vnhost_smm_staging", connectedDbName: "vnhost_prod" },
    { dispatchFlag: "true" }, { dispatchFlag: "false" }, { dispatchFlag: undefined },
  ]) assert.equal(smmDispatchQaAllowed({ ...config, ...change }), false)
})

test("dispatch QA reuses exactly the core finance staging boundary", () => {
  assert.equal(smmFinanceQaAllowed(config), true)
  const examples = [
    { nodeEnv: "production" }, { smmMode: "live" }, { checkoutFlag: "true" },
    { financeFlag: undefined }, { stagingDbName: "production" },
    { connectedDbName: "unrelated" }, { stagingDbName: undefined },
  ]
  for (const patch of examples) {
    const candidate = { ...config, ...patch }
    assert.equal(smmDispatchQaAllowed(candidate), smmFinanceQaAllowed(candidate))
  }
})

test("submission intent only claims an intact, uncharged, reserved sandbox order", () => {
  const eligible = { status: "RESERVED", qaSandbox: true, hasUpstreamId: false,
    reservedVnd: 1000, chargedVnd: 0, refundedVnd: 0 }
  assert.equal(smmQaCanPrepareDispatch(eligible), true)
  for (const change of [
    { status: "PROCESSING" }, { status: "SUBMITTING" }, { status: "UNKNOWN_UPSTREAM" },
    { status: "CANCELED" }, { qaSandbox: false }, { hasUpstreamId: true },
    { reservedVnd: 0 }, { reservedVnd: -1 }, { reservedVnd: 2.5 },
    { chargedVnd: 1000 }, { refundedVnd: 1 },
  ]) assert.equal(smmQaCanPrepareDispatch({ ...eligible, ...change }), false)
})

test("accepted provider simulation becomes PROCESSING; rejected is never captured", () => {
  assert.deepEqual(smmQaDispatchResult("PREPARED", "ACCEPTED"),
    { orderStatus: "PROCESSING", retry: false, idempotent: false })
  assert.deepEqual(smmQaDispatchResult("PREPARED", "REJECTED"),
    { orderStatus: "REJECTED", retry: false, idempotent: false })
  assert.deepEqual(smmQaDispatchResult("PREPARED", "UNKNOWN"),
    { orderStatus: "UNKNOWN_UPSTREAM", retry: false, idempotent: false })
})

test("duplicate outcomes are no-op; UNKNOWN cannot be retried as accepted/rejected", () => {
  for (const phase of ["ACCEPTED", "REJECTED", "UNKNOWN"]) {
    const repeated = smmQaDispatchResult(phase, phase)
    assert.equal(repeated.idempotent, true)
    assert.equal(repeated.retry, false)
  }
  for (const [phase, outcome] of [
    ["UNKNOWN", "ACCEPTED"], ["UNKNOWN", "REJECTED"],
    ["ACCEPTED", "UNKNOWN"], ["ACCEPTED", "REJECTED"],
    ["REJECTED", "ACCEPTED"],
  ]) assert.throws(() => smmQaDispatchResult(phase, outcome), /đối soát thủ công/)
})

test("sandbox dispatch has durable unique intent and atomic wallet/bookkeeping transaction", () => {
  const model = read("src/models/smm-dispatch-attempt.model.ts")
  const service = read("src/services/smm/dispatch-qa.service.ts")
  assert.match(model, /schema\.index\(\{ orderId: 1 \}, \{ unique: true \}\)/)
  assert.match(model, /schema\.index\(\{ attemptToken: 1 \}, \{ unique: true \}\)/)
  assert.match(service, /withTransaction/)
  assert.match(service, /assertStagingGate\(\)/)
  assert.match(service, /smmDispatchQaAllowed/)
  assert.match(service, /SmmWalletOperation\.create/)
  assert.match(service, /LogBalance\.create/)
  assert.match(service, /order\.pollPausedForReview = true/)
  assert.match(service, /order\.status = "SUBMITTING"/)
  assert.doesNotMatch(service, /callSmmProvider|provider-client|https\.request|fetch\(|axios\./)
  assert.match(read(".env.example"), /SMM_DISPATCH_QA_ENABLED=false/)
})

test("no customer, admin, agency, scheduled or public API route can invoke QA dispatch", () => {
  for (const path of [
    "src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts",
    "src/app/api/v2/route.ts", "src/app/api/internal/smm/poll-status/route.ts",
    "src/services/smm/status-scheduler.service.ts",
  ]) {
    const source = read(path)
    assert.doesNotMatch(source, /qaPrepareSmmDispatch|qaSimulateSmmDispatchResult|dispatch-qa\.service/)
  }
})
