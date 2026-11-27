/** P46 one-time migration: explicitly operator initiated AFTER backup.
 * This creates only new indexes. It never touches live orders or money.
 * Usage: NODE_ENV=production SMM_MODE=live SMM_P46_INDEX_ACK=BACKUP_CONFIRMED_P46
 *   npx tsx scripts/smm-p46-create-six-feature-indexes.ts --apply-indexes
 */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { SmmLiveBatch } from "../src/models/smm-live-batch.model"
import { SmmLiveDispatch } from "../src/models/smm-live-dispatch.model"
import { SmmHistoricalOrder } from "../src/models/smm-historical-order.model"
import { SmmTenantApiKey } from "../src/models/smm-tenant-api-key.model"
import { SmmTenantCheckout } from "../src/models/smm-tenant-checkout.model"
import { SmmTenantSpendWindow } from "../src/models/smm-tenant-spend-window.model"
async function main() {
  if (process.env.NODE_ENV !== "production" || process.env.SMM_MODE !== "live" ||
      process.env.SMM_P46_INDEX_ACK !== "BACKUP_CONFIRMED_P46" ||
      process.argv[2] !== "--apply-indexes") throw new Error("Migration P46 yêu cầu backup, ACK và --apply-indexes")
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !(await db.admin().command({ hello: 1 })).setName) throw new Error("MongoDB phải là replica set")
  const indexes = [
    await SmmLiveBatch.collection.createIndex({ userId: 1, clientBatchKey: 1 }, { unique: true, name: "userId_1_clientBatchKey_1" }),
    await SmmLiveDispatch.collection.createIndex({ state: 1, notBefore: 1, createdAt: 1 }, { name: "state_1_notBefore_1_createdAt_1" }),
    await SmmHistoricalOrder.collection.createIndex({ sourceId: 1, legacyOrderId: 1 }, { unique: true, name: "sourceId_1_legacyOrderId_1" }),
    await SmmHistoricalOrder.collection.createIndex({ userId: 1, placedAt: -1 }, { name: "userId_1_placedAt_-1" }),
    await SmmTenantApiKey.collection.createIndex({ tenantId: 1 }, { unique: true, name: "tenantId_1" }),
    await SmmTenantCheckout.collection.createIndex({ tenantId: 1, requestId: 1 }, { unique: true, name: "tenantId_1_requestId_1" }),
    await SmmTenantCheckout.collection.createIndex({ orderId: 1 }, { unique: true, name: "orderId_1" }),
    await SmmTenantSpendWindow.collection.createIndex({ tenantId: 1, dayStart: 1 }, { unique: true, name: "tenantId_1_dayStart_1" }),
  ]
  console.log(JSON.stringify({ applied: true, indexes, noWalletMutation: true }))
}
main().then(() => mongoose.disconnect()).catch(error => {
  console.error(error instanceof Error ? error.message : "P46 index migration failed")
  mongoose.disconnect().finally(() => { process.exitCode = 1 })
})
