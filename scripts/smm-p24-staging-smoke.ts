/**
 * P24 opt-in MongoDB replica-set integration smoke test. MUTATES only an
 * explicitly acknowledged, isolated staging DB. Never calls a real provider.
 *
 * Example (with staging fixture user/service and matching replica set):
 * SMM_P24_E2E_ACK=STAGING_MUTATIONS_ARE_OK \
 * SMM_MODE=mock NODE_ENV=development SMM_CHECKOUT_ENABLED=false \
 * SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_staging MONGODB_URI=... \
 * node --import tsx scripts/smm-p24-staging-smoke.ts --execute USER_ID SERVICE_ID https://example.com/post/1 100 accepted
 *
 * Outcomes: accepted | accepted-partial | rejected | timeout
 * Staging artifacts are intentionally retained for later auditing; this does
 * not silently delete ledger rows or refund synthetic funds after the test.
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { qaReserveSmmOrder, qaFinishSmmOrder } from "../src/services/smm/staging-finance.service"
import { assertDispatchQaGate, qaPrepareSmmDispatch } from "../src/services/smm/dispatch-qa.service"
import { qaApplySyntheticSmmAddReply } from "../src/services/smm/mock-add-qa.service"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { User } from "../src/models/user.model"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit"

const modes = ["accepted", "accepted-partial", "rejected", "timeout"] as const
type Mode = typeof modes[number]
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function main() {
  if (process.argv[2] !== "--execute" || process.env.SMM_P24_E2E_ACK !== "STAGING_MUTATIONS_ARE_OK") {
    console.log("P24 requires --execute and SMM_P24_E2E_ACK=STAGING_MUTATIONS_ARE_OK; no database connection made.")
    return
  }
  const [userId, serviceId, targetLink, rawQuantity, rawMode, ...extra] = process.argv.slice(3)
  const quantity = Number(rawQuantity)
  assert(!extra.length && /^[a-f\d]{24}$/i.test(userId ?? "") && /^[a-f\d]{24}$/i.test(serviceId ?? ""), "Staging fixture IDs invalid")
  assert(typeof targetLink === "string" && targetLink.startsWith("https://"), "Staging target URL invalid")
  assert(/^[1-9]\d{0,8}$/.test(rawQuantity ?? "") && Number.isSafeInteger(quantity), "Quantity invalid")
  assert(modes.includes(rawMode as Mode), "Unknown staging scenario")
  const mode = rawMode as Mode
  await assertDispatchQaGate()
  const key = `smm-p24-${randomUUID()}`
  const reserved = await qaReserveSmmOrder({ userId, serviceId, targetLink, quantity, clientIdempotencyKey: key })
  const duplicate = await qaReserveSmmOrder({ userId, serviceId, targetLink, quantity, clientIdempotencyKey: key })
  assert(duplicate.idempotent && duplicate.orderId === reserved.orderId, "Duplicate reserve charged a second time")
  const prepared = await qaPrepareSmmDispatch(userId, reserved.orderId)
  const duplicatePrepare = await qaPrepareSmmDispatch(userId, reserved.orderId)
  assert(duplicatePrepare.idempotent && duplicatePrepare.attemptToken === prepared.attemptToken, "Duplicate send-intent")
  const scenario = mode === "rejected" ? "REJECTED_BEFORE_SEND" : mode === "timeout" ? "TIMEOUT" : "ACCEPTED"
  const result = await qaApplySyntheticSmmAddReply({ userId, orderId: reserved.orderId,
    attemptToken: prepared.attemptToken, scenario })
  assert(result.simulated && result.providerCallMade === false, "External NCC call was unexpectedly made")
  const repeated = await qaApplySyntheticSmmAddReply({ userId, orderId: reserved.orderId,
    attemptToken: prepared.attemptToken, scenario })
  assert(repeated.idempotent === true, "Duplicate provider outcome was not idempotent")
  if (mode === "accepted" || mode === "accepted-partial") {
    // For partial, ensure refund is strictly between 0 and the captured amount.
    const refund = mode === "accepted-partial" ? Math.floor(reserved.reservedVnd / 2) : 0
    if (mode === "accepted-partial") assert(refund > 0 && refund < reserved.reservedVnd, "Fixture price too small for partial refund")
    const outcome = mode === "accepted-partial" ? "PARTIAL" : "COMPLETED"
    await qaFinishSmmOrder(userId, reserved.orderId, outcome, refund)
    const repeatTerminal = await qaFinishSmmOrder(userId, reserved.orderId, outcome, refund)
    assert(repeatTerminal.refundedVnd === refund, "Duplicate terminal event altered the refund")
  }
  const order = await SmmOrder.findById(reserved.orderId).lean()
  const operations = await SmmWalletOperation.find({ orderId: reserved.orderId }).lean()
  const attempt = await SmmDispatchAttempt.findOne({ orderId: reserved.orderId }).lean()
  const wallet = await User.collection.findOne({ _id: order?.userId }, {
    projection: { [`balanceReservations.${reserved.orderId}`]: 1, money: 1, reservedMoney: 1 },
  })
  assert(order && wallet && attempt, "Missing staging financial evidence")
  const reservation = (wallet.balanceReservations as Record<string, { amount: number; status: string }> | undefined)?.[reserved.orderId] ?? null
  const errors = auditSmmQaLedger(order, operations, reservation, attempt)
  assert(errors.length === 0, `Staging ledger disagreement: ${errors.join(",")}`)
  console.log(JSON.stringify({ scenario: mode, status: order.status, verified: true,
    duplicateReserveSafe: true, duplicateAttemptSafe: true, duplicateOutcomeSafe: true,
    ledgerVerified: true, supplierRequestSent: false, orderId: reserved.orderId }, null, 2))
}
main().catch(e => {
  console.error(e instanceof Error ? e.message : "P24 smoke failed")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
