/**
 * P20 READ-ONLY preflight for optional X05/X06/X07 collections.
 * No data writes, no index creation, and NEVER run against production.
 */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"

async function run() {
  const expected = process.env.SMM_P20_STAGING_DB_NAME?.trim()
  if (process.env.NODE_ENV === "production" || process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
      process.env.SMM_MODE !== "mock" || process.env.SMM_CHECKOUT_ENABLED !== "false" ||
      !expected || !/(^|[_-])(staging|sandbox|test|qa)([_-]|$)/i.test(expected) || !process.env.MONGODB_URI) {
    throw new Error("P20 preflight yêu cầu MongoDB staging riêng, chế độ mock, không checkout")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db || db.databaseName !== expected) throw new Error("Database name không khớp SMM_P20_STAGING_DB_NAME")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("Yêu cầu MongoDB replica set staging")
  const required = [
    { collection: "auth_browser_sessions", unique: ["tokenDigest"], ttl: "expiresAt" },
    { collection: "smm_menu_config", unique: ["configKey"] },
    { collection: "smm_utm_daily", unique: ["day", "source", "medium", "campaign"], ttl: "expiresAt" },
  ]
  for (const group of required) {
    const indexes = await db.collection(group.collection).listIndexes().toArray()
    const unique = indexes.some(i => i.unique === true && Object.keys(i.key).join(",") === group.unique.join(",") &&
      group.unique.every(f => i.key[f] === 1))
    if (!unique) throw new Error(`Missing unique index: ${group.collection}(${group.unique.join(",")})`)
    if (group.ttl && !indexes.some(i => i.key[group.ttl!] === 1 && i.expireAfterSeconds === 0)) {
      throw new Error(`Missing TTL index: ${group.collection}(${group.ttl})`)
    }
  }
  console.log("PASS: P20 staging indexes verified read-only; no data changed")
}
run().catch(error => { console.error(error instanceof Error ? error.message : "P20 preflight failed"); process.exitCode = 1 })
  .finally(async () => { await mongoose.disconnect() })
