import { NextRequest, NextResponse } from "next/server"
import { validLiveWorkerToken } from "@/lib/smm/live-dispatch"
import { runOneLiveSmmAftercare } from "@/services/smm/live-aftercare.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Private POST cron. No GET or URL-parameter secret. */
export async function POST(request: NextRequest) {
  if (!validLiveWorkerToken(request.headers.get("authorization"), process.env.SMM_LIVE_WORKER_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    const result = await runOneLiveSmmAftercare()
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return NextResponse.json({ error: "Không thể xử lý phiếu hậu mãi; cần kiểm tra" }, { status: 503 })
  }
}
