/**
 * Safe integration-preflight for a NON-PRODUCTION replica set.
 * Requires MARKETPLACE_PREFLIGHT_TEST_DB=I_UNDERSTAND_THIS_IS_TEST_DB.
 * Performs one temporary insert/read/delete in a single DB transaction.
 * Run after npm ci with explicit environment variables loaded.
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"

async function main() {
  if (process.env.MARKETPLACE_PREFLIGHT_TEST_DB !== "I_UNDERSTAND_THIS_IS_TEST_DB")
    throw new Error("Explicitly confirm a NON-PRODUCTION DB using MARKETPLACE_PREFLIGHT_TEST_DB")
  await connectDB()
  const name = mongoose.connection.name || ""
  if (!/(?:^|[-_])(test|staging|development|dev)(?:$|[-_])/i.test(name))
    throw new Error(`Refusing to write into database '${name}'. Use a dedicated *test* or *staging* database.`)
  const db = mongoose.connection.db
  if (!db) throw new Error("MongoDB was not connected")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("MongoDB is not a replica set; transactions will fail")
  const session = await mongoose.startSession()
  const probe = `vnhost-marketplace-${randomUUID()}`
  try {
    await session.withTransaction(async () => {
      const collection = db.collection<{ _id: string; createdAt: Date }>("__marketplace_staging_preflight")
      await collection.insertOne({ _id: probe, createdAt: new Date() }, { session })
      const found = await collection.findOne({ _id: probe }, { session })
      if (!found) throw new Error("Transaction read-after-write failed")
      await collection.deleteOne({ _id: probe }, { session })
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
  } finally {
    await session.endSession()
    await mongoose.disconnect()
  }
  console.log(`PASS: MongoDB replica set '${hello.setName}', test database '${name}', transaction insert/read/delete`)
}
main().catch(async e => { console.error("FAIL: Marketplace DB preflight:",e.message); await mongoose.disconnect(); process.exitCode = 1 })
