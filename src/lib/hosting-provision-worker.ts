import os from "node:os"
import { connectDB } from "@/lib/db"
import {
  claimHostingProvisionJob,
  processHostingProvisionJob,
  reclaimHostingProvisionJobs,
  reconcileHostingProvisionQueue,
} from "@/services/hosting-provision.service"

let started = false
let stopping = false
let ticking = false
let timer: NodeJS.Timeout | null = null
const active = new Set<Promise<void>>()

function enabled(): boolean {
  const raw = (process.env.HOSTING_PROVISION_WORKER ?? "false").trim().toLowerCase()
  return !["0", "false", "no", "off"].includes(raw)
}

function concurrency(): number {
  const value = Number(process.env.HOSTING_PROVISION_CONCURRENCY ?? "2")
  return Number.isFinite(value) ? Math.min(10, Math.max(1, Math.floor(value))) : 2
}

async function tick() {
  if (stopping || ticking || !enabled()) return
  ticking = true
  try {
    await reconcileHostingProvisionQueue()
    await reclaimHostingProvisionJobs()
    while (active.size < concurrency()) {
      const job = await claimHostingProvisionJob(`${os.hostname()}#${process.pid}`)
      if (!job) break
      const task = processHostingProvisionJob(job, `${os.hostname()}#${process.pid}`).finally(() => active.delete(task))
      active.add(task)
    }
  } finally {
    ticking = false
  }
}

export async function startHostingProvisionWorker(): Promise<void> {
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
