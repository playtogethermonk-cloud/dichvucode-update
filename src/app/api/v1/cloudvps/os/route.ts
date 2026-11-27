import { NextResponse } from "next/server"
import { connectDB } from "@/lib/db"
import { getSiteOption, setSiteOption } from "@/models/setting.model"
import { getProviderOsList } from "@/services/providers/vps-agency.client"
import {
  normalizeVpsOs,
  osOptionKey,
  serializeVpsOs,
} from "@/lib/vps-os"

const PROVIDERS = ["VNCLOUD", "H2CLOUD", "CLOUDNEST"] as const

async function handler(request: Request) {
  try {
    await connectDB()
    const results: Array<{ provider: string; count: number; error?: string }> = []

    for (const provider of PROVIDERS) {
      try {
        const raw = await getProviderOsList(provider)
        const list = normalizeVpsOs(raw)
        if (!list.length) {
          const errMsg = (raw as any)?.message || (raw as any)?.error || "Không có hệ điều hành trả về từ nhà cung cấp"
          results.push({ provider, count: 0, error: String(errMsg) })
          continue
        }

        const key = osOptionKey(provider)
        const existing = normalizeVpsOs(await getSiteOption(key))
        const existingMap = new Map(existing.map((x) => [x.id, x]))

        for (const item of list) {
          const prev = existingMap.get(item.id)
          existingMap.set(item.id, {
            id: item.id,
            name: item.name,
            image: prev?.image || item.image || "",
          })
        }

        const merged = Array.from(existingMap.values())
        await setSiteOption(key, serializeVpsOs(merged))
        results.push({ provider, count: merged.length })
      } catch (err: any) {
        results.push({ provider, count: 0, error: err.message })
      }
    }

    return NextResponse.json({
      status: "success",
      message: "Đã đồng bộ hệ điều hành VPS",
      data: results,
    })
  } catch (err: any) {
    return NextResponse.json(
      { status: "error", message: err?.message || "Không thể đồng bộ hệ điều hành" },
      { status: 500 }
    )
  }
}

export const GET = handler
export const POST = handler
