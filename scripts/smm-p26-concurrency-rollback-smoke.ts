/**
 * P26: real replica-set QA concurrency + full transaction rollback probe.
 * MODIFIES ONLY the explicitly acknowledged staging DB. No provider network.
 * Ledger and orders are retained as staging audit evidence; no hidden cleanup.
 *
 * NODE_ENV=development SMM_MODE=mock SMM_CHECKOUT_ENABLED=false \
 * SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_P26_RACE_ACK=STAGING_P26_WRITES_ARE_OK \
 * SMM_P26_ROLLBACK_PROBE_ACK=STAGING_P26_ROLLBACK_IS_OK \
 * SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging MONGODB_URI=... \
 * npm run smm:smoke:race:staging -- --execute USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { qaReserveSmmOrder, qaResolveSmmReservation, qaFinishSmmOrder } from "../src/services/smm/staging-finance.service"
import { assertDispatchQaGate, qaPrepareSmmDispatch } from "../src/services/smm/dispatch-qa.service"
import { qaApplySyntheticSmmAddReply } from "../src/services/smm/mock-add-qa.service"
import { qaProposeUnknownSmmResolution, qaApproveUnknownSmmResolution } from "../src/services/smm/unknown-review-qa.service"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "../src/models/smm-dispatch-review.model"
import { User } from "../src/models/user.model"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit"

function assert(value: unknown, msg: string): asserts value {
  if (!value) throw new Error(msg)
}
const newKey = (tag: string) => `p26-${tag}-${randomUUID().replaceAll("-", "")}`
const link = "https://example.com/smm-p26-staging-test"

/** Only a known MongoDB race/idempotency conflict may be an expected loser. */
function expectedRaceRejection(reason: unknown): boolean {
  const err = reason as { code?: number; message?: string;
    hasErrorLabel?: (name: string) => boolean } | null
  if (!err) return false
  if (err.code === 11000 || err.code === 112 || err.code === 251 ||
      err.hasErrorLabel?.("TransientTransactionError")) return true
  return /idempotency key.*khác|duplicate key|write.?conflict|transaction aborted|NoSuchTransaction/i.test(err.message ?? "")
}
function rejectUnexpectedRaceErrors(results: PromiseSettledResult<unknown>[], label: string) {
  const unexpected = results.filter(x => x.status === "rejected" && !expectedRaceRejection(x.reason))
  assert(unexpected.length === 0, `${label}: unexpected competing request failure`)
}

type WalletSnapshot = {
  money: number
  reservedMoney: number
  reservationKeys: string[]
}
async function snapshotWallet(userId: string): Promise<WalletSnapshot> {
  const row = await User.findById(userId).select("money reservedMoney balanceReservations").lean()
  assert(row, "Staging wallet owner missing")
  assert(Number.isSafeInteger(row.money) && Number.isSafeInteger(row.reservedMoney), "Invalid staging wallet amounts")
  return { money: row.money, reservedMoney: row.reservedMoney,
    reservationKeys: Object.keys(row.balanceReservations ?? {}).sort() }
}
function sameWallet(actual: WalletSnapshot, expected: WalletSnapshot, label: string) {
  assert(actual.money === expected.money, `${label}: wallet.money changed`)
  assert(actual.reservedMoney === expected.reservedMoney, `${label}: wallet.reservedMoney changed`)
  assert(JSON.stringify(actual.reservationKeys) === JSON.stringify(expected.reservationKeys),
    `${label}: reservation keys changed`)
}
async function verifyLedger(orderId: string, userId: string) {
  const order = await SmmOrder.findById(orderId).lean()
  assert(order && order.qaSandbox && String(order.userId) === userId.toLowerCase(), "Wrong QA order")
  const ops = await SmmWalletOperation.find({ orderId }).lean()
  const attempt = await SmmDispatchAttempt.findOne({ orderId }).lean()
  const review = await SmmDispatchReview.findOne({ orderId }).lean()
  const wallet = await User.collection.findOne({ _id: order.userId }, {
    projection: { [`balanceReservations.${orderId}`]: 1 },
  })
  const reservation = (wallet?.balanceReservations as Record<string, { amount: number; status: string }> | undefined)?.[orderId] ?? null
  const errors = auditSmmQaLedger(order, ops, reservation, attempt, review)
  assert(errors.length === 0, `QA ledger mismatch: ${errors.join(",")}`)
  return ops
}
async function identicalConcurrentReserves(userId: string, serviceId: string) {
  const before = await snapshotWallet(userId)
  const key = newKey("identical")
  const input = { userId, serviceId, targetLink: link, quantity: 100, clientIdempotencyKey: key }
  const concurrent = await Promise.allSettled([qaReserveSmmOrder(input), qaReserveSmmOrder(input)])
  assert(concurrent.some(row => row.status === "fulfilled"), "Both parallel identical requests failed")
  rejectUnexpectedRaceErrors(concurrent, "identical-reserve")
  const retry = await qaReserveSmmOrder(input)
  assert(retry.idempotent, "Retry after race must be idempotent")
  const count = await SmmOrder.countDocuments({ userId, clientIdempotencyKey: key })
  assert(count === 1, "Identical concurrent requests created multiple orders")
  assert(concurrent.filter(x => x.status === "fulfilled").every(x => x.value.orderId === retry.orderId),
    "Concurrent requests returned different orders")
  const after = await snapshotWallet(userId)
  assert(after.reservedMoney - before.reservedMoney === retry.reservedVnd, "Parallel hold was not exactly once")
  assert(after.money === before.money, "Reserving must not debit money")
  await verifyLedger(retry.orderId, userId)
  await qaResolveSmmReservation(userId, retry.orderId, "RELEASE")
  const released = await snapshotWallet(userId)
  // Released reservations remain in VNHOST as immutable evidence (one new key).
  assert(released.money === before.money && released.reservedMoney === before.reservedMoney,
    "Release did not restore available funds")
  await verifyLedger(retry.orderId, userId)
  return { test: "identical-reserve-race", orderId: retry.orderId, count }
}
async function conflictingConcurrentReserves(userId: string, serviceId: string) {
  const before = await snapshotWallet(userId)
  const key = newKey("conflict")
  const first = { userId, serviceId, targetLink: `${link}?variant=1`, quantity: 100, clientIdempotencyKey: key }
  const second = { ...first, targetLink: `${link}?variant=2` }
  const responses = await Promise.allSettled([qaReserveSmmOrder(first), qaReserveSmmOrder(second)])
  assert(responses.filter(x => x.status === "fulfilled").length === 1,
    "Conflicting concurrent requests did not select exactly one intent")
  rejectUnexpectedRaceErrors(responses, "conflicting-reserve")
  const order = await SmmOrder.findOne({ userId, clientIdempotencyKey: key }).lean()
  assert(order && order.qaSandbox, "Missing winning order")
  assert(order.targetLink.includes("variant=1") || order.targetLink.includes("variant=2"), "Wrong winner")
  const losingInput = order.targetLink.includes("variant=1") ? second : first
  let refused = false
  try { await qaReserveSmmOrder(losingInput) } catch { refused = true }
  assert(refused, "Conflicting retry was incorrectly accepted")
  const after = await snapshotWallet(userId)
  assert(after.reservedMoney - before.reservedMoney === order.reservedVnd, "Conflicting requests double held")
  await verifyLedger(String(order._id), userId)
  await qaResolveSmmReservation(userId, String(order._id), "RELEASE")
  const released = await snapshotWallet(userId)
  assert(released.reservedMoney === before.reservedMoney && released.money === before.money,
    "Conflicting race cleanup failed")
  await verifyLedger(String(order._id), userId)
  return { test: "conflicting-reserve-race", orderId: String(order._id) }
}
async function forceRollback(userId: string, serviceId: string) {
  const before = await snapshotWallet(userId)
  const beforeOpCount = await SmmWalletOperation.countDocuments({ userId })
  const key = newKey("rollback")
  let thrown = false
  try {
    await qaReserveSmmOrder({ userId, serviceId, targetLink: link, quantity: 100,
      clientIdempotencyKey: key, qaAbortAfterLedgerWrite: true })
  } catch (error) {
    thrown = error instanceof Error && error.message.includes("P26_FORCED_ROLLBACK_AFTER_LEDGER")
  }
  assert(thrown, "Expected abort after User, Order and SmmWalletOperation writes")
  assert(await SmmOrder.countDocuments({ userId, clientIdempotencyKey: key }) === 0,
    "Aborted order persisted")
  sameWallet(await snapshotWallet(userId), before, "forced transaction rollback")
  assert(await SmmWalletOperation.countDocuments({ userId }) === beforeOpCount,
    "A journal entry survived a rolled-back transaction")
  // No orphan wallet ledger entry may survive the forced failure.
  return { test: "rollback-after-ledger", orderPersisted: false, walletRestored: true }
}
async function concurrentApprovals(userId: string, serviceId: string, proposerId: string, approverId: string,
  decision: "ACCEPTED" | "REJECTED") {
  const before = await snapshotWallet(userId)
  const unique = randomUUID().replaceAll("-", "").toUpperCase()
  const reserved = await qaReserveSmmOrder({ userId, serviceId, targetLink: link, quantity: 100,
    clientIdempotencyKey: newKey("approval") })
  const prepared = await qaPrepareSmmDispatch(userId, reserved.orderId)
  const timeout = await qaApplySyntheticSmmAddReply({ userId, orderId: reserved.orderId,
    attemptToken: prepared.attemptToken, scenario: "TIMEOUT" })
  assert(timeout.classification === "UNKNOWN" && !timeout.providerCallMade, "Real provider was contacted")
  const proposal = { adminId: proposerId, orderId: reserved.orderId, decision,
    evidenceRef: `QA-P26_${unique}` }
  await qaProposeUnknownSmmResolution(proposal)
  const approval = { ...proposal, adminId: approverId }
  const parallel = await Promise.allSettled([
    qaApproveUnknownSmmResolution(approval), qaApproveUnknownSmmResolution(approval),
  ])
  assert(parallel.some(x => x.status === "fulfilled"), "Both competing approvals failed")
  rejectUnexpectedRaceErrors(parallel, "dual-admin-approval")
  const repeated = await qaApproveUnknownSmmResolution(approval)
  assert(repeated.idempotent && repeated.state === "APPROVED", "Approval retry not idempotent")
  const ops = await verifyLedger(reserved.orderId, userId)
  const operation = decision === "ACCEPTED" ? "CAPTURE" : "RELEASE"
  assert(ops.filter(x => x.kind === operation).length === 1, "Multiple wallet decisions")
  assert(ops.filter(x => x.kind === "RESERVE").length === 1, "Multiple reserve entries")
  const after = await snapshotWallet(userId)
  assert(after.reservedMoney === before.reservedMoney, "Approval failed to settle the hold")
  assert(after.money === before.money - (decision === "ACCEPTED" ? reserved.reservedVnd : 0),
    "Approval wallet adjustment does not match decision")
  if (decision === "ACCEPTED") {
    await qaFinishSmmOrder(userId, reserved.orderId, "COMPLETED", 0)
    await verifyLedger(reserved.orderId, userId)
  }
  return { test: `approval-race-${decision.toLowerCase()}`, orderId: reserved.orderId,
    capturedOnce: true, supplierRequestSent: false }
}

async function main() {
  // Check ACK/flags and arguments strictly BEFORE connecting to MongoDB.
  if (process.argv[2] !== "--execute" ||
      process.env.SMM_P26_RACE_ACK !== "STAGING_P26_WRITES_ARE_OK" ||
      process.env.SMM_P26_ROLLBACK_PROBE_ACK !== "STAGING_P26_ROLLBACK_IS_OK") {
    console.log("P26 smoke locked: --execute and both staging acknowledgments required; no DB connection.")
    return
  }
  assert(process.env.NODE_ENV === "development" && process.env.SMM_MODE === "mock" &&
    process.env.SMM_CHECKOUT_ENABLED === "false" &&
    process.env.SMM_FINANCE_QA_ENABLED === "STAGING_ONLY_I_ACCEPT" &&
    process.env.SMM_DISPATCH_QA_ENABLED === "STAGING_ONLY_I_ACCEPT" &&
    process.env.SMM_UNKNOWN_REVIEW_QA_ENABLED === "STAGING_ONLY_I_ACCEPT", "P26 unsafe staging flags")
  const [userId, serviceId, proposerId, approverId, ...extras] = process.argv.slice(3)
  assert(extras.length === 0 && [userId, serviceId, proposerId, approverId].every(x => /^[a-f\d]{24}$/i.test(x ?? "")),
    "Provide staging USER_ID SERVICE_ID ADMIN_A_ID ADMIN_B_ID")
  assert(proposerId.toLowerCase() !== approverId.toLowerCase(), "Two distinct admins required")
  await assertDispatchQaGate() // verifies isolated replica set and unique indexes
  const results = []
  results.push(await identicalConcurrentReserves(userId, serviceId))
  results.push(await conflictingConcurrentReserves(userId, serviceId))
  results.push(await forceRollback(userId, serviceId))
  results.push(await concurrentApprovals(userId, serviceId, proposerId, approverId, "ACCEPTED"))
  results.push(await concurrentApprovals(userId, serviceId, proposerId, approverId, "REJECTED"))
  console.log(JSON.stringify({ stagingOnly: true, providerCallsMade: 0,
    checks: results, allPassed: results.length === 5 }, null, 2))
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "P26 race/rollback smoke failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
