/** Pure SMM boundaries: deliberately free of DB, network and runtime secrets. */
export type SmmMode = "disabled" | "mock" | "live"
export function smmMode(raw: unknown): SmmMode {
  return raw === "mock" || raw === "live" ? raw : "disabled"
}
export function canBrowseSmm(mode: SmmMode) { return mode !== "disabled" }
/** Guard separately for any future purchase path; P1 ships without payments. */
export function canDispatchSmm(mode: SmmMode, checkoutEnabled: boolean) {
  return mode === "live" && checkoutEnabled
}

/** Strict non-negative non-exponent decimal, at most 12 fractional digits. */
export function decimalUnits(raw: string | number): bigint {
  const s = String(raw).trim()
  if (!/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$/.test(s)) throw new Error("Số thập phân không hợp lệ")
  const [whole, fractional = ""] = s.split(".")
  return BigInt(whole) * 1_000_000_000_000n + BigInt(fractional.padEnd(12, "0"))
}
export function calculateSmmQuote(input: {
  sourceRatePerThousand: string
  fxVndPerCurrency: string
  quantity: number
  markupBps: number
  minVnd?: number
}): number {
  const { quantity, markupBps } = input
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 1_000_000_000) throw new Error("Số lượng không hợp lệ")
  if (!Number.isSafeInteger(markupBps) || markupBps < 0 || markupBps > 1_000_000) throw new Error("Tỷ suất giá không hợp lệ")
  const rate = decimalUnits(input.sourceRatePerThousand)
  const fx = decimalUnits(input.fxVndPerCurrency)
  if (!rate || !fx) throw new Error("Giá và tỷ giá phải lớn hơn 0")
  // rate and FX both have 12 decimals; divide by 1e24, then per 1000 units.
  const numerator = rate * fx * BigInt(quantity) * BigInt(10_000 + markupBps)
  const denominator = 1_000_000_000_000_000_000_000_000n * 1_000n * 10_000n
  const price = (numerator + denominator - 1n) / denominator
  const minimum = BigInt(input.minVnd ?? 0)
  if (!Number.isSafeInteger(input.minVnd ?? 0) || minimum < 0) throw new Error("Giá tối thiểu không hợp lệ")
  const result = price > minimum ? price : minimum
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Giá vượt phạm vi an toàn")
  return Number(result)
}

/** Reject arbitrary hosts: require HTTPS and explicit administrator allowlist. */
export function normalizedProviderEndpoint(raw: string, allowlist: string[]): URL {
  let u: URL
  try { u = new URL(raw) } catch { throw new Error("URL nhà cung cấp không hợp lệ") }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || u.port && u.port !== "443") {
    throw new Error("Nhà cung cấp phải dùng HTTPS/443, không có tài khoản hoặc query trên URL")
  }
  const hostname = u.hostname.toLowerCase().replace(/\.$/, "")
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(hostname) || hostname === "localhost") throw new Error("Hostname NCC không hợp lệ")
  if (!allowlist.some(host => host.toLowerCase().trim() === hostname)) throw new Error("Hostname NCC chưa nằm trong SMM_PROVIDER_HOST_ALLOWLIST")
  if (u.pathname === "/" || !u.pathname) u.pathname = "/api/v2"
  return u
}

export type SmmServiceType = "Default" | "Package" | "Custom Comments" | "Custom Mentions" | "Subscriptions" | "Other"
export function normalServiceType(raw: unknown): SmmServiceType {
  const t = String(raw || "").trim().toLowerCase()
  if (t === "default") return "Default"
  if (t === "package") return "Package"
  if (t === "custom comments") return "Custom Comments"
  if (t === "custom mentions") return "Custom Mentions"
  if (t === "subscriptions") return "Subscriptions"
  return "Other"
}
export function safeProviderService(raw: unknown) {
  if (!raw || typeof raw !== "object") throw new Error("Dữ liệu dịch vụ NCC không hợp lệ")
  const o = raw as Record<string, unknown>
  const externalId = String(o.service ?? "").trim()
  const name = String(o.name ?? "").trim()
  const min = Number(o.min)
  const max = Number(o.max)
  const rate = String(o.rate ?? "")
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(externalId) || !name || name.length > 250 ||
    !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min || max > 1_000_000_000) {
    throw new Error("Thông tin dịch vụ NCC không hợp lệ")
  }
  decimalUnits(rate)
  if (decimalUnits(rate) === 0n) throw new Error("Giá NCC phải lớn hơn 0")
  const category = String(o.category ?? "Khác").trim().slice(0, 120) || "Khác"
  const bool = (v: unknown) => v === true || v === 1 || v === "1" || v === "true"
  return { externalId, name, category, rate, min, max, type: normalServiceType(o.type),
    refill: bool(o.refill), cancel: bool(o.cancel), dripfeed: bool(o.dripfeed) }
}
