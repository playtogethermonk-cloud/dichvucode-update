/**
 * Cron authentication helper — DRY shared auth cho tất cả cron endpoints.
 *
 * Pattern:
 *   const authError = await verifyCronSecret(request)
 *   if (authError) return authError
 */
import { NextRequest, NextResponse } from "next/server"
import { connectDB } from "@/lib/db"
import { logger } from "@/lib/logger"
import { getSiteOption } from "@/models/setting.model"

/**
 * Verify cron secret từ query `?secret=`.
 * - Null nếu OK (caller tiếp tục)
 * - NextResponse nếu lỗi (caller return ngay)
 *
 * Auto connectDB trước khi check.
 */
export async function verifyCronSecret(
  request: NextRequest,
  module: string
): Promise<NextResponse | null> {
  const secret = request.nextUrl.searchParams.get("secret")

  if (!secret) {
    return NextResponse.json({ error: "Missing ?secret=" }, { status: 401 })
  }

  await connectDB()
  const expectedSecret = await getSiteOption("cron_secret")

  if (!expectedSecret || expectedSecret.length < 8) {
    return NextResponse.json(
      { error: "cron_secret chưa được cấu hình hoặc quá yếu" },
      { status: 503 }
    )
  }

  if (secret !== expectedSecret) {
    logger.warn(`cron ${module}: invalid secret`, {
      module: `cron.${module}`,
      ip:
        request.headers.get("x-forwarded-for") ||
        request.headers.get("x-real-ip") ||
        "unknown",
    })
    return NextResponse.json({ error: "Invalid secret" }, { status: 403 })
  }

  // Allow IP check (áp dụng khi có cấu hình allowlist)
  if (module === "campaigns") {
    const allowedIpsStr = await getSiteOption("campaign_cron_allowed_ips")
    if (allowedIpsStr && allowedIpsStr.trim()) {
      const rawIp =
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        request.headers.get("x-real-ip")?.trim() ||
        ""
      const clientIp = rawIp.replace(/^::ffff:/, "").toLowerCase()
      const allowedList = allowedIpsStr
        .split(/[\r\n,;]+/)
        .map((s) => s.trim().replace(/^::ffff:/, "").toLowerCase())
        .filter(Boolean)

      const isLoopback =
        clientIp === "::1" ||
        clientIp === "127.0.0.1" ||
        clientIp === "localhost" ||
        clientIp.startsWith("127.")
      if (!isLoopback && allowedList.length > 0 && !allowedList.includes(clientIp) && !allowedList.includes("*")) {
        logger.warn(`cron ${module}: IP not in allowlist`, { ip: clientIp, module: `cron.${module}` })
        return NextResponse.json({ error: "IP không thuộc danh sách cho phép (Allow IP)" }, { status: 403 })
      }
    }
  }

  return null // auth OK
}
