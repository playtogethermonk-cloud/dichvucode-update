/** One-time P45 production migration. Never auto-run during startup or build. */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { SmmLiveReview } from "../src/models/smm-live-review.model"
import { SmmLiveTerminalReview } from "../src/models/smm-live-terminal-review.model"
import { SmmLiveDispatch } from "../src/models/smm-live-dispatch.model"
import { SmmLiveAftercareDispatch } from "../src/models/smm-live-aftercare-dispatch.model"
import { SmmProviderObservation } from "../src/models/smm-provider-observation.model"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmApiSpendWindow } from "../src/models/smm-api-spend-window.model"

async function main() {
  if (process.env.NODE_ENV !== "production" || process.env.SMM_MODE !== "live" ||
      process.env.SMM_P45_INDEX_ACK !== "BACKUP_CONFIRMED_P45" ||
      process.argv[2] !== "--apply-indexes") {
    throw new Error("P45: chỉ migration sau backup và ACK, với --apply-indexes")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !(await db.admin().command({ hello: 1 })).setName) {
    throw new Error("P45: cần MongoDB replica set")
  }
  // Existing indexes are prerequisites; never rewrite production order/wallet indexes.
  for (const [model, fields] of [
    [SmmOrder, ["userId", "clientIdempotencyKey"]],
    [SmmWalletOperation, ["businessKey"]],
  ] as const) {
    const rows = await model.collection.listIndexes().toArray()
    if (!rows.some(row => row.unique === true && !row.partialFilterExpression && !row.sparse &&
      Object.keys(row.key).length === fields.length &&
      fields.every((key, i) => Object.keys(row.key)[i] === key && row.key[key] === 1))) {
      throw new Error(`Thiếu index nền tảng ${model.collection.name}`)
    }
  }
  // createIndex creates the collection when absent; safe on an existing collection.
  const result = await SmmLiveDispatch.collection.createIndex({ orderId: 1 }, { unique: true, name: "orderId_1" })
  await SmmLiveDispatch.collection.createIndex({ state: 1, createdAt: 1 }, { name: "state_1_createdAt_1" })
  // P45.2: status observations must be idempotent across concurrent workers.
  const observation = await SmmProviderObservation.collection.createIndex(
    { orderId: 1, observationHash: 1 },
    { unique: true, name: "orderId_1_observationHash_1" })
  const uniqueProviderOrder = await SmmOrder.collection.createIndex(
    { providerId: 1, upstreamOrderId: 1 }, {
      unique: true, name: "providerId_1_upstreamOrderId_1",
      partialFilterExpression: { upstreamOrderId: { $type: "string" } },
    })
  const review = await SmmLiveReview.collection.createIndex({ orderId: 1 },
    { unique: true, name: "orderId_1" })
  await SmmLiveReview.collection.createIndex({ state: 1, createdAt: -1 },
    { name: "state_1_createdAt_-1" })
  const terminalReview = await SmmLiveTerminalReview.collection.createIndex({ orderId: 1 },
    { unique: true, name: "orderId_1" })
  await SmmLiveTerminalReview.collection.createIndex({ state: 1, createdAt: 1 },
    { name: "state_1_createdAt_1" })
  // P45.7 reseller wallet quota; no startup writes/migration on normal traffic.
  const dailyBudget = await SmmApiSpendWindow.collection.createIndex(
    { userId: 1, dayStart: 1 }, { unique: true, name: "userId_1_dayStart_1" })
  console.log(`P45 reseller UTC-day quota index ready: ${dailyBudget}`)
  // P45.5: one durable send-intent per aftercare request and at most one
  // outbound CANCEL / REFILL of each kind per paid order. Never auto-send here.
  const aftercare = await SmmLiveAftercareDispatch.collection.createIndex(
    { requestId: 1 }, { unique: true, name: "requestId_1" })
  const onePerOrderKind = await SmmLiveAftercareDispatch.collection.createIndex(
    { orderId: 1, kind: 1 }, { unique: true, name: "orderId_1_kind_1" })
  await SmmLiveAftercareDispatch.collection.createIndex({ state: 1, createdAt: 1 },
    { name: "state_1_createdAt_1" })
  console.log(`P45 aftercare indexes ready: ${aftercare}, ${onePerOrderKind}`)
  console.log(`P45 unique indexes ready: ${result}, ${observation}, ${review}, ${terminalReview}, ${uniqueProviderOrder}`)
}
main().then(() => mongoose.disconnect()).catch(err => {
  console.error(err instanceof Error ? err.message : "P45 migration failed")
  mongoose.disconnect().finally(() => { process.exitCode = 1 })
})
