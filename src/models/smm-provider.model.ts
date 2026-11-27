import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmProvider extends Document {
  name: string
  endpoint: string
  encryptedApiKey: string
  enabled: boolean
  currency: string
  fxVndPerCurrency: string
  markupBps: number
  vipDiscountBps: number
  ctvDiscountBps: number
  agencyDiscountBps: number
  syncLeaseUntil?: Date | null
  syncLeaseToken?: string | null
  lastSyncedAt?: Date | null
  lastSyncError?: string | null
}
const schema = new Schema<ISmmProvider>({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  endpoint: { type: String, required: true, trim: true, maxlength: 500 },
  encryptedApiKey: { type: String, required: true, select: false },
  enabled: { type: Boolean, default: false, index: true },
  currency: { type: String, enum: ["VND", "USD"], default: "USD" },
  fxVndPerCurrency: { type: String, default: "0" },
  markupBps: { type: Number, min: 0, max: 1000000, default: 2000 },
  vipDiscountBps: { type: Number, min: 0, max: 1000000, default: 0 },
  ctvDiscountBps: { type: Number, min: 0, max: 1000000, default: 0 },
  agencyDiscountBps: { type: Number, min: 0, max: 1000000, default: 0 },
  syncLeaseUntil: { type: Date, default: null },
  syncLeaseToken: { type: String, default: null, maxlength: 50 },
  lastSyncedAt: { type: Date, default: null },
  lastSyncError: { type: String, default: null, maxlength: 500 },
}, { timestamps: true, collection: "smm_providers" })
schema.index({ endpoint: 1 }, { unique: true })
export const SmmProvider = registerModel<ISmmProvider>("SmmProvider", schema)
