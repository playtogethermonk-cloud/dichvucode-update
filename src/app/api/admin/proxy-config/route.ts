import { NextResponse } from "next/server"
import { getSession } from "@/lib/session"
import { connectDB } from "@/lib/db"
import { ServiceProviderConfig } from "@/models/service-provider-config.model"
import { saveProviderConfig } from "@/services/admin-provider-config.service"
import { decryptValue } from "@/lib/encryption"
import { insertLog } from "@/services/log.service"

export async function POST(req: Request) {
  try {
    const session = await getSession()
    if (!session || session.admin !== 1) {
      return NextResponse.json({ ok: false, msg: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json().catch(() => ({}))
    const apiKey = String(body?.apiKey ?? "").trim()
    const requestedHeader = String(body?.apiKeyHeader ?? "").trim()
    if (apiKey.length > 4096) {
      return NextResponse.json({ ok: false, msg: "API Key không hợp lệ" }, { status: 400 })
    }

    await connectDB()
    const existing = await ServiceProviderConfig.findOne({ kind: "proxy_agency", site: "CLOUDNEST" }).lean() as any
    const savedApiKey = apiKey || decryptValue(existing?.apiKeyEnc) || ""
    const apiKeyHeader = requestedHeader || existing?.apiKeyHeader || "api-key"
    if (!/^[A-Za-z0-9-]{1,64}$/.test(apiKeyHeader)) {
      return NextResponse.json({ ok: false, msg: "Tên header API Key không hợp lệ" }, { status: 400 })
    }
    if (!savedApiKey) {
      return NextResponse.json({ ok: false, msg: "Vui lòng nhập API Key CloudNest Proxy cho lần cấu hình đầu tiên" }, { status: 400 })
    }

    await saveProviderConfig({
      kind: "proxy_agency",
      site: "CLOUDNEST",
      label: "CloudNest Proxy API",
      apiKey: savedApiKey,
      apiKeyHeader,
      enabled: true,
    })

    try {
      await insertLog({
        userId: session._id,
        action: "Quản trị cập nhật API Key CloudNest Proxy",
        ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
      })
    } catch {
      // Logging must not make a successful credential save appear to fail.
    }

    return NextResponse.json({ ok: true, msg: "Đã lưu API Key CloudNest Proxy thành công" })
  } catch (error) {
    return NextResponse.json({
      ok: false,
      msg: error instanceof Error ? error.message : "Không thể lưu API Key Proxy",
    }, { status: 500 })
  }
}
