/** Integration test on a disposable loopback MongoDB replica set ONLY.
 * Never contacts a real supplier. The worker endpoint is deliberately NOT used.
 * Run with the SMM_P45_LIVE_AFTERCARE_CI_ACK and exact isolated URI below.
 */
import assert from "node:assert/strict"
import mongoose, { Types } from "mongoose"
import { connectDB } from "../src/lib/db"
import { adminReviewSmmAftercare } from "../src/services/smm/aftercare.service"
import { SmmLiveAftercareDispatch } from "../src/models/smm-live-aftercare-dispatch.model"
import { SmmAftercareRequest } from "../src/models/smm-aftercare-request.model"
import { SmmLiveDispatch } from "../src/models/smm-live-dispatch.model"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"

const DB = "vnhost_smm_p45_aftercare_ci"
const URI = `mongodb://127.0.0.1:27017/${DB}?replicaSet=rs0&directConnection=true`
const ack = "ISOLATED_P45_AFTERCARE_RS0_CI_ONLY"
function preflight() {
  if (process.env.SMM_P45_LIVE_AFTERCARE_CI_ACK !== ack ||
      process.env.MONGODB_URI !== URI || process.env.NODE_ENV !== "production" ||
      process.env.SMM_MODE !== "live" || process.env.SMM_CHECKOUT_ENABLED !== "true" ||
      process.env.SMM_LIVE_SEND_ENABLED !== "true" ||
      process.env.SMM_LIVE_AFTERCARE_ENABLED !== "true" ||
      process.env.SMM_AFTERCARE_REQUESTS_ENABLED !== "true") {
    throw new Error("P45.5 CI: chỉ chấp nhận MongoDB rs0 cục bộ, DB QA riêng và ACK xác nhận")
  }
}
function id() { return new Types.ObjectId() }
async function run() {
  preflight()
  await connectDB()
  const db = mongoose.connection.db
  if (!db || db.databaseName !== DB || !(await db.admin().command({ hello: 1 })).setName) {
    throw new Error("P45.5 CI: MongoDB không phải replica set QA được xác nhận")
  }
  // Mongoose may auto-create empty collections and indexes on first connection.
  // Refuse ANY existing data, but never drop a collection or wipe a database.
  for (const collection of await db.listCollections().toArray()) {
    if ((await db.collection(collection.name).estimatedDocumentCount()) !== 0) {
      throw new Error("P45.5 CI: DB QA có dữ liệu, từ chối ghi đè")
    }
  }
  await SmmOrder.collection.createIndex({ userId: 1, clientIdempotencyKey: 1 }, { unique: true })
  await SmmWalletOperation.collection.createIndex({ businessKey: 1 }, { unique: true })
  await SmmLiveDispatch.collection.createIndex({ orderId: 1 }, { unique: true })
  await SmmLiveAftercareDispatch.collection.createIndex({ requestId: 1 }, { unique: true })
  await SmmLiveAftercareDispatch.collection.createIndex({ orderId: 1, kind: 1 }, { unique: true })
  await SmmAftercareRequest.collection.createIndex({ orderId: 1, kind: 1 },
    { unique: true, partialFilterExpression: { status: "PENDING" } })

  const admin = id(), user = id(), provider = id(), service = id(), order = id(), request = id()
  await db.collection("users").insertMany([{ _id: admin, admin: 1, banned: 0 },
    { _id: user, admin: 0, banned: 0, money: 10000, reservedMoney: 0 }])
  await db.collection("smm_services").insertOne({ _id: service, providerId: provider,
    type: "Default", canCancel: true, canRefill: true })
  await db.collection("smm_orders").insertOne({ _id: order, userId: user,
    providerId: provider, serviceId: service, qaSandbox: false,
    status: "PROCESSING", upstreamOrderId: "12345", reservedVnd: 2000, chargedVnd: 2000,
    refundedVnd: 0, clientIdempotencyKey: "ci-p45-aftercare-order" })
  await db.collection("smm_live_dispatches").insertOne({ _id: id(), orderId: order,
    userId: user, providerId: provider, externalServiceId: "service123",
    upstreamOrderId: "12345", state: "SETTLED" })
  await db.collection("smm_aftercare_requests").insertOne({ _id: request, orderId: order,
    userId: user, providerId: provider, kind: "CANCEL", status: "PENDING", reason: "CI request" })

  const approved = await adminReviewSmmAftercare(String(request), String(admin), "APPROVED", "CI approved")
  assert.equal(approved.status, "APPROVED")
  assert.equal(approved.supplierOutboxCreated, true)
  const outbox = await SmmLiveAftercareDispatch.findOne({ requestId: request }).lean()
  assert.equal(outbox?.state, "PENDING")
  assert.equal(String(outbox?.orderId), String(order))
  assert.equal(await SmmLiveAftercareDispatch.countDocuments(), 1)
  await assert.rejects(adminReviewSmmAftercare(String(request), String(admin), "APPROVED", "CI again"))
  assert.equal(await SmmLiveAftercareDispatch.countDocuments(), 1)

  // The second CANCEL for the same order is rejected and the whole transaction rolls back.
  const duplicate = id()
  await db.collection("smm_aftercare_requests").insertOne({ _id: duplicate, orderId: order,
    userId: user, providerId: provider, kind: "CANCEL", status: "PENDING", reason: "CI duplicate" })
  await assert.rejects(adminReviewSmmAftercare(String(duplicate), String(admin), "APPROVED", "CI block duplicate"))
  assert.equal((await SmmAftercareRequest.findById(duplicate).lean())?.status, "PENDING")
  assert.equal(await SmmLiveAftercareDispatch.countDocuments(), 1)

  // Declined request never creates an NCC intent; it does not change the customer's money.
  const declined = id()
  await db.collection("smm_aftercare_requests").insertOne({ _id: declined, orderId: order,
    userId: user, providerId: provider, kind: "REFILL", status: "PENDING", reason: "CI decline" })
  const declinedResult = await adminReviewSmmAftercare(String(declined), String(admin), "DECLINED", "CI declined")
  assert.equal(declinedResult.status, "DECLINED")
  assert.equal(declinedResult.supplierOutboxCreated, false)
  assert.equal(await SmmLiveAftercareDispatch.countDocuments(), 1)
  const balance = await db.collection("users").findOne({ _id: user })
  assert.equal(balance?.money, 10000)
  assert.equal(balance?.reservedMoney, 0)
  assert.equal(await db.collection("logbalances").countDocuments({}), 0)
  console.log(JSON.stringify({ passed: true, db: DB, cases: ["approve+outbox", "approve-idempotency",
    "duplicate-rejected-and-rolled-back", "decline-no-provider-send", "wallet-unchanged"],
  supplierHttpCalls: 0, realMoneyUsed: false }))
}
preflight()
run().then(() => mongoose.disconnect()).catch(error => {
  console.error(error instanceof Error ? error.message : "P45.5 CI failed")
  mongoose.disconnect().finally(() => { process.exitCode = 1 })
})
