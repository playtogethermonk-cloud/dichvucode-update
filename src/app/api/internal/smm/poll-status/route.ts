/**
 * Optional external scheduler hook. NOT registered in vercel.json / cron by default.
 * Requires a distinct 32+ character secret and all status-only safety gates.
 */
import { NextResponse } from "next/server"
import { smmSchedulerBearerAuthorized, smmStatusSchedulerEnabled } from "@/lib/smm/status-scheduler"
import { runSmmStatusPollBatch } from "@/services/smm/status-scheduler.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" }
  if (!smmSchedulerBearerAuthorized(request.headers.get("authorization"), process.env.SMM_STATUS_SCHEDULER_SECRET)) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401, headers })
  }
  if (!smmStatusSchedulerEnabled({ mode: process.env.SMM_MODE,
    reconciliation: process.env.SMM_STATUS_RECONCILIATION_ENABLED,
    checkout: process.env.SMM_CHECKOUT_ENABLED,
    scheduler: process.env.SMM_STATUS_SCHEDULER_ENABLED })) {
    return NextResponse.json({ ok: false, error: "SCHEDULER_DISABLED" }, { status: 503, headers })
  }
  try {
    const result = await runSmmStatusPollBatch()
    return NextResponse.json({ ok: true, ...result }, { headers })
  } catch {
    // Deliberately return no database errors, upstream request details or secrets.
    return NextResponse.json({ ok: false, error: "SCHEDULER_FAILED" }, { status: 503, headers })
  }
}
