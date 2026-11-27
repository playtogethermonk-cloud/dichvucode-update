import os from "node:os"
import { connectDB } from "@/lib/db"
import { ensureVpsActionJobIndexes } from "@/models/vps-action-job.model"
import {
  claimVpsPowerActionJob,
  markExpiredVpsPowerActionLeasesUnknown,
  processVpsPowerActionJob,
} from "@/services/vps-action.service"
import { logger } from "@/lib/logger"

let started = false
let stopping = false
let ticking = false
let timer: NodeJS.Timeout | null = null
const active = new Set<Promise<void>>()

function enabled(): boolean {
  const raw = (process.env.VPS_ACTION_WORKER ?? "true").trim().toLowerCase()
  return !["0", "false", "no", "off"].includes(raw)
}

function concurrency(): number {
  const value = Number(process.env.VPS_ACTION_WORKER_CONCURRENCY ?? "4")
  return Number.isFinite(value) ? Math.min(12, Math.max(1, Math.floor(value))) : 4
}

async function tick() {
  if (stopping || ticking || !enabled()) return
  ticking = true
  try {
    await connectDB()
    await ensureVpsActionJobIndexes()
    await markExpiredVpsPowerActionLeasesUnknown()
    const workerId = `${os.hostname()}#${process.pid}`
    while (active.size < concurrency()) {
      const job = await claimVpsPowerActionJob(workerId)
      if (!job) break
      const task: Promise<void> = processVpsPowerActionJob(job, workerId)
        .catch((error) => {
          logger.error("VPS power action worker task crashed", error instanceof Error ? error : new Error(String(error)), {
            module: "vps-action-worker",
            jobId: String(job._id),
            workerId,
          })
        })
        .finally(() => active.delete(task))
      active.add(task)
    }
  } catch (error) {
    logger.error("VPS action worker tick failed", error as Error, { module: "vps-action-worker" })
  } finally {
    ticking = false
  }
}

/**
 * Worker xử lý Start/Stop/Restart tách khỏi HTTP request để reverse proxy
 * không phải chờ CloudNest/provider phản hồi. Job được claim nguyên tử qua MongoDB.
 */
export async function startVpsActionWorker(): Promise<void> {
  if (started || !enabled()) return
  started = true
  // Chạy nền; nếu DB tạm thời chưa sẵn sàng, tick tiếp theo sẽ tự thử lại.
  logger.info("VPS action worker started", {
    module: "vps-action-worker",
    concurrency: concurrency(),
    leaseMs: 240_000,
  })
  void tick()
  timer = setInterval(() => void tick(), 1_500)
  timer.unref?.()

  const stop = () => {
    stopping = true
    if (timer) clearInterval(timer)
  }
  process.once("SIGTERM", stop)
  process.once("SIGINT", stop)
}
