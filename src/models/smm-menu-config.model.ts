import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { SMM_MENU_KEYS, SMM_ACCENTS } from "@/lib/smm/menu"
export interface ISmmMenuConfig extends Document {
  configKey: string
  entries: { key: string; enabled: boolean }[]
  accent: string
  updatedBy: string
}
const schema = new Schema<ISmmMenuConfig>({
  configKey: { type: String, required: true, enum: ["smm-global"] },
  entries: [{ _id: false, key: { type: String, required: true, enum: SMM_MENU_KEYS }, enabled: { type: Boolean, required: true } }],
  accent: { type: String, enum: SMM_ACCENTS, required: true, default: "neutral" },
  updatedBy: { type: String, required: true },
}, { timestamps: true, collection: "smm_menu_config" })
schema.index({ configKey: 1 }, { unique: true })
export const SmmMenuConfig = registerModel<ISmmMenuConfig>("SmmMenuConfig", schema)
