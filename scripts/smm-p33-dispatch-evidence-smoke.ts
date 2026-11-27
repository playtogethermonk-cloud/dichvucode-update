/**
 * P33 opt-in integration smoke for the actual MongoDB QA transaction fence.
 * Never imports the NCC transport or creates production orders.
 *
 * NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false \
 * SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging MONGODB_URI=... \
 * SMM_P33_EVIDENCE_SMOKE_ACK=STAGING_P33_EVIDENCE_OK \
 * npm run smm:smoke:dispatch-evidence:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { assertDispatchQaGate, qaPrepareSmmDispatch, qaSimulateSmmDispatchResult } from "../src/services/smm/dispatch-qa.service"
import { qaReserveSmmOrder, qaFinishSmmOrder } from "../src/services/smm/staging-finance.service"
import { qaProposeUnknownSmmResolution, qaApproveUnknownSmmResolution } from "../src/services/smm/unknown-review-qa.service"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "../src/models/smm-dispatch-review.model"
import { User } from "../src/models/user.model"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit"
import type { SmmQaDispatchOutcome } from "../src/lib/smm/dispatch-qa"

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
async function audit(orderId: string) {
  const order = await SmmOrder.findById(orderId).lean()
  check(order && order.qaSandbox, "Không tìm thấy đơn QA")
  const operations = await SmmWalletOperation.find({ orderId: order._id }).lean()
  const attempt = await SmmDispatchAttempt.findOne({ orderId: order._id }).lean()
  const review = await SmmDispatchReview.findOne({ orderId: order._id }).lean()
  const user = await User.collection.findOne({ _id: order.userId }, {
    projection: { [`balanceReservations.${orderId}`]: 1 },
  })
  const reservation = (user?.balanceReservations as Record<string, { status: string; amount: number }> | undefined)?.[orderId] ?? null
  const errors = auditSmmQaLedger(order, operations.map(op => ({
    kind: op.kind, amountVnd: op.amountVnd, status: op.status,
    orderId: String(op.orderId), userId: String(op.userId), businessKey: op.businessKey,
  })), reservation, attempt ? {
    phase: attempt.phase, supplierRequestSent: attempt.supplierRequestSent,
    workerState: attempt.workerState, workerClaimToken: attempt.workerClaimToken,
    workerClaimedAt: attempt.workerClaimedAt, attemptToken: attempt.attemptToken,
    orderId: String(attempt.orderId), userId: String(attempt.userId), providerId: String(attempt.providerId),
  } : null, review ? {
    state: review.state, decision: review.decision, attemptToken: review.attemptToken,
    orderId: String(review.orderId), proposedBy: String(review.proposedBy),
    approvedBy: review.approvedBy ? String(review.approvedBy) : null,
  } : null, { orderId, userId: String(order.userId), providerId: String(order.providerId) })
  check(errors.length === 0, `Kiểm toán QA không khớp: ${errors.join(", ")}`)
  check(attempt?.supplierRequestSent === false, "Script không được gọi NCC")
  return operations
}
async function runScenario(userId: string, serviceId: string, a: string, b: string, outcome: SmmQaDispatchOutcome) {
  const reserved = await qaReserveSmmOrder({
    userId, serviceId, quantity: 100,
    targetLink: "https://example.com/smm-p33-dispatch-evidence-only",
    clientIdempotencyKey: `p33-evidence-${randomUUID().replaceAll("-", "")}`,
  })
  const prepared = await qaPrepareSmmDispatch(userId, reserved.orderId)
  const request = { userId, orderId: reserved.orderId, attemptToken: prepared.attemptToken, outcome }
  const first = await qaSimulateSmmDispatchResult(request)
  check(!first.idempotent, "Kết quả đầu không được là xử lý lặp")
  const repeated = await qaSimulateSmmDispatchResult(request)
  check(repeated.idempotent, "P33 phải trả kết quả đọc lại có bằng chứng ví đầy đủ")
  await audit(reserved.orderId)
  if (outcome === "ACCEPTED") {
    await qaFinishSmmOrder(userId, reserved.orderId, "COMPLETED", 0)
    const afterCompletion = await qaSimulateSmmDispatchResult(request)
    check(afterCompletion.idempotent && afterCompletion.status === "COMPLETED",
      "Không xác minh được CAPTURE sau khi đơn hoàn tất")
  }
  if (outcome === "UNKNOWN") {
    const evidenceRef = `QA-P33_${randomUUID().replaceAll("-", "")}`
    await qaProposeUnknownSmmResolution({ orderId: reserved.orderId, adminId: a, decision: "REJECTED", evidenceRef })
    const reviewed = await qaApproveUnknownSmmResolution({ orderId: reserved.orderId, adminId: b,
      decision: "REJECTED", evidenceRef })
    check(reviewed.state === "APPROVED", "UNKNOWN phải do admin thứ hai quyết toán")
  }
  const finalRows = await audit(reserved.orderId)
  check(finalRows.filter(r => r.kind === "CAPTURE" || r.kind === "RELEASE").length === 1,
    "Không có đúng một quyết toán CAPTURE/RELEASE")
  return { scenario: outcome, orderId: reserved.orderId, providerCallsMade: 0 }
}
async function main() {
  if (process.argv[2] !== "--execute" ||
      process.env.SMM_P33_EVIDENCE_SMOKE_ACK !== "STAGING_P33_EVIDENCE_OK") {
    console.log("P33 smoke locked. No database opened. Requires explicit staging ACK and --execute.")
    return
  }
  const [userId, serviceId, adminA, adminB, ...extra] = process.argv.slice(3)
  check(extra.length === 0 && [userId, serviceId, adminA, adminB].every(x => /^[a-f\d]{24}$/i.test(x ?? "")),
    "Cần USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID")
  check(adminA.toLowerCase() !== adminB.toLowerCase(), "Đối soát UNKNOWN cần hai admin khác nhau")
  await assertDispatchQaGate() // replica set + unique indexes + strict isolated staging flags
  const results=[]
  for (const outcome of ["ACCEPTED", "REJECTED", "UNKNOWN"] as const) {
    results.push(await runScenario(userId,serviceId,adminA,adminB,outcome))
  }
  console.log(JSON.stringify({ stagingOnly:true, passed:true, results }, null, 2))
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "P33 staging smoke failed")
  process.exitCode=1
}).finally(async () => { await mongoose.disconnect() })
