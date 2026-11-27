/**
 * Read-only staging database preflight. NEVER creates indexes or mutates rows.
 * Run with SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY and isolated MONGODB_URI.
 */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"

const requiredUnique = [
  { collection: "smm_services", fields: ["providerId", "externalId"] },
  { collection: "smm_orders", fields: ["userId", "clientIdempotencyKey"] },
  { collection: "smm_orders", fields: ["providerId", "upstreamOrderId"] },
  { collection: "smm_jobs", fields: ["orderId", "jobType", "sequence"] },
  { collection: "smm_wallet_operations", fields: ["businessKey"] },
  { collection: "smm_api_keys", fields: ["userId"] },
  { collection: "smm_api_rate_windows", fields: ["keyId", "windowStart"] },
  { collection: "smm_customer_tiers", fields: ["userId"] },
  { collection: "smm_display_rates", fields: ["currency"] },
] as const

async function run() {
  if (process.env.NODE_ENV === "production" || process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" || !process.env.MONGODB_URI) {
    throw new Error("Chỉ cho phép preflight đọc trên staging khi SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY và có MONGODB_URI")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db) throw new Error("MongoDB chưa sẵn sàng")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("MongoDB không phải replica set: không thể nghiệm thu transaction")
  console.log(`Replica set detected: ${String(hello.setName)}`)
  let missing = 0
  for (const requirement of requiredUnique) {
    const name = requirement.collection
    let indexes: Array<{ key: Record<string, unknown>; unique?: boolean }> = []
    try { indexes = await db.collection(name).listIndexes().toArray() }
    catch (error) {
      if ((error as { codeName?: string }).codeName !== "NamespaceNotFound") throw error
    }
    const ok = indexes.some(index => index.unique === true &&
      Object.keys(index.key).join(",") === requirement.fields.join(",") && requirement.fields.every(field => index.key[field] === 1))
    console.log(`${ok ? "OK" : "MISSING"} ${name}: unique (${requirement.fields.join(", ")})`)
    if (!ok) missing++
  }
  if (missing) throw new Error(`Thiếu ${missing} index unique. Chỉ kiểm tra, không tạo index.`)
  console.log("PASS: preflight read-only; chưa thay thế test giao dịch thực tế.")
}
run().catch(error => { console.error(error instanceof Error ? error.message : "Preflight thất bại"); process.exitCode = 1 })
  .finally(async () => { await mongoose.disconnect() })
