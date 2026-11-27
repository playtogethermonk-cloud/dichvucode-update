import test from "node:test"
import assert from "node:assert/strict"
import { smmMode, canBrowseSmm, canDispatchSmm, decimalUnits, calculateSmmQuote, normalizedProviderEndpoint, safeProviderService } from "../src/lib/smm/core.ts"

test("feature flag is disabled by default and mock never dispatches", () => {
  assert.equal(smmMode(undefined), "disabled")
  assert.equal(smmMode("LIVE"), "disabled")
  assert.equal(smmMode("mock"), "mock")
  assert.equal(canBrowseSmm("disabled"), false)
  assert.equal(canDispatchSmm("mock", true), false)
  assert.equal(canDispatchSmm("live", false), false)
  assert.equal(canDispatchSmm("live", true), true)
})
test("precise provider price per 1000 with markup and ceiling", () => {
  assert.equal(calculateSmmQuote({ sourceRatePerThousand: "0.5", fxVndPerCurrency: "25000", quantity: 1000, markupBps: 2000 }), 15000)
  assert.equal(calculateSmmQuote({ sourceRatePerThousand: "0.5", fxVndPerCurrency: "25000", quantity: 1, markupBps: 2000 }), 15)
  assert.equal(calculateSmmQuote({ sourceRatePerThousand: "0.00000001", fxVndPerCurrency: "25000", quantity: 1000, markupBps: 0 }), 1)
  assert.equal(calculateSmmQuote({ sourceRatePerThousand: "1.23456789", fxVndPerCurrency: "25000.25", quantity: 1800, markupBps: 2500 }), 69446)
})
test("source prices never accept scientific notation, signed numbers or invalid amounts", () => {
  assert.equal(decimalUnits("1.123456789012"), 1123456789012n)
  for (const price of ["1e3", "-1", "2.1234567890123", "", "NaN", "1.2.3"]) assert.throws(() => decimalUnits(price))
  for (const qty of [0, -1, 1.5, Number.MAX_SAFE_INTEGER+1]) assert.throws(() => calculateSmmQuote({ sourceRatePerThousand: "1", fxVndPerCurrency: "25000", quantity: qty, markupBps: 0 }))
})
test("provider URL requires HTTPS host exact allowlist and strips root to /api/v2", () => {
  assert.equal(normalizedProviderEndpoint("https://smm.example/", ["smm.example"]).pathname, "/api/v2")
  assert.equal(normalizedProviderEndpoint("https://smm.example/custom/api", ["smm.example"]).pathname, "/custom/api")
  for (const url of ["http://smm.example", "https://smm.example.evil.test", "https://user:pass@smm.example", "https://smm.example:444", "https://smm.example?token=x", "https://127.0.0.1/api/v2", "https://localhost/api/v2"]) assert.throws(() => normalizedProviderEndpoint(url, ["smm.example"]))
})
test("malformed supplier records are rejected before synchronization", () => {
  assert.deepEqual(safeProviderService({ service: 101, name: "Test", category: "Social", rate: "0.001", min: 10, max: 1000, type: "Default" }).externalId, "101")
  for (const record of [{}, { service: 1, name: "X", rate: "-1", min: 1, max: 2 }, { service: 1, name: "X", rate: "1", min: 20, max: 10 }]) assert.throws(() => safeProviderService(record))
})

test("provider address policy rejects metadata/private and documentation IPs", async () => {
  const { publicProviderIp } = await import("../src/lib/smm/network.ts")
  for (const ip of ["127.0.0.1", "10.0.0.1", "172.16.4.5", "192.168.1.1", "169.254.169.254", "100.64.1.2", "192.0.2.22", "198.51.100.22", "203.0.113.4", "::1", "fc00::1", "fe80::1", "2001:db8::4"]) {
    assert.equal(publicProviderIp(ip), false, ip)
  }
  assert.equal(publicProviderIp("8.8.8.8"), true)
  assert.equal(publicProviderIp("2606:4700:4700::1111"), true)
})
