import { NextResponse } from "next/server"
import { verifyBrowserToken } from "@/services/auth.service"
import { connectDB } from "@/lib/db"
import { getSiteOption, setSiteOption } from "@/models/setting.model"
import { getProviderOsList } from "@/services/providers/vps-agency.client"
import {
  applyVpsOsImageMap,
  normalizeVpsOs,
  normalizeVpsOsImageMap,
  osOptionKey,
  serializeVpsOs,
  type VpsOsItem,
} from "@/lib/vps-os"

export const runtime = "nodejs"

async function assertAdmin(req: Request): Promise<NextResponse | null> {
  const cookie = req.headers.get("cookie") || ""
  const match = /(?:^|;\s*)token=([^;]+)/.exec(cookie)
  if (!match) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const claims = await verifyBrowserToken(decodeURIComponent(match[1]))
  if (!claims?.sub) return NextResponse.json({ error: "Invalid token" }, { status: 401 })
  if (claims.admin !== 1) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return null
}

const PROVIDERS = ["VNCLOUD", "H2CLOUD", "CLOUDNEST"] as const
type Provider = (typeof PROVIDERS)[number]

export async function GET(request: Request) {
  const authError = await assertAdmin(request)
  if (authError) return authError

  try {
    await connectDB()
    const [rawVncloud, rawH2cloud, rawCloudnest, rawImageMap] = await Promise.all([
      getSiteOption("os_vps"),
      getSiteOption("os_vps_h2cloud"),
      getSiteOption("os_vps_cloudnest"),
      getSiteOption("os_image_map"),
    ])

    const imageMap = normalizeVpsOsImageMap(rawImageMap || "{}")
    const items: Array<VpsOsItem & { provider: string }> = [
      ...applyVpsOsImageMap(normalizeVpsOs(rawVncloud), imageMap).map((item) => ({
        ...item,
        provider: "VNCLOUD",
      })),
      ...applyVpsOsImageMap(normalizeVpsOs(rawH2cloud), imageMap).map((item) => ({
        ...item,
        provider: "H2CLOUD",
      })),
      ...applyVpsOsImageMap(normalizeVpsOs(rawCloudnest), imageMap).map((item) => ({
        ...item,
        provider: "CLOUDNEST",
      })),
    ]

    return NextResponse.json({
      success: true,
      items,
      images: imageMap,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Lỗi nạp hệ điều hành"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const authError = await assertAdmin(request)
  if (authError) return authError

  try {
    await connectDB()
    const body = await request.json().catch(() => ({}))
    const action = String(body.action || "")

    if (action === "get-api" || action === "sync" || action === "sync-all") {
      const providersToSync: Provider[] =
        action === "sync-all"
          ? ["VNCLOUD", "H2CLOUD", "CLOUDNEST"]
          : [String(body.provider || "CLOUDNEST").toUpperCase() as Provider]

      const rawImageMap = await getSiteOption("os_image_map")
      const imageMap = normalizeVpsOsImageMap(rawImageMap || "{}")
      const all: Array<VpsOsItem & { provider: string }> = []
      const results: Array<{ site: string; status: string; msg: string }> = []

      for (const provider of providersToSync) {
        try {
          const payload = await getProviderOsList(provider)
          const items = normalizeVpsOs(payload)
          if (!items.length) {
            results.push({
              site: provider,
              status: "error",
              msg: "API nhà cung cấp không trả về hệ điều hành hợp lệ",
            })
            continue
          }
          if (action !== "get-api") {
            await setSiteOption(osOptionKey(provider), serializeVpsOs(items))
          }
          all.push(
            ...applyVpsOsImageMap(items, imageMap).map((item) => ({
              ...item,
              provider,
            }))
          )
          results.push({
            site: provider,
            status: "success",
            msg: `${items.length} OS`,
          })
        } catch (err) {
          results.push({
            site: provider,
            status: "error",
            msg: err instanceof Error ? err.message : "Lỗi kết nối",
          })
        }
      }

      return NextResponse.json({
        success: true,
        msg:
          action === "get-api"
            ? "Đã tải OS từ API"
            : "Đã đồng bộ hệ điều hành",
        items: all,
        results,
      })
    }

    if (action === "add") {
      const provider = String(body.provider || "").toUpperCase()
      const key = osOptionKey(provider)
      const existing = normalizeVpsOs(await getSiteOption(key))
      const id = String(body.id || "").trim()
      const name = String(body.name || "").trim()
      if (!id || !name) {
        return NextResponse.json({ error: "OS không hợp lệ" }, { status: 400 })
      }
      const merged = existing.some((x) => x.id === id)
        ? existing
        : [...existing, { id, name, image: "" }]
      await setSiteOption(key, serializeVpsOs(merged))
      return NextResponse.json({ success: true, msg: "Đã thêm OS vào danh sách" })
    }

    if (action === "delete") {
      const provider = String(body.provider || "").toUpperCase()
      if (!PROVIDERS.includes(provider as Provider)) {
        return NextResponse.json(
          { error: "Nhà cung cấp không hợp lệ" },
          { status: 400 }
        )
      }
      const id = String(body.id || "").trim()
      if (!id) {
        return NextResponse.json({ error: "OS không hợp lệ" }, { status: 400 })
      }
      const key = osOptionKey(provider)
      const existing = normalizeVpsOs(await getSiteOption(key))
      const filtered = existing.filter((item) => item.id !== id)
      if (filtered.length === existing.length) {
        return NextResponse.json(
          { error: "Hệ điều hành không còn tồn tại" },
          { status: 404 }
        )
      }
      await setSiteOption(key, serializeVpsOs(filtered))
      return NextResponse.json({
        success: true,
        msg: "Đã xóa hệ điều hành VPS",
        id,
        provider,
      })
    }

    if (action === "delete-batch") {
      const rawList = Array.isArray(body.items) ? body.items : []
      if (!rawList.length) {
        return NextResponse.json(
          { error: "Danh sách OS cần xóa rỗng" },
          { status: 400 }
        )
      }
      const byProvider: Record<string, Set<string>> = {}
      for (const it of rawList) {
        const p = String(it.provider || "").toUpperCase()
        const id = String(it.id || "").trim()
        if (PROVIDERS.includes(p as Provider) && id) {
          if (!byProvider[p]) byProvider[p] = new Set()
          byProvider[p].add(id)
        }
      }
      let deletedCount = 0
      for (const [provider, idSet] of Object.entries(byProvider)) {
        const key = osOptionKey(provider)
        const existing = normalizeVpsOs(await getSiteOption(key))
        const filtered = existing.filter((item) => !idSet.has(item.id))
        deletedCount += existing.length - filtered.length
        await setSiteOption(key, serializeVpsOs(filtered))
      }
      return NextResponse.json({
        success: true,
        msg: `Đã xóa ${deletedCount} hệ điều hành VPS`,
        deletedCount,
      })
    }

    if (action === "save-images") {
      const rawImages = body.images
      if (!rawImages || typeof rawImages !== "object" || Array.isArray(rawImages)) {
        return NextResponse.json(
          { error: "Dữ liệu ảnh hệ điều hành không hợp lệ" },
          { status: 400 }
        )
      }
      const imageMap = normalizeVpsOsImageMap(rawImages)
      await setSiteOption("os_image_map", JSON.stringify(imageMap))
      return NextResponse.json({ success: true, msg: "Đã lưu ảnh hệ điều hành" })
    }

    return NextResponse.json(
      { error: "Thao tác hệ điều hành không hợp lệ" },
      { status: 400 }
    )
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Không thể cập nhật hệ điều hành"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
