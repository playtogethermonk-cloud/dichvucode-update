/** Read-only auditor: inspect QA order + ledger + embedded reservation on isolated staging only. */
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { User } from "../src/models/user.model"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit"
import { smmFinanceQaAllowed } from "../src/lib/smm/staging-finance"

async function main() {
  if (process.env.NODE_ENV !== "development" || process.env.SMM_DB_PREFLIGHT_ACK !== "STAGING_READ_ONLY" ||
      !process.env.SMM_FINANCE_STAGING_DB_NAME || !process.env.MONGODB_URI) {
    throw new Error("Yêu cầu MONGODB_URI staging, SMM_DB_PREFLIGHT_ACK=STAGING_READ_ONLY, không production")
  }
  mongoose.set("autoIndex", false)
  mongoose.set("autoCreate", false)
  await connectDB()
  const name = mongoose.connection.db?.databaseName ?? ""
  if (!smmFinanceQaAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: name,
  })) throw new Error("Đang trỏ sai database staging hoặc QA không an toàn")
  const topology = await mongoose.connection.db?.admin().command({ hello: 1 })
  if (!topology?.setName) throw new Error("Kiểm toán yêu cầu MongoDB replica set staging")
  const rows = await SmmOrder.find({ qaSandbox: true }).sort({ createdAt: -1 }).limit(1000).lean()
  let mismatches = 0
  for (const row of rows) {
    const ops = await SmmWalletOperation.find({ orderId: row._id })
      .select("kind amountVnd status orderId userId businessKey").limit(31).lean()
    const user = await User.findById(row.userId).select("balanceReservations").lean()
    const entry = user?.balanceReservations?.[String(row._id)] ?? null
    const errors = auditSmmQaLedger({ status: row.status, reservedVnd: row.reservedVnd,
      chargedVnd: row.chargedVnd, refundedVnd: row.refundedVnd, qaSandbox: row.qaSandbox },
      ops.map(op => ({ kind: op.kind, amountVnd: op.amountVnd, status: op.status,
        orderId: String(op.orderId), userId: String(op.userId), businessKey: op.businessKey })),
      entry ? { amount: entry.amount, status: entry.status } : null,
      null, null, { orderId: String(row._id), userId: String(row.userId) })
    if (ops.length === 31) errors.push("JOURNAL_TOO_MANY_ROWS")
    if (errors.length) { mismatches++; console.error(`${String(row._id)}: ${errors.join(",")}`) }
  }
  console.log(`Audited ${rows.length} latest sandbox orders: ${mismatches} mismatches; no writes performed.`)
  if (mismatches) process.exitCode = 2
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Audit failed"); process.exitCode = 1 })
  .finally(async () => { await mongoose.disconnect() })
