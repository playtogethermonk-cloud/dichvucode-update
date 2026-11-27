/**
 * HostingDuration — port bảng `hosting_package_durations` của vnhost.vn
 * (id, package_id, months, price, discount_percent, description, price_is_monthly, status).
 *
 * Không seed dữ liệu: chỉ đọc/ghi những gì admin cấu hình thật.
 */
import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export interface IHostingDuration extends Document {
  packageId: string // legacy id của gói hosting (hosting_packages.id)
  months: number
  price: number
  discountPercent: number
  description: string | null
  priceIsMonthly: boolean
  status: number // 1 = active
  createdAt: Date
  updatedAt: Date
}

const hostingDurationSchema = new Schema<IHostingDuration>(
  {
    packageId: { type: String, required: true, trim: true, index: true },
    months: { type: Number, required: true, min: 1, max: 120 },
    price: { type: Number, required: true, min: 0 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    description: { type: String, default: null },
    priceIsMonthly: { type: Boolean, default: false },
    status: { type: Number, default: 1, index: true },
  },
  { timestamps: true, versionKey: false, collection: "hosting_durations" }
)

hostingDurationSchema.index({ packageId: 1, months: 1 }, { unique: true })

export const HostingDuration = registerModel<IHostingDuration>("HostingDuration", hostingDurationSchema)

/** Chu kỳ mặc định của vnhost.vn khi gói chưa cấu hình bảng thời hạn. */
export const DEFAULT_HOSTING_CYCLES = [1, 3, 6, 9, 12] as const

/** Giá thời hạn theo đúng công thức gốc: round(price * (1 - discount_percent/100) * 100) / 100. */
export function hostingDurationTotalPrice(duration: {
  price: number
  discountPercent?: number | null
}): number {
  const discount = Math.min(100, Math.max(0, Number(duration.discountPercent ?? 0)))
  return Math.round(duration.price * (1 - discount / 100) * 100) / 100
}
