/** Restricted QA-only manual-review API. No production order state changes. */
import { NextResponse } from "next/server"
import { smmManualApiAuthorized } from "@/lib/smm/manual-api"
import { flagSmmManualQaReview, listSmmManualQaOrders } from "@/services/smm/manual-api.service"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const noStore = { "Cache-Control": "no-store" }
function authorized(req: Request) { return smmManualApiAuthorized(req.headers.get("authorization"), process.env.SMM_MANUAL_API_SECRET) }
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401, headers: noStore })
  try {
    await consumeRateLimit(mutationLimiter, composeKey("smm.manual-api", "read"), "smm.manual-api")
    return NextResponse.json({ ok: true, orders: await listSmmManualQaOrders() }, { headers: noStore })
  } catch { return NextResponse.json({ error: "QA_DISABLED_OR_UNAVAILABLE" }, { status: 503, headers: noStore }) }
}
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401, headers: noStore })
  try {
    await consumeRateLimit(mutationLimiter, composeKey("smm.manual-api", "write"), "smm.manual-api")
    const declared = Number(req.headers.get("content-length") ?? "0")
    if (declared > 4096) return NextResponse.json({ error: "TOO_LARGE" }, { status: 413, headers: noStore })
    const rawText = await req.text()
    if (rawText.length > 4096) return NextResponse.json({ error: "TOO_LARGE" }, { status: 413, headers: noStore })
    const result = await flagSmmManualQaReview(JSON.parse(rawText))
    return NextResponse.json({ ok: true, ...result }, { headers: noStore })
  } catch { return NextResponse.json({ error: "INVALID_REVIEW_OR_QA_DISABLED" }, { status: 400, headers: noStore }) }
}
