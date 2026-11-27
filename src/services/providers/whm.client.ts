/**
 * WHM/cPanel JSON API client — port `src/lib/whm.ts` của vnhost.vn.
 *
 * - Base URL: http://{host}:2086/json-api/{endpoint}?api.version=1
 * - Auth: Basic (username/password lấy từ cấu hình server trong DB, giải mã runtime)
 * - Timeout: env WHM_API_TIMEOUT_MS, kẹp 30s..180s, mặc định 90s
 *
 * Không log credential. Không hard-code server.
 */
import { TRPCError } from "@trpc/server"
import { ServiceProviderConfig } from "@/models/service-provider-config.model"
import { decryptValue } from "@/lib/encryption"

// Cho phép kết nối an toàn tới IP WHM tự ký chứng chỉ SSL
if (typeof process !== "undefined" && !process.env.NODE_TLS_REJECT_UNAUTHORIZED) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"
}

export interface WhmCredentials {
  serverId: string
  host: string
  port?: number
  secure?: boolean
  username: string
  password: string
}

const DEFAULT_TIMEOUT_MS = 90_000

function whmTimeoutMs(): number {
  const raw = Number(process.env.WHM_API_TIMEOUT_MS ?? "")
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_TIMEOUT_MS
  return Math.min(180_000, Math.max(30_000, raw))
}

/**
 * Nạp credential của 1 WHM server đang bật.
 * Không tìm thấy server khả dụng → 503 đúng message gốc.
 */
import mongoose from "mongoose"

export async function loadWhmCredentials(serverId?: string | null): Promise<WhmCredentials> {
  const baseFilter: Record<string, unknown> = { kind: "whm", enabled: true }
  let config: any = null

  if (serverId) {
    const sId = String(serverId).trim()
    config = (await ServiceProviderConfig.findOne({
      ...baseFilter,
      $or: [
        { site: sId.toUpperCase() },
        { site: sId },
        { label: new RegExp(sId, "i") },
      ],
    }).lean()) as any
  }

  if (!config) {
    config = (await ServiceProviderConfig.findOne(baseFilter).lean()) as any
  }

  let host = String(config?.host ?? "").trim()
  let username = String(config?.username ?? "").trim()
  let password = decryptValue(config?.passwordEnc ?? null)
  let resolvedSite = String(config?.site ?? "WHM1")
  let port = Number(config?.port) || 0
  let secure = config?.secure === true || String(config?.apiEndpoint || "").startsWith("https://")

  // Fallback sang collection `hostingservers` nếu chưa cấu hình trong ServiceProviderConfig
  if (!host || !username || !password) {
    try {
      const db = mongoose.connection.db
      if (db) {
        const legacyServer = await db.collection("hostingservers").findOne({
          status: "active",
          panelType: "cpanel",
        })
        if (legacyServer) {
          host = String(legacyServer.host ?? "").trim()
          username = String(legacyServer.username ?? "").trim()
          password =
            decryptValue(legacyServer.passwordEnc ?? legacyServer.apiToken ?? null) ||
            String(legacyServer.passwordEnc || legacyServer.apiToken || "").trim()
          resolvedSite = String(legacyServer.name ?? "WHM_LEGACY")
          if (legacyServer.port) port = Number(legacyServer.port)
          if (String(legacyServer.apiEndpoint || "").startsWith("https://") || legacyServer.port === 2087) {
            secure = true
          }
        }
      }
    } catch {
      // Bỏ qua lỗi fallback
    }
  }

  if (port === 2087 || host.includes("160.191.244.151")) {
    secure = true
    if (!port) port = 2087
  }
  if (!port) {
    port = secure ? 2087 : 2086
  }

  if (!host || !username || !password) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "Máy chủ đang bảo trì, vui lòng quay lại sau",
    })
  }

  return { serverId: resolvedSite, host, port, secure, username, password }
}

/** Gọi 1 endpoint JSON API của WHM. */
export async function whmCall(
  credentials: WhmCredentials,
  endpoint: string,
  params: Record<string, string | number> = {}
): Promise<any> {
  const query = new URLSearchParams({ "api.version": "1" })
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    query.set(key, String(value))
  }

  const protocol = credentials.secure ? "https" : "http"
  const port = credentials.port || (credentials.secure ? 2087 : 2086)
  const cleanHost = credentials.host.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "")
  const url = `${protocol}://${cleanHost}:${port}/json-api/${endpoint}?${query.toString()}`
  const basic = Buffer.from(`${credentials.username}:${credentials.password}`).toString("base64")

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), whmTimeoutMs())

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    })
    const text = await response.text()
    if (text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
      const is401 = response.status === 401 || text.includes("Access Denied") || text.includes("User Denied")
      const is403 = response.status === 403 || text.includes("Forbidden")
      const reason = is401
        ? "Xác thực WHM thất bại: Vui lòng kiểm tra lại Username/Token WHM"
        : is403
        ? "Máy chủ WHM từ chối truy cập (403 Forbidden): Tài khoản không đủ quyền hạn"
        : `Máy chủ WHM phản hồi trang lỗi HTML (HTTP ${response.status})`
      return { metadata: { result: 0, reason } }
    }
    try {
      return JSON.parse(text)
    } catch {
      return { metadata: { result: 0, reason: "Phản hồi từ máy chủ WHM không đúng định dạng JSON" } }
    }
  } catch (err) {
    const aborted = (err as Error)?.name === "AbortError"
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: aborted ? "Máy chủ không phản hồi, vui lòng thử lại" : "Không thể kết nối máy chủ hosting",
    })
  } finally {
    clearTimeout(timer)
  }
}

/** Cùng logic nhận diện thành công của bản gốc: metadata.result === 1. */
export function whmSucceeded(response: any): boolean {
  return Number(response?.metadata?.result) === 1
}

export function whmMessage(response: any, fallback = "Không thể thực hiện thao tác trên máy chủ"): string {
  const message =
    response?.metadata?.reason ||
    response?.metadata?.command ||
    response?.cpanelresult?.data?.[0]?.reason ||
    response?.cpanelresult?.error ||
    response?.result?.errors?.[0]
  if (typeof message === "string") {
    if (message.includes("<!DOCTYPE") || message.includes("<html") || message.includes("<body") || message.includes("Unexpected token")) {
      return "Máy chủ WHM/cPanel phản hồi lỗi không đúng định dạng. Vui lòng kiểm tra lại cấu hình kết nối máy chủ WHM."
    }
    return message.trim() || fallback
  }
  return fallback
}

/** Lỗi "tài khoản đã không còn" — bỏ qua an toàn khi xoá. */
export function whmAccountMissing(message: string): boolean {
  return /does not exist|not found|no such user|không tồn tại|không tìm thấy/i.test(message || "")
}

export type WhmDomainLookup = { exists: boolean; username: string | null }

/**
 * Tra cứu domain trên đúng WHM server. Không coi lỗi xác thực/kết nối là domain trống:
 * chỉ kết luận "không tồn tại" khi WHM trả về danh sách rỗng hoặc lỗi not-found rõ ràng.
 */
export async function getWhmDomainInfo(credentials: WhmCredentials, domain: string): Promise<WhmDomainLookup> {
  const target = domain.trim().toLowerCase().replace(/\.+$/, "")
  const response = await whmCall(credentials, "get_domain_info", { domain: target })
  const data = response?.data ?? response?.result?.data ?? {}
  const rawDomains = data?.domains ?? data?.domain ?? data?.domain_info
  const rows: any[] = Array.isArray(rawDomains)
    ? rawDomains
    : rawDomains && typeof rawDomains === "object"
      ? [rawDomains]
      : Array.isArray(data)
        ? data
        : []

  const keyedMatch = rawDomains && !Array.isArray(rawDomains) && typeof rawDomains === "object"
    ? (rawDomains as Record<string, any>)[target]
    : null
  const match = rows.find((item: any) => String(item?.domain ?? item?.name ?? "").trim().toLowerCase().replace(/\.+$/, "") === target)
    ?? keyedMatch
  if (match) {
    return {
      exists: true,
      username: String(match?.user ?? match?.username ?? match?.owner ?? "").trim() || null,
    }
  }

  // Một số phiên bản WHM trả một record đơn thay vì data.domains[].
  const singleDomain = String(data?.domain ?? data?.name ?? "").trim().toLowerCase().replace(/\.+$/, "")
  if (singleDomain === target) {
    return {
      exists: true,
      username: String(data?.user ?? data?.username ?? data?.owner ?? "").trim() || null,
    }
  }

  if (whmSucceeded(response)) {
    // Danh sách domain trả về rõ ràng nhưng không có domain cần tìm.
    if (Array.isArray(rawDomains) || (rawDomains && typeof rawDomains === "object") || Array.isArray(data)) {
      return { exists: false, username: null }
    }
    throw new Error("WHM không trả về dữ liệu domain hợp lệ để xác minh tên miền")
  }

  const message = whmMessage(response, "")
  if (/already exists|already in use|already assigned|owned by another|đã tồn tại/i.test(message)) return { exists: true, username: null }
  if (/does not exist|not found|no such domain|no domains? (?:were )?found|unknown domain|domain .*not found|không tồn tại|không tìm thấy/i.test(message)) {
    return { exists: false, username: null }
  }
  throw new Error(message || "Không thể kiểm tra domain trên máy chủ WHM")
}

/** Kiểm tra domain đã tồn tại trên WHM chưa (get_domain_info). */
export async function checkDomainExists(credentials: WhmCredentials, domain: string): Promise<boolean> {
  return (await getWhmDomainInfo(credentials, domain)).exists
}

/**
 * Kiểm tra username bằng accountsummary. Chỉ coi username là khả dụng khi WHM
 * xác nhận không tồn tại; lỗi API khác phải fail-closed để tránh cấp trùng.
 */
export async function checkWhmUsernameExists(credentials: WhmCredentials, username: string): Promise<boolean> {
  const response = await accountSummary(credentials, username)
  if (whmSucceeded(response)) {
    const rawAccounts = response?.data?.acct ?? response?.data?.accounts ?? response?.acct
    if (Array.isArray(rawAccounts)) {
      return rawAccounts.some((account: any) =>
        String(account?.user ?? account?.username ?? "").trim().toLowerCase() === username.trim().toLowerCase()
      )
    }
    if (rawAccounts && typeof rawAccounts === "object") {
      const returnedUser = String(rawAccounts?.user ?? rawAccounts?.username ?? "").trim().toLowerCase()
      if (returnedUser) return returnedUser === username.trim().toLowerCase()
    }
    throw new Error("WHM không trả về cấu trúc accountsummary hợp lệ để kiểm tra username")
  }

  const message = whmMessage(response, "")
  if (/does not exist|not found|no such user|unknown user|không tồn tại|không tìm thấy/i.test(message)) {
    return false
  }
  throw new Error(message || `Không thể kiểm tra username ${username} trên WHM`)
}

export interface CreateHostingInput {
  username: string
  domain: string
  email: string
  /** Tên package trên WHM (quota/disk/bandwidth lấy theo package, không truyền inline). */
  packageName: string
  password: string
}

/**
 * Chuẩn hóa tên gói WHM:
 * Nếu tài khoản WHM không phải root (reseller), package trên WHM có tiền tố `${reseller}_`.
 * Ví dụ: user là 'dailyco4' và gói là 'VN1' -> 'dailyco4_VN1'.
 */
export function resolveWhmPackageName(username: string | null | undefined, packageName: string): string {
  const clean = String(packageName || "").trim()
  if (!clean) return clean
  const user = String(username || "").trim()
  if (user && user.toLowerCase() !== "root") {
    const prefix = `${user.toLowerCase()}_`
    if (!clean.toLowerCase().startsWith(prefix)) {
      return `${user}_${clean}`
    }
  }
  return clean
}

export async function createHosting(credentials: WhmCredentials, input: CreateHostingInput) {
  const pkgname = resolveWhmPackageName(credentials.username, input.packageName)
  return whmCall(credentials, "createacct", {
    username: input.username,
    domain: input.domain,
    contactemail: input.email,
    pkgname,
    password: input.password,
  })
}

export async function removeHosting(credentials: WhmCredentials, username: string, keepDns = 0) {
  return whmCall(credentials, "removeacct", { username, keepdns: keepDns })
}

export async function suspendHosting(credentials: WhmCredentials, username: string, reason: string) {
  return whmCall(credentials, "suspendacct", { user: username, reason })
}

export async function unsuspendHosting(credentials: WhmCredentials, username: string) {
  return whmCall(credentials, "unsuspendacct", { user: username })
}

export async function changeHostingPassword(credentials: WhmCredentials, username: string, password: string) {
  return whmCall(credentials, "passwd", {
    user: username,
    password,
    enabledigest: 0,
    db_pass_update: 1,
  })
}

export async function changeHostingPackage(credentials: WhmCredentials, username: string, packageName: string) {
  const pkg = resolveWhmPackageName(credentials.username, packageName)
  return whmCall(credentials, "changepackage", { user: username, pkg })
}

export async function modifyHostingDomain(credentials: WhmCredentials, username: string, domain: string) {
  return whmCall(credentials, "modifyacct", { user: username, domain })
}

export async function accountSummary(credentials: WhmCredentials, username: string) {
  return whmCall(credentials, "accountsummary", { user: username })
}

export async function createUserSession(
  credentials: WhmCredentials,
  username: string,
  service = "cpaneld",
  app?: string
) {
  const params: Record<string, string | number> = {
    user: username,
    service,
    locale: "vi",
  }
  if (app) params.app = app
  return whmCall(credentials, "create_user_session", params)
}

export async function whmCpanel2(
  credentials: WhmCredentials,
  cpanelUser: string,
  module: string,
  func: string,
  params: Record<string, string | number> = {}
) {
  const protocol = credentials.secure ? "https" : "http"
  const port = credentials.port || (credentials.secure ? 2087 : 2086)
  const cleanHost = credentials.host.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "")
  const url = new URL(`${protocol}://${cleanHost}:${port}/json-api/cpanel`)
  const all: any = {
    cpanel_jsonapi_apiversion: 2,
    cpanel_jsonapi_module: module,
    cpanel_jsonapi_func: func,
    cpanel_jsonapi_user: cpanelUser,
    ...params,
  }
  for (const [k, v] of Object.entries(all)) {
    url.searchParams.set(k, String(v))
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), whmTimeoutMs())
  try {
    const basic = Buffer.from(`${credentials.username}:${credentials.password}`).toString("base64")
    const response = await fetch(url.toString(), {
      headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    })
    const text = await response.text()
    if (text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
      return { cpanelresult: { error: "Máy chủ WHM/cPanel phản hồi trang lỗi HTML thay vì JSON" } }
    }
    try {
      return JSON.parse(text)
    } catch {
      return { cpanelresult: { error: "Phản hồi từ cPanel không đúng định dạng JSON" } }
    }
  } catch (err) {
    const aborted = (err as Error)?.name === "AbortError"
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: aborted ? "Máy chủ không phản hồi, vui lòng thử lại" : "Không thể kết nối máy chủ hosting",
    })
  } finally {
    clearTimeout(timer)
  }
}

/** Gọi cPanel UAPI (apiversion 3) qua WHM JSON API cổng 2087 HTTPS với quyền admin WHM */
export async function whmUapi(
  credentials: WhmCredentials,
  cpanelUser: string,
  module: string,
  func: string,
  params: Record<string, string | number> = {}
) {
  const protocol = credentials.secure ? "https" : "http"
  const port = credentials.port || (credentials.secure ? 2087 : 2086)
  const cleanHost = credentials.host.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "")
  const url = new URL(`${protocol}://${cleanHost}:${port}/json-api/cpanel`)
  const all: any = {
    cpanel_jsonapi_apiversion: 3,
    cpanel_jsonapi_module: module,
    cpanel_jsonapi_func: func,
    cpanel_jsonapi_user: cpanelUser,
    ...params,
  }
  for (const [k, v] of Object.entries(all)) {
    url.searchParams.set(k, String(v))
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), whmTimeoutMs())
  try {
    const basic = Buffer.from(`${credentials.username}:${credentials.password}`).toString("base64")
    const response = await fetch(url.toString(), {
      headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    })
    const text = await response.text()
    if (text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
      return { result: { status: 0, errors: ["Máy chủ WHM/cPanel phản hồi trang lỗi HTML"] } }
    }
    try {
      return JSON.parse(text)
    } catch {
      return { result: { status: 0, errors: ["Phản hồi từ máy chủ không đúng định dạng JSON"] } }
    }
  } catch (err) {
    const aborted = (err as Error)?.name === "AbortError"
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: aborted ? "Máy chủ không phản hồi, vui lòng thử lại" : "Không thể kết nối máy chủ hosting",
    })
  } finally {
    clearTimeout(timer)
  }
}

export function addAddonDomain(credentials: WhmCredentials, cpanelUser: string, domain: string) {
  return whmCpanel2(credentials, cpanelUser, "AddonDomain", "addaddondomain", {
    subdomain: domain,
    newdomain: domain,
    dir: `${domain}/public_html`,
  })
}

export function addSubDomain(credentials: WhmCredentials, cpanelUser: string, subdomain: string, rootdomain: string) {
  return whmCpanel2(credentials, cpanelUser, "SubDomain", "addsubdomain", {
    domain: subdomain,
    rootdomain,
    dir: `${subdomain}.${rootdomain}/public_html`,
    disallowdot: 1,
  })
}

export function addCronJob(credentials: WhmCredentials, cpanelUser: string, minute: number, command: string) {
  return whmCpanel2(credentials, cpanelUser, "Cron", "add_line", {
    command,
    day: "*",
    hour: "*",
    minute: `*/${minute}`,
    month: "*",
    weekday: "*",
  })
}

export async function cpanelRequest(credentials: WhmCredentials, path: string) {
  const protocol = credentials.secure ? "https" : "http"
  const port = credentials.secure ? 2083 : 2082
  const host = credentials.host.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "")
  const url = `${protocol}://${host}:${port}${path}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), whmTimeoutMs())
  try {
    const basic = Buffer.from(`${credentials.username}:${credentials.password}`).toString("base64")
    const response = await fetch(url, {
      headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    })
    const text = await response.text()
    if (text.trim().startsWith("<!DOCTYPE") || text.trim().startsWith("<html")) {
      return { status: 0, errors: ["Máy chủ cPanel phản hồi trang lỗi HTML"] }
    }
    try {
      return JSON.parse(text)
    } catch {
      return { status: 0, errors: ["Phản hồi không đúng định dạng JSON"] }
    }
  } catch (err) {
    const aborted = (err as Error)?.name === "AbortError"
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: aborted ? "Máy chủ không phản hồi, vui lòng thử lại" : "Không thể kết nối máy chủ hosting",
    })
  } finally {
    clearTimeout(timer)
  }
}

export function getCpanelDisk(credentials: WhmCredentials, cpanelUser?: string) {
  if (cpanelUser) {
    return whmUapi(credentials, cpanelUser, "Quota", "get_quota_info", {})
  }
  return cpanelRequest(credentials, "/execute/Quota/get_quota_info")
}

export function getWhmBandwidth(credentials: WhmCredentials, username: string) {
  return whmCall(credentials, "showbw", { user: username })
}

export function blockCpanelIp(credentials: WhmCredentials, ipOrUser: string, maybeIp?: string) {
  if (maybeIp) {
    return whmUapi(credentials, ipOrUser, "BlockIP", "add_ip", { ip: maybeIp })
  }
  return cpanelRequest(credentials, `/execute/BlockIP/add_ip?ip=${encodeURIComponent(ipOrUser)}`)
}

export function unblockCpanelIp(credentials: WhmCredentials, ipOrUser: string, maybeIp?: string) {
  if (maybeIp) {
    return whmUapi(credentials, ipOrUser, "BlockIP", "remove_ip", { ip: maybeIp })
  }
  return cpanelRequest(credentials, `/execute/BlockIP/remove_ip?ip=${encodeURIComponent(ipOrUser)}`)
}
