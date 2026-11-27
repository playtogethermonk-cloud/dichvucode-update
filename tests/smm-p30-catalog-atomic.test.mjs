import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { smmCatalogQaRollbackProbeAllowed } from "../src/lib/smm/catalog-snapshot.ts"
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")

const safe = { nodeEnv: "development", smmMode: "mock", checkoutFlag: "false",
  qaAck: "STAGING_P30_ROLLBACK_IS_OK", stagingDbName: "vnhost_smm_staging", connectedDbName: "vnhost_smm_staging" }

test("P30 rollback injection requires isolated and explicitly acknowledged staging", () => {
  assert.equal(smmCatalogQaRollbackProbeAllowed(safe), true)
  for (const changed of [
    { nodeEnv: "production" }, { smmMode: "live" }, { checkoutFlag: "true" },
    { qaAck: "false" }, { stagingDbName: "vnhost_production", connectedDbName: "vnhost_production" },
    { connectedDbName: "vnhost_smm_prod" }, { stagingDbName: "vnhost_smm_staging_clone" },
  ]) {
    assert.equal(smmCatalogQaRollbackProbeAllowed({ ...safe, ...changed }), false, JSON.stringify(changed))
  }
})

test("P30 never falls back to incremental catalog writes on a standalone database", () => {
  const source = read("src/services/smm/catalog.service.ts")
  assert.match(source, /if \(!hello\.setName\) throw/)
  assert.match(source, /await assertSmmCatalogTransactionalIndexes\(\)/)
  assert.match(source, /indexes\.some\(index => index\.unique === true/)
  assert.match(source, /\["smm_categories", \["providerId", "externalName"\]\]/)
  assert.match(source, /\["smm_services", \["providerId", "externalId"\]\]/)
  assert.doesNotMatch(source, /Smm(?:Category|Service)\.createIndexes\(/)
})

test("P30 catalog transaction fences ownership before touching categories or services", () => {
  const source = read("src/services/smm/catalog.service.ts")
  const transaction = source.indexOf("session.withTransaction(async")
  const fence = source.indexOf("const ownsLeaseBeforeWrite", transaction)
  const categories = source.indexOf("await SmmCategory.updateOne", transaction)
  const bulk = source.indexOf("await SmmService.bulkWrite", transaction)
  const retire = source.indexOf("await SmmService.updateMany", transaction)
  const finish = source.indexOf("const finished = await SmmProvider.updateOne", transaction)
  assert.ok(transaction >= 0 && transaction < fence && fence < categories && categories < bulk && bulk < retire && retire < finish)
  assert.match(source, /syncLeaseUntil: \{ \$gt: new Date\(\) \}/)
  assert.match(source, /finished\.matchedCount !== 1/)
})

test("P30 writes and retirement all use the same session with majority commit", () => {
  const source = read("src/services/smm/catalog.service.ts")
  assert.match(source, /\{ upsert: true, session \}/)
  assert.match(source, /bulkWrite\(operations, \{ ordered: true, session \}\)/)
  assert.match(source, /externalId: \{ \$nin: input\.incoming\.map\(s => s\.externalId\) \}/)
  assert.match(source, /writeConcern: \{ w: "majority" \}/)
  assert.match(source, /readConcern: \{ level: "snapshot" \}/)
  assert.match(source, /finally \{ await session\.endSession\(\) \}/)
})

test("P30 forced rollback is reached only after services are written and before retirement", () => {
  const source = read("src/services/smm/catalog.service.ts")
  const bulk = source.indexOf("await SmmService.bulkWrite(operations")
  const fail = source.indexOf('if (input.qaAbortAfterServicesWrite) throw new Error("P30_FORCED_CATALOG_ROLLBACK")')
  const retire = source.indexOf("await SmmService.updateMany")
  assert.ok(bulk >= 0 && bulk < fail && fail < retire)
  assert.match(source, /input\.qaAbortAfterServicesWrite && !smmCatalogQaRollbackProbeAllowed/)
  assert.doesNotMatch(source, /adminSyncSmmProvider\([^)]*,[^)]*,/)
})

test("P30 retirement does not depend on same-millisecond Date timestamps", () => {
  const source = read("src/services/smm/catalog.service.ts")
  assert.match(source, /Compare supplier IDs, not timestamps/)
  assert.match(source, /externalId: \{ \$nin: input\.incoming\.map\(s => s\.externalId\) \}/)
  assert.doesNotMatch(source, /lastSyncedAt: \{ \$ne: stamp \}/)
})

test("P30 staging smoke requires explicit gates, synthetic provider and scoped cleanup", () => {
  const source = read("scripts/smm-p30-catalog-atomic-smoke.ts")
  assert.match(source, /SMM_P30_CATALOG_SMOKE_ACK/)
  assert.match(source, /STAGING_P30_FIXTURE_WRITES_ARE_OK/)
  assert.match(source, /smmCatalogQaRollbackProbeAllowed/)
  assert.match(source, /\.invalid\/api\/v2/)
  assert.match(source, /enabled: false/)
  assert.match(source, /await SmmService\.deleteMany\(\{ providerId \}\)/)
  assert.match(source, /await SmmCategory\.deleteMany\(\{ providerId \}\)/)
  assert.match(source, /await SmmProvider\.deleteOne\(\{ _id: providerId \}\)/)
  assert.doesNotMatch(source, /callSmmProvider\(/)
  assert.doesNotMatch(source, /SmmWalletOperation|User\.(?:find|update)/)
})

test("P30 staging smoke checks rollback, visibility, drop guard and stale token", () => {
  const source = read("scripts/smm-p30-catalog-atomic-smoke.ts")
  assert.match(source, /qaAbortAfterServicesWrite: true/)
  assert.match(source, /Transaction failure persisted a partial/)
  assert.match(source, /fresh\?\.visible === false/)
  assert.match(source, /old\?\.available === false/)
  assert.match(source, /truncated supplier catalog/)
  assert.match(source, /stale lease token/)
})
