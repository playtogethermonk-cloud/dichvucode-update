import { Schema, Types, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Buyer-facing copy lives in MongoDB, editable in Admin cPanel. */
export const MARKETPLACE_PRESENTATION_DEFAULTS = {
  officialTitle: "Khám phá tài nguyên số",
  officialSubtitle: "Sản phẩm chính thức từ VNHost, thông tin và giá bán được cập nhật theo từng sản phẩm.",
  shopsTitle: "Gian hàng trên VNHost",
  shopsSubtitle: "Tìm kiếm gian hàng đã được duyệt và khám phá sản phẩm phù hợp.",
} as const

export type MarketplacePresentationContent = {
  [K in keyof typeof MARKETPLACE_PRESENTATION_DEFAULTS]: string
}

interface IMarketplacePresentation extends Document {
  officialTitle: string
  officialSubtitle: string
  shopsTitle: string
  shopsSubtitle: string
  key: string
  updatedBy?: Types.ObjectId
}

const schema = new Schema<IMarketplacePresentation>({
  key: { type: String, required: true, unique: true, default: "global" },
  officialTitle: { type: String, required: true, maxlength: 100 },
  officialSubtitle: { type: String, required: true, maxlength: 240 },
  shopsTitle: { type: String, required: true, maxlength: 100 },
  shopsSubtitle: { type: String, required: true, maxlength: 240 },
  updatedBy: Schema.Types.ObjectId,
}, { timestamps: true, versionKey: false })

export const MarketplacePresentation = registerModel<IMarketplacePresentation>("MarketplacePresentation", schema)

export async function getMarketplacePresentation(): Promise<MarketplacePresentationContent> {
  const settings = await MarketplacePresentation.findOne({ key: "global" }).lean()
  return {
    officialTitle: settings?.officialTitle || MARKETPLACE_PRESENTATION_DEFAULTS.officialTitle,
    officialSubtitle: settings?.officialSubtitle || MARKETPLACE_PRESENTATION_DEFAULTS.officialSubtitle,
    shopsTitle: settings?.shopsTitle || MARKETPLACE_PRESENTATION_DEFAULTS.shopsTitle,
    shopsSubtitle: settings?.shopsSubtitle || MARKETPLACE_PRESENTATION_DEFAULTS.shopsSubtitle,
  }
}
