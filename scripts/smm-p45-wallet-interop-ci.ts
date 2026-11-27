/**
 * P45.7 REAL MongoDB replica-set integration test; synthetic users and VND only.
 * Never calls the supplier, never runs against production, never drops data.
 * Uses the same checkout function and shared VNHOST wallet debit implementation
 * used by the application. The dedicated CI DB must be empty.
 */
import assert from "node:assert/strict"
import mongoose, { Types } from "mongoose"
import { connectDB } from "../src/lib/db"
import { calculateSmmQuote } from "../src/lib/smm/core"
import { reserveLiveSmmOrder, claimOneLiveSmmDispatch, persistLiveSmmSupplierOutcome, runOneLiveSmmDispatch } from "../src/services/smm/live-checkout.service"
import { deductCredit } from "../src/services/log.service"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmLiveDispatch } from "../src/models/smm-live-dispatch.model"
import { SmmApiSpendWindow } from "../src/models/smm-api-spend-window.model"

const DB = "vnhost_smm_p45_wallet_ci"
const URI = `mongodb://127.0.0.1:27017/${DB}?replicaSet=rs0&directConnection=true`
const ACK = "ISOLATED_P45_WALLET_RS0_CI_ONLY"
function preflight(): void {
  if (process.env.SMM_P45_WALLET_INTEROP_CI_ACK !== ACK ||
      process.env.MONGODB_URI !== URI || process.env.NODE_ENV !== "production" ||
      process.env.SMM_MODE !== "live" || process.env.SMM_CHECKOUT_ENABLED !== "true" ||
      process.env.SMM_LIVE_SEND_ENABLED !== "true" ||
      process.env.SMM_PROVIDER_HOST_ALLOWLIST !== "ci-only.invalid" ||
      process.env.SMM_LIVE_WORKER_SECRET !== "ci-wallet-fixture-token-not-for-production-123456789") {
    throw new Error("P45.7 requires the exact empty loopback rs0 CI database and explicit ACK")
  }
}
function id(): Types.ObjectId { return new Types.ObjectId() }
async function main() {
  preflight() // FAIL CLOSED before opening any MongoDB connection.
  await connectDB()
  const db = mongoose.connection.db
  if (!db || db.databaseName !== DB || !(await db.admin().command({ hello: 1 })).setName) {
    throw new Error("P45.7 refuses non-replica-set/non-isolated database")
  }
  for (const coll of await db.listCollections().toArray()) {
    if (await db.collection(coll.name).estimatedDocumentCount() !== 0) {
      throw new Error("P45.7 refuses any preexisting records in the CI database")
    }
  }
  // Indexes are explicitly created before accepting funds; checkout verifies them.
  await SmmOrder.collection.createIndex({ userId: 1, clientIdempotencyKey: 1 }, { unique: true })
  await SmmOrder.collection.createIndex({ providerId: 1, upstreamOrderId: 1 }, {
    unique: true, partialFilterExpression: { upstreamOrderId: { $type: "string" } },
  })
  await SmmWalletOperation.collection.createIndex({ businessKey: 1 }, { unique: true })
  await SmmLiveDispatch.collection.createIndex({ orderId: 1 }, { unique: true })
  await SmmApiSpendWindow.collection.createIndex({ userId: 1, dayStart: 1 }, { unique: true })

  const providerId = id(), categoryId = id(), serviceId = id()
  const amount = calculateSmmQuote({ sourceRatePerThousand: "900", fxVndPerCurrency: "1",
    quantity: 1000, markupBps: 0 })
  assert.equal(amount, 900)
  await db.collection("smm_providers").insertOne({ _id: providerId, name: "CI supplier only",
    endpoint: "https://ci-only.invalid/api/v2", enabled: true, encryptedApiKey: "CI_NEVER_SENT",
    currency: "VND", fxVndPerCurrency: "1", markupBps: 0 })
  await db.collection("smm_services").insertOne({ _id: serviceId, providerId, categoryId,
    externalId: "ci-service-101", name: "CI fixture", ratePerThousand: "900",
    min: 1, max: 10000, type: "Default", available: true, visible: true })
  async function addUser(money: number) {
    const user = id()
    await db.collection("users").insertOne({ _id: user, banned: 0, money, reservedMoney: 0,
      balanceReservations: {}, username: `ci_${String(user)}`, email: `${user}@example.invalid`, password: "CI_ONLY" })
    return user
  }
  const params = (user: Types.ObjectId, key: string, link: string, dailyLimit = 1500) => ({
    userId: String(user), serviceId: String(serviceId), targetLink: link, quantity: 1000,
    clientIdempotencyKey: key, expectedTotalVnd: amount, apiDailyLimitVnd: dailyLimit,
  })
  const userA = await addUser(5000)
  const orderA = await reserveLiveSmmOrder(params(userA, "ci-wallet-order-001", "https://example.com/a"))
  assert.equal(orderA.idempotent, false)
  const replay = await reserveLiveSmmOrder(params(userA, "ci-wallet-order-001", "https://example.com/a"))
  assert.equal(replay.idempotent, true)
  assert.equal(replay.orderId, orderA.orderId)
  await assert.rejects(reserveLiveSmmOrder(params(userA, "ci-wallet-order-001", "https://example.com/tampered")), /Khóa đặt đơn/)
  await assert.rejects(reserveLiveSmmOrder(params(userA, "ci-wallet-order-002", "https://example.com/b")), /hạn mức chi tiêu/)
  const dayA = await SmmApiSpendWindow.findOne({ userId: userA }).lean()
  assert.equal(dayA?.spentVnd, amount)
  assert.equal(dayA?.orderCount, 1)
  assert.equal(await SmmOrder.countDocuments({ userId: userA }), 1)
  assert.equal(await SmmWalletOperation.countDocuments({ userId: userA }), 1)
  const walletA = await db.collection("users").findOne({ _id: userA })
  assert.equal(walletA?.money, 5000)
  assert.equal(walletA?.reservedMoney, amount)
  assert.equal(walletA?.balanceReservations?.[orderA.orderId]?.amount, amount)
  assert.equal(await SmmLiveDispatch.countDocuments({ userId: userA, state: "PENDING" }), 1)

  // Daily-quota increment MUST ROLLBACK if the VNHOST wallet is insufficient.
  const poor = await addUser(amount - 1)
  await assert.rejects(reserveLiveSmmOrder(params(poor, "ci-wallet-poor-001", "https://example.com/poor")), /Số dư khả dụng/)
  assert.equal(await SmmApiSpendWindow.countDocuments({ userId: poor }), 0)
  assert.equal(await SmmOrder.countDocuments({ userId: poor }), 0)
  assert.equal(await SmmLiveDispatch.countDocuments({ userId: poor }), 0)
  assert.equal(await SmmWalletOperation.countDocuments({ userId: poor }), 0)

  // Real source path for other VNHOST products: direct deductCredit CAS.
  // With money=1600, a reserve of 900 and an external charge of 800 cannot
  // both succeed. They deliberately race against the SAME user document.
  const raceUser = await addUser(1600)
  const raceResults = await Promise.allSettled([
    reserveLiveSmmOrder(params(raceUser, "ci-wallet-race-001", "https://example.com/race", 1500)),
    deductCredit({ userId: raceUser, amount: 800, content: "P45.7 CI concurrent VNHOST purchase" }),
  ])
  const checkoutSuccess = raceResults[0].status === "fulfilled"
  const debitSuccess = raceResults[1].status === "fulfilled"
  assert.equal(Number(checkoutSuccess) + Number(debitSuccess), 1,
    "A reserve and a competing VNHOST debit must never overspend the same money")
  const raceWallet = await db.collection("users").findOne({ _id: raceUser })
  assert.equal(raceWallet?.money, debitSuccess ? 800 : 1600)
  assert.equal(raceWallet?.reservedMoney, checkoutSuccess ? amount : 0)
  assert.ok((raceWallet?.money ?? -1) - (raceWallet?.reservedMoney ?? 0) >= 0)
  assert.equal(await SmmOrder.countDocuments({ userId: raceUser }), Number(checkoutSuccess))
  assert.equal(await SmmWalletOperation.countDocuments({ userId: raceUser }), Number(checkoutSuccess))
  assert.equal(await SmmLiveDispatch.countDocuments({ userId: raceUser }), Number(checkoutSuccess))
  assert.equal(await SmmApiSpendWindow.countDocuments({ userId: raceUser }), Number(checkoutSuccess))
  const balanceLogs = await db.collection("logbalances").find({ userId: raceUser }).toArray()
  assert.equal(balanceLogs.length, Number(debitSuccess))
  if (debitSuccess) {
    assert.equal(balanceLogs[0].moneyBefore, 1600)
    assert.equal(balanceLogs[0].moneyAfter, 800)
    assert.equal(balanceLogs[0].moneyChange, -800)
  }
  // P45.8: worker must claim the dispatch AND transition the order together.
  // No supplier HTTP is used: this exercises only durable MongoDB state.
  const claimed = await claimOneLiveSmmDispatch()
  if (!claimed || !claimed.order || !claimed.claimToken) {
    throw new Error("A healthy reserved order must be claimable, not quarantined")
  }
  assert.equal(String(claimed.order._id), orderA.orderId)
  assert.equal(claimed.dispatch.state, "CLAIMED")
  assert.equal(claimed.order.status, "SUBMITTING")
  const claimedOrder = await SmmOrder.findById(orderA.orderId).lean()
  const claimedDispatch = await SmmLiveDispatch.findOne({ orderId: claimed?.order._id }).lean()
  assert.equal(claimedOrder?.status, "SUBMITTING")
  assert.equal(claimedDispatch?.state, "CLAIMED")
  assert.equal(claimedDispatch?.claimToken, claimed.claimToken)

  // Simulate a cryptographically authenticated supplier response captured by
  // another CI fixture, NOT an actual provider call. Only the settlement path
  // may consume the real production-style reservation in this test.
  const acceptedId = "ci-upstream-accepted-001"
  const recorded = await persistLiveSmmSupplierOutcome({
    dispatchId: claimed.dispatch._id, orderId: claimed.order._id,
    claimToken: claimed.claimToken,
    result: { outcome: "ACCEPTED", orderId: acceptedId, retry: false },
  })
  assert.equal(recorded?.type, "accepted")
  assert.equal((await SmmOrder.findById(orderA.orderId).lean())?.upstreamOrderId, acceptedId)
  assert.equal((await SmmLiveDispatch.findById(claimed.dispatch._id).lean())?.state, "UPSTREAM_ACCEPTED")
  const settlement = await runOneLiveSmmDispatch()
  assert.equal(settlement.type, "settlement")
  if (!("settled" in settlement)) throw new Error("Synthetic NCC acceptance did not reach settlement")
  assert.equal(settlement.settled, true)
  const captured = await SmmOrder.findById(orderA.orderId).lean()
  const settledDispatch = await SmmLiveDispatch.findById(claimed.dispatch._id).lean()
  const capturedWallet = await db.collection("users").findOne({ _id: userA })
  const captureJournal = await SmmWalletOperation.find({ orderId: claimed.order._id }).lean()
  const captureLogs = await db.collection("logbalances").find({ userId: userA,
    content: `SMM LIVE CAPTURE ${orderA.orderId}` }).toArray()
  assert.equal(captured?.status, "PROCESSING")
  assert.equal(captured?.upstreamOrderId, acceptedId)
  assert.equal(captured?.chargedVnd, amount)
  assert.equal(settledDispatch?.state, "SETTLED")
  assert.equal(capturedWallet?.money, 5000 - amount)
  assert.equal(capturedWallet?.reservedMoney, 0)
  assert.equal(capturedWallet?.balanceReservations?.[orderA.orderId]?.status, "consumed")
  assert.deepEqual(captureJournal.map(x => x.kind).sort(), ["CAPTURE", "RESERVE"])
  assert.equal(captureLogs.length, 1)
  assert.equal(captureLogs[0].moneyBefore, 5000)
  assert.equal(captureLogs[0].moneyChange, -amount)
  assert.equal(captureLogs[0].moneyAfter, 5000 - amount)
  const replayAfterCapture = await reserveLiveSmmOrder(params(userA,
    "ci-wallet-order-001", "https://example.com/a"))
  assert.equal(replayAfterCapture.idempotent, true)
  assert.equal(replayAfterCapture.status, "PROCESSING")
  assert.equal(await SmmWalletOperation.countDocuments({ orderId: claimed.order._id, kind: "CAPTURE" }), 1)

  // Invalid RESERVE evidence must abort the claim transaction itself, not
  // leave the customer order stuck in CLAIMED/SUBMITTING awaiting a provider
  // operation which was never started.
  const damagedUser = await addUser(3000)
  const damagedOrder = await reserveLiveSmmOrder(params(damagedUser,
    "ci-wallet-damaged-001", "https://example.com/damaged"))
  await SmmWalletOperation.updateOne({ orderId: new Types.ObjectId(damagedOrder.orderId),
    kind: "RESERVE" }, { $set: { amountVnd: amount - 1 } })
  await db.collection("smm_live_dispatches").updateOne({
    orderId: new Types.ObjectId(damagedOrder.orderId),
  }, { $set: { createdAt: new Date("1998-01-01T00:00:00.000Z") } })
  const damagedClaim = await claimOneLiveSmmDispatch()
  assert.equal(damagedClaim?.order, null)
  assert.equal(damagedClaim?.dispatch.state, "QUARANTINED")
  assert.equal(damagedClaim?.dispatch.quarantineReason, "INVALID_WALLET_LEDGER")
  assert.equal((await SmmLiveDispatch.findOne({
    orderId: new Types.ObjectId(damagedOrder.orderId),
  }).lean())?.state, "QUARANTINED")
  assert.equal((await SmmOrder.findById(damagedOrder.orderId).lean())?.status, "RESERVED")
  assert.equal((await db.collection("users").findOne({ _id: damagedUser }))?.reservedMoney, amount)

  // An orphan PENDING outbox is invalid. The atomic claim transaction MUST
  // roll back the outbox state if its corresponding RESERVED order is missing.
  // Give it an older creation time so it wins the worker's FIFO selection.
  const orphanOrderId = id()
  await SmmLiveDispatch.create({ orderId: orphanOrderId, userId: userA,
    providerId, externalServiceId: "ci-service-101", state: "PENDING",
    createdAt: new Date("2000-01-01T00:00:00.000Z"),
  })
  const orphanClaim = await claimOneLiveSmmDispatch()
  assert.equal(orphanClaim?.order, null)
  assert.equal(orphanClaim?.dispatch.quarantineReason, "INVALID_ORDER")
  const orphanAfter = await SmmLiveDispatch.findOne({ orderId: orphanOrderId }).lean()
  assert.equal(orphanAfter?.state, "QUARANTINED", "Orphan MUST be quarantined before any provider send")
  assert.equal(orphanAfter?.claimToken ?? null, null)
  assert.equal(orphanAfter?.claimedAt ?? null, null)
  assert.equal(await SmmOrder.countDocuments({ _id: orphanOrderId }), 0)
  assert.equal((await db.collection("users").findOne({ _id: userA }))?.money, 5000 - amount)
  assert.equal(await SmmWalletOperation.countDocuments({ userId: userA }), 2)
  // Both damaged PENDING intents are quarantined. A healthy later order must
  // still be claimable so one corrupt document cannot starve the entire queue.
  const afterQuarantine = await claimOneLiveSmmDispatch()
  if (checkoutSuccess) {
    if (!afterQuarantine?.order) throw new Error("A healthy order was starved by quarantined intents")
    assert.equal(String(afterQuarantine.order.userId), String(raceUser))
    assert.equal(afterQuarantine.order.status, "SUBMITTING")
  } else {
    assert.equal(afterQuarantine, null)
  }

  // P45.9: a synthetic UNKNOWN outcome must update BOTH the supplier intent
  // and the canonical order atomically, while leaving the held VND untouched.
  const uncertainUser = await addUser(5000)
  const uncertainOrder = await reserveLiveSmmOrder(params(uncertainUser,
    "ci-wallet-unknown-001", "https://example.com/unknown"))
  const uncertainClaim = await claimOneLiveSmmDispatch()
  if (!uncertainClaim?.order || !uncertainClaim.claimToken) throw new Error("Expected synthetic UNKNOWN order")
  assert.equal(String(uncertainClaim.order._id), uncertainOrder.orderId)
  const unknownWritten = await persistLiveSmmSupplierOutcome({
    dispatchId: uncertainClaim.dispatch._id, orderId: uncertainClaim.order._id,
    claimToken: uncertainClaim.claimToken,
    result: { outcome: "UNKNOWN", reason: "TRANSPORT_FAILURE", retry: false },
  })
  assert.equal(unknownWritten?.type, "unknown")
  const unknownIntent = await SmmLiveDispatch.findById(uncertainClaim.dispatch._id).lean()
  const unknownOrderRow = await SmmOrder.findById(uncertainOrder.orderId).lean()
  const unknownWallet = await db.collection("users").findOne({ _id: uncertainUser })
  assert.equal(unknownIntent?.state, "UNKNOWN")
  assert.equal(unknownIntent?.unknownReason, "TRANSPORT_FAILURE")
  assert.equal(unknownOrderRow?.status, "UNKNOWN_UPSTREAM")
  assert.equal(unknownOrderRow?.pollPausedForReview, true)
  assert.equal(unknownWallet?.money, 5000)
  assert.equal(unknownWallet?.reservedMoney, amount)
  assert.equal(await SmmWalletOperation.countDocuments({ userId: uncertainUser }), 1)
  await assert.rejects(persistLiveSmmSupplierOutcome({
    dispatchId: uncertainClaim.dispatch._id, orderId: uncertainClaim.order._id,
    claimToken: uncertainClaim.claimToken,
    result: { outcome: "ACCEPTED", orderId: "late-cannot-overwrite-admin", retry: false },
  }), /đã được đối soát hoặc thay đổi/)
  assert.equal((await SmmOrder.findById(uncertainOrder.orderId).lean())?.upstreamOrderId, undefined)

  // A different order returning the SAME supplier order ID must fail the
  // unique index and roll back BOTH writes. We never auto-send a second add.
  const collisionUser = await addUser(5000)
  const collisionOrder = await reserveLiveSmmOrder(params(collisionUser,
    "ci-wallet-duplicate-ncc", "https://example.com/duplicate-ncc"))
  const collisionClaim = await claimOneLiveSmmDispatch()
  if (!collisionClaim?.order || !collisionClaim.claimToken) throw new Error("Expected collision fixture")
  assert.equal(String(collisionClaim.order._id), collisionOrder.orderId)
  await assert.rejects(persistLiveSmmSupplierOutcome({
    dispatchId: collisionClaim.dispatch._id, orderId: collisionClaim.order._id,
    claimToken: collisionClaim.claimToken,
    result: { outcome: "ACCEPTED", orderId: acceptedId, retry: false },
  }), /E11000|duplicate key/i)
  assert.equal((await SmmLiveDispatch.findById(collisionClaim.dispatch._id).lean())?.state, "CLAIMED")
  assert.equal((await SmmOrder.findById(collisionOrder.orderId).lean())?.status, "SUBMITTING")
  assert.equal((await SmmOrder.findById(collisionOrder.orderId).lean())?.upstreamOrderId, undefined)
  const collisionWallet = await db.collection("users").findOne({ _id: collisionUser })
  assert.equal(collisionWallet?.money, 5000)
  assert.equal(collisionWallet?.reservedMoney, amount)

  // No supplier network I/O occurs anywhere in this CI test; all accepted
  // replies are persisted directly to the isolated synthetic database.
  console.log(JSON.stringify({ passed: true, database: DB, syntheticWallets: 6,
    quotaVnd: 1500, cases: ["idempotent-replay", "different-payload-rejected",
      "daily-spend-capped", "quota-rolls-back-on-insufficient-funds",
      "live-reserve-vs-vnhost-debit-race", "outbox-and-wallet-ledger-consistent",
      "transactional-claim-and-order-state", "synthetic-accepted-capture-and-logbalance",
      "invalid-reserve-evidence-is-quarantined",
      "post-capture-idempotent-replay", "orphan-quarantined-before-network", "healthy-pending-not-starved", "atomic-synthetic-unknown-no-wallet-change",
      "late-accepted-cannot-overwrite-unknown", "duplicate-upstream-id-rolls-back-both-writes"],
    simulatedSupplierCalls: 0, actualSupplierCalls: 0, realCustomerFunds: false,
  }))
}
preflight()
main().then(() => mongoose.disconnect()).catch(error => {
  console.error(error instanceof Error ? error.message : "P45.7 wallet CI failed")
  mongoose.disconnect().finally(() => { process.exitCode = 1 })
})
