/**
 * Hosting durations — port `src/lib/hosting-durations.ts` của vnhost.vn.
 *
 * Giá thời hạn = round(price * (1 - discount_percent / 100) * 100) / 100
 * Nếu gói chưa cấu hình thời hạn tương ứng → throw đúng message gốc,
 * KHÔNG tự bịa giá.
 */
import { TRPCError } from "@trpc/server"
import {
  DEFAULT_HOSTING_CYCLES,
  HostingDuration,
  hostingDurationTotalPrice,
} from "@/models/hosting-duration.model"

export interface HostingCycleOption {
  months: number
  price: number
  discountPercent: number
  description: string | null
  priceIsMonthly: boolean
}

/** Danh sách chu kỳ đang bán của 1 gói, đọc từ dữ liệu thật. */
export async function listHostingCycles(packageId: string): Promise<HostingCycleOption[]> {
  const rows = (await HostingDuration.find({ packageId: String(packageId), status: 1 })
    .sort({ months: 1 })
    .lean()) as any[]

  return rows.map((row) => ({
    months: Number(row.months),
    price: hostingDurationTotalPrice({
      price: Number(row.price),
      discountPercent: Number(row.discountPercent ?? 0),
    }),
    discountPercent: Number(row.discountPercent ?? 0),
    description: row.description ?? null,
    priceIsMonthly: Boolean(row.priceIsMonthly),
  }))
}

/**
 * Giá gốc (trước giảm giá theo hạng thành viên) của 1 thời hạn.
 *
 * - Có bản ghi hosting_durations  → dùng đúng giá gốc đã cấu hình (giống vnhost.vn).
 * - Chưa có bản ghi, months = 1   → dùng `price` tháng của gói đã migrate
 *   (importer đặt billingCycle = "monthly" nên price là giá 1 tháng).
 * - Chưa có bản ghi, months > 1   → KHÔNG bịa: throw đúng message gốc.
 */
export async function resolveHostingDurationPrice(
  packageId: string,
  months: number,
  monthlyPrice: number
): Promise<HostingCycleOption> {
  const normalized = Math.trunc(Number(months))
  if (!Number.isFinite(normalized) || normalized < 1 || normalized > 120) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Thời hạn Hosting không hợp lệ" })
  }

  const row = (await HostingDuration.findOne({
    packageId: String(packageId),
    months: normalized,
    status: 1,
  }).lean()) as any

  if (row) {
    return {
      months: normalized,
      price: hostingDurationTotalPrice({
        price: Number(row.price),
        discountPercent: Number(row.discountPercent ?? 0),
      }),
      discountPercent: Number(row.discountPercent ?? 0),
      description: row.description ?? null,
      priceIsMonthly: Boolean(row.priceIsMonthly),
    }
  }

  if (normalized === 1 && Number(monthlyPrice) > 0) {
    return {
      months: 1,
      price: Number(monthlyPrice),
      discountPercent: 0,
      description: null,
      priceIsMonthly: true,
    }
  }

  throw new TRPCError({
    code: "BAD_REQUEST",
    message: "Thời hạn này chưa được cấu hình cho gói Hosting đã chọn",
  })
}

/** Chu kỳ niêm yết cho UI: dữ liệu thật, fallback chu kỳ mặc định chỉ khi gói có giá tháng. */
export async function listHostingCyclesForUi(
  packageId: string,
  monthlyPrice: number
): Promise<HostingCycleOption[]> {
  const configured = await listHostingCycles(packageId)
  if (configured.length > 0) return configured

  if (Number(monthlyPrice) > 0) {
    return [
      {
        months: DEFAULT_HOSTING_CYCLES[0],
        price: Number(monthlyPrice),
        discountPercent: 0,
        description: null,
        priceIsMonthly: true,
      },
    ]
  }

  return []
}
