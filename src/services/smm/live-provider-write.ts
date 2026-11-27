/**
 * Real SMMv2 supplier action adapter. Only the durable P45 outbox worker may call it.
 * Never retry HTTP writes automatically; timeouts are UNKNOWN, not failed orders.
 */
import https from "node:https"
import { lookup } from "node:dns/promises"
import type { ISmmProvider } from "@/models/smm-provider.model"
import { decryptValue } from "@/lib/encryption"
import { normalizedProviderEndpoint } from "@/lib/smm/core"
import { publicProviderIp } from "@/lib/smm/network"
import { canonicalLiveProviderOrderId, assertLiveCheckoutConfig } from "@/lib/smm/live-dispatch"
import { providerAllowlist } from "./provider-client"

export type LiveProviderWrite =
  | { action: "add"; service: string; link: string; quantity: number }
  | { action: "cancel" | "refill"; order: string }

export async function sendLiveProviderWrite(
  provider: Pick<ISmmProvider, "endpoint" | "encryptedApiKey">,
  request: LiveProviderWrite,
): Promise<unknown> {
  assertLiveCheckoutConfig({ nodeEnv: process.env.NODE_ENV, mode: process.env.SMM_MODE,
    checkout: process.env.SMM_CHECKOUT_ENABLED, send: process.env.SMM_LIVE_SEND_ENABLED,
    allowlist: process.env.SMM_PROVIDER_HOST_ALLOWLIST, workerSecret: process.env.SMM_LIVE_WORKER_SECRET })
  if (request.action === "add") {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(request.service) ||
        !Number.isSafeInteger(request.quantity) || request.quantity < 1 || request.quantity > 1_000_000_000) {
      throw new Error("Thông số gửi đơn NCC không hợp lệ")
    }
    const u = new URL(request.link)
    if (u.protocol !== "https:" || u.username || u.password || request.link.length > 2048) {
      throw new Error("Địa chỉ đơn NCC không hợp lệ")
    }
  } else {
    canonicalLiveProviderOrderId(request.order)
  }
  const url = normalizedProviderEndpoint(provider.endpoint, providerAllowlist())
  const addresses = await lookup(url.hostname, { all: true })
  if (!addresses.length || addresses.some(ip => !publicProviderIp(ip.address))) {
    throw new Error("DNS NCC trỏ tới IP không được phép")
  }
  const apiKey = decryptValue(provider.encryptedApiKey)
  if (!apiKey) throw new Error("Không giải mã được API key NCC")
  const params = request.action === "add"
    ? { service: request.service, link: request.link, quantity: String(request.quantity) }
    : { order: request.order }
  const body = new URLSearchParams({ ...params, key: apiKey, action: request.action }).toString()
  if (Buffer.byteLength(body) > 8192) throw new Error("Yêu cầu NCC quá lớn")
  const address = addresses[0]
  // Node HTTPS does not follow redirects. TLS still validates the original hostname.
  return new Promise<unknown>((resolve, reject) => {
    const req = https.request(url, {
      method: "POST", timeout: 15_000, rejectUnauthorized: true,
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json",
        "Content-Length": Buffer.byteLength(body) },
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
    }, response => {
      if ((response.statusCode ?? 0) < 200 || (response.statusCode ?? 0) >= 300) {
        response.resume(); reject(new Error("NCC trả mã HTTP không thành công")); return
      }
      let bytes = 0
      const chunks: Buffer[] = []
      response.on("data", (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > 1024 * 1024) { req.destroy(new Error("Phản hồi NCC quá lớn")); return }
        chunks.push(chunk)
      })
      response.on("error", reject)
      response.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))) }
        catch { reject(new Error("NCC trả JSON không hợp lệ")) }
      })
    })
    req.on("timeout", () => req.destroy(new Error("Timeout NCC")))
    req.on("error", reject)
    req.end(body)
  })
}
