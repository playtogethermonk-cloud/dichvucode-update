import { NextResponse } from "next/server"
import { getSession } from "@/lib/session"
import { connectDB } from "@/lib/db"
import { setSiteOptions } from "@/models/setting.model"
import { saveProviderConfig } from "@/services/admin-provider-config.service"
import { insertLog } from "@/services/log.service"

const plainKeys = new Set([
  "status_name_vncloud", "name_vncloud", "ck_vncloud", "price_ck_vncloud", "addon_ck_vncloud", "addon_price_ck_vncloud",
  "status_name_cloudnest", "name_cloudnest", "ck_cloudnest", "price_ck_cloudnest", "addon_ck_cloudnest", "addon_price_ck_cloudnest",
  "status_name_h2cloud", "name_h2cloud", "ck_h2cloud", "price_ck_h2cloud", "addon_ck_h2cloud", "addon_price_ck_h2cloud",
  "vps_api_error_max_attempts", "vps_api_error_block_seconds",
])

const secretKeys = new Set([
  "api_username", "api_app", "api_secret",
  "api_username_cloudnest", "api_app_cloudnest", "api_secret_cloudnest",
  "api_username_h2cloud", "api_app_h2cloud", "api_secret_h2cloud",
])

export async function POST(req: Request) {
  try {
    const session = await getSession()
    if (!session || session.admin !== 1) {
      return NextResponse.json(
        { ok: false, status: "error", msg: "Unauthorized" },
        { status: 401 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const values = body.values
    if (!values || typeof values !== "object" || Array.isArray(values)) {
      return NextResponse.json(
        { ok: false, status: "error", msg: "Dữ liệu Cloud VPS không hợp lệ" },
        { status: 400 }
      )
    }

    await connectDB()

    const entries: Record<string, string> = {}
    for (const [key, rawValue] of Object.entries(values as Record<string, unknown>)) {
      if (!plainKeys.has(key) && !secretKeys.has(key)) continue
      entries[key] = String(rawValue ?? "").trim()
    }

    const maxAttempts = Number(entries.vps_api_error_max_attempts ?? 5)
    const blockSeconds = Number(entries.vps_api_error_block_seconds ?? 300)
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100 || !Number.isInteger(blockSeconds) || blockSeconds < 1 || blockSeconds > 86400) {
      return NextResponse.json({ ok: false, status: "error", msg: "Giới hạn chống spam phải là số nguyên hợp lệ (1–100 lần, 1–86400 giây)." }, { status: 400 })
    }

    await setSiteOptions(entries)

    const syncProvider = async (
      site: "VNCLOUD" | "CLOUDNEST" | "H2CLOUD",
      userKey: string,
      appKey: string,
      secretKey: string,
      statusKey: string
    ) => {
      const username = entries[userKey]?.trim() || ""
      const app = entries[appKey]?.trim() || ""
      const secret = entries[secretKey]?.trim() || ""
      const enabled = entries[statusKey] !== "0"
      if (username || app || secret) {
        await saveProviderConfig({
          kind: "vps_agency",
          site,
          apiUsername: username || undefined,
          apiApp: app || undefined,
          apiSecret: secret || undefined,
          enabled,
        })
      }
    }

    await syncProvider("VNCLOUD", "api_username", "api_app", "api_secret", "status_name_vncloud")
    await syncProvider("CLOUDNEST", "api_username_cloudnest", "api_app_cloudnest", "api_secret_cloudnest", "status_name_cloudnest")
    await syncProvider("H2CLOUD", "api_username_h2cloud", "api_app_h2cloud", "api_secret_h2cloud", "status_name_h2cloud")

    try {
      await insertLog({
        userId: session._id,
        action: "Quản trị lưu cấu hình API Cloud VPS",
        ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
      })
    } catch (_) {}

    return NextResponse.json({
      ok: true,
      status: 200,
      msg: "Đã lưu cấu hình Cloud VPS thành công.",
    })
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        status: "error",
        msg: error instanceof Error ? error.message : "Không thể lưu cấu hình Cloud VPS",
      },
      { status: 500 }
    )
  }
}
