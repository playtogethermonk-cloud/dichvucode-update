/**
 * P30 C02 staging-only integration smoke: catalog commit atomicity and fencing.
 * Runs against an isolated MongoDB replica set, with synthetic disabled provider.
 * NEVER calls a supplier, touches customer wallets, or changes real services.
 * npm run smm:smoke:catalog:staging -- --execute
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { smmCatalogQaRollbackProbeAllowed } from "../src/lib/smm/catalog-snapshot"
import { parseUpstreamServices } from "../src/services/smm/provider-client"
import { commitSmmCatalogSnapshot } from "../src/services/smm/catalog.service"
import { SmmProvider } from "../src/models/smm-provider.model"
import { SmmCategory } from "../src/models/smm-category.model"
import { SmmService } from "../src/models/smm-service.model"

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}

async function snapshot(providerId: mongoose.Types.ObjectId) {
  const [services, categories, provider] = await Promise.all([
    SmmService.find({ providerId }).select("externalId name visible available ratePerThousand")
      .sort({ externalId: 1 }).lean(),
    SmmCategory.find({ providerId }).select("externalName title active")
      .sort({ externalName: 1 }).lean(),
    SmmProvider.findById(providerId).select("lastSyncedAt").lean(),
  ])
  return JSON.stringify({
    services: services.map(s => ({ id: s.externalId, name: s.name,
      visible: s.visible, available: s.available, rate: s.ratePerThousand })),
    categories: categories.map(c => ({ name: c.externalName, title: c.title, active: c.active })),
    syncedAt: provider?.lastSyncedAt?.toISOString() ?? null,
  })
}

async function mustFail(action: () => Promise<unknown>, label: string, expected: RegExp) {
  let failed = false
  try { await action() } catch (e) {
    failed = true
    assert(expected.test(e instanceof Error ? e.message : ""), `Unexpected failure in ${label}`)
  }
  assert(failed, `${label}: expected rollback or guard rejection`)
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--execute" ||
      !process.env.MONGODB_URI ||
      process.env.SMM_P30_CATALOG_SMOKE_ACK !== "STAGING_P30_FIXTURE_WRITES_ARE_OK" ||
      !smmCatalogQaRollbackProbeAllowed({
        nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
        checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
        qaAck: process.env.SMM_P30_CATALOG_ACK,
        stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
        connectedDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
      })) throw new Error("P30 fixture write locked: verify explicit isolated staging flags")

  // No implicit index or collection creation on connecting to an unknown DB.
  mongoose.set("autoIndex", false)
  mongoose.set("autoCreate", false)
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !smmCatalogQaRollbackProbeAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    qaAck: process.env.SMM_P30_CATALOG_ACK,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: db.databaseName,
  })) throw new Error("Connected DB is not acknowledged isolated staging")
  if (!(await db.admin().command({ hello: 1 })).setName) {
    throw new Error("P30 smoke requires a staging replica set")
  }
  // Index creation is ONLY permitted here, AFTER the staging gate is verified.
  await SmmProvider.createIndexes()
  await SmmCategory.createIndexes()
  await SmmService.createIndexes()

  const nonce = randomUUID().replaceAll("-", "")
  const leaseToken = randomUUID()
  let providerId: mongoose.Types.ObjectId | null = null
  try {
    const provider = await SmmProvider.create({
      name: `P30 staging fixture ${nonce}`,
      endpoint: `https://qa-p30-${nonce}.invalid/api/v2`,
      encryptedApiKey: "P30_STAGING_NO_REAL_SECRET",
      enabled: false, currency: "USD", fxVndPerCurrency: "25000",
      markupBps: 1000, syncLeaseToken: leaseToken,
      syncLeaseUntil: new Date(Date.now() + 15 * 60_000),
    })
    providerId = provider._id
    const category = await SmmCategory.create({ providerId, externalName: "P30 BASE", title: "P30 BASE", active: true })
    await SmmService.insertMany(Array.from({ length: 10 }, (_, index) => ({
      providerId, categoryId: category._id, externalId: `p30_${index}`,
      name: `Old QA ${index}`, min: 10, max: 1000, type: "Default",
      ratePerThousand: "0.50", visible: true, available: true,
      canCancel: false, canRefill: false, canDripfeed: false,
    })))

    const incoming = parseUpstreamServices([
      ...Array.from({ length: 9 }, (_, index) => ({
        service: `p30_${index}`, name: `Updated QA ${index}`, category: "P30 BASE",
        min: 10, max: 1000, type: "Default", rate: "0.75",
      })),
      { service: "p30_new", name: "New QA", category: "P30 NEW",
        min: 10, max: 1000, type: "Default", rate: "1.00" },
    ])
    const before = await snapshot(providerId)
    await mustFail(() => commitSmmCatalogSnapshot({ providerId: providerId!, leaseToken,
      incoming, qaAbortAfterServicesWrite: true }), "forced rollback", /P30_FORCED_CATALOG_ROLLBACK/)
    assert(await snapshot(providerId) === before,
      "Transaction failure persisted a partial category, service or provider write")

    const committed = await commitSmmCatalogSnapshot({ providerId, leaseToken, incoming })
    assert(committed.processed === 10 && committed.preview.missing === 1 && !committed.preview.blocked,
      "10% catalog change should be accepted")
    const rows = await SmmService.find({ providerId }).lean()
    const old = rows.find(s => s.externalId === "p30_9")
    const fresh = rows.find(s => s.externalId === "p30_new")
    assert(rows.length === 11 && old?.available === false && fresh?.visible === false && fresh?.available === true,
      "Retirement or new-service visibility is incorrect")
    assert(rows.filter(s => s.externalId.startsWith("p30_") && s.externalId !== "p30_9" &&
      s.externalId !== "p30_new").every(s => s.available && s.visible && s.ratePerThousand === "0.75"),
      "Existing approved services were not atomically updated")
    const after = await snapshot(providerId)
    await mustFail(() => commitSmmCatalogSnapshot({ providerId: providerId!, leaseToken,
      incoming: incoming.slice(0, 1) }), "truncated supplier catalog", /Danh mục NCC thiếu/)
    assert(await snapshot(providerId) === after, "Truncated supplier catalog modified database")
    await mustFail(() => commitSmmCatalogSnapshot({ providerId: providerId!, leaseToken: randomUUID(),
      incoming }), "stale lease token", /Lease đồng bộ/)
    assert(await snapshot(providerId) === after, "Stale worker modified catalog")
    console.log(JSON.stringify({
      stagingOnly: true, supplierCalls: 0, walletWrites: 0, tested: [
        "rollback-after-bulk-write", "transactional-category-upsert", "atomic-retirement",
        "preserve-existing-visibility", "hide-new-services", "reject-truncated-snapshot", "reject-stale-lease",
      ], passed: true,
    }, null, 2))
  } finally {
    // Delete only this newly generated fixture, never arbitrary catalog records.
    if (providerId) {
      await SmmService.deleteMany({ providerId })
      await SmmCategory.deleteMany({ providerId })
      await SmmProvider.deleteOne({ _id: providerId })
    }
  }
}
main().catch(e => {
  console.error(e instanceof Error ? e.message : "P30 catalog staging smoke failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
