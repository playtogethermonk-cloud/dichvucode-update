import test from "node:test"
import assert from "node:assert/strict"
import { makeSmmBatchPlan, normalizeSmmTargetLink, sumPlannedVnd, SMM_PLAN_LIMITS } from "../src/lib/smm/batch-plan.ts"
const now = new Date("2026-11-21T09:00:00.000Z")
const basic = { links: ["https://example.com/post/1", "https://example.com/post/2"], quantityPerLink: 101, runs: 2, intervalMinutes: 60, startAt: "2026-11-21T10:00:00.000Z", minQuantity: 10, maxQuantity: 100 }
test("split quantity deterministically, per link; dates UTC", () => {
  const rows = makeSmmBatchPlan(basic, now)
  assert.equal(rows.length, 4)
  assert.deepEqual(rows.map(r => r.quantity), [51, 50, 51, 50])
  assert.equal(rows[1].dueAt, "2026-11-21T11:00:00.000Z")
  assert.equal(rows.filter(r => r.link.endsWith("post/1")).reduce((sum,r)=>sum+r.quantity, 0), 101)
  assert.equal(rows[3].sequence, 4)
})
test("price is calculated separately for each child, roundings do not disappear", () => {
  const rows = makeSmmBatchPlan(basic, now)
  const priced = sumPlannedVnd(rows, q => q + 1)
  assert.equal(priced.totalVnd, 206)
  assert.deepEqual(priced.lines.map(x=>x.priceVnd), [52,51,52,51])
})
test("refuses internal URLs, credentials, non-HTTPS and duplicate canonical URLs", () => {
  for (const s of ["http://example.com/post", "https://127.0.0.1/x", "https://10.0.0.1", "https://user:pass@example.com/x", "javascript:alert(1)", "https://localhost/x", "https://example.com:444/x", "https://[::1]/x"]) assert.throws(() => normalizeSmmTargetLink(s), s)
  assert.throws(() => makeSmmBatchPlan({ ...basic, links: ["https://example.com/x#one", "https://example.com/x#two"] }, now), /trùng/)
})
test("refuses plans violating service min/max per child, bad intervals, invalid dates", () => {
  assert.throws(() => makeSmmBatchPlan({ ...basic, quantityPerLink: 15 }, now), /min\/max/)
  assert.throws(() => makeSmmBatchPlan({ ...basic, quantityPerLink: 201 }, now), /min\/max/)
  assert.throws(() => makeSmmBatchPlan({ ...basic, intervalMinutes: 1 }, now), /ít nhất 5/)
  assert.throws(() => makeSmmBatchPlan({ ...basic, startAt: "2026-02-30T10:00:00.000Z" }, now))
  assert.throws(() => makeSmmBatchPlan({ ...basic, startAt: "2026-11-20T10:00:00.000Z" }, now), /90 ngày/)
  assert.throws(() => makeSmmBatchPlan({ ...basic, startAt: "2027-04-20T10:00:00.000Z" }, now), /90 ngày/)
})
test("hard caps 20 links, 20 runs, 200 orders and 90 day final execution", () => {
  assert.equal(SMM_PLAN_LIMITS.orders, 200)
  assert.throws(() => makeSmmBatchPlan({ ...basic, links: Array.from({length:21}, (_,i)=>`https://example.com/${i}`) }, now), /20/)
  assert.throws(() => makeSmmBatchPlan({ ...basic, runs: 21 }, now), /đợt/)
  assert.throws(() => makeSmmBatchPlan({ ...basic, startAt:"2027-02-17T10:00:00.000Z", runs:20, intervalMinutes:43200, quantityPerLink:1000 }, now), /90 ngày/)
})
test("reject unsafe prices and sums", () => {
  const rows=makeSmmBatchPlan(basic, now)
  assert.throws(()=>sumPlannedVnd(rows, () => -1))
  assert.throws(()=>sumPlannedVnd(rows, () => 1.5))
  assert.throws(()=>sumPlannedVnd(rows, () => Number.MAX_SAFE_INTEGER))
})
