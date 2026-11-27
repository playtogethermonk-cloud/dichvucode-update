/**
 * P45.2 production provider STATUS reader.
 * Does not import User, LogBalance, any finance service or any provider-write adapter.
 * Only reads upstream status and stores sanitized observations + bounded poll metadata.
 * Terminal, failed and unknown observations REQUIRE human financial review.
 */
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmLiveDispatch } from "@/models/smm-live-dispatch.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmProviderObservation } from "@/models/smm-provider-observation.model"
import { callSmmProvider } from "./provider-client"
import { parseSmmUpstreamObservation, smmObservationFingerprint } from "@/lib/smm/provider-status"
import { assertP45ProductionDatabase } from "./live-checkout.service"
import { liveStatusReadEnabled, liveStatusReadPlan, smmStatusPollFailureSchedule,
  LIVE_STATUS_BATCH_LIMIT, LIVE_STATUS_LEASE_MS } from "@/lib/smm/live-status"

const oid = (value: string): Types.ObjectId => {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw new Error("ID đơn không hợp lệ")
  return new Types.ObjectId(value)
}

export function liveStatusConfigured() {
  return liveStatusReadEnabled({ nodeEnv: process.env.NODE_ENV, mode: process.env.SMM_MODE,
    checkout: process.env.SMM_CHECKOUT_ENABLED, send: process.env.SMM_LIVE_SEND_ENABLED,
    enabled: process.env.SMM_LIVE_STATUS_POLL_ENABLED,
    allowlist: process.env.SMM_PROVIDER_HOST_ALLOWLIST,
    secret: process.env.SMM_LIVE_STATUS_WORKER_SECRET })
}

async function assertLiveStatusReady() {
  if (!liveStatusConfigured()) throw new Error("P45.2 live status chưa cấu hình đủ")
  await assertP45ProductionDatabase()
  await connectDB()
  // Multi-node deployment must have the unique evidence key before any write.
  const rows = await SmmProviderObservation.collection.listIndexes().toArray()
  if (!rows.some(row => row.unique === true && !row.sparse && !row.partialFilterExpression &&
    Object.keys(row.key).length === 2 && row.key.orderId === 1 && row.key.observationHash === 1)) {
    throw new Error("Thiếu unique index quan sát NCC: orderId/observationHash")
  }
}

export async function pollOneLiveSmmOrderStatus(orderIdRaw: string) {
  await assertLiveStatusReady()
  const orderId = oid(orderIdRaw)
  const now = new Date(), leaseUntil = new Date(now.getTime() + LIVE_STATUS_LEASE_MS)
  const order = await SmmOrder.findOneAndUpdate({ _id: orderId, qaSandbox: false,
    status: "PROCESSING", chargedVnd: { $gt: 0 }, refundedVnd: 0,
    upstreamOrderId: { $type: "string" }, pollPausedForReview: { $ne: true },
    $or: [{ pollLeaseUntil: null }, { pollLeaseUntil: { $lte: now } }],
  }, { $set: { pollLeaseUntil: leaseUntil } }, { new: true })
  if (!order) throw new Error("LIVE_STATUS_LOCKED_OR_NOT_ELIGIBLE")
  try {
    // A genuine captured order must have one settled, matching production outbox.
    const intent = await SmmLiveDispatch.findOne({ orderId, userId: order.userId,
      providerId: order.providerId, upstreamOrderId: order.upstreamOrderId, state: "SETTLED" }).lean()
    if (!intent || !order.upstreamOrderId || !/^[A-Za-z0-9_-]{1,100}$/.test(order.upstreamOrderId)) {
      throw new Error("Thiếu chứng cứ NCC đã được quyết toán")
    }
    const provider = await SmmProvider.findOne({ _id: order.providerId, enabled: true }).select("+encryptedApiKey")
    if (!provider) throw new Error("NCC không khả dụng")
    // READ ONLY. Never call sendLiveProviderWrite or HTTP add/cancel/refill here.
    const raw = await callSmmProvider(provider, "status", { order: order.upstreamOrderId })
    const observation = parseSmmUpstreamObservation(raw)
    const seenAt = new Date()
    const plan = liveStatusReadPlan(order.status, observation.upstreamStatus, seenAt)
    const observationHash = smmObservationFingerprint(String(order._id), observation, order.status)
    await SmmProviderObservation.updateOne({ orderId, observationHash }, {
      $setOnInsert: { orderId, providerId: order.providerId, observationHash,
        ...observation, decision: plan.decision, internalStatusAtObservation: order.status },
      $set: { lastSeenAt: seenAt },
    }, { upsert: true })
    // Lease prevents two concurrent poll writers. Never change canonical status or wallet.
    const changed = await SmmOrder.updateOne({ _id: orderId, status: "PROCESSING",
      pollLeaseUntil: leaseUntil }, { $set: { lastProviderStatus: observation.upstreamStatus,
      lastProviderPollAt: seenAt, nextProviderPollAt: plan.nextProviderPollAt,
      pollPausedForReview: plan.pollPausedForReview, pollFailureCount: 0 } })
    if (changed.modifiedCount !== 1) throw new Error("Trạng thái đơn thay đổi khi đọc NCC")
    return { orderId: String(orderId), upstreamStatus: observation.upstreamStatus,
      decision: plan.decision, walletChanged: false as const, canonicalOrderChanged: false as const }
  } catch (error) {
    // Bounded backoff; do not unpause a terminal order or overwrite a newer lease.
    const schedule = smmStatusPollFailureSchedule(order.pollFailureCount ?? 0, new Date())
    await SmmOrder.updateOne({ _id: orderId, pollLeaseUntil: leaseUntil,
      status: "PROCESSING", pollPausedForReview: { $ne: true } }, { $set: schedule })
    throw error
  } finally {
    await SmmOrder.updateOne({ _id: orderId, pollLeaseUntil: leaseUntil },
      { $set: { pollLeaseUntil: null } })
  }
}

/** Read-only, bounded, sequential batch; external cron calls it through POST. */
export async function runLiveSmmStatusBatch() {
  await assertLiveStatusReady()
  const now = new Date()
  const due = await SmmOrder.find({ qaSandbox: false, status: "PROCESSING", chargedVnd: { $gt: 0 },
    refundedVnd: 0, upstreamOrderId: { $type: "string" }, pollPausedForReview: { $ne: true },
    $and: [
      { $or: [{ pollLeaseUntil: null }, { pollLeaseUntil: { $lte: now } }] },
      { $or: [{ nextProviderPollAt: null }, { nextProviderPollAt: { $lte: now } }] },
    ],
  }).select("_id").sort({ nextProviderPollAt: 1, _id: 1 }).limit(LIVE_STATUS_BATCH_LIMIT).lean()
  let observed = 0, heldForReview = 0, failed = 0, skippedLocked = 0
  for (const row of due) {
    if (!liveStatusConfigured()) break
    try {
      const observation = await pollOneLiveSmmOrderStatus(String(row._id))
      observed++
      if (observation.decision === "REVIEW") heldForReview++
    } catch (error) {
      if (error instanceof Error && error.message === "LIVE_STATUS_LOCKED_OR_NOT_ELIGIBLE") skippedLocked++
      else failed++
    }
  }
  return { selected: due.length, observed, heldForReview, failed, skippedLocked,
    walletChanged: false as const, canonicalOrderChanged: false as const }
}

/** Read-only exception queue for authorized admins. No raw supplier responses or secrets. */
export async function listLiveSmmExceptions() {
  await connectDB()
  const rows = await SmmLiveDispatch.find({ state: { $in: ["CLAIMED", "UNKNOWN", "UPSTREAM_ACCEPTED", "QUARANTINED"] } })
    .select("_id orderId state claimedAt unknownReason quarantineReason upstreamOrderId createdAt")
    .sort({ createdAt: 1 }).limit(100).lean()
  return rows.map(row => ({ id: String(row._id), orderId: String(row.orderId),
    state: row.state, claimedAt: row.claimedAt ?? null,
    unknownReason: row.unknownReason ?? row.quarantineReason ?? null, upstreamOrderId: row.upstreamOrderId ?? null,
    createdAt: row.createdAt ?? null }))
}
