import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Chỉ sử dụng bởi công cụ migration thủ công trong môi trường staging. */
export interface IMarketEscrowMigrationAudit extends Document {
  orderId: Types.ObjectId
  runId: string
  oldDeadlineAt?: Date
  newDeadlineAt?: Date
  oldHours?: number
  newHours: number
  migratedAt: Date
}
const audit = new Schema<IMarketEscrowMigrationAudit>({
  orderId: { type: Schema.Types.ObjectId, required: true, unique: true },
  runId: { type: String, required: true, maxlength: 80 },
  oldDeadlineAt: Date, newDeadlineAt: Date,
  oldHours: Number, newHours: { type: Number, required: true },
  migratedAt: { type: Date, required: true, default: Date.now },
}, { versionKey: false })
export const MarketEscrowMigrationAudit = registerModel<IMarketEscrowMigrationAudit>("MarketplaceEscrowMigrationAudit", audit)

/** Nhật ký migration cho phép đối chiếu cả cấu hình global và số đơn đã cập nhật. */
export interface IMarketEscrowMigrationRun extends Document {
  runId: string
  operator: string
  database: string
  previousGlobalHours?: number
  previousPolicyVersion?: number
  migratedOrders: number
  flaggedForManualReview: number
  createdAt: Date
}
const migrationRunSchema = new Schema<IMarketEscrowMigrationRun>({
  runId: { type: String, required: true, unique: true, maxlength: 80 },
  operator: { type: String, required: true, maxlength: 100 },
  database: { type: String, required: true, maxlength: 120 },
  previousGlobalHours: Number,
  previousPolicyVersion: Number,
  migratedOrders: { type: Number, required: true, min: 0 },
  flaggedForManualReview: { type: Number, required: true, min: 0 },
  createdAt: { type: Date, default: Date.now, required: true },
}, { versionKey: false })
export const MarketEscrowMigrationRun = registerModel<IMarketEscrowMigrationRun>("MarketplaceEscrowMigrationRun", migrationRunSchema)
