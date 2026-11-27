import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { smmFinanceQaAllowed, smmQaTerminalDecision } from "../src/lib/smm/staging-finance.ts"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit.ts"

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
const smoke = read("scripts/smm-p26-concurrency-rollback-smoke.ts")
const finance = read("src/services/smm/staging-finance.service.ts")

test("P26: explicit user opt-in before any staging DB connection", () => {
  assert.match(smoke, /process\.argv\[2\] !== "--execute"/)
  assert.match(smoke, /STAGING_P26_WRITES_ARE_OK/)
  assert.match(smoke, /STAGING_P26_ROLLBACK_IS_OK/)
  assert.ok(smoke.indexOf("SMM_P26_RACE_ACK") < smoke.indexOf("await assertDispatchQaGate()"))
  assert.match(smoke, /process\.env\.SMM_CHECKOUT_ENABLED === "false"/)
  assert.match(smoke, /process\.env\.NODE_ENV === "development"/)
  assert.equal(smmFinanceQaAllowed({ nodeEnv:"production", smmMode:"mock",
    financeFlag:"STAGING_ONLY_I_ACCEPT", checkoutFlag:"false",
    stagingDbName:"vnhost_smm_staging", connectedDbName:"vnhost_smm_staging" }), false)
})
test("P26: deliberately abort AFTER wallet, order and ledger inserts", () => {
  const wallet = finance.indexOf("const updated = await User.findOneAndUpdate")
  const order = finance.indexOf("await SmmOrder.create")
  const operation = finance.indexOf("await SmmWalletOperation.create")
  const failpoint = finance.indexOf("throw new Error(\"P26_FORCED_ROLLBACK_AFTER_LEDGER\")")
  assert.ok(wallet >= 0 && order > wallet && operation > order && failpoint > operation)
  assert.match(finance, /input\.qaAbortAfterLedgerWrite &&[\s\S]*SMM_P26_ROLLBACK_PROBE_ACK/)
  assert.match(finance, /session\.withTransaction/)
})
test("P26: stages concurrent identical intents and verifies just one order and journal", () => {
  assert.match(smoke, /Promise\.allSettled\(\[qaReserveSmmOrder\(input\), qaReserveSmmOrder\(input\)\]\)/)
  assert.match(smoke, /SmmOrder\.countDocuments\(\{ userId, clientIdempotencyKey: key \}\)/)
  assert.match(smoke, /assert\(count === 1/)
  assert.match(smoke, /after\.reservedMoney - before\.reservedMoney === retry\.reservedVnd/)
})
test("P26: races distinct requests on same idempotency key and rejects losing intent", () => {
  assert.match(smoke, /Promise\.allSettled\(\[qaReserveSmmOrder\(first\), qaReserveSmmOrder\(second\)\]\)/)
  assert.match(smoke, /conflicting-reserve-race/)
  assert.match(smoke, /qaReserveSmmOrder\(losingInput\)/)
})
test("P26: rollback probe checks the wallet and no persistent order", () => {
  assert.match(smoke, /qaAbortAfterLedgerWrite: true/)
  assert.match(smoke, /SmmOrder\.countDocuments\(\{ userId, clientIdempotencyKey: key \}\) === 0/)
  assert.match(smoke, /sameWallet\(await snapshotWallet\(userId\), before/)
})
test("P26: two concurrent second approvals cannot capture twice", () => {
  assert.match(smoke, /qaApproveUnknownSmmResolution\(approval\), qaApproveUnknownSmmResolution\(approval\)/)
  assert.match(smoke, /ops\.filter\(x => x\.kind === operation\)\.length === 1/)
  assert.match(smoke, /await verifyLedger\(reserved\.orderId, userId\)/)
  assert.match(smoke, /"ACCEPTED"\)\)/)
  assert.match(smoke, /"REJECTED"\)\)/)
})
test("P26: QA staging only, no provider dispatch or public mutation route", () => {
  for (const file of ["src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts",
    "src/app/api/v2/route.ts", "src/services/smm/status-scheduler.service.ts"]) {
    assert.doesNotMatch(read(file), /qaAbortAfterLedgerWrite|smm-p26-concurrency-rollback-smoke/)
  }
  assert.doesNotMatch(smoke, /callSmmProvider|https\.request|fetch\(|axios\.|\.post\(/)
  const provider = read("src/services/smm/provider-client.ts")
  assert.match(provider, /action !== "services" && action !== "balance"/)
})
test("P26: existing ledger audit rejects duplicate captures or missing reserves", () => {
  const base = { qaSandbox:true, status:"PROCESSING", reservedVnd:1234, chargedVnd:1234, refundedVnd:0 }
  const reserve = { kind:"RESERVE", amountVnd:1234,status:"APPLIED" }
  const capture = { kind:"CAPTURE", amountVnd:1234,status:"APPLIED" }
  assert.deepEqual(auditSmmQaLedger(base, [reserve,capture],{amount:1234,status:"consumed"}), [])
  assert.ok(auditSmmQaLedger(base,[reserve,capture,capture],{amount:1234,status:"consumed"}).includes("JOURNAL_CAPTURE"))
  assert.ok(auditSmmQaLedger(base,[capture],{amount:1234,status:"consumed"}).includes("JOURNAL_RESERVE"))
  assert.deepEqual(smmQaTerminalDecision(1234,"PARTIAL",234),{status:"PARTIAL",refundVnd:234})
})
test("P26: script is opt-in and does not change default checkout flags", () => {
  const pkg = JSON.parse(read("package.json"))
  assert.equal(pkg.scripts["smm:smoke:race:staging"],"tsx scripts/smm-p26-concurrency-rollback-smoke.ts")
  const env = read(".env.example")
  assert.match(env,/SMM_CHECKOUT_ENABLED=false/)
  assert.match(env,/SMM_FINANCE_QA_ENABLED=false/)
})
