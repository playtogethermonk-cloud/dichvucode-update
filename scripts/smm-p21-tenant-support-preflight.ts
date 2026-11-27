/**
 * P21 READ-ONLY staging index preflight (A11/X08). Does not create indexes or modify data.
 * Run only after a qualified operator has verified the target database is a dedicated replica-set staging DB.
 */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
async function main() {
  const expected = process.env.SMM_P21_STAGING_DB_NAME?.trim()
  if (process.env.NODE_ENV === "production" || process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
      process.env.SMM_MODE !== "mock" || process.env.SMM_CHECKOUT_ENABLED !== "false" ||
      !expected || !/(^|[_-])(staging|sandbox|test|qa)([_-]|$)/i.test(expected) || !process.env.MONGODB_URI) {
    throw new Error("P21 preflight yêu cầu DB staging riêng, SMM_MODE=mock và tắt checkout")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db || db.databaseName !== expected) throw new Error("Tên DB không khớp xác nhận staging")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("Cần MongoDB replica set staging")
  const rules = [
    { collection: "smm_tenants", fields: ["ownerId"], unique: true },
    { collection: "smm_tenants", fields: ["slug"], unique: true },
    { collection: "smm_tenants", fields: ["domain"], unique: true },
    { collection: "smm_support_grants", fields: ["adminId", "userId"], unique: true, partial: "PENDING" },
    { collection: "smm_support_grants", fields: ["purgeAfter"], ttl: true },
    { collection: "smm_support_view_audit", fields: ["purgeAfter"], ttl: true },
  ]
  for (const rule of rules) {
    const indexes = await db.collection(rule.collection).listIndexes().toArray()
    const found = indexes.some(index => Object.keys(index.key).join(",") === rule.fields.join(",") &&
      rule.fields.every(f => index.key[f] === 1) &&
      (!rule.unique || index.unique === true) &&
      (!rule.partial || index.partialFilterExpression?.status === rule.partial) &&
      (!rule.ttl || index.expireAfterSeconds === 0))
    if (!found) throw new Error(`Missing required index ${rule.collection}:${rule.fields.join(",")}`)
  }
  console.log("PASS: P21 staging indexes verified, read-only. No data changed.")
}
main().catch(e => { console.error(e instanceof Error ? e.message : "P21 staging preflight failed"); process.exitCode = 1 })
  .finally(async () => { await mongoose.disconnect() })
