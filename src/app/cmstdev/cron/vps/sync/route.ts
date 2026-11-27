/**
 * GET /cmstdev/cron/vps/sync?secret=<token>&limit=<n>&site=<all|VNCLOUD|CLOUDNEST>
 *
 * Đồng bộ thông tin và trạng thái VPS từ API nhà cung cấp.
 * Chạy mỗi 1-5 phút qua external cron / cron engine.
 */
import { NextRequest, NextResponse } from "next/server"
import { syncAllAdminVps } from "@/services/admin-vps.service"
import { verifyCronSecret } from "@/lib/cron-auth"
import { trackCronRun } from "@/services/cron-monitor.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const authError = await verifyCronSecret(request, "vps_sync")
  if (authError) return authError

  const limitParam = request.nextUrl.searchParams.get("limit")
  const parsedLimit = limitParam ? Number(limitParam) : 20
  const siteParam = request.nextUrl.searchParams.get("site") || undefined

  const startedAt = Date.now()
  try {
    const result = await syncAllAdminVps(
      siteParam,
      Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 20
    )
    await trackCronRun({
      key: "vps_sync",
      status: "success",
      durationMs: Date.now() - startedAt,
      message: JSON.stringify({
        total: result.total,
        succeeded: result.succeeded,
        failed: result.failed,
      }).slice(0, 300),
    })
    return NextResponse.json({ success: true, ...result })
  } catch (err) {
    await trackCronRun({
      key: "vps_sync",
      status: "error",
      durationMs: Date.now() - startedAt,
      message: err instanceof Error ? err.message : String(err),
    })
    throw err
  }
}
