/** A10 read-only historical migration. No live orders, wallet, provider writes.
 * Modes: --dry-run (no DB), --apply, --rollback. Backup/explicit ACK required
 * for apply/rollback. Requires MongoDB replica set for atomic batch import. */
import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import mongoose, { Types } from "mongoose"
import { connectDB } from "../src/lib/db"
import { parseHistoricalOrders } from "../src/lib/smm/legacy-orders"
import { SmmHistoricalOrder } from "../src/models/smm-historical-order.model"
import { User } from "../src/models/user.model"
async function main() {
  const [filename, mode = "--dry-run"] = process.argv.slice(2)
  if (!filename || !["--dry-run", "--apply", "--rollback"].includes(mode)) throw new Error("Sử dụng: script <orders.json> [--dry-run|--apply|--rollback]")
  const bytes = readFileSync(filename)
  if (bytes.byteLength > 4_000_000) throw new Error("Export quá lớn")
  const exportData = parseHistoricalOrders(JSON.parse(bytes.toString("utf8")))
  if (mode === "--dry-run") {
    console.log(JSON.stringify({ mode, sourceId: exportData.sourceId, count: exportData.orders.length,
      sourceSha256: exportData.sourceSha256, uniqueUsers: new Set(exportData.orders.map(r => r.userId)).size }))
    return
  }
  if (process.env.SMM_P46_HISTORICAL_IMPORT_ACK !== "BACKUP_AND_SOURCE_VERIFIED_P46" ||
      process.env.SMM_MODE !== "live" || process.env.NODE_ENV !== "production") {
    throw new Error("Chưa xác nhận backup/import P46; dừng trước khi kết nối Mongo")
  }
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !(await db.admin().command({ hello: 1 })).setName) throw new Error("Cần MongoDB replica set")
  const indexes = await SmmHistoricalOrder.collection.listIndexes().toArray()
  if (!indexes.some(i => i.unique && Object.keys(i.key).join(",") === "sourceId,legacyOrderId")) throw new Error("Thiếu unique index historical orders")
  const users = [...new Set(exportData.orders.map(r => r.userId))].map(id => new Types.ObjectId(id))
  const found = await User.countDocuments({ _id: { $in: users } })
  if (found !== users.length) throw new Error("Một hoặc nhiều userId cũ chưa được ánh xạ; không được ghi lịch sử sai người")
  const session = await mongoose.startSession()
  try {
    await session.withTransaction(async () => {
      const selector = { sourceId: exportData.sourceId }
      const previous = await SmmHistoricalOrder.findOne(selector).session(session).lean()
      if (previous && previous.sourceSha256 !== exportData.sourceSha256) throw new Error("sourceId đã dùng với checksum khác")
      if (mode === "--rollback") {
        await SmmHistoricalOrder.deleteMany({ ...selector, sourceSha256: exportData.sourceSha256 }).session(session)
      } else {
        for (let i = 0; i < exportData.orders.length; i += 100) {
          const slice = exportData.orders.slice(i, i + 100)
          await SmmHistoricalOrder.bulkWrite(slice.map(r => ({ updateOne: {
            filter: { sourceId: exportData.sourceId, legacyOrderId: r.legacyOrderId },
            update: { $setOnInsert: {
              sourceId: exportData.sourceId, sourceSha256: exportData.sourceSha256,
              legacyOrderId: r.legacyOrderId, userId: new Types.ObjectId(r.userId),
              serviceExternalId: r.serviceExternalId, link: r.link, quantity: r.quantity,
              amountVnd: r.amountVnd, status: r.status, placedAt: new Date(r.placedAt),
              rowSha256: createHash("sha256").update(JSON.stringify(r)).digest("hex"),
            } }, upsert: true,
          } })), { session, ordered: true })
        }
      }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } })
  } finally { await session.endSession() }
  console.log(JSON.stringify({ mode, sourceId: exportData.sourceId, records: exportData.orders.length,
    historicalOnly: true, financialWrites: 0 }))
}
main().then(() => mongoose.disconnect()).catch(err => {
  console.error(err instanceof Error ? err.message : "Import failed")
  mongoose.disconnect().finally(() => { process.exitCode = 1 })
})
