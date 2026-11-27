/**
 * Manual provider STATUS reconciliation only. No automatic wallet changes.
 * This module deliberately does not import balance or QA settlement services.
 */
import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmProviderObservation } from "@/models/smm-provider-observation.model"
import { callSmmProvider } from "./provider-client"
import { smmNextStatusPoll } from "@/lib/smm/status-scheduler"
import {
  parseSmmUpstreamObservation, smmObservationFingerprint, smmStatusPollEnabled,
  smmStatusReview,
} from "@/lib/smm/provider-status"

function idOrFail(raw: string): Types.ObjectId {
  if (!/^[0-9a-f]{24}$/i.test(raw)) throw new TRPCError({ code: "BAD_REQUEST", message: "ID không hợp lệ" })
  return new Types.ObjectId(raw)
}
function assertPollEnabled() {
  if (!smmStatusPollEnabled({ mode: process.env.SMM_MODE,
    flag: process.env.SMM_STATUS_RECONCILIATION_ENABLED,
    checkout: process.env.SMM_CHECKOUT_ENABLED })) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Đọc trạng thái NCC đang tắt hoặc hệ thống không ở chế độ an toàn" })
  }
}
const PROVIDER_ID = /^[A-Za-z0-9_-]{1,100}$/

/** List for admin review; never return customer target URLs, secrets or wallet internals. */
export async function listSmmReconciliationOrders(limit = 40) {
  await connectDB()
  const rows = await SmmOrder.find({ qaSandbox: { $ne: true }, upstreamOrderId: { $type: "string" } })
    .select("_id providerId upstreamOrderId status lastProviderStatus lastProviderPollAt nextProviderPollAt pollPausedForReview pollFailureCount chargedVnd refundedVnd")
    .sort({ updatedAt: -1 }).limit(Math.min(Math.max(limit, 1), 100)).lean()
  return rows.map(r => ({
    id: String(r._id), providerId: String(r.providerId), upstreamOrderId: r.upstreamOrderId,
    status: r.status, lastProviderStatus: r.lastProviderStatus ?? null,
    lastProviderPollAt: r.lastProviderPollAt ?? null,
    nextProviderPollAt: r.nextProviderPollAt ?? null, pollPausedForReview: r.pollPausedForReview === true,
    pollFailureCount: r.pollFailureCount ?? 0,
    chargedVnd: r.chargedVnd, refundedVnd: r.refundedVnd,
  }))
}

export async function listSmmOrderObservations(orderId: string) {
  await connectDB()
  const id = idOrFail(orderId)
  const rows = await SmmProviderObservation.find({ orderId: id })
    .select("upstreamStatus startCount remains charge currency decision internalStatusAtObservation lastSeenAt")
    .sort({ lastSeenAt: -1 }).limit(30).lean()
  return rows.map(r => ({
    id: String(r._id), upstreamStatus: r.upstreamStatus, startCount: r.startCount,
    remains: r.remains, charge: r.charge, currency: r.currency, decision: r.decision,
    internalStatusAtObservation: r.internalStatusAtObservation, lastSeenAt: r.lastSeenAt,
  }))
}

/**
 * Take an exclusive 60s lease, ask only `status`, save an allowlisted evidence snapshot.
 * UNKNOWN/terminal mismatch is left for human financial review. We NEVER mutate
 * SmmOrder.status, User.money, reservedMoney, or any finance journal here.
 */
export async function adminPollSmmOrderStatus(rawOrderId: string) {
  assertPollEnabled()
  await connectDB()
  const id = idOrFail(rawOrderId)
  const now = new Date()
  const leaseUntil = new Date(now.getTime() + 60_000)
  const order = await SmmOrder.findOneAndUpdate({
    _id: id, qaSandbox: { $ne: true }, upstreamOrderId: { $type: "string" },
    $or: [{ pollLeaseUntil: null }, { pollLeaseUntil: { $lte: now } }],
  }, { $set: { pollLeaseUntil: leaseUntil } }, { new: true })
  if (!order) throw new TRPCError({ code: "CONFLICT", message: "Đơn không hợp lệ hoặc đang được đối soát" })
  try {
    if (!order.upstreamOrderId || !PROVIDER_ID.test(order.upstreamOrderId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Mã NCC không hợp lệ" })
    }
    const provider = await SmmProvider.findOne({ _id: order.providerId, enabled: true }).select("+encryptedApiKey")
    if (!provider) throw new TRPCError({ code: "BAD_REQUEST", message: "NCC chưa được kích hoạt" })
    const raw = await callSmmProvider(provider, "status", { order: order.upstreamOrderId })
    const observation = parseSmmUpstreamObservation(raw)
    const decision = smmStatusReview(order.status, observation.upstreamStatus)
    const observationHash = smmObservationFingerprint(String(order._id), observation, order.status)
    const seenAt = new Date()
    await SmmProviderObservation.updateOne({ orderId: order._id, observationHash }, {
      $setOnInsert: {
        orderId: order._id, providerId: order.providerId, observationHash, ...observation,
        decision, internalStatusAtObservation: order.status,
      },
      $set: { lastSeenAt: seenAt },
    }, { upsert: true })
    const schedule = smmNextStatusPoll({ decision, now: seenAt })
    // Once human financial review is required, a later manual poll cannot silently re-arm cron.
    if (order.pollPausedForReview) {
      schedule.pollPausedForReview = true
      schedule.nextProviderPollAt = null
    }
    await SmmOrder.updateOne({ _id: order._id, pollLeaseUntil: leaseUntil },
      { $set: { lastProviderPollAt: seenAt, lastProviderStatus: observation.upstreamStatus,
        ...schedule, pollFailureCount: 0 } })
    return { orderId: String(order._id), ...observation, decision, internalStatus: order.status,
      walletChanged: false as const, canonicalStatusChanged: false as const }
  } finally {
    // Lease release never modifies financial or canonical order state.
    await SmmOrder.updateOne({ _id: id, pollLeaseUntil: leaseUntil }, { $set: { pollLeaseUntil: null } })
  }
}
