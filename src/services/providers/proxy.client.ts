import { TRPCError } from "@trpc/server"
import { ServiceProviderConfig } from "@/models/service-provider-config.model"
import { decryptValue } from "@/lib/encryption"

type ProxyCredentials = { apiKey: string; apiKeyHeader: string }

async function loadProxyCredentials(): Promise<ProxyCredentials> {
  const config = await ServiceProviderConfig.findOne({
    kind: "proxy_agency",
    site: "CLOUDNEST",
    enabled: true,
  }).lean() as any
  const apiKey = decryptValue(config?.apiKeyEnc) || ""
  const apiKeyHeader = typeof config?.apiKeyHeader === "string" && /^[A-Za-z0-9-]{1,64}$/.test(config.apiKeyHeader) ? config.apiKeyHeader : "api-key"
  if (!apiKey) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "Chưa cấu hình API Key CloudNest Proxy tại Quản trị → Proxy → Cấu hình API",
    })
  }
  return { apiKey, apiKeyHeader }
}
type ProxyRequestOptions = {
  method?: "GET" | "POST" | "PATCH"
  body?: Record<string, unknown>
  idempotencyKey?: string
}

const TIMEOUT_MS = Math.min(180_000, Math.max(15_000, Number(process.env.PROXY_API_TIMEOUT_MS) || 90_000))
const API_BASE = "https://client.cloudnest.vn/api/v1/proxy"
// The supplied cloudnestproxy.md does not specify the auth header name.
// Admin can set the exact header name in Proxy API configuration.

export class CloudNestProxyError extends Error {
  status: number
  payload: any
  phase: "auth" | "request"
  constructor(message: string, status: number, payload?: any, phase: "auth" | "request" = "request") {
    super(message)
    this.name = "CloudNestProxyError"
    this.status = status
    this.payload = payload
    this.phase = phase
  }
}

function hasError(payload: any) {
  return payload?.error !== undefined && payload?.error !== null && payload.error !== 0 && payload.error !== "0" && payload.error !== false
}

function safeMessage(payload: any, fallback: string) {
  const message = typeof payload?.message === "string" ? payload.message : typeof payload?.error_description === "string" ? payload.error_description : ""
  return message ? message.slice(0, 500) : fallback
}

async function rawRequest(credentials: ProxyCredentials, path: string, options: ProxyRequestOptions) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const headers: Record<string, string> = {
    Accept: "application/json",
    [credentials.apiKeyHeader]: credentials.apiKey,
  }
  if (options.body) headers["Content-Type"] = "application/json"
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
    })
    const text = await response.text()
    const contentType = response.headers.get("content-type") || ""
    let payload: any = null
    try { payload = text ? JSON.parse(text) : null } catch {
      throw new CloudNestProxyError(`CloudNest Proxy trả dữ liệu không phải JSON (HTTP ${response.status}, ${contentType})`, response.status)
    }
    if (!response.ok || hasError(payload)) {
      throw new CloudNestProxyError(safeMessage(payload, `CloudNest Proxy trả lỗi HTTP ${response.status}`), response.status, payload, response.status === 401 || response.status === 403 ? "auth" : "request")
    }
    return { status: response.status, payload }
  } catch (error) {
    if (error instanceof CloudNestProxyError) throw error
    if ((error as Error)?.name === "AbortError") {
      // A mutation timeout is an unknown result. Caller must preserve the wallet reservation.
      throw new TRPCError({ code: "TIMEOUT", message: "CloudNest Proxy quá thời gian phản hồi; kết quả giao dịch chưa xác định" })
    }
    throw new TRPCError({ code: "BAD_GATEWAY", message: "Không thể kết nối CloudNest Proxy; kết quả giao dịch có thể chưa xác định" })
  } finally {
    clearTimeout(timer)
  }
}

export async function cloudNestProxyRequest(path: string, options: ProxyRequestOptions = {}) {
  const credentials = await loadProxyCredentials()
  return rawRequest(credentials, path, options)
}

export async function listCloudNestProxyProducts(category?: string) {
  const query = category ? `?category=${encodeURIComponent(category)}` : ""
  return (await cloudNestProxyRequest(`/products${query}`)).payload
}

export async function quoteCloudNestProxy(input: { product: string; days: number; quantity: number; type: "http" | "socks5" }) {
  return (await cloudNestProxyRequest("/quote", { method: "POST", body: input })).payload
}

export async function buyCloudNestProxy(
  input: { product: string; days: number; quantity: number; type: "http" | "socks5"; username?: string; password?: string },
  idempotencyKey: string
) {
  return cloudNestProxyRequest("", { method: "POST", body: input, idempotencyKey })
}

export async function listCloudNestProxies(input: { limit?: number; offset?: number; status?: string; type?: string; q?: string } = {}) {
  const params = new URLSearchParams()
  if (input.limit) params.set("limit", String(input.limit))
  if (input.offset) params.set("offset", String(input.offset))
  if (input.status) params.set("status", input.status)
  if (input.type) params.set("type", input.type)
  if (input.q) params.set("q", input.q)
  const query = params.size ? `?${params.toString()}` : ""
  return (await cloudNestProxyRequest(query, { method: "GET" })).payload
}

export async function getCloudNestProxy(id: string) {
  return (await cloudNestProxyRequest(`/${encodeURIComponent(id)}`)).payload
}

export async function renewCloudNestProxy(id: string, days: number, idempotencyKey: string) {
  return cloudNestProxyRequest(`/${encodeURIComponent(id)}/renew`, { method: "POST", body: { days }, idempotencyKey })
}

export async function changeCloudNestProxyType(id: string, type: "http" | "socks5", idempotencyKey: string) {
  return cloudNestProxyRequest(`/${encodeURIComponent(id)}/type`, { method: "PATCH", body: { type }, idempotencyKey })
}

export async function updateCloudNestProxyCredentials(id: string, input: { username?: string; password?: string }) {
  // CloudNest does not document an Idempotency-Key for credential changes.
  // Do not automatically replay this PATCH after an authentication/transport ambiguity.
  return cloudNestProxyRequest(`/${encodeURIComponent(id)}/credentials`, { method: "PATCH", body: input })
}

export async function checkCloudNestProxy(id: string) {
  return (await cloudNestProxyRequest(`/${encodeURIComponent(id)}/check`, { method: "POST" })).payload
}
