import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { SMM_SUPPORT_STATES, type SmmSupportState } from "@/lib/smm/support-access"
export interface ISmmSupportGrant extends Document {
  adminId: Types.ObjectId
  userId: Types.ObjectId
  reason: string
  status: SmmSupportState
  requestExpiresAt: Date
  approvedUntil?: Date | null
  auditEvents: { actorId: Types.ObjectId; action: string; at: Date }[]
  purgeAfter: Date
  createdAt: Date
}
const schema = new Schema<ISmmSupportGrant>({
  adminId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  reason: { type: String, required: true, maxlength: 300 },
  status: { type: String, enum: SMM_SUPPORT_STATES, required: true, default: "PENDING" },
  requestExpiresAt: { type: Date, required: true },
  approvedUntil: { type: Date, default: null },
  auditEvents: [{ _id: false, actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    action: { type: String, required: true, enum: ["REQUESTED", "APPROVED", "DENIED", "REVOKED"] }, at: { type: Date, required: true } }],
  purgeAfter: { type: Date, required: true },
}, { timestamps: true, collection: "smm_support_grants" })
schema.index({ userId: 1, status: 1, createdAt: -1 })
schema.index({ adminId: 1, createdAt: -1 })
// One pending request per administrator/customer pair, enforced across concurrent requests.
schema.index({ adminId: 1, userId: 1 }, { unique: true, partialFilterExpression: { status: "PENDING" } })
schema.index({ purgeAfter: 1 }, { expireAfterSeconds: 0 })
export const SmmSupportGrant = registerModel<ISmmSupportGrant>("SmmSupportGrant", schema)
