/**
 * Bounded, read-only supplier STATUS polling; no cron registration in this release.
 * Scheduler never imports or mutates any wallet or settlement model.
 */
import { connectDB } from "@/lib/db"
import { SmmOrder } from "@/models/smm-order.model"
import {
  SMM_SCHEDULED_POLL_BATCH_LIMIT,
  smmStatusPollFailureSchedule,
  smmStatusSchedulerEnabled,
} from "@/lib/smm/status-scheduler"
import { adminPollSmmOrderStatus } from "./reconciliation.service"

function assertSchedulerGate(): void {
  if (!smmStatusSchedulerEnabled({
    mode: process.env.SMM_MODE,
    reconciliation: process.env.SMM_STATUS_RECONCILIATION_ENABLED,
    checkout: process.env.SMM_CHECKOUT_ENABLED,
    scheduler: process.env.SMM_STATUS_SCHEDULER_ENABLED,
  })) throw new Error("Worker đối soát SMM đang tắt")
}

export type SmmStatusPollBatchSummary = {
  selected: number
  observed: number
  heldForReview: number
  failed: number
  skippedLocked: number
  walletChanged: false
  canonicalOrderChanged: false
}

/** Every run selects at most five due orders, executes sequentially and never retries immediately. */
export async function runSmmStatusPollBatch(): Promise<SmmStatusPollBatchSummary> {
  assertSchedulerGate()
  await connectDB()
  const now = new Date()
  const candidates = await SmmOrder.find({
    qaSandbox: { $ne: true },
    upstreamOrderId: { $type: "string" },
    status: { $in: ["SUBMITTING", "UNKNOWN_UPSTREAM", "PROCESSING"] },
    pollPausedForReview: { $ne: true },
    $and: [
      { $or: [{ nextProviderPollAt: null }, { nextProviderPollAt: { $lte: now } }] },
      { $or: [{ pollLeaseUntil: null }, { pollLeaseUntil: { $lte: now } }] },
    ],
  }).select("_id pollFailureCount").sort({ nextProviderPollAt: 1, _id: 1 })
    .limit(SMM_SCHEDULED_POLL_BATCH_LIMIT).lean()
  let observed = 0, heldForReview = 0, failed = 0, skippedLocked = 0
  for (const candidate of candidates) {
    // Check gate on every iteration so an operator can stop the run after a config change.
    assertSchedulerGate()
    try {
      const observation = await adminPollSmmOrderStatus(String(candidate._id))
      observed += 1
      if (observation.decision === "REVIEW") heldForReview += 1
    } catch (error) {
      // Another admin/worker owns the lease. It is not an NCC outage; do not overwrite its schedule.
      if (error && typeof error === "object" && "code" in error && error.code === "CONFLICT") {
        skippedLocked += 1
        continue
      }
      failed += 1
      // Only safe metadata is persisted: never record raw provider errors or API secrets.
      const schedule = smmStatusPollFailureSchedule(candidate.pollFailureCount ?? 0, new Date())
      await SmmOrder.updateOne({ _id: candidate._id, qaSandbox: { $ne: true }, pollPausedForReview: { $ne: true } },
        { $set: schedule })
    }
  }
  return { selected: candidates.length, observed, heldForReview, failed, skippedLocked,
    walletChanged: false, canonicalOrderChanged: false }
}
