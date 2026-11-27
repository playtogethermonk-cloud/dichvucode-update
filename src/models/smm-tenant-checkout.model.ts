import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmTenantCheckout extends Document {
  tenantId: mongoose.Types.ObjectId; ownerId: mongoose.Types.ObjectId
  requestId: string; clientRef: string; orderId: mongoose.Types.ObjectId
}
const schema = new Schema<ISmmTenantCheckout>({
  tenantId: { type: Schema.Types.ObjectId, ref: "SmmTenant", required: true },
  ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  requestId: { type: String, required: true, maxlength: 100 },
  clientRef: { type: String, required: true, maxlength: 80 },
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true, unique: true },
}, { timestamps: true, collection: "smm_tenant_checkouts" })
schema.index({ tenantId: 1, requestId: 1 }, { unique: true })
schema.index({ tenantId: 1, clientRef: 1, createdAt: -1 })
export const SmmTenantCheckout = registerModel<ISmmTenantCheckout>("SmmTenantCheckout", schema)
