/**
 * Read-only plan builder for A01/A02/A03. Never creates an order, job, wallet
 * reservation, or upstream API request. All dates returned in UTC.
 */
export const SMM_PLAN_LIMITS = Object.freeze({ links: 20, runs: 20, orders: 200, horizonDays: 90, maxIntervalMinutes: 43_200 })

export interface SmmPlanInput {
  links: string[]
  quantityPerLink: number
  runs: number
  intervalMinutes: number
  startAt: string
  minQuantity: number
  maxQuantity: number
}

export interface SmmPlannedLine {
  sequence: number
  link: string
  run: number
  quantity: number
  dueAt: string
}

/** Only link strings; never fetch target URLs from this function. */
export function normalizeSmmTargetLink(raw: string): string {
  const value = raw.trim()
  if (!value || value.length > 2048 || /[\r\n\t\0]/.test(value)) throw new Error("Link SMM không hợp lệ")
  let url: URL
  try { url = new URL(value) } catch { throw new Error("Link SMM không hợp lệ") }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "")
  const numericIpHost = hostname.split(".").every(part => /^\d+$/.test(part))
  if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443" ||
    !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(hostname) || numericIpHost) {
    throw new Error("Link SMM phải là HTTPS hợp lệ, không chứa tài khoản hoặc địa chỉ nội bộ")
  }
  // Remove fragments as they are never sent to a server and only create duplicates.
  url.hash = ""
  return url.toString()
}

/**
 * Split each link's total quantity, not each run's quantity. No rounding loss.
 * Explicit `now` makes the time window deterministic and testable.
 */
export function makeSmmBatchPlan(input: SmmPlanInput, now: Date = new Date()): SmmPlannedLine[] {
  const { links, runs, quantityPerLink, intervalMinutes, startAt, minQuantity, maxQuantity } = input
  if (!Array.isArray(links) || links.length < 1 || links.length > SMM_PLAN_LIMITS.links) throw new Error("Số link phải từ 1 đến 20")
  const targets = links.map(normalizeSmmTargetLink)
  if (new Set(targets).size !== targets.length) throw new Error("Không thể thêm link trùng trong cùng một kế hoạch")
  if (!Number.isSafeInteger(runs) || runs < 1 || runs > SMM_PLAN_LIMITS.runs) throw new Error("Số đợt không hợp lệ")
  if (links.length * runs > SMM_PLAN_LIMITS.orders) throw new Error("Một kế hoạch không được vượt quá 200 đơn con")
  if (!Number.isSafeInteger(quantityPerLink) || quantityPerLink < 1 || quantityPerLink > 1_000_000_000) throw new Error("Tổng số lượng mỗi link không hợp lệ")
  if (!Number.isSafeInteger(minQuantity) || !Number.isSafeInteger(maxQuantity) || minQuantity < 1 || maxQuantity < minQuantity) throw new Error("Giới hạn dịch vụ không hợp lệ")
  if (!Number.isSafeInteger(intervalMinutes) || intervalMinutes < 0 || intervalMinutes > SMM_PLAN_LIMITS.maxIntervalMinutes || (runs > 1 && intervalMinutes < 5)) {
    throw new Error("Khoảng cách giữa các đợt phải ít nhất 5 phút")
  }
  if (typeof startAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(startAt)) throw new Error("Thời gian phải là ISO UTC")
  const startMs = Date.parse(startAt)
  const nowMs = now.getTime()
  if (!Number.isFinite(startMs) || new Date(startMs).toISOString() !== startAt || !Number.isFinite(nowMs) || startMs < nowMs - 60_000 || startMs > nowMs + SMM_PLAN_LIMITS.horizonDays * 86_400_000) {
    throw new Error("Lịch phải nằm trong 90 ngày tới")
  }
  const lastMs = startMs + (runs - 1) * intervalMinutes * 60_000
  if (lastMs > nowMs + SMM_PLAN_LIMITS.horizonDays * 86_400_000) throw new Error("Đợt cuối vượt thời hạn 90 ngày")
  const base = Math.floor(quantityPerLink / runs)
  const excess = quantityPerLink % runs
  if (base < minQuantity || base + (excess > 0 ? 1 : 0) > maxQuantity) {
    throw new Error("Số lượng mỗi đợt không phù hợp min/max của dịch vụ")
  }
  const result: SmmPlannedLine[] = []
  for (const link of targets) {
    for (let index = 0; index < runs; index++) {
      result.push({ sequence: result.length + 1, link, run: index + 1,
        quantity: base + (index < excess ? 1 : 0), dueAt: new Date(startMs + index * intervalMinutes * 60_000).toISOString() })
    }
  }
  return result
}

export function sumPlannedVnd(lines: readonly SmmPlannedLine[], priceForQuantity: (quantity: number) => number) {
  let total = 0n
  const priced = lines.map(line => {
    const priceVnd = priceForQuantity(line.quantity)
    if (!Number.isSafeInteger(priceVnd) || priceVnd < 1) throw new Error("Báo giá đơn con không hợp lệ")
    total += BigInt(priceVnd)
    return { ...line, priceVnd }
  })
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Tổng tiền vượt phạm vi an toàn")
  return { lines: priced, totalVnd: Number(total) }
}
