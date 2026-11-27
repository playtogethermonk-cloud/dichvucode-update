import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmTenantApiKey extends Document {
  tenantId: mongoose.Types.ObjectId; ownerId: mongoose.Types.ObjectId
  keyHash: string; prefix: string; status: "active" | "revoked"
  expiresAt: Date; ipWhitelist: string[]; lastUsedAt?: Date | null; checkoutMutationSeq: number
}
const schema = new Schema<ISmmTenantApiKey>({
  tenantId: { type: Schema.Types.ObjectId, ref: "SmmTenant", required: true, unique: true },
  ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  keyHash: { type: String, required: true, select: false, maxlength: 64 },
  prefix: { type: String, required: true, maxlength: 24 },
  status: { type: String, enum: ["active", "revoked"], required: true },
  expiresAt: { type: Date, required: true },
  ipWhitelist: { type: [String], default: [] },
  lastUsedAt: { type: Date, default: null },
  checkoutMutationSeq: { type: Number, default: 0, min: 0 },
}, { timestamps: true, collection: "smm_tenant_api_keys" })
export const SmmTenantApiKey = registerModel<ISmmTenantApiKey>("SmmTenantApiKey", schema)
