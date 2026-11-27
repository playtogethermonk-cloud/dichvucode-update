import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"

export interface IMarketVoucher extends Document {
  storeId: Types.ObjectId
  code: string
  percent: number
  minSubtotal: number
  maxUses: number
  usedCount: number
  startsAt: Date
  endsAt: Date
  active: boolean
  createdAt: Date
}
const voucherSchema = new Schema<IMarketVoucher>({
  storeId: { type: Schema.Types.ObjectId, required: true, index: true },
  code: { type: String, required: true, uppercase: true, trim: true, maxlength: 24 },
  percent: { type: Number, required: true, min: 1, max: 80 },
  minSubtotal: { type: Number, default: 1000, min: 1000 },
  maxUses: { type: Number, required: true, min: 1, max: 100000 },
  usedCount: { type: Number, default: 0, min: 0 },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false })
voucherSchema.index({ storeId: 1, code: 1 }, { unique: true })
export const MarketVoucher = registerModel<IMarketVoucher>("MarketplaceVoucher", voucherSchema)

export interface IMarketVoucherRedemption extends Document {
  voucherId: Types.ObjectId
  buyerId: Types.ObjectId
  cartGroupId: Types.ObjectId
  discount: number
}
const redeemedSchema = new Schema<IMarketVoucherRedemption>({
  voucherId: { type: Schema.Types.ObjectId, required: true },
  buyerId: { type: Schema.Types.ObjectId, required: true },
  cartGroupId: { type: Schema.Types.ObjectId, required: true },
  discount: { type: Number, required: true, min: 1 },
}, { timestamps: true, versionKey: false })
redeemedSchema.index({ voucherId: 1, buyerId: 1 }, { unique: true })
redeemedSchema.index({ cartGroupId: 1 })
export const MarketVoucherRedemption = registerModel<IMarketVoucherRedemption>("MarketplaceVoucherRedemption", redeemedSchema)
