import https from "node:https"
import { lookup } from "node:dns/promises"
import type { ISmmProvider } from "@/models/smm-provider.model"
import { decryptValue } from "@/lib/encryption"
import { normalizedProviderEndpoint, safeProviderService, smmMode } from "@/lib/smm/core"
import { publicProviderIp } from "@/lib/smm/network"

export function providerAllowlist(): string[] {
  return (process.env.SMM_PROVIDER_HOST_ALLOWLIST || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean)
}

export type SmmProviderAction = "services" | "balance" | "add" | "status" | "cancel" | "refill" | "refill_status"
const MOCK_CATALOG = [
  { service: "demo-101", name: "Demo - dịch vụ mẫu A", category: "Demo", type: "Default", rate: "0.50", min: 10, max: 5000, refill: true, cancel: true, dripfeed: false },
  { service: "demo-102", name: "Demo - dịch vụ mẫu B", category: "Demo", type: "Custom Comments", rate: "1.20", min: 10, max: 1000, refill: false, cancel: false, dripfeed: false },
]

export async function callSmmProvider(
  provider: Pick<ISmmProvider, "endpoint" | "encryptedApiKey">,
  action: SmmProviderAction,
  params: Record<string, string> = {}
): Promise<unknown> {
  const mode = smmMode(process.env.SMM_MODE)
  if (mode === "disabled") throw new Error("SMM đang tắt")
  if (mode === "mock") {
    if (action === "services") return MOCK_CATALOG.map(s => ({ ...s }))
    if (action === "balance") return { balance: "100.00", currency: "USD" }
    throw new Error("Mock không cho phép thực hiện tác vụ thay đổi với NCC")
  }
  // Deliberately permit only read calls during P1. No real-order dispatch until wallet reconciliation exists.
  if (action !== "services" && action !== "balance" && action !== "status" && action !== "refill_status") {
    throw new Error("Tác vụ ghi NCC chưa được kích hoạt trong P1")
  }
  const url = normalizedProviderEndpoint(provider.endpoint, providerAllowlist())
  const resolved = await lookup(url.hostname, { all: true })
  if (!resolved.length || resolved.some(item => !publicProviderIp(item.address))) throw new Error("DNS nhà cung cấp trỏ tới IP không được phép")
  const secret = decryptValue(provider.encryptedApiKey)
  if (!secret) throw new Error("Không giải mã được API key nhà cung cấp")
  // Pin a previously checked DNS result in the TLS request, avoiding a second unverified lookup.
  const chosen = resolved[0]
  const body = new URLSearchParams({ ...params, key: secret, action }).toString()
  if (body.length > 65536) throw new Error("Dữ liệu yêu cầu NCC quá lớn")
  return new Promise<unknown>((resolve, reject) => {
    const req = https.request(url, {
      method: "POST", timeout: 15000,
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body), "Accept": "application/json" },
      lookup: (_name, _options, callback) => callback(null, chosen.address, chosen.family),
      rejectUnauthorized: true,
    }, res => {
      const status = res.statusCode || 0
      if (status < 200 || status >= 300) { res.resume(); reject(new Error(`NCC trả HTTP ${status}`)); return }
      let count = 0
      const parts: Buffer[] = []
      res.on("data", (part: Buffer) => {
        count += part.length
        if (count > 1024 * 1024) { req.destroy(new Error("Phản hồi NCC quá lớn")); return }
        parts.push(part)
      })
      res.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(parts).toString("utf8"))) }
        catch { reject(new Error("NCC trả JSON không hợp lệ")) }
      })
      res.on("error", reject)
    })
    req.on("timeout", () => req.destroy(new Error("NCC quá thời gian phản hồi")))
    req.on("error", reject)
    req.end(body)
  })
}

export function parseUpstreamServices(data: unknown) {
  if (!Array.isArray(data) || data.length > 20000) throw new Error("Danh mục NCC phải là mảng tối đa 20000 dịch vụ")
  const parsed = data.map(safeProviderService)
  const unique = new Set(parsed.map(s => s.externalId))
  if (unique.size !== parsed.length) throw new Error("NCC trả ID dịch vụ trùng nhau")
  return parsed
}
