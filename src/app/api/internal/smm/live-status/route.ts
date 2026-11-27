import { NextRequest, NextResponse } from "next/server"
import { liveStatusWorkerAuthorized } from "@/lib/smm/live-status"
import { liveStatusConfigured, runLiveSmmStatusBatch } from "@/services/smm/live-status.service"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60
/** Live provider STATUS-only polling. Never transmit tokens in URLs. */
export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" }
  if (!liveStatusWorkerAuthorized(request.headers.get("authorization"), process.env.SMM_LIVE_STATUS_WORKER_SECRET)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401, headers })
  }
  if (!liveStatusConfigured()) return NextResponse.json({ error: "NOT_CONFIGURED" }, { status: 503, headers })
  try { return NextResponse.json(await runLiveSmmStatusBatch(), { headers }) }
  catch { return NextResponse.json({ error: "STATUS_POLL_FAILED" }, { status: 503, headers }) }
}
