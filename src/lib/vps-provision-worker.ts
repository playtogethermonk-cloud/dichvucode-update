import os from "node:os"
import { connectDB } from "@/lib/db"
import {
  claimVpsProvisionJob,
  processVpsProvisionJob,
  reclaimVpsProvisionJobs,
  reconcileVpsProvisionQueue,
} from "@/services/vps-provision.service"

let started = false
let stopping = false
let ticking = false
let timer: NodeJS.Timeout | null = null
const active = new Set<Promise<void>>()

function enabled(): boolean {
  const raw = (process.env.VPS_PROVISION_WORKER ?? "false").trim().toLowerCase()
  return !["0", "false", "no", "off"].includes(raw)
}

function concurrency(): number {
  const value = Number(process.env.VPS_PROVISION_CONCURRENCY ?? "2")
  return Number.isFinite(value) ? Math.min(10, Math.max(1, Math.floor(value))) : 2
}

async function tick() {
  if (stopping || ticking || !enabled()) return
  ticking = true
  try {
    await reconcileVpsProvisionQueue()
    await reclaimVpsProvisionJobs()
    const workerId = `${os.hostname()}#${process.pid}`
    while (active.size < concurrency()) {
      const job = await claimVpsProvisionJob(workerId)
      if (!job) break
      const task = processVpsProvisionJob(job, workerId).finally(() => active.delete(task))
      active.add(task)
    }
  } finally {
    ticking = false
  }
}

export async function startVpsProvisionWorker(): Promise<void> {
  if (started || !enabled()) return
  started = true
  await connectDB()
  await tick()
  timer = setInterval(() => void tick().catch(() => {}), 5_000)
  const stop = () => {
    stopping = true
    if (timer) clearInterval(timer)
  }
  process.once("SIGTERM", stop)
  process.once("SIGINT", stop)
}
