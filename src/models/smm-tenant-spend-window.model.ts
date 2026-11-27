import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmTenantSpendWindow extends Document {
  tenantId: mongoose.Types.ObjectId; dayStart: Date; spentVnd: number; orderCount: number
}
const schema = new Schema<ISmmTenantSpendWindow>({
  tenantId: { type: Schema.Types.ObjectId, ref: "SmmTenant", required: true },
  dayStart: { type: Date, required: true },
  spentVnd: { type: Number, default: 0, min: 0 },
  orderCount: { type: Number, default: 0, min: 0 },
}, { timestamps: true, collection: "smm_tenant_spend_windows" })
schema.index({ tenantId: 1, dayStart: 1 }, { unique: true })
export const SmmTenantSpendWindow = registerModel<ISmmTenantSpendWindow>("SmmTenantSpendWindow", schema)
