/**
 * P25 opt-in REAL MongoDB replica-set smoke for synthetic UNKNOWN review.
 * Never invokes NCC HTTP, public tRPC, live checkout or live users.
 * Writes ONLY into an explicitly acknowledged, isolated QA database.
 *
 * Example:
 * NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false \
 * SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging \
 * SMM_P25_UNKNOWN_ACK=STAGING_DUAL_REVIEW_MUTATIONS_ARE_OK MONGODB_URI=... \
 * npm run smm:smoke:unknown:staging -- --execute USER_ID SERVICE_ID FIRST_ADMIN_ID SECOND_ADMIN_ID accepted
 *
 * Accepted | rejected. Requires valid isolated staging fixture users, service,
 * provider, sufficient mock balance and required unique indexes.
 * Does NOT clean up the ledger: immutable artifacts are retained for audit.
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { qaReserveSmmOrder, qaFinishSmmOrder } from "../src/services/smm/staging-finance.service"
import { assertDispatchQaGate, qaPrepareSmmDispatch } from "../src/services/smm/dispatch-qa.service"
import { qaApplySyntheticSmmAddReply } from "../src/services/smm/mock-add-qa.service"
import {
  qaProposeUnknownSmmResolution, qaApproveUnknownSmmResolution,
} from "../src/services/smm/unknown-review-qa.service"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "../src/models/smm-dispatch-review.model"
import { User } from "../src/models/user.model"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit"

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
async function expectRejection(action: () => Promise<unknown>, label: string) {
  try { await action() } catch { return }
  throw new Error(`Unexpected approval accepted: ${label}`)
}
async function main() {
  // Check acknowledgment AND all static staging flags BEFORE opening a DB connection.
  if (process.argv[2] !== "--execute" ||
      process.env.SMM_P25_UNKNOWN_ACK !== "STAGING_DUAL_REVIEW_MUTATIONS_ARE_OK") {
    console.log("P25 requires --execute and SMM_P25_UNKNOWN_ACK; no database connection made.")
    return
  }
  if (process.env.NODE_ENV !== "development" || process.env.SMM_MODE !== "mock" ||
      process.env.SMM_CHECKOUT_ENABLED !== "false" ||
      process.env.SMM_FINANCE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      process.env.SMM_DISPATCH_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      process.env.SMM_UNKNOWN_REVIEW_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT") {
    throw new Error("P25 staging flags are not safe")
  }
  const [userId, serviceId, proposerId, approverId, mode, ...extras] = process.argv.slice(3)
  assert(extras.length === 0 && [userId, serviceId, proposerId, approverId]
    .every(x => /^[a-f\d]{24}$/i.test(x ?? "")), "Four MongoDB IDs are required")
  assert(proposerId.toLowerCase() !== approverId.toLowerCase(), "Two distinct admin IDs required")
  assert(mode === "accepted" || mode === "rejected", "Mode must be accepted or rejected")
  await assertDispatchQaGate()
  // Synthetic fixtures only; no HTTP transport to a provider.
  const unique = randomUUID().replaceAll("-", "").toUpperCase()
  const evidenceRef = `QA-P25_${unique}`
  const reservation = await qaReserveSmmOrder({
    userId, serviceId, targetLink: "https://example.com/smm-staging-fixture",
    quantity: 100, clientIdempotencyKey: `p25-${unique.toLowerCase()}`,
  })
  const prepared = await qaPrepareSmmDispatch(userId, reservation.orderId)
  const timeout = await qaApplySyntheticSmmAddReply({
    userId, orderId: reservation.orderId,
    attemptToken: prepared.attemptToken, scenario: "TIMEOUT",
  })
  assert(timeout.classification === "UNKNOWN" && !timeout.providerCallMade,
    "Synthetic timeout must remain UNKNOWN with no NCC request")
  const decision = mode === "accepted" ? "ACCEPTED" as const : "REJECTED" as const
  const proposal = { adminId: proposerId, orderId: reservation.orderId, decision, evidenceRef }
  const proposed = await qaProposeUnknownSmmResolution(proposal)
  assert(proposed.state === "PENDING" && !proposed.idempotent, "First proposal must be pending")
  const repeatedProposal = await qaProposeUnknownSmmResolution(proposal)
  assert(repeatedProposal.idempotent, "Repeated identical proposal must not create another record")
  await expectRejection(() => qaApproveUnknownSmmResolution(proposal), "self approval")
  await expectRejection(() => qaApproveUnknownSmmResolution({
    ...proposal, adminId: approverId, evidenceRef: `QA-WRONG_${unique}`,
  }), "mismatched evidence")
  await expectRejection(() => qaApproveUnknownSmmResolution({
    ...proposal, adminId: approverId, decision: decision === "ACCEPTED" ? "REJECTED" : "ACCEPTED",
  }), "mismatched decision")
  const approval = { ...proposal, adminId: approverId }
  const approved = await qaApproveUnknownSmmResolution(approval)
  assert(approved.state === "APPROVED" && !approved.idempotent && !approved.supplierRequestSent,
    "Independent administrator must approve with no supplier request")
  const repeatedApproval = await qaApproveUnknownSmmResolution(approval)
  assert(repeatedApproval.idempotent, "Repeated approval must not settle the wallet twice")
  if (mode === "accepted") {
    const finished = await qaFinishSmmOrder(userId, reservation.orderId, "COMPLETED", 0)
    assert(finished.status === "COMPLETED", "Accepted QA order failed to complete")
    const afterFinish = await qaApproveUnknownSmmResolution(approval)
    assert(afterFinish.idempotent, "Approved QA evidence must remain idempotent after completion")
  }
  const order = await SmmOrder.findById(reservation.orderId).lean()
  const ops = await SmmWalletOperation.find({ orderId: reservation.orderId }).lean()
  const attempt = await SmmDispatchAttempt.findOne({ orderId: reservation.orderId }).lean()
  const review = await SmmDispatchReview.findOne({ orderId: reservation.orderId }).lean()
  const wallet = await User.collection.findOne({ _id: order?.userId }, {
    projection: { money: 1, reservedMoney: 1,
      [`balanceReservations.${reservation.orderId}`]: 1 },
  })
  assert(order && attempt && review && wallet && review.approvedBy &&
    String(review.proposedBy) !== String(review.approvedBy) &&
    attempt.supplierRequestSent === false, "Missing or unsafe QA evidence")
  const held = (wallet.balanceReservations as Record<string, {amount: number; status: string}> | undefined)
    ?.[reservation.orderId] ?? null
  const errors = auditSmmQaLedger(order, ops, held, attempt, review)
  assert(errors.length === 0, `QA ledger disagreement: ${errors.join(",")}`)
  assert(review.state === "APPROVED" && review.decision === decision,
    "Two-admin approval journal is inconsistent")
  assert(order.status === (mode === "accepted" ? "COMPLETED" : "REJECTED"),
    "Unexpected terminal QA order status")
  console.log(JSON.stringify({ scenario: mode, orderId: reservation.orderId,
    status: order.status, independentApprovers: true, selfApprovalDenied: true,
    wrongEvidenceDenied: true, duplicateApprovalSafe: true, ledgerVerified: true,
    externalSupplierCalls: 0, productionWrites: false }, null, 2))
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "P25 unknown review smoke failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
