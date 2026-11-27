import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  canonicalLiveTerminalStatus, validateLiveTerminalDecision,
  liveCapturedJournalIntact, liveCaptureBalanceLogIntact, liveTerminalEvidenceHash,
} from "../src/lib/smm/live-terminal-settlement.ts"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const orderId = "a".repeat(24), userId = "b".repeat(24), providerId = "c".repeat(24)
const observationId = "d".repeat(24), evidenceRef = "NCC-REFUND-CASE-2026-001"
const amount = 10000
const j = kind => ({ businessKey: `smm:${orderId}:${kind}`, orderId, userId, kind, status: "APPLIED", amountVnd: amount })
const captureLog = { userId, content: `SMM LIVE CAPTURE ${orderId}`,
  moneyBefore: 19000, moneyChange: -amount, moneyAfter: 9000 }
const validEvidence = { orderId, userId, providerId, observationId, observationHash: "e".repeat(64),
  upstreamOrderId: "54321", upstreamStatus: "PARTIAL", chargedVnd: amount, refundVnd: 3000, evidenceRef }

test("P45.4 terminal mapping permits only four confirmed upstream outcomes", () => {
  assert.equal(canonicalLiveTerminalStatus("COMPLETED"), "COMPLETED")
  assert.equal(canonicalLiveTerminalStatus("PARTIAL"), "PARTIAL")
  assert.equal(canonicalLiveTerminalStatus("CANCELED"), "CANCELED")
  assert.equal(canonicalLiveTerminalStatus("FAILED"), "REJECTED")
  for (const status of ["PROCESSING", "UNKNOWN", "PENDING", "REFUNDED", "", "ERROR"]) {
    assert.throws(() => canonicalLiveTerminalStatus(status))
  }
})
test("P45.4 completed orders never refund, canceled/failed must refund full amount", () => {
  for (const upstreamStatus of ["COMPLETED", "CANCELED", "FAILED"]) {
    const refundVnd = upstreamStatus === "COMPLETED" ? 0 : amount
    const decision = validateLiveTerminalDecision({ upstreamStatus, chargedVnd: amount, refundVnd, evidenceRef })
    assert.equal(decision.refundVnd, refundVnd)
    assert.equal(decision.terminalStatus, upstreamStatus === "FAILED" ? "REJECTED" : upstreamStatus)
    assert.throws(() => validateLiveTerminalDecision({ upstreamStatus, chargedVnd: amount,
      refundVnd: refundVnd === 0 ? amount : 0, evidenceRef }))
  }
})
test("P45.4 partial refunds must be strictly between 0 and captured amount", () => {
  assert.equal(validateLiveTerminalDecision({ upstreamStatus: "PARTIAL", chargedVnd: amount,
    refundVnd: 3000, evidenceRef }).terminalStatus, "PARTIAL")
  for (const refundVnd of [0, amount, amount + 1, -1, 0.01, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => validateLiveTerminalDecision({ upstreamStatus: "PARTIAL",
      chargedVnd: amount, refundVnd, evidenceRef }), String(refundVnd))
  }
})
test("P45.4 refuses malformed evidence reference, unsafe charged and unknown response", () => {
  for (const evidenceRef of ["too-short", "spaces in NCC case", "secret=TOKEN&x", ""]) {
    assert.throws(() => validateLiveTerminalDecision({ upstreamStatus: "CANCELED", chargedVnd: amount,
      refundVnd: amount, evidenceRef }))
  }
  for (const chargedVnd of [0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => validateLiveTerminalDecision({ upstreamStatus: "CANCELED", chargedVnd,
      refundVnd: amount, evidenceRef }))
  }
  assert.throws(() => validateLiveTerminalDecision({ upstreamStatus: "UNKNOWN", chargedVnd: amount,
    refundVnd: 0, evidenceRef }))
})
test("P45.4 validates whole ledger: one RESERVE plus one CAPTURE, never REFUND/RELEASE", () => {
  const input = { orderId, userId, amount, rows: [j("RESERVE"), j("CAPTURE")] }
  assert.equal(liveCapturedJournalIntact(input), true)
  for (const rows of [[], [j("CAPTURE")], [j("RESERVE"), j("RESERVE")],
    [j("RESERVE"), j("CAPTURE"), j("REFUND")],
    [j("RESERVE"), { ...j("CAPTURE"), status: "PENDING" }],
    [j("RESERVE"), { ...j("CAPTURE"), businessKey: "invalid" }],
    [j("RESERVE"), { ...j("CAPTURE"), userId: orderId }],
    [j("RESERVE"), { ...j("CAPTURE"), orderId: userId }],
    [j("RESERVE"), { ...j("CAPTURE"), amountVnd: amount - 1 }]]) {
    assert.equal(liveCapturedJournalIntact({ ...input, rows }), false)
  }
})
test("P45.4 verifies exactly one linked VNHOST capture balance log and its arithmetic", () => {
  const input = { orderId, userId, chargedVnd: amount, rows: [captureLog] }
  assert.equal(liveCaptureBalanceLogIntact(input), true)
  for (const rows of [[], [captureLog, captureLog], [{ ...captureLog, userId: orderId }],
    [{ ...captureLog, moneyBefore: 10000 }], [{ ...captureLog, moneyChange: -1 }],
    [{ ...captureLog, content: `SMM QA CAPTURE ${orderId}` }],
    [{ ...captureLog, moneyAfter: -1000 }]]) {
    assert.equal(liveCaptureBalanceLogIntact({ ...input, rows }), false)
  }
})
test("P45.4 evidence digest binds exact supplier order, observation, refund and account", () => {
  const digest = liveTerminalEvidenceHash(validEvidence)
  assert.match(digest, /^[a-f0-9]{64}$/)
  for (const change of [{ orderId: userId }, { userId: orderId }, { providerId: orderId },
    { observationId: orderId }, { observationHash: "0".repeat(64) }, { upstreamOrderId: "54322" },
    { upstreamStatus: "CANCELED" }, { chargedVnd: 10001 }, { refundVnd: 3001 },
    { evidenceRef: "NCC-REFUND-CASE-2026-002" }]) {
    assert.notEqual(liveTerminalEvidenceHash({ ...validEvidence, ...change }), digest)
  }
})
test("P45.4 production settlement is transactional and never sends supplier requests", () => {
  const service = read("src/services/smm/live-terminal-settlement.service.ts")
  assert.match(service, /session\.withTransaction\(/)
  assert.match(service, /readConcern: \{ level: "snapshot" \}/)
  assert.match(service, /writeConcern: \{ w: "majority" \}/)
  assert.match(service, /isSeparateLiveApprover/)
  assert.match(service, /liveCapturedJournalIntact/)
  assert.match(service, /liveCaptureBalanceLogIntact/)
  assert.match(service, /lastProviderStatus !== observation\.upstreamStatus/)
  assert.match(service, /String\(newest\._id\) !== String\(observationId\)/)
  assert.match(service, /kind: "REFUND"/)
  assert.match(service, /moneyBefore: wallet\.money - refund/)
  assert.match(service, /order\.refundedVnd = refund/)
  assert.match(service, /review\.state = "APPROVED"/)
  assert.doesNotMatch(service, /sendLiveProviderWrite\(|callSmmProvider\(/)
})
test("P45.4 index, admin authorization and API cannot accept spoofed actor", () => {
  const schema = read("src/models/smm-live-terminal-review.model.ts")
  const migration = read("scripts/smm-p45-create-live-indexes.ts")
  const router = read("src/trpc/routers/admin-smm.router.ts")
  assert.match(schema, /schema\.index\(\{ orderId: 1 \}, \{ unique: true \}\)/)
  assert.match(migration, /SmmLiveTerminalReview\.collection\.createIndex/)
  assert.match(router, /proposeLiveTerminalSettlement: adminProcedure/)
  assert.match(router, /approveLiveTerminalSettlement: adminProcedure/)
  assert.match(router, /actorId: String\(ctx\.user\._id\)/)
  assert.match(router, /refundVnd: z\.number\(\)\.int\(\)\.nonnegative\(\)\.max\(Number\.MAX_SAFE_INTEGER\)/)
})
test("P45.4 new environment flag is present, and never enables synthetic QA", () => {
  assert.match(read(".env"), /SMM_LIVE_TERMINAL_SETTLEMENT_ENABLED=true/)
  assert.match(read(".env.example"), /SMM_LIVE_TERMINAL_SETTLEMENT_ENABLED=false/)
  const live = read("src/services/smm/live-terminal-settlement.service.ts")
  assert.doesNotMatch(live, /qaSimulate|SMM_FINANCE_QA_ENABLED/)
})
