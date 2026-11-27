import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface ISmmCategory extends Document {
  providerId: mongoose.Types.ObjectId
  externalName: string
  title: string
  active: boolean
}
const schema = new Schema<ISmmCategory>({
  providerId: { type: Schema.Types.ObjectId, ref: "SmmProvider", required: true, index: true },
  externalName: { type: String, required: true, maxlength: 120 },
  title: { type: String, required: true, maxlength: 120 },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: "smm_categories" })
schema.index({ providerId: 1, externalName: 1 }, { unique: true })
export const SmmCategory = registerModel<ISmmCategory>("SmmCategory", schema)
