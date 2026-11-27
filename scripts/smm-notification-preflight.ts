/**
 * READ ONLY: validate SMM A07 unique indexes on an isolated staging database.
 * NEVER creates collections, indexes, preferences or notification messages.
 */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"

async function run(): Promise<void> {
  const expected = process.env.SMM_FINANCE_STAGING_DB_NAME
  if (process.env.NODE_ENV === "production" ||
      process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
      process.env.SMM_MODE !== "mock" ||
      process.env.SMM_CHECKOUT_ENABLED !== "false" ||
      process.env.SMM_NOTIFICATION_DELIVERY_ENABLED !== "false" ||
      !expected || !/(^|[_-])(test|qa|sandbox|staging)([_-]|$)/i.test(expected) ||
      !process.env.MONGODB_URI) {
    throw new Error("Chỉ chạy preflight A07 trên database mock/staging được xác nhận, không gửi thông báo")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db || db.databaseName !== expected) throw new Error("Tên database không khớp staging đã xác nhận")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("Staging phải chạy MongoDB replica set")
  for (const [collection, fields] of [
    ["smm_notification_preferences", ["userId"]],
    ["smm_notification_outbox", ["orderId", "eventId", "channel"]],
  ] as const) {
    const indexes = await db.collection(collection).listIndexes().toArray()
    if (!indexes.some(index => index.unique === true &&
      Object.keys(index.key).join(",") === fields.join(",") &&
      fields.every(field => index.key[field] === 1))) {
      throw new Error(`Thiếu unique index ${collection}(${fields.join(",")})`)
    }
  }
  console.log("PASS: SMM notification indexes exist on isolated staging, no data changed")
}
run().catch(error => {
  console.error(error instanceof Error ? error.message : "SMM notification preflight failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
