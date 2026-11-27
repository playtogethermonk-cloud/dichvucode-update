import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { buildSmmReport, SMM_REPORT_STATES } from "../src/lib/smm/report.ts"
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const order = (id, status, reservedVnd, chargedVnd, refundedVnd, pricingSnapshot) => ({
  id, providerId: "prov-a", status, quantity: 1000, reservedVnd, chargedVnd, refundedVnd, pricingSnapshot,
})
const entry = (id, kind, amountVnd) => ({ orderId: id, kind, amountVnd, status: "APPLIED" })

test("C10 aggregates confirmed wallet amounts and separates indicative supplier costs", () => {
  const report = buildSmmReport([
    order("1", "COMPLETED", 1200, 1200, 0, { ratePerThousand: "1", fxVndPerCurrency: "1000" }),
    order("2", "PROCESSING", 500, 500, 0, { ratePerThousand: "1", fxVndPerCurrency: "1000" }),
    order("3", "UNKNOWN_UPSTREAM", 700, 0, 0, null),
  ], [entry("1", "RESERVE", 1200), entry("1", "CAPTURE", 1200),
    entry("2", "RESERVE", 500), entry("2", "CAPTURE", 500), entry("3", "RESERVE", 700)])
  assert.equal(report.totals.orders, 3)
  assert.equal(report.totals.chargedVnd, 1700)
  assert.equal(report.totals.outstandingHeldVnd, 700)
  assert.equal(report.totals.netCollectedVnd, 1700)
  assert.equal(report.totals.estimatedCostCompletedVnd, 1000)
  assert.equal(report.totals.estimatedMarginCompletedVnd, 200)
  assert.equal(report.totals.estimatedCostOrders, 1)
  assert.equal(report.totals.unknownCostOrders, 2)
  assert.equal(report.totals.unknownUpstreamOrders, 1)
  assert.equal(report.totals.journalMismatchOrders, 0)
  assert.equal(report.providers[0].orders, 3)
  assert.equal(report.providers[0].estimatedCostCompletedVnd, 1000)
  assert.equal(report.providers[0].estimatedMarginCompletedVnd, 200)
})

test("C10 does not misrepresent partial/canceled supplier cost as verified profit", () => {
  const report = buildSmmReport([
    order("1", "PARTIAL", 1000, 1000, 300, { ratePerThousand: "1", fxVndPerCurrency: "1000" }),
    order("2", "CANCELED", 1000, 0, 0, { ratePerThousand: "1", fxVndPerCurrency: "1000" }),
  ], [entry("1", "RESERVE", 1000), entry("1", "CAPTURE", 1000), entry("1", "REFUND", 300),
    entry("2", "RESERVE", 1000), entry("2", "RELEASE", 1000)])
  assert.equal(report.totals.netCollectedVnd, 700)
  assert.equal(report.totals.estimatedCostCompletedVnd, 0)
  assert.equal(report.totals.unknownCostOrders, 2)
  assert.equal(report.totals.journalMismatchOrders, 0)
})

test("C10 identifies missing wallet journal and rejects unsafe money values", () => {
  assert.equal(buildSmmReport([order("x", "COMPLETED", 1000, 1000, 0, null)], []).totals.journalMismatchOrders, 1)
  assert.equal(buildSmmReport([order("x", "PARTIAL", 1000, 900, 1000, null)], []).totals.journalMismatchOrders, 1)
  assert.throws(() => buildSmmReport([order("x", "COMPLETED", 1000, Number.POSITIVE_INFINITY, 0, null)], []))
  assert.throws(() => buildSmmReport([order("x", "COMPLETED", Number.MAX_SAFE_INTEGER + 1, 0, 0, null)], []))
})

test("C10 admin-only, bounded and QA-separated; no automatic wallet mutation", () => {
  assert.ok(SMM_REPORT_STATES.includes("UNKNOWN_UPSTREAM"))
  const r = source("src/trpc/routers/admin-smm.router.ts")
  assert.match(r, /financeReport: adminProcedure/)
  const s = source("src/services/smm/report.service.ts")
  assert.match(s, /smmReportEnabled\(process\.env\.SMM_REPORTS_ENABLED\)/)
  assert.match(s, /qaSandbox: input\.dataScope === "qa"/)
  assert.match(s, /limit\(2001\)/)
  assert.match(s, /isAuditedProfit: false/)
  assert.doesNotMatch(s, /\b(?:updateOne|findOneAndUpdate|create|deleteMany)\s*\(/)
  assert.match(source(".env.example"), /SMM_REPORTS_ENABLED=false/)
})
