import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmSupportViewAudit extends Document {
  grantId: Types.ObjectId
  adminId: Types.ObjectId
  userId: Types.ObjectId
  viewedAt: Date
  purgeAfter: Date
}
const schema = new Schema<ISmmSupportViewAudit>({
  grantId: { type: Schema.Types.ObjectId, ref: "SmmSupportGrant", required: true },
  adminId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  viewedAt: { type: Date, required: true, default: Date.now },
  purgeAfter: { type: Date, required: true },
}, { timestamps: true, collection: "smm_support_view_audit" })
schema.index({ grantId: 1, viewedAt: -1 })
schema.index({ purgeAfter: 1 }, { expireAfterSeconds: 0 })
export const SmmSupportViewAudit = registerModel<ISmmSupportViewAudit>("SmmSupportViewAudit", schema)
