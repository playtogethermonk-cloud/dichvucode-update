/**
 * GET /cmstdev/cron/deposit/sync-telcos?secret=<token>
 *
 * Đồng bộ bảng giá phí chiết khấu nhà mạng (Telcos) từ API đối tác gạch thẻ.
 * Khuyến nghị chạy mỗi 30-60 phút để tránh bị lỗ khi đối tác đổi chiết khấu.
 */
import { NextRequest, NextResponse } from "next/server"
import { syncTelcosFromApi } from "@/services/admin-deposit.service"
import { connectDB } from "@/lib/db"
import { verifyCronSecret } from "@/lib/cron-auth"
import { trackCronRun } from "@/services/cron-monitor.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const authError = await verifyCronSecret(request, "telcos_sync")
  if (authError) return authError

  const startedAt = Date.now()
  try {
    await connectDB()
    const result = await syncTelcosFromApi()
    await trackCronRun({
      key: "telcos_sync",
      status: "success",
      durationMs: Date.now() - startedAt,
      message: `Đồng bộ chiết khấu telcos: thêm ${result.inserted}, cập nhật ${result.updated}`,
    })
    return NextResponse.json(result)
  } catch (err) {
    await trackCronRun({
      key: "telcos_sync",
      status: "error",
      durationMs: Date.now() - startedAt,
      message: err instanceof Error ? err.message : String(err),
    })
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    )
  }
}
