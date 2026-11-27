import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { SMM_DISPLAY_CURRENCIES, type SmmDisplayCurrency } from "@/lib/smm/currency"
export interface ISmmDisplayRate extends Document {
  currency: SmmDisplayCurrency
  fxVndPerCurrency: string
  enabled: boolean
  updatedBy: mongoose.Types.ObjectId
}
const schema = new Schema<ISmmDisplayRate>({
  currency: { type: String, required: true, enum: SMM_DISPLAY_CURRENCIES },
  fxVndPerCurrency: { type: String, required: true, maxlength: 32 },
  enabled: { type: Boolean, required: true, default: false },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true, collection: "smm_display_rates" })
schema.index({ currency: 1 }, { unique: true })
export const SmmDisplayRate = registerModel<ISmmDisplayRate>("SmmDisplayRate", schema)
