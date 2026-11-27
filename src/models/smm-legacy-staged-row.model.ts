import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** Quarantine-only legacy catalog data. Never join into storefront listings. */
export interface ISmmLegacyStagedRow extends Document {
  sourceSha256: string
  supplierLegacyId: number
  kind: "category" | "service"
  legacyId: number
  categoryLegacyId?: number
  name: string
  type?: string
  ratePerThousand?: string
  min?: number
  max?: number
  status: "REVIEW"
}
const schema = new Schema<ISmmLegacyStagedRow>({
  sourceSha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  supplierLegacyId: { type: Number, required: true, min: 0 },
  kind: { type: String, enum: ["category", "service"], required: true },
  legacyId: { type: Number, required: true, min: 1 },
  categoryLegacyId: { type: Number, min: 1 },
  name: { type: String, required: true, maxlength: 250 },
  type: { type: String, maxlength: 48 },
  ratePerThousand: { type: String, maxlength: 32 },
  min: { type: Number, min: 1 },
  max: { type: Number, min: 1 },
  status: { type: String, enum: ["REVIEW"], default: "REVIEW" },
}, { timestamps: true, collection: "smm_legacy_staged_rows" })
schema.index({ sourceSha256: 1, supplierLegacyId: 1, kind: 1, legacyId: 1 }, { unique: true })
export const SmmLegacyStagedRow = registerModel<ISmmLegacyStagedRow>("SmmLegacyStagedRow", schema)
