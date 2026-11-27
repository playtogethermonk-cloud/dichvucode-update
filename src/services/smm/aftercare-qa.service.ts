/**
 * P28 AFTERCARE staging-only QA. Does NOT import provider-client and does NOT
 * change SmmOrder, SmmWalletOperation, LogBalance or User money.
 * Acknowledgment means only "NCC received request", NOT cancelled/refunded.
 */
import { randomUUID } from "node:crypto"
import mongoose, { Types, type ClientSession } from "mongoose"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmService } from "@/models/smm-service.model"
import { SmmDispatchAttempt } from "@/models/smm-dispatch-attempt.model"
import { SmmWalletOperation } from "@/models/smm-wallet-operation.model"
import { SmmAftercareQaAttempt } from "@/models/smm-aftercare-qa-attempt.model"
import { assertDispatchQaGate } from "./dispatch-qa.service"
import {
  canPrepareSmmQaAftercare, smmAftercareQaAllowed, syntheticSmmAftercareReply,
  reconcileSmmAftercareQaResult, type SmmAftercareAction, type SmmAftercareQaScenario,
} from "@/lib/smm/aftercare-protocol"

function oid(raw: string): Types.ObjectId {
  if (!/^[a-f\d]{24}$/i.test(raw)) throw new Error("ID MongoDB không hợp lệ")
  return new Types.ObjectId(raw)
}
export async function assertSmmAftercareQaGate(): Promise<void> {
  // Deny BEFORE any DB connection if this particular QA task was not acknowledged.
  if (process.env.SMM_AFTERCARE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT" ||
      process.env.SMM_P28_AFTERCARE_ACK !== "STAGING_P28_AFTERCARE_WRITES_ARE_OK") {
    throw new Error("P28 aftercare QA đang tắt")
  }
  await assertDispatchQaGate()
  if (!smmAftercareQaAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    financeFlag: process.env.SMM_FINANCE_QA_ENABLED,
    dispatchFlag: process.env.SMM_DISPATCH_QA_ENABLED,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: mongoose.connection.db?.databaseName,
    aftercareFlag: process.env.SMM_AFTERCARE_QA_ENABLED,
    aftercareAck: process.env.SMM_P28_AFTERCARE_ACK,
  })) throw new Error("P28 aftercare QA chỉ được chạy trên MongoDB staging tách biệt")
  const db = mongoose.connection.db
  if (!db) throw new Error("MongoDB chưa kết nối")
  const indexes = await db.collection("smm_aftercare_qa_attempts").listIndexes().toArray()
  for (const expected of [["orderId", "kind"], ["attemptToken"]]) {
    if (!indexes.some(index => index.unique && Object.keys(index.key).length === expected.length &&
      expected.every((field, i) => Object.keys(index.key)[i] === field && index.key[field] === 1))) {
      throw new Error(`Thiếu unique index aftercare QA: ${expected.join("+")}`)
    }
  }
}
async function inQaTransaction<T>(cb: (session: ClientSession) => Promise<T>): Promise<T> {
  await assertSmmAftercareQaGate()
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(() => cb(session), {
      readConcern: { level: "snapshot" }, writeConcern: { w: "majority" },
    })
    if (result === undefined) throw new Error("Transaction aftercare QA không có kết quả")
    return result
  } finally { await session.endSession() }
}

/** Reserve one durable synthetic intent per (order,kind); never create a second one. */
export async function qaPrepareSmmAftercareIntent(rawUserId: string, rawOrderId: string, kind: SmmAftercareAction) {
  if (kind !== "CANCEL" && kind !== "REFILL") throw new Error("Loại hậu mãi không hợp lệ")
  const userId = oid(rawUserId), orderId = oid(rawOrderId)
  try {
    return await inQaTransaction(async session => {
      const existing = await SmmAftercareQaAttempt.findOne({ orderId, kind }).session(session)
      if (existing) {
        if (String(existing.userId) !== String(userId)) throw new Error("Không đúng chủ đơn QA")
        return { orderId: String(orderId), kind, attemptToken: existing.attemptToken,
          phase: existing.phase, idempotent: true, supplierRequestSent: false as const }
      }
      const order = await SmmOrder.findOne({ _id: orderId, userId, qaSandbox: true }).session(session)
      if (!order) throw new Error("Không tìm thấy đơn QA")
      // Mongoose does not support parallel operations on the same transaction session.
      const service = await SmmService.findOne({ _id: order.serviceId, providerId: order.providerId }).session(session)
      const dispatch = await SmmDispatchAttempt.findOne({ orderId, userId, providerId: order.providerId }).session(session)
      if (!service || !dispatch || !canPrepareSmmQaAftercare({
        kind, qaSandbox: order.qaSandbox, orderStatus: order.status,
        hasUpstreamId: Boolean(order.upstreamOrderId), supplierRequestSent: dispatch.supplierRequestSent,
        dispatchPhase: dispatch.phase, canCancel: service.canCancel, canRefill: service.canRefill,
        reservedVnd: order.reservedVnd, chargedVnd: order.chargedVnd, refundedVnd: order.refundedVnd,
      })) throw new Error("Đơn QA chưa đủ điều kiện tạo yêu cầu hậu mãi")
      const captured = await SmmWalletOperation.findOne({ orderId, userId,
        businessKey: `smm:${orderId}:CAPTURE`, kind: "CAPTURE", amountVnd: order.chargedVnd, status: "APPLIED",
      }).session(session)
      if (!captured) throw new Error("Thiếu CAPTURE QA, không được tạo yêu cầu")
      const attemptToken = randomUUID()
      await SmmAftercareQaAttempt.create([{
        orderId, userId, providerId: order.providerId, kind, attemptToken,
        phase: "PREPARED", supplierRequestSent: false,
      }], { session })
      return { orderId: String(orderId), kind, attemptToken,
        phase: "PREPARED" as const, idempotent: false, supplierRequestSent: false as const }
    })
  } catch (error) {
    // A concurrent transaction may win the unique (orderId,kind) insert race.
    // Only the same owner receives the existing immutable attempt; no second intent.
    if ((error as { code?: number }).code === 11000) {
      const existing = await SmmAftercareQaAttempt.findOne({ orderId, kind }).lean()
      if (existing && String(existing.userId) === String(userId)) {
        return { orderId: String(orderId), kind, attemptToken: existing.attemptToken,
          phase: existing.phase, idempotent: true, supplierRequestSent: false as const }
      }
    }
    throw error
  }
}

/** One synthetic outcome only. UNKNOWN cannot be retried or overwritten. */
export async function qaApplySyntheticSmmAftercareReply(input: {
  orderId: string; kind: SmmAftercareAction; attemptToken: string; scenario: SmmAftercareQaScenario
}) {
  if (!/^[0-9a-f-]{36}$/i.test(input.attemptToken) ||
    !["CANCEL", "REFILL"].includes(input.kind) ||
    !["ACCEPTED", "REJECTED_BEFORE_SEND", "TIMEOUT", "PANEL_ERROR", "MALFORMED"].includes(input.scenario)) {
    throw new Error("Phản hồi QA hậu mãi không hợp lệ")
  }
  const orderId = oid(input.orderId)
  const reply = syntheticSmmAftercareReply(input.kind, input.scenario)
  return inQaTransaction(async session => {
    const attempt = await SmmAftercareQaAttempt.findOne({ orderId, kind: input.kind,
      attemptToken: input.attemptToken, supplierRequestSent: false }).session(session)
    const order = await SmmOrder.findOne({ _id: orderId, qaSandbox: true }).session(session)
    if (!attempt || !order || String(attempt.userId) !== String(order.userId) ||
      String(attempt.providerId) !== String(order.providerId)) throw new Error("Send-intent hậu mãi QA không khớp")
    const state = reconcileSmmAftercareQaResult(attempt.phase, reply.result)
    if (state.idempotent) return { orderId: String(orderId), kind: input.kind,
      phase: attempt.phase, reference: attempt.reference ?? null,
      idempotent: true, supplierRequestSent: false as const }
    // CAS at the write boundary; a second concurrent worker cannot settle another result.
    const changed = await SmmAftercareQaAttempt.findOneAndUpdate({
      _id: attempt._id, orderId, kind: input.kind, attemptToken: input.attemptToken,
      phase: "PREPARED", supplierRequestSent: false,
    }, { $set: { phase: state.phase, reference: reply.reference, resultRecordedAt: new Date() } },
    { session, new: true })
    if (!changed) throw new Error("Yêu cầu đã được xử lý đồng thời; phải đối soát")
    return { orderId: String(orderId), kind: input.kind, phase: changed.phase,
      reference: changed.reference ?? null, idempotent: false, supplierRequestSent: false as const }
  })
}
