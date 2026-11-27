/**
 * P29 read-only audit of P28 synthetic CANCEL/REFILL staging records.
 * Required: SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY and staging finance gates.
 * No provider I/O, writes, index creation, wallet mutation, or patient/customer export.
 * Usage: npm run smm:audit:aftercare:staging -- --execute [AFTER_ID]
 */
import mongoose, { Types } from "mongoose"
import { connectDB } from "../src/lib/db"
import { smmFinanceQaAllowed } from "../src/lib/smm/staging-finance"
import { auditSmmQaAftercare } from "../src/lib/smm/aftercare-audit"

async function main() {
  if (process.argv[2] !== "--execute" || process.argv.length > 4 ||
    process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
    process.env.NODE_ENV !== "development" ||
    process.env.SMM_MODE !== "mock" ||
    process.env.SMM_CHECKOUT_ENABLED !== "false" ||
    process.env.SMM_FINANCE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
    process.env.SMM_DISPATCH_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
    !process.env.MONGODB_URI) {
    throw new Error("P29 aftercare audit chỉ chạy READ-ONLY với staging được xác nhận")
  }
  const expectedDb = process.env.SMM_FINANCE_STAGING_DB_NAME ?? ""
  if (!/(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(expectedDb)) {
    throw new Error("Database staging không hợp lệ")
  }
  const cursor = process.argv[3] ?? ""
  if (cursor && !/^[a-f\d]{24}$/i.test(cursor)) throw new Error("AFTER_ID phải là ObjectId hợp lệ")
  const rawLimit = process.env.SMM_AFTERCARE_AUDIT_LIMIT ?? "50"
  if (!/^[1-9]\d{0,2}$/.test(rawLimit)) throw new Error("Giới hạn kiểm toán không hợp lệ")
  const limit = Number(rawLimit)
  if (limit > 100) throw new Error("Mỗi lượt kiểm toán tối đa 100 yêu cầu")

  // Unlike Mongoose model queries, native collection reads need no model
  // initialization, auto-created collections, or background index writes.
  mongoose.set("autoIndex", false)
  mongoose.set("autoCreate", false)
  await connectDB()
  const db = mongoose.connection.db
  if (!db || !smmFinanceQaAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    stagingDbName: expectedDb, connectedDbName: db.databaseName,
  })) throw new Error("MongoDB không phải staging đã xác nhận")
  const topology = await db.admin().command({ hello: 1 })
  if (!topology.setName) throw new Error("Yêu cầu MongoDB replica set staging")

  // Inspect only. Missing unique keys make historical duplication possible;
  // never repair indexes from a read-only audit command.
  const indexes = await db.collection("smm_aftercare_qa_attempts").listIndexes().toArray()
  const hasUnique = (keys: string[]) => indexes.some(index =>
    index.unique === true && Object.keys(index.key).length === keys.length &&
    keys.every((key, position) => Object.keys(index.key)[position] === key && index.key[key] === 1))
  if (!hasUnique(["orderId", "kind"]) || !hasUnique(["attemptToken"])) {
    throw new Error("Thiếu unique index QA aftercare; không thể xác nhận sổ chống lặp")
  }

  const session = await mongoose.startSession()
  try {
    const report = await session.withTransaction(async () => {
      const attempts = await db.collection("smm_aftercare_qa_attempts")
        .find(cursor ? { _id: { $gt: new Types.ObjectId(cursor) } } : {}, { session })
        .sort({ _id: 1 }).limit(limit + 1).toArray()
      const byCode: Record<string, number> = {}
      let anomalous = 0
      const sampleAttemptIds: string[] = []
      for (const attempt of attempts.slice(0, limit)) {
        const order = await db.collection("smm_orders")
          .findOne({ _id: attempt.orderId, qaSandbox: true }, { session })
        const dispatch = await db.collection("smm_dispatch_attempts")
          .findOne({ orderId: attempt.orderId }, { session })
        const operations = await db.collection("smm_wallet_operations")
          .find({ orderId: attempt.orderId }, { session }).limit(30).toArray()
        const excessOperations = operations.length === 30
        const problems = auditSmmQaAftercare({
          attempt: {
            orderId: String(attempt.orderId), userId: String(attempt.userId),
            providerId: String(attempt.providerId), kind: attempt.kind,
            attemptToken: attempt.attemptToken, phase: attempt.phase,
            supplierRequestSent: attempt.supplierRequestSent,
            resultRecordedAt: attempt.resultRecordedAt, reference: attempt.reference,
          },
          order: order ? {
            id: String(order._id), userId: String(order.userId), providerId: String(order.providerId),
            qaSandbox: order.qaSandbox, status: order.status,
            upstreamOrderId: order.upstreamOrderId, reservedVnd: order.reservedVnd,
            chargedVnd: order.chargedVnd, refundedVnd: order.refundedVnd,
          } : null,
          dispatch: dispatch ? {
            orderId: String(dispatch.orderId), userId: String(dispatch.userId),
            providerId: String(dispatch.providerId), phase: dispatch.phase,
            supplierRequestSent: dispatch.supplierRequestSent,
          } : null,
          operations: operations.map(op => ({
            orderId: String(op.orderId), userId: String(op.userId),
            businessKey: op.businessKey, kind: op.kind, status: op.status,
            amountVnd: op.amountVnd,
          })),
        })
        if (excessOperations) problems.push("JOURNAL_TOO_MANY_ROWS")
        if (problems.length) {
          anomalous++
          if (sampleAttemptIds.length < 10) sampleAttemptIds.push(String(attempt._id))
          for (const code of new Set(problems)) byCode[code] = (byCode[code] ?? 0) + 1
        }
      }
      return {
        inspected: Math.min(attempts.length, limit), anomalous, byCode, sampleAttemptIds,
        nextCursor: attempts.length > limit ? String(attempts[limit - 1]?._id) : null,
        readOnly: true, supplierCalls: 0, financeWrites: 0,
      }
    }, { readConcern: { level: "snapshot" }, readPreference: "primary" })
    if (!report) throw new Error("Không nhận được kết quả snapshot")
    console.log(JSON.stringify(report, null, 2))
    if (report.anomalous) process.exitCode = 2
  } finally { await session.endSession() }
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "Kiểm toán P29 thất bại")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
