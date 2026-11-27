/**
 * ProvisioningRecovery — port bảng `provisioning_recovery` của vnhost.vn.
 *
 * Ghi lại các trường hợp "nhà cung cấp đã tạo/thay đổi thành công nhưng
 * bản ghi nội bộ chưa đồng bộ" để admin xử lý tay. Không tự retry tiền.
 *
 * UNIQUE (kind, provider, remoteId) — giống bản gốc.
 */
import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const PROVISIONING_RECOVERY_KINDS = ["vps", "hosting", "vps_action", "hosting_action"] as const
export type ProvisioningRecoveryKind = (typeof PROVISIONING_RECOVERY_KINDS)[number]

export const PROVISIONING_RECOVERY_STATUSES = [
  "provider_created_db_pending",
  "provider_applied_db_pending",
  "processing",
  "completed",
  "completed_db_pending",
  "completed_verified",
  "failed",
  "resolved",
  "manual_resolved",
  "retry_failed",
] as const
export type ProvisioningRecoveryStatus = (typeof PROVISIONING_RECOVERY_STATUSES)[number]

export interface IProvisioningRecovery extends Document {
  kind: ProvisioningRecoveryKind
  userId: Schema.Types.ObjectId | string | null
  provider: string
  remoteId: string
  status: ProvisioningRecoveryStatus
  payload: Record<string, unknown> | null
  lastError: string | null
  attempts: number
  createdAt: Date
  updatedAt: Date
}

const provisioningRecoverySchema = new Schema<IProvisioningRecovery>(
  {
    kind: { type: String, enum: PROVISIONING_RECOVERY_KINDS, required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    provider: { type: String, required: true, trim: true },
    remoteId: { type: String, required: true, trim: true },
    status: { type: String, enum: PROVISIONING_RECOVERY_STATUSES, required: true, index: true },
    payload: { type: Schema.Types.Mixed, default: null },
    lastError: { type: String, default: null },
    attempts: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false, collection: "provisioning_recovery" }
)

provisioningRecoverySchema.index({ kind: 1, provider: 1, remoteId: 1 }, { unique: true })

export const ProvisioningRecovery = registerModel<IProvisioningRecovery>(
  "ProvisioningRecovery",
  provisioningRecoverySchema
)
