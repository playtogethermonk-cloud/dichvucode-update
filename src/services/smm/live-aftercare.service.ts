/** P45.5: once-only provider CANCEL/REFILL worker. Does not mutate order or money.
 * The supplier may accept a request even when the network response is lost.
 */
import { randomUUID } from "node:crypto"
import { assertP45ProductionDatabase } from "./live-checkout.service"
import { liveAftercareConfigured, classifyLiveAftercareReply,
  liveAftercarePayloadHash } from "@/lib/smm/live-aftercare"
import { canRequestSmmAftercare } from "@/lib/smm/aftercare"
import { SmmLiveAftercareDispatch } from "@/models/smm-live-aftercare-dispatch.model"
import { SmmAftercareRequest } from "@/models/smm-aftercare-request.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmLiveDispatch } from "@/models/smm-live-dispatch.model"
import { SmmService } from "@/models/smm-service.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { sendLiveProviderWrite } from "./live-provider-write"

export function assertLiveAftercareReady() {
  if (!liveAftercareConfigured({ nodeEnv: process.env.NODE_ENV, mode: process.env.SMM_MODE,
    checkout: process.env.SMM_CHECKOUT_ENABLED, send: process.env.SMM_LIVE_SEND_ENABLED,
    aftercare: process.env.SMM_LIVE_AFTERCARE_ENABLED,
    workerSecret: process.env.SMM_LIVE_WORKER_SECRET, allowlist: process.env.SMM_PROVIDER_HOST_ALLOWLIST })) {
    throw new Error("P45 live cancel/refill chưa được cấu hình đầy đủ")
  }
}

export async function assertLiveAftercareDatabase() {
  assertLiveAftercareReady()
  await assertP45ProductionDatabase()
  const indexes = await SmmLiveAftercareDispatch.collection.listIndexes().toArray()
  for (const fields of [["requestId"], ["orderId", "kind"]]) {
    if (!indexes.some(idx => idx.unique === true && !idx.sparse && !idx.partialFilterExpression &&
        Object.keys(idx.key).length === fields.length &&
        fields.every((field, i) => Object.keys(idx.key)[i] === field && idx.key[field] === 1))) {
      throw new Error(`Thiếu unique index smm_live_aftercare_dispatches(${fields.join(",")})`)
    }
  }
}

/** Cron uses one queued request. UNKNOWN and CLAIMED are never picked up again. */
export async function runOneLiveSmmAftercare() {
  await assertLiveAftercareDatabase()
  const claimToken = randomUUID()
  const attempt = await SmmLiveAftercareDispatch.findOneAndUpdate({ state: "PENDING" },
    { $set: { state: "CLAIMED", claimToken, claimedAt: new Date() } },
    { new: true, sort: { createdAt: 1 } })
  if (!attempt) return { type: "idle" as const }
  const orderId = String(attempt.orderId), requestId = String(attempt.requestId)
  try {
    const request = await SmmAftercareRequest.findOne({ _id: attempt.requestId,
      orderId: attempt.orderId, userId: attempt.userId, providerId: attempt.providerId,
      kind: attempt.kind, status: "APPROVED" }).lean()
    const order = await SmmOrder.findOne({ _id: attempt.orderId, userId: attempt.userId,
      providerId: attempt.providerId, qaSandbox: false, upstreamOrderId: attempt.upstreamOrderId }).lean()
    const intent = await SmmLiveDispatch.findOne({ orderId: attempt.orderId, userId: attempt.userId,
      providerId: attempt.providerId, upstreamOrderId: attempt.upstreamOrderId, state: "SETTLED" }).lean()
    const service = order && await SmmService.findOne({ _id: order.serviceId,
      providerId: attempt.providerId }).lean()
    const eligible = Boolean(order && service && canRequestSmmAftercare({ kind: attempt.kind,
      orderStatus: order.status, hasUpstreamId: Boolean(order.upstreamOrderId),
      qaSandbox: false, serviceCanCancel: service.canCancel === true,
      serviceCanRefill: service.canRefill === true }))
    const hash = liveAftercarePayloadHash({ requestId, orderId,
      userId: String(attempt.userId), providerId: String(attempt.providerId),
      kind: attempt.kind, upstreamOrderId: attempt.upstreamOrderId })
    if (!request || !order || !intent || !eligible || attempt.payloadHash !== hash) {
      throw new Error("Hồ sơ hậu mãi không khớp đơn đã thanh toán; không gửi NCC")
    }
    const provider = await SmmProvider.findOne({ _id: attempt.providerId, enabled: true })
      .select("+encryptedApiKey")
    if (!provider) throw new Error("NCC không còn hoạt động")
    const raw = await sendLiveProviderWrite(provider, { action: attempt.kind === "CANCEL" ? "cancel" : "refill",
      order: attempt.upstreamOrderId })
    const decision = classifyLiveAftercareReply(attempt.kind, raw)
    const updated = await SmmLiveAftercareDispatch.updateOne({ _id: attempt._id,
      state: "CLAIMED", claimToken }, { $set: decision.outcome === "ACKNOWLEDGED"
      ? { state: "ACKNOWLEDGED", supplierTicket: decision.supplierTicket, resolvedAt: new Date() }
      : { state: "UNKNOWN", resolvedAt: new Date() } })
    if (updated.modifiedCount !== 1) throw new Error("Có thay đổi cạnh tranh đối với phiếu NCC")
    return { type: decision.outcome, requestId, orderId, supplierTicket: decision.outcome === "ACKNOWLEDGED"
      ? decision.supplierTicket : null, providerWriteAttempted: true as const, walletChanged: false as const }
  } catch {
    // The request MAY already have reached the supplier. Never infer rejection or retry.
    await SmmLiveAftercareDispatch.updateOne({ _id: attempt._id,
      state: "CLAIMED", claimToken }, { $set: { state: "UNKNOWN", resolvedAt: new Date() } })
    return { type: "UNKNOWN" as const, requestId, orderId,
      providerWriteOutcomeUncertain: true as const, walletChanged: false as const }
  }
}

export async function listLiveAftercareAttempts() {
  await assertLiveAftercareDatabase()
  const rows = await SmmLiveAftercareDispatch.find().sort({ createdAt: -1 }).limit(100)
    .select("requestId orderId kind state supplierTicket claimedAt resolvedAt").lean()
  return rows.map(r => ({ requestId: String(r.requestId), orderId: String(r.orderId),
    kind: r.kind, state: r.state, supplierTicket: r.supplierTicket ?? null,
    claimedAt: r.claimedAt ?? null, resolvedAt: r.resolvedAt ?? null }))
}
