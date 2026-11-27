import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  normalizeSmmUpstreamStatus, parseSmmUpstreamObservation, smmObservationFingerprint,
  smmStatusReview, smmStatusPollEnabled,
} from "../src/lib/smm/provider-status.ts"
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")

test("provider status aliases and unknown never turn into financial terminal status", () => {
  assert.equal(normalizeSmmUpstreamStatus("In progress"), "PROCESSING")
  assert.equal(normalizeSmmUpstreamStatus("CancelLed"), "CANCELED")
  assert.equal(normalizeSmmUpstreamStatus("Partial"), "PARTIAL")
  assert.equal(normalizeSmmUpstreamStatus("Completed"), "COMPLETED")
  assert.equal(normalizeSmmUpstreamStatus("unexpected status"), "UNKNOWN")
})
test("observation parses only safe provider fields; never includes extra data", () => {
  const parsed = parseSmmUpstreamObservation({ status: "Completed", start_count: "0", remains: "7", charge: "1.25", currency: "usd", apiKey: "SECRET", debug: { accessToken: "SECRET" } })
  assert.deepEqual(parsed, { upstreamStatus: "COMPLETED", startCount: 0, remains: 7, charge: "1.25", currency: "USD" })
  assert.doesNotMatch(JSON.stringify(parsed), /SECRET/)
  assert.equal(parseSmmUpstreamObservation({ status: "Pending", remains: "-1", start_count: "1e9", charge: "-50", currency: "x" }).remains, null)
  assert.throws(() => parseSmmUpstreamObservation({ status: "Pending", error: "Invalid API key SECRET" }), /NCC từ chối/)
  assert.throws(() => parseSmmUpstreamObservation([{}, {}]), /không hợp lệ/)
})
test("fingerprint deduplicates repeated observations and changes only with safe fields", () => {
  const id = "507f1f77bcf86cd799439011"
  const a = parseSmmUpstreamObservation({ status: "Pending", remains: 10 })
  const b = parseSmmUpstreamObservation({ status: "Pending", remains: 10, unexpected: "ignored" })
  const c = parseSmmUpstreamObservation({ status: "Pending", remains: 9 })
  assert.equal(smmObservationFingerprint(id, a), smmObservationFingerprint(id, b))
  assert.notEqual(smmObservationFingerprint(id, a), smmObservationFingerprint(id, c))
  assert.notEqual(smmObservationFingerprint(id, a, "PROCESSING"), smmObservationFingerprint(id, a, "COMPLETED"))
  assert.throws(() => smmObservationFingerprint("invalid", a))
})
test("terminal disagreement, failures and unknowns are REVIEW and cannot settle wallets", () => {
  assert.equal(smmStatusReview("PROCESSING", "COMPLETED"), "REVIEW")
  assert.equal(smmStatusReview("COMPLETED", "PROCESSING"), "REVIEW")
  assert.equal(smmStatusReview("PROCESSING", "FAILED"), "REVIEW")
  assert.equal(smmStatusReview("PROCESSING", "UNKNOWN"), "REVIEW")
  assert.equal(smmStatusReview("COMPLETED", "COMPLETED"), "MATCHED")
  assert.equal(smmStatusReview("PROCESSING", "PENDING"), "TRACK")
})
test("manual status polling off by default and always off during checkout", () => {
  assert.equal(smmStatusPollEnabled({ mode: "live", flag: "true", checkout: "false" }), true)
  assert.equal(smmStatusPollEnabled({ mode: "live", flag: "false", checkout: "false" }), false)
  assert.equal(smmStatusPollEnabled({ mode: "mock", flag: "true", checkout: "false" }), false)
  assert.equal(smmStatusPollEnabled({ mode: "live", flag: "true", checkout: "true" }), false)
  assert.equal(smmStatusPollEnabled({ mode: "live", flag: "true" }), false)
})
test("service is observation-only, no wallet or canonical order status writes", () => {
  const service = read("src/services/smm/reconciliation.service.ts")
  assert.match(service, /callSmmProvider\(provider, "status"/)
  assert.match(service, /SmmProviderObservation\.updateOne/)
  assert.doesNotMatch(service, /import\s+\{[^}]*\b(?:User|LogBalance|SmmWalletOperation)\b[^}]*\}/)
  assert.doesNotMatch(service, /\$set:\s*\{\s*status:/)
  assert.match(service, /pollLeaseUntil/)
  const route = read("src/trpc/routers/admin-smm.router.ts")
  assert.match(route, /pollProviderStatus:\s*adminProcedure/)
  assert.match(read(".env.example"), /SMM_STATUS_RECONCILIATION_ENABLED=false/)
})
