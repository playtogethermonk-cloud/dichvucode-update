import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  smmFinanceQaAllowed, smmQaRequestFingerprint,
  smmQaTerminalDecision, smmQaSafeVnd,
} from "../src/lib/smm/staging-finance.ts"

const allowed = {
  nodeEnv: "development", smmMode: "mock",
  financeFlag: "STAGING_ONLY_I_ACCEPT", checkoutFlag: "false",
  stagingDbName: "vnhost_smm_staging", connectedDbName: "vnhost_smm_staging",
}

test("QA wallet is OFF by default and impossible in production", () => {
  assert.equal(smmFinanceQaAllowed({}), false)
  assert.equal(smmFinanceQaAllowed(allowed), true)
  for (const change of [
    { nodeEnv: "production" }, { smmMode: "live" },
    { financeFlag: "true" }, { checkoutFlag: "true" },
    { stagingDbName: "vnhost_production", connectedDbName: "vnhost_production" },
    { connectedDbName: "other_staging" }, { stagingDbName: "vnhost_smm_staging_backup" },
  ]) assert.equal(smmFinanceQaAllowed({ ...allowed, ...change }), false)
})

test("same intent yields stable hash, changed link/quantity changes hash", () => {
  const input = { userId: "a".repeat(24), serviceId: "b".repeat(24), quantity: 123,
    targetLink: "https://example.com/post?a=1" }
  const hash = smmQaRequestFingerprint(input)
  assert.match(hash, /^[a-f0-9]{64}$/)
  assert.equal(hash, smmQaRequestFingerprint({ ...input, targetLink: "https://example.com/post?a=1#fragment" }))
  assert.notEqual(hash, smmQaRequestFingerprint({ ...input, quantity: 124 }))
  assert.notEqual(hash, smmQaRequestFingerprint({ ...input, targetLink: "https://example.com/post?a=2" }))
  assert.throws(() => smmQaRequestFingerprint({ ...input, userId: "invalid" }))
  assert.throws(() => smmQaRequestFingerprint({ ...input, targetLink: "http://example.com" }))
})

test("terminal decisions strictly enforce full/partial/no-refund", () => {
  assert.deepEqual(smmQaTerminalDecision(100, "COMPLETED", 0), { status: "COMPLETED", refundVnd: 0 })
  assert.deepEqual(smmQaTerminalDecision(100, "CANCELED", 100), { status: "CANCELED", refundVnd: 100 })
  assert.deepEqual(smmQaTerminalDecision(100, "PARTIAL", 99), { status: "PARTIAL", refundVnd: 99 })
  for (const [status, refund] of [
    ["CANCELED", 99], ["CANCELED", 101], ["PARTIAL", 0],
    ["PARTIAL", 100], ["COMPLETED", 1], ["PARTIAL", -1], ["CANCELED", 1.5],
  ]) assert.throws(() => smmQaTerminalDecision(100, status, refund))
  assert.throws(() => smmQaTerminalDecision(0, "COMPLETED", 0))
  assert.throws(() => smmQaTerminalDecision(Number.MAX_SAFE_INTEGER+1, "COMPLETED", 0))
})

test("reservation amounts require positive, safe VND integer", () => {
  assert.equal(smmQaSafeVnd(123),123)
  for (const n of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER]) assert.throws(()=>smmQaSafeVnd(n))
})

test("QA finance is not reachable by customer, admin, or public API routes", () => {
  const base = new URL("../", import.meta.url)
  for (const path of ["src/trpc/routers/smm.router.ts", "src/trpc/routers/admin-smm.router.ts", "src/app/api/v2/route.ts"]) {
    const src = readFileSync(new URL(path,base), "utf8")
    assert.doesNotMatch(src, /qaReserveSmmOrder|qaResolveSmmReservation|qaFinishSmmOrder|staging-finance\.service/)
  }
})

test("transactional source has no supplier write calls and persists money + journal + log", () => {
  const src = readFileSync(new URL("../src/services/smm/staging-finance.service.ts", import.meta.url), "utf8")
  assert.doesNotMatch(src, /callSmmProvider|provider-client|fetch\(|axios\./)
  assert.match(src, /withTransaction/g)
  assert.match(src, /SmmWalletOperation\.create/g)
  assert.match(src, /LogBalance\.create/g)
  assert.match(src, /SmmOrder\.create/g)
  assert.match(src, /User\.findOneAndUpdate/g)
  assert.match(src, /\$expr/)
  assert.match(src, /unique index/i)
})
