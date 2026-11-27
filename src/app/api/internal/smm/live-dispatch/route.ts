import { NextRequest, NextResponse } from "next/server"
import { validLiveWorkerToken } from "@/lib/smm/live-dispatch"
import { runOneLiveSmmDispatch } from "@/services/smm/live-checkout.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Cron/worker invokes POST with a private Bearer secret. Never accept GET/query secrets. */
export async function POST(request: NextRequest) {
  if (!validLiveWorkerToken(request.headers.get("authorization"), process.env.SMM_LIVE_WORKER_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    const result = await runOneLiveSmmDispatch()
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } })
  } catch {
    // Never expose provider endpoints, decrypted API keys, target links, or order details.
    return NextResponse.json({ error: "Đơn đang chờ đối soát hoặc lỗi hệ thống" }, { status: 503 })
  }
}
