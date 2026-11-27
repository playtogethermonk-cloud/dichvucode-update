/** READ-ONLY: verify unique dispatch outbox indexes on isolated staging replica-set. */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { smmDispatchQaAllowed } from "../src/lib/smm/dispatch-qa"

async function run() {
  if (process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
      process.env.NODE_ENV === "production" || !process.env.MONGODB_URI) {
    throw new Error("Preflight chỉ chạy khi xác nhận staging")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !smmDispatchQaAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: db?.databaseName,
    dispatchFlag: process.env.SMM_DISPATCH_QA_ENABLED,
  })) throw new Error("Cấu hình QA dispatch bị khóa hoặc sai DB staging")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("Cần MongoDB staging replica set")
  const required = [
    { collection: "smm_orders", indexes: [["userId", "clientIdempotencyKey"]] },
    { collection: "smm_wallet_operations", indexes: [["businessKey"]] },
    { collection: "smm_dispatch_attempts", indexes: [["orderId"], ["attemptToken"]] },
  ]
  for (const item of required) {
    const indexes = await db.collection(item.collection).listIndexes().toArray()
    for (const fields of item.indexes) {
      if (!indexes.some(idx => idx.unique === true &&
        Object.keys(idx.key).join(",") === fields.join(",") &&
        fields.every(field => idx.key[field] === 1))) {
        throw new Error(`Thiếu unique index ${item.collection} (${fields.join(",")})`)
      }
    }
  }
  console.log("PASS: dispatch QA indexes exist; no data changed")
}
run().catch(error => {
  console.error(error instanceof Error ? error.message : "Preflight thất bại")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
