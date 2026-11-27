/** READ-ONLY: verify staging QA gates and unique review index before dual-admin testing. */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { smmDispatchQaAllowed } from "../src/lib/smm/dispatch-qa"
import { smmUnknownReviewQaAllowed } from "../src/lib/smm/unknown-review-qa"

async function main(): Promise<void> {
  if (process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
      process.env.NODE_ENV === "production" || !process.env.MONGODB_URI) {
    throw new Error("Chỉ chạy preflight trên database QA tách biệt được xác nhận")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !smmUnknownReviewQaAllowed({
    dispatchAllowed: smmDispatchQaAllowed({
      nodeEnv: process.env.NODE_ENV,
      smmMode: process.env.SMM_MODE,
      financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
      checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
      stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
      connectedDbName: db?.databaseName,
      dispatchFlag: process.env.SMM_DISPATCH_QA_ENABLED,
    }),
    reviewFlag: process.env.SMM_UNKNOWN_REVIEW_QA_ENABLED,
  })) throw new Error("Công tắc đối soát QA hoặc tên database không hợp lệ")
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName) throw new Error("MongoDB staging phải là replica set")
  for (const [collection, fields] of [
    ["smm_orders", ["userId", "clientIdempotencyKey"]],
    ["smm_wallet_operations", ["businessKey"]],
    ["smm_dispatch_attempts", ["orderId"]],
    ["smm_dispatch_attempts", ["attemptToken"]],
    ["smm_dispatch_reviews", ["orderId"]],
  ] as const) {
    const indexes = await db.collection(collection).listIndexes().toArray()
    if (!indexes.some(idx => idx.unique === true &&
        Object.keys(idx.key).join(",") === fields.join(",") &&
        fields.every(field => idx.key[field] === 1))) {
      throw new Error(`Thiếu unique index ${collection}(${fields.join(",")})`)
    }
  }
  console.log("PASS: staging replica set and QA dispatch/review indexes exist; no data changed")
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "QA preflight thất bại")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
