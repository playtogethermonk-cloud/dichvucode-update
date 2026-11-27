import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface IMarketStoreThread extends Document {
  storeId: Types.ObjectId
  buyerId: Types.ObjectId
  messages: Array<{
    senderId: Types.ObjectId
    body: string
    createdAt: Date
  }>
  lastMessageAt: Date
}
const schema = new Schema<IMarketStoreThread>({
  storeId: { type: Schema.Types.ObjectId, required: true, index: true }, buyerId: { type: Schema.Types.ObjectId, required: true, index: true },
messages: [{ _id: false, senderId: { type: Schema.Types.ObjectId, required: true }, body: { type: String, required: true,
    maxlength: 1500 }, createdAt: { type: Date, default: Date.now } }],
  lastMessageAt: { type: Date, default: Date.now },
}, { timestamps: true, versionKey: false })
schema.index({ storeId: 1, buyerId: 1 }, { unique: true })
schema.index({ storeId: 1, lastMessageAt: -1 })
schema.index({ buyerId: 1, lastMessageAt: -1 })
export const MarketStoreThread = registerModel<IMarketStoreThread>("MarketplaceStoreThread", schema)
