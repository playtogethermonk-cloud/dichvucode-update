import test from "node:test"
import assert from "node:assert/strict"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit.ts"

const oid = "111111111111111111111111"
const uid = "222222222222222222222222"
const pid = "333333333333333333333333"
const approver1 = "444444444444444444444444"
const approver2 = "555555555555555555555555"
const objectId = value => ({ toString: () => value })
const order = { status: "PROCESSING", qaSandbox: true, reservedVnd: 500, chargedVnd: 500, refundedVnd: 0 }
const identity = { orderId: oid, userId: uid, providerId: pid }
const op = kind => ({ kind, amountVnd: 500, status: "APPLIED", orderId: objectId(oid),
  userId: objectId(uid), businessKey: `smm:${oid}:${kind}` })
const dispatch = { phase: "ACCEPTED", supplierRequestSent: false, workerState: "DONE",
  attemptToken: "safe-test-token", orderId: objectId(oid), userId: objectId(uid), providerId: objectId(pid) }
const review = { state: "APPROVED", decision: "ACCEPTED", attemptToken: "safe-test-token",
  orderId: objectId(oid), proposedBy: objectId(approver1), approvedBy: objectId(approver2) }
const audit = (ops = [op("RESERVE"), op("CAPTURE")], attempt = dispatch, approval = review) =>
  auditSmmQaLedger(order, ops, { amount: 500, status: "consumed" }, attempt, approval, identity)

test("P44: MongoDB ObjectId-shaped journal, intent and review IDs pass real identity checks", () => {
  assert.deepEqual(audit(), [])
})
test("P44: ObjectId-shaped wrong owner cannot bypass financial journal checks", () => {
  assert.ok(audit([op("RESERVE"), { ...op("CAPTURE"), userId: objectId(approver1) }])
    .includes("JOURNAL_USER_OWNER_MISMATCH"))
})
test("P44: Two different ObjectId instances with the same admin identity cannot approve", () => {
  assert.ok(audit(undefined, dispatch, { ...review, approvedBy: objectId(approver1) })
    .includes("REVIEW_TWO_ADMIN_MISMATCH"))
})
