/** Read-only SMMv2 compatibility contract; no purchase, cancellation or refill side effects. */
export function smmReadOnlyApiEnabled(mode: unknown, flag: unknown): boolean {
  return (mode === "mock" || mode === "live") && flag === "true"
}
export function parseSmmAction(raw: string | null): "services" | "balance" | "status" {
  if (raw === "services" || raw === "balance" || raw === "status") return raw
  throw new Error("Action không được hỗ trợ hoặc chưa được mở")
}
export function parseSmmOrderIds(single: string | null, multi: string | null): string[] {
  if ((single === null) === (multi === null)) throw new Error("Cần đúng một tham số order hoặc orders")
  if (single !== null && single.includes(",")) throw new Error("Mã đơn phải là ObjectId hợp lệ, duy nhất, tối đa 50 đơn")
  const ids = (single || multi || "").split(",").map(x => x.trim())
  if (!ids.length || ids.length > 50 || ids.some(id => !/^[a-f\d]{24}$/i.test(id)) || new Set(ids.map(id => id.toLowerCase())).size !== ids.length) {
    throw new Error("Mã đơn phải là ObjectId hợp lệ, duy nhất, tối đa 50 đơn")
  }
  return ids
}
export function externalSmmOrderStatus(status: string): string {
  switch (status) {
    case "COMPLETED": return "Completed"
    case "CANCELED": return "Canceled"
    case "REJECTED": return "Canceled"
    case "PARTIAL": return "Partial"
    case "PROCESSING": return "In progress"
    case "DRAFT": case "RESERVED": case "SUBMITTING": case "UNKNOWN_UPSTREAM": return "Pending"
    default: return "Pending"
  }
}
export function safeSmmV2Balance(money: unknown, reserved: unknown): string {
  const total = Number(money ?? 0)
  const held = Number(reserved ?? 0)
  if (!Number.isFinite(total) || !Number.isFinite(held) || total < 0 || held < 0) throw new Error("Số dư không hợp lệ")
  return String(Math.max(0, Math.floor((total - held) * 100) / 100))
}


/** P42: strict, side-effect-free request contract BEFORE API key lookup/rate debit. */
export type SmmV2ReadOnlyRequest =
  | { action: "services" | "balance"; key: string }
  | { action: "status"; key: string; orderIds: string[]; multiple: boolean }

export function isSmmV2FormContentType(raw: string | null): boolean {
  return typeof raw === "string" &&
    /^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?\s*$/i.test(raw.trim())
}

export function parseSmmV2ReadOnlyForm(form: URLSearchParams): SmmV2ReadOnlyRequest {
  if (form.getAll("key").length !== 1 || form.getAll("action").length !== 1) {
    throw new Error("Yêu cầu API không hợp lệ")
  }
  const key = form.get("key") ?? ""
  if (!/^smm_[a-f0-9]{64}$/.test(key)) throw new Error("API key không hợp lệ")
  const action = parseSmmAction(form.get("action"))
  const names = [...form.keys()]
  if (action === "services" || action === "balance") {
    // Every parameter must be understood. No silent ignored extras or duplicates.
    if (names.length !== 2 || names.some(name => name !== "key" && name !== "action")) {
      throw new Error("Yêu cầu API không hợp lệ")
    }
    return { action, key }
  }
  if (names.length !== 3 || names.some(name =>
    name !== "key" && name !== "action" && name !== "order" && name !== "orders") ||
    form.getAll("order").length > 1 || form.getAll("orders").length > 1) {
    throw new Error("Yêu cầu API không hợp lệ")
  }
  const orderIds = parseSmmOrderIds(form.get("order"), form.get("orders"))
  return { action, key, orderIds, multiple: form.has("orders") }
}

/** Prevent revealing internal stack traces, database errors, API keys or request data. */
export function classifySmmV2ReadOnlyError(error: unknown): { status: number; message: string } {
  const message = error instanceof Error ? error.message : ""
  if (message === "API key không hợp lệ" || message === "IP không được phép" ||
      message === "Tài khoản không hợp lệ") return { status: 401, message }
  if (message === "Vượt giới hạn API") return { status: 429, message }
  if (message === "Action không được hỗ trợ hoặc chưa được mở" ||
      message === "API SMM chưa được kích hoạt") return { status: 403, message }
  if (["Yêu cầu API không hợp lệ", "Chỉ nhận biểu mẫu POST",
      "Nội dung trống", "Dữ liệu yêu cầu quá lớn", "Dữ liệu yêu cầu không phải UTF-8 hợp lệ",
      "Chỉ nhận biểu mẫu POST hợp lệ",
      "Cần đúng một tham số order hoặc orders",
      "Mã đơn phải là ObjectId hợp lệ, duy nhất, tối đa 50 đơn"].includes(message)) {
    return { status: 400, message }
  }
  return { status: 503, message: "Không thể xử lý yêu cầu" }
}
