import { getVpsPlanById } from "@/lib/vps-catalog"

export interface VpsRenewalOption {
  cycle: string
  label: string
  months: number
  days: number
  amount: number
  baseAmount: number
  discount: number
  discountPercent: number
  providerCycles: string[]
}

export interface VpsRenewalResult {
  amount: number
  baseAmount: number
  discount: number
  discountPercent: number
  cycle: string
  label: string
  months: number
  days: number
  providerCycle: string
  providerCycles: string[]
}

export const CYCLE_MONTHS: Record<string, number> = {
  monthly: 1,
  twomonthly: 2,
  quarterly: 3,
  semiannually: 6,
  annually: 12,
  yearly: 12,
  biennially: 24,
  triennially: 36,
}

export const CYCLE_DAYS: Record<string, number> = {
  monthly: 30,
  twomonthly: 60,
  quarterly: 90,
  semiannually: 180,
  annually: 365,
  yearly: 365,
  biennially: 730,
  triennially: 1095,
}

export const CYCLE_LABELS: Record<string, string> = {
  monthly: "1 Tháng",
  twomonthly: "2 Tháng",
  quarterly: "3 Tháng",
  semiannually: "6 Tháng",
  annually: "1 Năm (12 Tháng)",
  yearly: "1 Năm (12 Tháng)",
  biennially: "2 Năm (24 Tháng)",
  triennially: "3 Năm (36 Tháng)",
}

export function normalizeBillingCycle(raw: string | null | undefined): string {
  const value = String(raw ?? "").trim().toLowerCase()
  if (!value) return "monthly"
  if (CYCLE_MONTHS[value]) return value === "yearly" ? "annually" : value

  const match = value.match(/(\d+)\s*(tháng|thang|month)/i)
  if (match) {
    const months = Number(match[1])
    const key = Object.keys(CYCLE_MONTHS).find((k) => CYCLE_MONTHS[k] === months)
    return key ?? (months === 12 ? "annually" : `${months} months`)
  }

  const yearMatch = value.match(/(\d+)\s*(năm|nam|year)/i)
  if (yearMatch) {
    const years = Number(yearMatch[1])
    if (years === 1) return "annually"
    if (years === 2) return "biennially"
    if (years === 3) return "triennially"
  }

  return value
}

export function cycleMonths(raw: string | null | undefined): number {
  const normalized = normalizeBillingCycle(raw)
  if (CYCLE_MONTHS[normalized]) return CYCLE_MONTHS[normalized]
  const match = normalized.match(/^(\d+)\s*months?$/i)
  return match ? Number(match[1]) : 1
}

export function cycleDays(raw: string | null | undefined): number {
  const normalized = normalizeBillingCycle(raw)
  if (CYCLE_DAYS[normalized]) return CYCLE_DAYS[normalized]
  const months = cycleMonths(raw)
  return months * 30
}

export function cycleLabel(raw: string | null | undefined): string {
  const normalized = normalizeBillingCycle(raw)
  if (CYCLE_LABELS[normalized]) return CYCLE_LABELS[normalized]
  const months = cycleMonths(raw)
  return `${months} Tháng`
}

export function providerBillingCycleCandidates(cycle: string): string[] {
  const normalized = normalizeBillingCycle(cycle)
  const months = cycleMonths(normalized)

  const candidates: string[] = []
  const push = (v: string) => {
    if (v && !candidates.includes(v)) candidates.push(v)
  }

  push(normalized)
  push(`${months} months`)
  push(`${months} month`)
  push(`${months} tháng`)
  push(`${months} thang`)

  if (normalized === "monthly") {
    push("1 Tháng")
    push("1 thang")
    push("monthly")
  } else if (normalized === "quarterly") {
    push("3 Tháng")
    push("quarterly")
  } else if (normalized === "semiannually") {
    push("6 Tháng")
    push("semiannually")
  } else if (normalized === "annually") {
    push("12 Tháng")
    push("1 Năm")
    push("1 nam")
    push("annually")
    push("yearly")
  } else if (normalized === "biennially") {
    push("24 Tháng")
    push("2 Năm")
    push("biennially")
  } else if (normalized === "triennially") {
    push("36 Tháng")
    push("3 Năm")
    push("triennially")
  }

  return candidates
}

/**
 * Tính giá gốc 1 tháng của VPS (không áp dụng bất kỳ mã giảm giá hay chiết khấu nào).
 */
export function getVpsMonthlyUnitPrice(order: any): number {
  const info = (order?.info as Record<string, any>) || {}
  const currentCycle = normalizeBillingCycle(order?.billingCycle || info["billing-cycle"] || "monthly")
  const currentMonths = Math.max(1, cycleMonths(currentCycle))

  // Ưu tiên giá recurring từ đơn hàng
  const recordedPrice = Number(order?.price || 0)
  if (recordedPrice > 0) {
    return Math.max(1000, Math.round(recordedPrice / currentMonths))
  }

  // Nếu price không có, thử tính từ catalog theo cấu hình/text-config
  const planSlug = info["text-config"] || info.product_name || order?.vpsId
  const plan = getVpsPlanById(String(planSlug || ""))
  if (plan && plan.pricing?.monthly?.amount) {
    return plan.pricing.monthly.amount
  }

  const totalPrice = Number(order?.totalPrice || 0)
  if (totalPrice > 0) {
    return Math.max(1000, Math.round(totalPrice / currentMonths))
  }

  return 60000 // Fallback mặc định hợp lý nếu không tìm thấy giá
}

/**
 * Trả về danh sách chu kỳ gia hạn khả dụng kèm số tiền gốc (giữ nguyên 100% giá gốc, 0% giảm giá).
 */
export function listVpsRenewalOptions(order: any): VpsRenewalOption[] {
  const monthlyUnit = getVpsMonthlyUnitPrice(order)
  const candidateKeys = ["monthly", "quarterly", "semiannually", "annually", "biennially", "triennially"]

  return candidateKeys.map((cycle) => {
    const months = cycleMonths(cycle)
    const days = cycleDays(cycle)
    const baseAmount = Math.max(0, monthlyUnit * months)

    return {
      cycle,
      label: cycleLabel(cycle),
      months,
      days,
      amount: baseAmount,       // Đúng số tiền gốc
      baseAmount,              // Tiền gốc
      discount: 0,             // Không được phép giảm giá
      discountPercent: 0,      // 0%
      providerCycles: providerBillingCycleCandidates(cycle),
    }
  })
}

/**
 * Tính toán kết quả gia hạn cho chu kỳ được chọn:
 * Giữ đúng số tiền gốc cần gia hạn, không áp dụng giảm giá.
 */
export function resolveVpsRenewalPricing(order: any, requestedCycle?: string | null): VpsRenewalResult {
  const info = (order?.info as Record<string, any>) || {}
  const defaultCycle = normalizeBillingCycle(order?.billingCycle || info["billing-cycle"] || "monthly")
  const selectedCycle = normalizeBillingCycle(requestedCycle || defaultCycle)
  const months = Math.max(1, cycleMonths(selectedCycle))
  const days = cycleDays(selectedCycle)
  const monthlyUnit = getVpsMonthlyUnitPrice(order)

  const baseAmount = Math.max(0, monthlyUnit * months)
  const providerCycles = providerBillingCycleCandidates(selectedCycle)

  return {
    amount: baseAmount,        // Trừ đúng số tiền gốc vào tài khoản
    baseAmount,
    discount: 0,              // Tuyệt đối không giảm giá
    discountPercent: 0,
    cycle: selectedCycle,
    label: cycleLabel(selectedCycle),
    months,
    days,
    providerCycle: providerCycles[0] || selectedCycle,
    providerCycles,
  }
}
