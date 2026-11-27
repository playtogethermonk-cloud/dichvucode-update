/**
 * P45.6 SMM reseller API extensions. Parsing here has NO side effects and
 * happens before key lookup or wallet/rate-limit writes.
 * Old keys without explicit orders.write scope remain permanently read-only.
 */
import { normalizeSmmTargetLink } from "./batch-plan"
import { parseSmmV2ReadOnlyForm, type SmmV2ReadOnlyRequest } from "./api-contract"

export type SmmV2ExtendedRequest = SmmV2ReadOnlyRequest |
  { action: "quote"; key: string; serviceId: string; quantity: number } |
  { action: "add"; key: string; serviceId: string; quantity: number; targetLink: string;
    expectedTotalVnd: number; clientIdempotencyKey: string }

export function smmV2WriteApiEnabled(config: {
  mode?: unknown; flag?: unknown; checkout?: unknown; send?: unknown; nodeEnv?: unknown;
}): boolean {
  return config.mode === "live" && config.nodeEnv === "production" &&
    config.flag === "true" && config.checkout === "true" && config.send === "true"
}

export function smmV2MaxOrderVnd(raw: unknown): number {
  // One-order spending limit even for write-enabled API keys. Deployment owner
  // can raise it after independent financial acceptance.
  if (raw === undefined || raw === "") return 1_000_000
  if (typeof raw !== "string" || !/^[1-9][0-9]{0,12}$/.test(raw)) {
    throw new Error("Cấu hình hạn mức API SMMv2 không hợp lệ")
  }
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value > 1_000_000_000_000) {
    throw new Error("Cấu hình hạn mức API SMMv2 không hợp lệ")
  }
  return value
}

/** Per-reseller, per-UTC-day budget: counts committed reservations including
 * subsequently cancelled/refunded orders. Defaults to five million VND. */
export function smmV2MaxDailyVnd(raw: unknown): number {
  if (raw === undefined || raw === "") return 5_000_000
  if (typeof raw !== "string" || !/^[1-9][0-9]{0,12}$/.test(raw)) {
    throw new Error("Cấu hình hạn mức ngày SMMv2 không hợp lệ")
  }
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value > 1_000_000_000_000) {
    throw new Error("Cấu hình hạn mức ngày SMMv2 không hợp lệ")
  }
  return value
}

export function smmV2UtcDayStart(now: Date): Date {
  const stamp = now.getTime()
  if (!Number.isFinite(stamp)) throw new Error("Ngày đặt đơn API không hợp lệ")
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

export function smmV2KeyCanWrite(scopes: unknown): boolean {
  return Array.isArray(scopes) && scopes.includes("orders.write") &&
    scopes.every(scope => scope === "read" || scope === "orders.write")
}

const badRequest = (): never => { throw new Error("Yêu cầu API không hợp lệ") }
function strictFields(form: URLSearchParams, fields: readonly string[]) {
  const keys = [...form.keys()]
  if (keys.length !== fields.length ||
      keys.some(key => !fields.includes(key)) ||
      fields.some(key => form.getAll(key).length !== 1)) badRequest()
}
function qty(value: string | null): number {
  if (!value || !/^[1-9][0-9]{0,9}$/.test(value)) badRequest()
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed > 1_000_000_000) badRequest()
  return parsed
}
function amount(value: string | null): number {
  if (!value || !/^[1-9][0-9]{0,12}$/.test(value)) badRequest()
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed > 1_000_000_000_000) badRequest()
  return parsed
}
/** Route only; does not interpret unrecognized form fields or repeated parameters. */
export function parseSmmV2Request(form: URLSearchParams): SmmV2ExtendedRequest {
  const action = form.get("action")
  if (action !== "quote" && action !== "add") return parseSmmV2ReadOnlyForm(form)
  strictFields(form, action === "quote"
    ? ["key", "action", "service", "quantity"]
    : ["key", "action", "service", "link", "quantity", "request_id", "expected_total_vnd"])
  const key = form.get("key") ?? ""
  if (!/^smm_[a-f0-9]{64}$/.test(key)) throw new Error("API key không hợp lệ")
  const serviceId = form.get("service") ?? ""
  if (!/^[a-f\d]{24}$/i.test(serviceId)) badRequest()
  const quantity = qty(form.get("quantity"))
  if (action === "quote") return { action, key, serviceId, quantity }
  const clientIdempotencyKey = form.get("request_id") ?? ""
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(clientIdempotencyKey)) badRequest()
  const expectedTotalVnd = amount(form.get("expected_total_vnd"))
  // Block local URLs, username/password, fragments and bad hosts before auth/DB.
  let targetLink: string
  try { targetLink = normalizeSmmTargetLink(form.get("link") ?? "") }
  catch { badRequest() }
  return { action, key, serviceId, targetLink, quantity, clientIdempotencyKey, expectedTotalVnd }
}

/** Public HTTP errors: never surface DB internals, provider secrets or wallet data. */
export function classifySmmV2LiveError(error: unknown): { status: number; message: string } | null {
  const message = error instanceof Error ? error.message : ""
  if (message === "Yêu cầu API không hợp lệ") return { status: 400, message }
  if (message === "Số tiền đặt qua API vượt hạn mức" ||
      message === "Đã vượt hạn mức chi tiêu API trong ngày") return { status: 409, message }
  if (message === "API đặt đơn SMMv2 chưa được kích hoạt" ||
      message === "Khóa API không có quyền đặt đơn") return { status: 403, message }
  if (message === "Giá vừa thay đổi; vui lòng lấy báo giá mới" ||
      message === "Khóa đặt đơn đã được dùng cho yêu cầu khác" ||
      message === "Số dư khả dụng không đủ hoặc tài khoản bị khóa" ||
      message === "Dịch vụ NCC chưa hỗ trợ đặt đơn Default hoặc số lượng không hợp lệ") {
    return { status: 409, message }
  }
  return null
}
