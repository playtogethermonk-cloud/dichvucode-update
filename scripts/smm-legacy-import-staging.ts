/** Explicit staging-only import of sanitized legacy catalog into QUARANTINE, not live SMM catalog.
 * Usage: SMM_MODE=mock NODE_ENV=development SMM_LEGACY_IMPORT_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 *  SMM_LEGACY_IMPORT_STAGING_DB_NAME=vnhost_smm_staging ... \
 *  npx tsx scripts/smm-legacy-import-staging.ts /secure/catalog.json [--dry-run|--apply|--rollback]
 * This script NEVER imports supplier credentials, accounts, orders or wallets.
 */
import { readFileSync } from "node:fs"
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { SmmLegacyStagedRow } from "../src/models/smm-legacy-staged-row.model"
import { canSmmLegacyStage, validateSmmLegacyCatalog } from "../src/lib/smm/legacy-import"

async function main() {
  const [path, mode = "--dry-run"] = process.argv.slice(2)
  if (!path || !["--dry-run", "--apply", "--rollback"].includes(mode)) throw new Error("Cần đường dẫn JSON và chế độ hợp lệ")
  const raw = readFileSync(path, { encoding: "utf8", flag: "r" })
  if (raw.length > 2_000_000) throw new Error("Dữ liệu vượt giới hạn 2 MB")
  const data = validateSmmLegacyCatalog(JSON.parse(raw))
  // dry-run never connects to DB and never stores full text.
  if (mode === "--dry-run") {
    console.log(JSON.stringify({ mode: "dry-run", supplierLegacyId: data.supplierLegacyId,
      categories: data.rows.filter(r=>r.kind === "category").length,
      services: data.rows.filter(r=>r.kind === "service").length,
      sourceSha256: data.sourceSha256 }))
    return
  }
  // Strict gate before connecting, followed by independent connected DB validation.
  const configuredDb = process.env.SMM_LEGACY_IMPORT_STAGING_DB_NAME
  if (!canSmmLegacyStage({ nodeEnv: process.env.NODE_ENV, mode: process.env.SMM_MODE,
    enabled: process.env.SMM_LEGACY_IMPORT_QA_ENABLED, checkout: process.env.SMM_CHECKOUT_ENABLED,
    expectedDb: configuredDb, connectedDb: configuredDb })) throw new Error("Import staging chưa được cho phép")
  await connectDB()
  if (!canSmmLegacyStage({ nodeEnv: process.env.NODE_ENV, mode: process.env.SMM_MODE,
    enabled: process.env.SMM_LEGACY_IMPORT_QA_ENABLED, checkout: process.env.SMM_CHECKOUT_ENABLED,
    expectedDb: configuredDb, connectedDb: mongoose.connection.db?.databaseName })) throw new Error("Sai MongoDB staging")
  const db = mongoose.connection.db
  if (!db || !(await db.admin().command({ hello: 1 })).setName) throw new Error("Yêu cầu MongoDB replica set")
  const indexes = await db.collection("smm_legacy_staged_rows").listIndexes().toArray()
  if (!indexes.some(idx => idx.unique === true &&
    Object.keys(idx.key).join(",") === "sourceSha256,supplierLegacyId,kind,legacyId")) throw new Error("Thiếu unique index cho dữ liệu staging")
  const selector = { sourceSha256: data.sourceSha256, supplierLegacyId: data.supplierLegacyId }
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      if (mode === "--rollback") {
        await SmmLegacyStagedRow.deleteMany(selector).session(session)
      } else {
        // Insert-only: cannot overwrite a reviewed row or any live catalog item.
        for (let i = 0; i < data.rows.length; i += 100) {
          const batch = data.rows.slice(i, i + 100)
          await SmmLegacyStagedRow.bulkWrite(batch.map(row => ({ updateOne: {
            filter: { ...selector, kind: row.kind, legacyId: row.legacyId },
            update: { $setOnInsert: { ...selector, ...row } }, upsert: true,
          } })), { ordered: true, session })
        }
      }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
  } finally { await session.endSession() }
  console.log(JSON.stringify({ mode, supplierLegacyId: data.supplierLegacyId,
    stagedRows: mode === "--rollback" ? 0 : data.rows.length, sourceSha256: data.sourceSha256 }))
}
main().catch(e => { console.error("Staging import blocked/failed:", e instanceof Error ? e.message : "unknown error"); process.exitCode = 1 })
