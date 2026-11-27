/**
 * VPS agency API client — port `src/lib/providers.ts` của vnhost.vn.
 *
 * Mỗi site có 1 base URL agency riêng. Credential lấy từ DB (đã mã hoá),
 * không log, không hard-code. Token cache trong RAM, tự refresh khi bị từ chối.
 *
 * Bất biến nghiệp vụ phải giữ:
 *  - addon-disk được nhân 10 TRƯỚC khi gửi provider (xem vps-order.service.ts)
 *  - chỉ retry chu kỳ thanh toán khi provider TỪ CHỐI rõ ràng, không retry khi lỗi tạm thời
 */
import { TRPCError } from "@trpc/server"
import { ServiceProviderConfig } from "@/models/service-provider-config.model"
import { decryptValue } from "@/lib/encryption"
import { logger } from "@/lib/logger"

export const VPS_SITE_BASE_URL: Record<string, string> = {
  VNCLOUD: "https://portal.vncloud.net/api/agency",
  CLOUDNEST: "https://client.cloudnest.vn/api/agency",
  H2CLOUD: "https://cloudserver.h2cloud.vn/api/agency",
}

const DEFAULT_TIMEOUT_MS = 90_000
// CloudNest rotates its connection token on a fixed schedule (see cloudnest.md).
// Refresh conservatively before a cached token can become stale.
const TOKEN_CACHE_TTL_MS = 45 * 60 * 1000
const tokenCache = new Map<string, { token: string; expiresAt: number }>()

function providerTimeoutMs(): number {
  const raw = Number(process.env.VPS_API_TIMEOUT_MS ?? "")
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_TIMEOUT_MS
  return Math.min(180_000, Math.max(15_000, raw))
}

/** Lỗi HTTP từ provider — giữ nguyên status để phân biệt với lỗi tạm thời. */
export class ProviderHttpError extends Error {
  providerStatus: number
  constructor(message: string, providerStatus: number) {
    super(message)
    this.name = "ProviderHttpError"
    this.providerStatus = providerStatus
  }
}

interface AgencyCredentials {
  site: string
  baseUrl: string
  apiUsername: string
  apiApp: string
  apiSecret: string
}

export async function loadAgencyCredentials(site: string): Promise<AgencyCredentials> {
  const normalizedSite = String(site || "").toUpperCase()
  const baseUrl = VPS_SITE_BASE_URL[normalizedSite]
  if (!baseUrl) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: `Chưa cấu hình đầy đủ kết nối dịch vụ VPS ${normalizedSite}`,
    })
  }

  const config = (await ServiceProviderConfig.findOne({
    kind: "vps_agency",
    site: normalizedSite,
    enabled: true,
  }).lean()) as any

  const apiUsername = decryptValue(config?.apiUsername) || String(config?.apiUsername ?? "").trim()
  const apiApp = decryptValue(config?.apiApp) || String(config?.apiApp ?? "").trim()
  const apiSecret = decryptValue(config?.apiSecretEnc ?? null)

  if (!apiUsername || !apiApp || !apiSecret) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: `Chưa cấu hình đầy đủ kết nối dịch vụ VPS ${normalizedSite}`,
    })
  }

  return { site: normalizedSite, baseUrl, apiUsername, apiApp, apiSecret }
}

function hasProviderError(payload: any): boolean {
  const error = payload?.error
  return error !== undefined && error !== null && error !== 0 && error !== "0" && error !== false
}

/**
 * CloudNest returns `error: 1` for both auth failures and business failures.
 * Only refresh the token when the response actually describes an auth issue;
 * retrying every business error can submit a power action twice.
 */
function authRejected(payload: any): boolean {
  if (!hasProviderError(payload)) return false
  const message = [payload?.message, payload?.msg, payload?.error_description]
    .filter((value) => typeof value === "string")
    .join(" ")
    .toLowerCase()
  return /auth|unauthori[sz]ed|token|mã kết nối|ma ket noi|xác thực|xac thuc|api[-_ ]?(username|app|secret)|thông tin kết nối|thong tin ket noi/.test(message)
}

function looksLikeHtml(text: string, contentType: string): boolean {
  const sample = String(text || "").trimStart().slice(0, 160).toLowerCase()
  return contentType.toLowerCase().includes("text/html") ||
    sample.startsWith("<!doctype html") ||
    sample.startsWith("<html") ||
    sample.startsWith("<head") ||
    sample.startsWith("<body")
}

function htmlResponseMessage(status: number, contentType: string): string {
  const statusText = status > 0 ? ` (HTTP ${status})` : ""
  const typeText = contentType ? `, Content-Type: ${contentType}` : ""
  return `API nhà cung cấp VPS trả về trang HTML thay vì JSON${statusText}${typeText}. Kiểm tra endpoint, token hoặc cấu hình reverse proxy/WAF.`
}

type RawAgencyResponse = {
  status: number
  payload: any
  contentType: string
  isHtml: boolean
  redirected: boolean
}

async function rawRequest(
  credentials: AgencyCredentials,
  path: string,
  init: { method?: string; body?: Record<string, unknown>; token?: string | null }
): Promise<RawAgencyResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), providerTimeoutMs())
  const headers: Record<string, string> = {
    Accept: "application/json",
    "api-username": credentials.apiUsername,
    "api-app": credentials.apiApp,
    "api-secret": credentials.apiSecret,
  }
  if (init.token) headers["auth-token"] = init.token
  let body: string | undefined
  if (init.body) {
    headers["Content-Type"] = "application/json"
    body = JSON.stringify(init.body)
  }

  try {
    const response = await fetch(`${credentials.baseUrl}${path}`, {
      method: init.method ?? "GET",
      headers,
      body,
      signal: controller.signal,
      cache: "no-store",
      // The documented agency endpoints are direct API routes. Do not silently
      // follow a redirect to a website/login page and then try to parse its HTML.
      redirect: credentials.site === "CLOUDNEST" ? "manual" : "follow",
    })
    const text = await response.text()
    const contentType = response.headers.get("content-type") || ""
    const isHtml = looksLikeHtml(text, contentType)
    let payload: any = null

    if (!isHtml && text.trim()) {
      try {
        payload = JSON.parse(text)
      } catch {
        payload = {
          error: 1,
          message: `API nhà cung cấp trả về dữ liệu không phải JSON (HTTP ${response.status}).`,
        }
      }
    } else if (isHtml) {
      // Never send a raw HTML error page to tRPC/UI/logs.
      payload = { error: 1, message: htmlResponseMessage(response.status, contentType) }
      logger.warn("VPS provider returned HTML instead of JSON", {
        module: "vps-agency",
        site: credentials.site,
        path,
        status: response.status,
        contentType,
        redirected: response.redirected,
      })
    }

    return { status: response.status, payload, contentType, isHtml, redirected: response.redirected }
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw new TRPCError({ code: "BAD_GATEWAY", message: "Nhà cung cấp phản hồi quá thời gian" })
    }
    throw new TRPCError({ code: "BAD_GATEWAY", message: "Không thể kết nối dịch vụ VPS" })
  } finally {
    clearTimeout(timer)
  }
}

/** Lấy token (có cache TTL) và chỉ refresh khi có tín hiệu xác thực rõ ràng. */
async function agencyFetch(
  credentials: AgencyCredentials,
  path: string,
  init: { method?: string; body?: Record<string, unknown> } = {}
): Promise<any> {
  const cacheKey = credentials.site
  const cached = tokenCache.get(cacheKey)
  let token = cached && cached.expiresAt > Date.now() ? cached.token : null

  if (!token) {
    tokenCache.delete(cacheKey)
    token = await fetchToken(credentials)
  }

  let result = await rawRequest(credentials, path, { ...init, token })
  const needsRefresh =
    result.status === 401 ||
    result.status === 419 ||
    (!result.isHtml && authRejected(result.payload))

  // Retry at most once and only for an auth rejection. Never replay a VPS power
  // operation because of an unrelated business error (`error: 1`).
  if (needsRefresh) {
    tokenCache.delete(cacheKey)
    token = await fetchToken(credentials)
    result = await rawRequest(credentials, path, { ...init, token })
  }

  if (result.isHtml) {
    throw new ProviderHttpError(
      htmlResponseMessage(result.status, result.contentType),
      result.status
    )
  }
  if (result.status >= 500) {
    throw new ProviderHttpError("Nhà cung cấp đang gặp sự cố, vui lòng thử lại sau", result.status)
  }
  if (result.status === 401 || result.status === 403 || result.status === 419) {
    throw new ProviderHttpError("Không thể xác thực với nhà cung cấp VPS; vui lòng kiểm tra api-username/app/secret", result.status)
  }
  if (result.status >= 300 && result.status < 400) {
    throw new ProviderHttpError(`API nhà cung cấp chuyển hướng ngoài hợp đồng API (HTTP ${result.status}). Kiểm tra endpoint trong cấu hình.`, result.status)
  }
  return result.payload
}

async function fetchToken(credentials: AgencyCredentials): Promise<string> {
  const result = await rawRequest(credentials, "/get-token", {
    method: "POST",
    body: {
      "api-username": credentials.apiUsername,
      "api-app": credentials.apiApp,
      "api-secret": credentials.apiSecret,
    },
  })
  const { status, payload } = result
  const token = payload?.["auth-token"] ?? payload?.authToken ?? payload?.token
  if (result.isHtml) {
    throw new ProviderHttpError(
      `Không lấy được auth-token: ${htmlResponseMessage(status, result.contentType)}`,
      status
    )
  }
  if (!token || hasProviderError(payload) || status < 200 || status >= 300) {
    logger.warn("VPS provider token rejected", { module: "vps-agency", site: credentials.site, status })
    const providerError = typeof payload?.message === "string" ? payload.message : ""
    throw new ProviderHttpError(
      providerError ? sanitizeProviderMessage(providerError) : "Không thể xác thực với nhà cung cấp VPS",
      status
    )
  }
  tokenCache.set(credentials.site, {
    token: String(token),
    // The fixed rotation schedule is documented for CloudNest. Preserve the
    // previous cache lifetime for other provider integrations.
    expiresAt: credentials.site === "CLOUDNEST" ? Date.now() + TOKEN_CACHE_TTL_MS : Number.MAX_SAFE_INTEGER,
  })
  return String(token)
}

// ============================================================
// Catalogue
// ============================================================
export async function getProviderProducts(site: string) {
  return agencyFetch(await loadAgencyCredentials(site), "/get-product")
}

export async function getProviderOsList(site: string) {
  return agencyFetch(await loadAgencyCredentials(site), "/get-list-os")
}

export async function getProviderBillingCycles(site: string) {
  return agencyFetch(await loadAgencyCredentials(site), "/get-list-billing-cycle")
}

// ============================================================
// Vòng đời VPS
// ============================================================
export interface CreateProviderVpsInput {
  productId: string
  billingCycle: string
  os: string
  cpu: number
  ram: number
  /** QUAN TRỌNG: đã nhân 10 theo bất biến nghiệp vụ gốc trước khi gọi hàm này. */
  disk: number
  quantity?: number
}

export async function createProviderVps(site: string, input: CreateProviderVpsInput) {
  return agencyFetch(await loadAgencyCredentials(site), "/order/create-order", {
    method: "POST",
    body: {
      "product-id": /^\d+$/.test(String(input.productId)) ? Number(input.productId) : input.productId,
      "billing-cycle": input.billingCycle,
      os: /^\d+$/.test(String(input.os)) ? Number(input.os) : input.os,
      quantity: Math.min(50, Math.max(1, Number(input.quantity) || 1)),
      "addon-cpu": Number(input.cpu) || 0,
      "addon-ram": Number(input.ram) || 0,
      "addon-disk": Number(input.disk) || 0,
    },
  })
}

export interface VpsActionInput {
  action: string
  remoteId: string
  billingCycle?: string
  osId?: string
  cpu?: number
  ram?: number
  /** Đã nhân 10 trước khi truyền vào. */
  disk?: number
}

export async function vpsAction(site: string, input: VpsActionInput) {
  const remoteId = String(input.remoteId ?? "").trim()
  if (!remoteId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Thiếu mã VPS từ nhà cung cấp" })
  }
  // cloudnest.md defines `vps-id` as `long`; send a JSON number for numeric IDs.
  // Keep non-numeric IDs intact for providers whose identifiers are strings.
  const normalizedSite = String(site || "").toUpperCase()
  const providerVpsId: string | number = normalizedSite === "CLOUDNEST" && /^\d+$/.test(remoteId) && Number.isSafeInteger(Number(remoteId))
    ? Number(remoteId)
    : remoteId
  const body: Record<string, unknown> = { action: input.action, "vps-id": providerVpsId }
  if (input.billingCycle !== undefined) body["billing-cycle"] = input.billingCycle
  if (input.osId !== undefined) body["os-id"] = input.osId
  if (input.cpu !== undefined) body["addon-cpu"] = input.cpu
  if (input.ram !== undefined) body["addon-ram"] = input.ram
  if (input.disk !== undefined) body["addon-disk"] = input.disk
  return agencyFetch(await loadAgencyCredentials(site), "/vps/action-vps", { method: "POST", body })
}

/** VNCLOUD/CLOUDNEST dùng get-info-vps; H2CLOUD dùng get-list-vps (giống bản gốc). */
export async function getProviderVps(site: string, remoteId: string) {
  const normalizedSite = String(site || "").toUpperCase()
  const credentials = await loadAgencyCredentials(normalizedSite)
  if (normalizedSite === "H2CLOUD") {
    return agencyFetch(credentials, `/vps/get-list-vps?vps-id=${encodeURIComponent(remoteId)}`)
  }
  return agencyFetch(credentials, `/vps/get-info-vps?vps-id=${encodeURIComponent(remoteId)}`)
}

/**
 * Trích xuất chi tiết máy chủ VPS từ payload phản hồi của nhà cung cấp.
 * Hỗ trợ các định dạng mảng (data[0], list-service[0]) hoặc object trực tiếp.
 */
export function providerVpsInfo(response: any): Record<string, any> {
  const value =
    response?.data?.[0] ||
    response?.["list-service"]?.[0] ||
    response?.data ||
    response?.result ||
    response ||
    {}
  return Array.isArray(value) ? value[0] || {} : value
}

// ============================================================
// Nhận diện kết quả
// ============================================================
export function providerSucceeded(response: any): boolean {
  if (!response || typeof response !== "object") return false
  const error = response.error
  if (error !== undefined && error !== null && error !== 0 && error !== "0" && error !== false) return false
  if (response.success === false || response.ok === false) return false

  if (response.success === true || response.ok === true) return true
  if (error === 0 || error === "0") return true

  const status = typeof response.status === "string" ? response.status.toLowerCase() : ""
  if (["success", "ok", "done", "completed"].includes(status)) return true
  if (Number(response?.metadata?.result) === 1) return true
  if (typeof response.message === "string" && /thành công|success/i.test(response.message)) return true
  return false
}

/** Lấy message người đọc được đầu tiên từ payload provider. */
export function providerMessage(response: any, fallback: string): string {
  const candidates = [
    response?.message,
    response?.msg,
    response?.metadata?.message,
    response?.metadata?.reason,
    response?.data?.message,
  ]
  const found = candidates.find((value) => typeof value === "string" && value.trim())
  return found ? sanitizeProviderMessage(String(found).trim()) : fallback
}

/** Không để lộ tên nhà cung cấp ra phía khách hàng. */
export function sanitizeProviderMessage(message: string): string {
  return String(message)
    .replace(/vncloud|cloudnest|h2cloud/gi, "nhà cung cấp")
    .replace(/\s+/g, " ")
    .trim()
}

export function providerDiagnosticMessage(error: unknown, fallback: string): string {
  if (error instanceof ProviderHttpError) return sanitizeProviderMessage(error.message || fallback)
  if (error instanceof TRPCError) return sanitizeProviderMessage(error.message || fallback)
  if (error instanceof Error && error.message) return sanitizeProviderMessage(error.message)
  return fallback
}

// ============================================================
// Chu kỳ thanh toán
// ============================================================
const CYCLE_MONTHS: Record<string, number> = {
  monthly: 1,
  twomonthly: 2,
  quarterly: 3,
  semiannually: 6,
  annually: 12,
  yearly: 12,
  biennially: 24,
  triennially: 36,
}

/** Chuẩn hoá về key chu kỳ hoặc "N months" (giống normalizeBillingCycle của bản gốc). */
export function normalizeBillingCycle(raw: string | null | undefined): string {
  const value = String(raw ?? "").trim().toLowerCase()
  if (!value) return "monthly"
  if (CYCLE_MONTHS[value]) return value

  const match = value.match(/(\d+)\s*(tháng|month)/)
  if (match) {
    const months = Number(match[1])
    const key = Object.keys(CYCLE_MONTHS).find((k) => CYCLE_MONTHS[k] === months)
    return key ?? `${months} months`
  }
  return value
}

function cycleMonths(raw: string | null | undefined): number | null {
  const normalized = normalizeBillingCycle(raw)
  if (CYCLE_MONTHS[normalized]) return CYCLE_MONTHS[normalized]
  const match = normalized.match(/^(\d+)\s*months?$/)
  return match ? Number(match[1]) : null
}

/** Provider từ chối vì thời hạn thuê (khác với lỗi tạm thời). */
export function billingCycleRejected(response: any): boolean {
  const text = [
    response?.message,
    response?.msg,
    response?.metadata?.message,
    response?.metadata?.reason,
  ]
    .filter((value) => typeof value === "string")
    .join(" ")
  if (!text) return false
  const mentionsCycle = /thời gian thuê|chu kỳ|billing cycle/i.test(text)
  const mentionsInvalid = /không tồn tại|không hợp lệ|invalid|not found|does not exist/i.test(text)
  return mentionsCycle && mentionsInvalid
}

/**
 * Danh sách chu kỳ sẽ thử: giá trị từ catalogue trước, sau đó alias live
 * cùng số tháng. CHỈ dùng khi provider từ chối rõ ràng vì chu kỳ.
 */
export function resolveProviderBillingCycleCandidates(
  site: string,
  preferred: string,
  liveCycles: unknown
): string[] {
  const result: string[] = []
  const push = (value?: string | null) => {
    const text = String(value ?? "").trim()
    if (text && !result.includes(text)) result.push(text)
  }

  push(preferred)

  const targetMonths = cycleMonths(preferred)
  const list = Array.isArray(liveCycles)
    ? liveCycles
    : Array.isArray((liveCycles as any)?.data)
      ? (liveCycles as any).data
      : []

  for (const entry of list) {
    const text = typeof entry === "string" ? entry : String(entry?.name ?? entry?.value ?? "")
    if (!text) continue
    if (targetMonths === null || cycleMonths(text) === targetMonths) push(text)
  }

  if (targetMonths !== null) push(`${targetMonths} months`)
  void site
  return result
}

export async function rebuildVps(site: string, vpsId: string | number, osId: string | number) {
  return vpsAction(site, {
    action: "confirm-rebuild-vps",
    remoteId: String(vpsId),
    osId: String(osId),
  })
}

export async function getProviderRebuildOs(site: string, vpsId: string | number) {
  return vpsAction(site, {
    action: "check-os-when-rebuild-vps",
    remoteId: String(vpsId),
  })
}

export async function renewVps(
  site: string,
  vpsId: string | number,
  billingCycle: string | string[]
) {
  const candidates = Array.isArray(billingCycle) ? billingCycle : [billingCycle]
  let lastError: unknown
  let lastResponse: any

  for (const candidate of candidates) {
    try {
      const response = await vpsAction(site, {
        action: "renew-vps",
        remoteId: String(vpsId),
        billingCycle: candidate,
      })
      lastResponse = response
      if (providerSucceeded(response) || !billingCycleRejected(response)) {
        return { ...response, __providerBillingCycle: candidate }
      }
    } catch (error) {
      lastError = error
      if (!billingCycleRejected(error)) {
        throw error
      }
    }
  }

  if (lastResponse !== undefined) {
    return { ...lastResponse, __providerBillingCycle: candidates[candidates.length - 1] || "" }
  }

  if (lastError instanceof Error) throw lastError
  throw new Error("Thời gian gia hạn không được nhà cung cấp hỗ trợ")
}

export async function upgradeVps(
  site: string,
  vpsId: string | number,
  cpu: number,
  ram: number,
  disk: number
) {
  return vpsAction(site, {
    action: "addon-vps",
    remoteId: String(vpsId),
    cpu,
    ram,
    disk,
  })
}

export function resetProviderTokenCache(): void {
  tokenCache.clear()
}
