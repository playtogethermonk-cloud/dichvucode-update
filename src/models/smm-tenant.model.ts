import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { SMM_TENANT_ACCENTS } from "@/lib/smm/child-panel"
export const SMM_TENANT_STATES = ["PENDING_DOMAIN", "VERIFIED", "PROVISIONING", "TLS_PENDING", "ACTIVE", "SUSPENDED"] as const
export type SmmTenantState = typeof SMM_TENANT_STATES[number]
export interface ISmmTenant extends Document {
  ownerId: Types.ObjectId
  slug: string
  brandName: string
  accent: typeof SMM_TENANT_ACCENTS[number]
  domain: string
  proofToken: string
  state: SmmTenantState
  verifiedAt?: Date | null
  suspendedBy?: Types.ObjectId | null
  cloudflareCustomHostnameId?: string | null
  cloudflareStatus?: string | null
  tlsStatus?: string | null
  provisionToken?: string | null
  checkoutMutationSeq: number
  updatedAt: Date
}
const schema = new Schema<ISmmTenant>({
  ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
  slug: { type: String, required: true, unique: true, maxlength: 40 },
  brandName: { type: String, required: true, maxlength: 80 },
  accent: { type: String, required: true, enum: SMM_TENANT_ACCENTS, default: "neutral" },
  domain: { type: String, required: true, unique: true, maxlength: 253 },
  proofToken: { type: String, required: true, select: false, maxlength: 90 },
  state: { type: String, required: true, enum: SMM_TENANT_STATES, default: "PENDING_DOMAIN" },
  verifiedAt: { type: Date, default: null },
  suspendedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  cloudflareCustomHostnameId: { type: String, default: null, maxlength: 120 },
  cloudflareStatus: { type: String, default: null, maxlength: 64 },
  tlsStatus: { type: String, default: null, maxlength: 64 },
  provisionToken: { type: String, default: null, maxlength: 80, select: false },
  checkoutMutationSeq: { type: Number, default: 0, min: 0 },
}, { timestamps: true, collection: "smm_tenants" })
schema.index({ state: 1, updatedAt: -1 })
export const SmmTenant = registerModel<ISmmTenant>("SmmTenant", schema)
