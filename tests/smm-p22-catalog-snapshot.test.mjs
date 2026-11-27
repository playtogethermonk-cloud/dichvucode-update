import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  planSmmCatalogSnapshot, SMM_MAX_CATALOG_DROP_BPS,
} from "../src/lib/smm/catalog-snapshot.ts"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
const services = count => Array.from({ length: count }, (_, index) => `service-${index}`)

test("first sync creates services without false deletion alarms", () => {
  const p = planSmmCatalogSnapshot([], ["s1", "s2"])
  assert.deepEqual({ new: p.newServices, absent: p.missing, blocked: p.blocked }, { new: 2, absent: 0, blocked: false })
})
test("normal sync retains old upstream IDs and accepts small explicit removal", () => {
  const old = services(100)
  const incoming = [...old.slice(0, 93), "service-new"]
  const p = planSmmCatalogSnapshot(old, incoming)
  assert.equal(p.missing, 7)
  assert.equal(p.newServices, 1)
  assert.equal(p.missingBps, 700)
  assert.equal(p.blocked, false)
})
test("truncated catalog fails closed and reports bounded deterministic missing sample", () => {
  const p = planSmmCatalogSnapshot(services(1000), services(5))
  assert.equal(p.missing, 995)
  assert.equal(p.blocked, true)
  assert.equal(p.missingSample.length, 12)
  assert.equal(p.reason.includes("995/1000"), true)
})
test("boundary exactly 10 percent passes but above threshold is blocked", () => {
  assert.equal(SMM_MAX_CATALOG_DROP_BPS, 1000)
  assert.equal(planSmmCatalogSnapshot(services(10), services(9)).blocked, false)
  assert.equal(planSmmCatalogSnapshot(services(10), services(8)).blocked, true)
})
test("empty or duplicate supplier responses cannot retire existing catalog", () => {
  assert.throws(() => planSmmCatalogSnapshot(["s1"], []), /rỗng/)
  assert.throws(() => planSmmCatalogSnapshot(["s1"], ["s1", "s1"]), /trùng/)
  assert.throws(() => planSmmCatalogSnapshot(["s1", "s1"], ["s1"]), /trùng/)
  assert.throws(() => planSmmCatalogSnapshot([], ["unsafe url"]), /không hợp lệ/)
})
test("max service count and guard thresholds are bounded", () => {
  assert.throws(() => planSmmCatalogSnapshot([], services(20001)), /20.000/)
  assert.throws(() => planSmmCatalogSnapshot([], ["ok"], -1), /Giới hạn/)
  assert.throws(() => planSmmCatalogSnapshot([], ["ok"], 10001), /Giới hạn/)
})
test("P30 catalog sync rechecks snapshot inside atomic transaction", () => {
  const source = read("src/services/smm/catalog.service.ts")
  assert.match(source, /session\.withTransaction\(async \(\) =>/)
  assert.match(source, /const preview = planSmmCatalogSnapshot\(current\.map/)
  assert.match(source, /if \(preview\.blocked\) throw/)
  const bulk = source.indexOf("await SmmService.bulkWrite(operations")
  const retire = source.indexOf("await SmmService.updateMany({ providerId: input.providerId, available: true")
  assert.ok(bulk > 0 && retire > bulk)
  assert.match(source, /syncLeaseToken: input\.leaseToken/)
  assert.match(source, /ownsLeaseBeforeWrite/)
  assert.match(source, /ownsLeaseBeforeRetirement/)
  assert.match(source, /ordered: true, session/)
  assert.match(source, /\$setOnInsert: \{ providerId: input\.providerId, externalId: s\.externalId, visible: false \}/)
})
test("preview requires SMM admin permission and UI confirmation", () => {
  const router = read("src/trpc/routers/admin-smm.router.ts")
  const ui = read("src/app/adminPanel/smm/page.tsx")
  assert.match(router, /previewSync: adminProcedure\.use/)
  assert.match(router, /preview-sync/)
  assert.match(ui, /Xem trước đồng bộ/)
  assert.match(ui, /catalogPreviews\[p.id\]\?\.blocked === true/)
  assert.match(ui, /window\.confirm/)
})
