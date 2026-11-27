import { NextResponse } from "next/server"
import { getSession } from "@/lib/session"
import { connectDB } from "@/lib/db"
import { setSiteOptions } from "@/models/setting.model"
import { insertLog } from "@/services/log.service"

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
        { ok: false, status: "error", msg: "Dữ liệu cấu hình không hợp lệ" },
        { status: 400 }
      )
    }

    await connectDB()
    const stringValues: Record<string, string> = {}
    for (const [k, v] of Object.entries(values)) {
      stringValues[k] = typeof v === "string" ? v : String(v ?? "")
    }

    await setSiteOptions(stringValues)

    try {
      await insertLog({
        userId: session._id,
        action: `Quản trị cập nhật cài đặt hệ thống: ${Object.keys(stringValues).join(", ")}`,
        ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1",
      })
    } catch (_) {}

    return NextResponse.json({
      ok: true,
      status: 200,
      msg: "Danh mục đã được cập nhật thành công.",
    })
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        status: "error",
        msg: error instanceof Error ? error.message : "Không thể cập nhật",
      },
      { status: 500 }
    )
  }
}
