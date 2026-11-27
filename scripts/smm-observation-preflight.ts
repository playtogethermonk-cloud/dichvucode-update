/**
 * READ-ONLY staging preflight for provider observations.
 * Does not create collections or indexes. No secrets are printed.
 */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"

async function run(): Promise<void> {
  if (process.env.NODE_ENV === "production" || process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" || !process.env.MONGODB_URI) {
    throw new Error("Chỉ kiểm tra index trên MongoDB staging khi SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db) throw new Error("Chưa kết nối được MongoDB")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("Cần MongoDB replica set staging")
  const required = [
    { collection: "smm_provider_observations", fields: ["orderId", "observationHash"] },
    { collection: "smm_orders", fields: ["providerId", "upstreamOrderId"] },
  ]
  for (const requirement of required) {
    let indexes: Array<{ unique?: boolean; key: Record<string, number> }> = []
    try { indexes = await db.collection(requirement.collection).listIndexes().toArray() }
    catch (error) {
      if ((error as { codeName?: string }).codeName !== "NamespaceNotFound") throw error
    }
    if (!indexes.some(index => index.unique && Object.keys(index.key).join(",") === requirement.fields.join(",") && requirement.fields.every(f => index.key[f] === 1))) {
      throw new Error(`Thiếu unique index trên ${requirement.collection}: ${requirement.fields.join(",")}`)
    }
  }
  const schedulerIndexes = await db.collection("smm_orders").listIndexes().toArray()
  const schedulerFields = ["qaSandbox", "pollPausedForReview", "nextProviderPollAt"]
  if (!schedulerIndexes.some(index => schedulerFields.every((field, i) =>
    Object.keys(index.key)[i] === field && index.key[field] === 1))) {
    throw new Error("Thiếu index cho lịch đọc NCC: qaSandbox,pollPausedForReview,nextProviderPollAt")
  }
  console.log("PASS: Observation and scheduler indexes present (read-only, no changes).")
}
run().catch(error => { console.error(error instanceof Error ? error.message : "Preflight thất bại"); process.exitCode = 1 })
  .finally(async () => { await mongoose.disconnect() })
