import { NextResponse } from "next/server"
import { connectDB } from "@/lib/db"
import { syncProviderVpsAddons } from "@/services/admin-service-catalog.service"

async function handler(request: Request) {
  try {
    await connectDB()
    const results: Record<string, any> = {}
    for (const site of ["VNCLOUD", "CLOUDNEST", "H2CLOUD"] as const) {
      try {
        const res = await syncProviderVpsAddons({ site })
        results[site] = res
      } catch (err: any) {
        results[site] = { error: err.message }
      }
    }
    return NextResponse.json({
      status: "success",
      message: "Đã đồng bộ addon Cloud VPS",
      data: results,
    })
  } catch (err: any) {
    return NextResponse.json(
      { status: "error", message: err?.message || "Không thể đồng bộ addon VPS" },
      { status: 500 }
    )
  }
}

export const GET = handler
export const POST = handler
