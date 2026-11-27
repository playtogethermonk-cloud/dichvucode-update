import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Human-reviewed integrity cases, not automated Seller bans or financial penalties.
 * The embedded event log is append-only through the scoped router mutations.
 */
export interface IMarketRiskCase extends Document {
  storeId: Types.ObjectId
  openedBy: Types.ObjectId
  priority: "REVIEW" | "HIGH"
  reason: string
  status: "OPEN" | "RESPONDED" | "APPEALED" | "RESOLVED" | "DISMISSED"
  sellerResponse?: string
  appealText?: string
  resolvedBy?: Types.ObjectId
  resolutionNote?: string
  resolvedAt?: Date
  events: Array<{ actorId: Types.ObjectId; actorRole: "ADMIN" | "SELLER"; action: string; message: string; at: Date }>
  createdAt: Date
  updatedAt: Date
}
const eventSchema = new Schema({
  actorId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  actorRole: { type: String, required: true, enum: ["ADMIN", "SELLER"] },
  action: { type: String, required: true, enum: ["OPEN", "RESPOND", "APPEAL", "RESOLVE", "DISMISS"] },
  message: { type: String, required: true, maxlength: 2000 },
  at: { type: Date, required: true, default: Date.now },
}, { _id: false })
const schema = new Schema<IMarketRiskCase>({
  storeId: { type: Schema.Types.ObjectId, required: true, ref: "MarketplaceStore", index: true },
  openedBy: { type: Schema.Types.ObjectId, required: true, ref: "User" },
  priority: { type: String, enum: ["REVIEW", "HIGH"], required: true, default: "REVIEW" },
  reason: { type: String, required: true, maxlength: 2000 },
  status: { type: String, enum: ["OPEN", "RESPONDED", "APPEALED", "RESOLVED", "DISMISSED"], default: "OPEN", index: true },
  sellerResponse: { type: String, maxlength: 2000 },
  appealText: { type: String, maxlength: 2000 },
  resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  resolutionNote: { type: String, maxlength: 2000 },
  resolvedAt: Date,
  events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false })
schema.index({ storeId: 1, createdAt: -1 })
schema.index({ status: 1, createdAt: -1 })
export const MarketRiskCase = registerModel<IMarketRiskCase>("MarketplaceRiskCase", schema)
