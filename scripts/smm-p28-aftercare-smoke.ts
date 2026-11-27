/**
 * P28: synthetic CANCEL/REFILL QA smoke. No NCC HTTP and no wallet mutations
 * by aftercare; only the existing P24 financial QA order fixture writes money.
 *
 * Requires separately acknowledged isolated MongoDB replica set staging and
 * two unique smm_aftercare_qa_attempts indexes (orderId+kind, attemptToken)
 * created ONLY after the existing isolated staging gate has been verified.
 * npm run smm:smoke:aftercare:staging -- --execute USER_ID SERVICE_ID
 */
import { randomUUID } from "node:crypto"
import mongoose from "mongoose"
import { qaReserveSmmOrder, qaFinishSmmOrder } from "../src/services/smm/staging-finance.service"
import { assertDispatchQaGate, qaPrepareSmmDispatch, qaSimulateSmmDispatchResult } from "../src/services/smm/dispatch-qa.service"
import { qaPrepareSmmAftercareIntent, qaApplySyntheticSmmAftercareReply,
  assertSmmAftercareQaGate } from "../src/services/smm/aftercare-qa.service"
import { SmmAftercareQaAttempt } from "../src/models/smm-aftercare-qa-attempt.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmService } from "../src/models/smm-service.model"
import { User } from "../src/models/user.model"
import type { SmmAftercareAction, SmmAftercareQaScenario } from "../src/lib/smm/aftercare-protocol"

function assert(value: unknown, description: string): asserts value {
  if (!value) throw new Error(description)
}
async function mustReject(cb: () => Promise<unknown>, label: string) {
  let rejected = false
  try { await cb() } catch { rejected = true }
  assert(rejected, `Must reject: ${label}`)
}
async function snapshot(orderId: string, userId: string) {
  const [order, user, journal] = await Promise.all([
    SmmOrder.findById(orderId).lean(), User.findById(userId).select("money reservedMoney").lean(),
    SmmWalletOperation.find({ orderId }).sort({ businessKey: 1 }).lean(),
  ])
  assert(order?.qaSandbox && user, "Missing QA order or user")
  return { status: order.status, chargedVnd: order.chargedVnd, refundedVnd: order.refundedVnd,
    userMoney: user.money, reservedMoney: user.reservedMoney,
    operations: journal.map(o => `${o.businessKey}:${o.kind}:${o.amountVnd}:${o.status}`),
  }
}
async function scenario(userId: string, serviceId: string,
  kind: SmmAftercareAction, reply: SmmAftercareQaScenario) {
  const order = await qaReserveSmmOrder({
    userId, serviceId, quantity: 100,
    targetLink: "https://example.com/smm-p28-qa-only",
    clientIdempotencyKey: `p28-${randomUUID().replaceAll("-", "")}`,
  })
  const send = await qaPrepareSmmDispatch(userId, order.orderId)
  const accepted = await qaSimulateSmmDispatchResult({
    userId, orderId: order.orderId, attemptToken: send.attemptToken, outcome: "ACCEPTED",
  })
  assert(accepted.status === "PROCESSING", "Synthetic add did not capture wallet")
  if (kind === "REFILL") await qaFinishSmmOrder(userId, order.orderId, "COMPLETED", 0)
  const competing = await Promise.allSettled([
    qaPrepareSmmAftercareIntent(userId, order.orderId, kind),
    qaPrepareSmmAftercareIntent(userId, order.orderId, kind),
  ])
  const successes = competing.filter(x => x.status === "fulfilled").map(x => x.value)
  assert(successes.length >= 1, "No QA aftercare intent was created")
  // A snapshot write conflict can reject the losing transaction; a unique index
  // still prevents a duplicate intent. Re-read the single committed record.
  const intent = await qaPrepareSmmAftercareIntent(userId, order.orderId, kind)
  assert(intent.idempotent && intent.phase === "PREPARED", "Prepared intent not idempotent")
  assert(successes.every(x => x.attemptToken === intent.attemptToken), "Competing intents disagreed")
  const before = await snapshot(order.orderId, userId)
  const outcome = await qaApplySyntheticSmmAftercareReply({
    orderId: order.orderId, kind, attemptToken: intent.attemptToken, scenario: reply,
  })
  const repeat = await qaApplySyntheticSmmAftercareReply({
    orderId: order.orderId, kind, attemptToken: intent.attemptToken, scenario: reply,
  })
  assert(repeat.idempotent && repeat.phase === outcome.phase, "Result is not idempotent")
  const conflicting: SmmAftercareQaScenario = reply === "ACCEPTED" ? "TIMEOUT" : "ACCEPTED"
  if (outcome.phase !== (conflicting === "ACCEPTED" ? "ACCEPTED" : "UNKNOWN")) {
    await mustReject(() => qaApplySyntheticSmmAftercareReply({
      orderId: order.orderId, kind, attemptToken: intent.attemptToken, scenario: conflicting,
    }), "conflicting outcome cannot overwrite")
  }
  const after = await snapshot(order.orderId, userId)
  assert(JSON.stringify(before) === JSON.stringify(after), "Aftercare altered order, journal or wallet")
  const attempts = await SmmAftercareQaAttempt.find({ orderId: order.orderId, kind }).lean()
  assert(attempts.length === 1 && attempts[0].supplierRequestSent === false, "Duplicate/remote aftercare intent")
  assert(!attempts[0].reference || /^\d{1,20}$/.test(attempts[0].reference), "Unsafe reference persisted")
  return { orderId: order.orderId, kind, scenario: reply, phase: outcome.phase, providerCalls: 0 }
}
async function main() {
  if (process.argv[2] !== "--execute" ||
      process.env.SMM_P28_AFTERCARE_ACK !== "STAGING_P28_AFTERCARE_WRITES_ARE_OK") {
    console.log("P28 aftercare smoke locked; no DB connection opened. Use explicit staging flags and --execute.")
    return
  }
  const [userId, serviceId, ...extra] = process.argv.slice(3)
  assert(extra.length === 0 && [userId, serviceId].every(x => /^[a-f\d]{24}$/i.test(x ?? "")),
    "Provide USER_ID SERVICE_ID")
  // Never create indexes until the existing finance/dispatch staging gate is passed.
  await assertDispatchQaGate()
  if (process.env.SMM_AFTERCARE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT") {
    throw new Error("P28 aftercare QA not acknowledged")
  }
  await SmmAftercareQaAttempt.createIndexes()
  await assertSmmAftercareQaGate()
  const service = await SmmService.findById(serviceId).lean()
  assert(service?.canCancel && service?.canRefill, "QA service must support BOTH cancel and refill")
  const results = []
  for (const kind of ["CANCEL", "REFILL"] as const) {
    for (const response of ["ACCEPTED", "REJECTED_BEFORE_SEND", "TIMEOUT", "PANEL_ERROR", "MALFORMED"] as const) {
      results.push(await scenario(userId, serviceId, kind, response))
    }
  }
  console.log(JSON.stringify({ stagingOnly: true, allPassed: true, providerCalls: 0, cases: results }, null, 2))
}
main().catch(e => { console.error(e instanceof Error ? e.message : "P28 QA failed"); process.exitCode = 1 })
  .finally(async () => { await mongoose.disconnect() })
