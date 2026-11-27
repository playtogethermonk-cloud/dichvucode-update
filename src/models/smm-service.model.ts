import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmService extends Document {
  providerId: mongoose.Types.ObjectId
  categoryId: mongoose.Types.ObjectId
  externalId: string
  name: string
  ratePerThousand: string
  min: number
  max: number
  type: string
  canRefill: boolean
  canCancel: boolean
  canDripfeed: boolean
  visible: boolean
  available: boolean
  lastSyncedAt?: Date
}
const schema = new Schema<ISmmService>({
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true, index: true },
  categoryId: { type: Schema.Types.ObjectId, ref: "SmmCategory", required: true, index: true },
  externalId: { type: String, required: true, maxlength: 80 },
  name: { type: String, required: true, maxlength: 250 },
  ratePerThousand: { type: String, required: true, maxlength: 32 },
  min: { type: Number, required: true, min: 1 },
  max: { type: Number, required: true, min: 1 },
  type: { type: String, required: true, maxlength: 48 },
  canRefill: { type: Boolean, default: false },
  canCancel: { type: Boolean, default: false },
  canDripfeed: { type: Boolean, default: false },
  visible: { type: Boolean, default: false },
  available: { type: Boolean, default: true },
  lastSyncedAt: { type: Date, default: null },
}, { timestamps: true, collection: "smm_services" })
schema.index({ providerId: 1, externalId: 1 }, { unique: true })
schema.index({ visible: 1, available: 1, categoryId: 1 })
export const SmmService = registerModel<ISmmService>("SmmService", schema)
