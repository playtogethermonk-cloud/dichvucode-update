/** Additional Marketplace features. All records reference existing VNHost accounts,
 * orders and stores; credentials and delivered goods are never stored as plaintext.
 */
import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
export interface IMarketWarranty extends Document {
  orderId: Types.ObjectId
  buyerId: Types.ObjectId
  storeId: Types.ObjectId
  sellerId: Types.ObjectId
  reason: string
  sellerNote: string
  status: "OPEN" | "REPLACED" | "ACCEPTED" | "ESCALATED" | "REJECTED"
  createdAt: Date
  updatedAt: Date
}
const warrantySchema = new Schema<IMarketWarranty>({
  orderId: { type: Schema.Types.ObjectId, required: true, unique: true, ref: "MarketplaceOrder" },
  buyerId: { type: Schema.Types.ObjectId, required: true, index: true },
  storeId: { type: Schema.Types.ObjectId, required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, required: true },
  reason: { type: String, required: true, maxlength: 2000 },
  sellerNote: { type: String, default: "", maxlength: 2000 },
  status: { type: String, enum: ["OPEN", "REPLACED", "ACCEPTED", "ESCALATED", "REJECTED"], default: "OPEN", index: true },
}, { timestamps: true, versionKey: false })
warrantySchema.index({ storeId: 1, createdAt: -1 })
export const MarketWarranty = registerModel<IMarketWarranty>("MarketplaceWarranty", warrantySchema)
export interface IMarketDeliveryRevision extends Document {
  orderId: Types.ObjectId
  warrantyId: Types.ObjectId
  deliveredBy: Types.ObjectId
  encryptedContent: string
  createdAt: Date
}
const revisionSchema = new Schema<IMarketDeliveryRevision>({
  orderId: { type: Schema.Types.ObjectId, required: true, index: true },
  warrantyId: { type: Schema.Types.ObjectId, required: true, unique: true },
  deliveredBy: { type: Schema.Types.ObjectId, required: true },
  encryptedContent: { type: String, required: true, select: false },
}, { timestamps: true, versionKey: false })
export const MarketDeliveryRevision = registerModel<IMarketDeliveryRevision>("MarketplaceDeliveryRevision", revisionSchema)
export interface IMarketOrderMessage extends Document {
  orderId: Types.ObjectId
  senderId: Types.ObjectId
  body: string
  attachmentId?: Types.ObjectId
  attachmentName?: string
  attachmentMime?: string
  createdAt: Date
}
const messageSchema = new Schema<IMarketOrderMessage>({
  orderId: { type: Schema.Types.ObjectId, required: true, index: true },
  senderId: { type: Schema.Types.ObjectId, required: true },
  body: { type: String, required: true, maxlength: 1500 },
  attachmentId: { type: Schema.Types.ObjectId, ref: "MarketplaceOrderAttachment" },
  attachmentName: { type: String, maxlength: 100 },
  attachmentMime: { type: String, maxlength: 30 },
}, { timestamps: true, versionKey: false })
messageSchema.index({ orderId: 1, createdAt: -1 })
export const MarketOrderMessage = registerModel<IMarketOrderMessage>("MarketplaceOrderMessage", messageSchema)
export interface IMarketOrderAttachment extends Document {
  orderId: Types.ObjectId
  senderId: Types.ObjectId
  mimeType: string
  fileName: string
  byteLength: number
  contentHash: string
  encryptedBase64: string
  createdAt: Date
}
const attachmentSchema = new Schema<IMarketOrderAttachment>({
  orderId: { type: Schema.Types.ObjectId, ref: "MarketplaceOrder", required: true, index: true },
  senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  mimeType: { type: String, enum: ["image/png", "image/jpeg", "image/webp"], required: true },
  fileName: { type: String, required: true, maxlength: 100 },
  byteLength: { type: Number, required: true, min: 1, max: 512 * 1024 },
  contentHash: { type: String, required: true, match: /^[0-9a-f]{64}$/ },
  encryptedBase64: { type: String, required: true, select: false },
}, { timestamps: true, versionKey: false })
attachmentSchema.index({ orderId: 1, createdAt: -1 })
attachmentSchema.index({ orderId: 1, contentHash: 1 }, { unique: true })
export const MarketOrderAttachment = registerModel<IMarketOrderAttachment>("MarketplaceOrderAttachment", attachmentSchema)
export interface IMarketFavorite extends Document {
  userId: Types.ObjectId
  productId: Types.ObjectId
}
const favSchema = new Schema<IMarketFavorite>({
  userId: { type: Schema.Types.ObjectId, required: true }, productId: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true, versionKey: false })
favSchema.index({ userId: 1, productId: 1 }, { unique: true })
export const MarketFavorite = registerModel<IMarketFavorite>("MarketplaceFavorite", favSchema)
export interface IMarketFollow extends Document {
  userId: Types.ObjectId
  storeId: Types.ObjectId
}
const followSchema = new Schema<IMarketFollow>({
  userId: { type: Schema.Types.ObjectId, required: true }, storeId: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true, versionKey: false })
followSchema.index({ userId: 1, storeId: 1 }, { unique: true })
export const MarketFollow = registerModel<IMarketFollow>("MarketplaceFollow", followSchema)
export interface IMarketSavedSearch extends Document {
  userId: Types.ObjectId
  phrase: string
  category: string
  scope: "OFFICIAL" | "SELLER"
  createdAt: Date
}
const searchSchema = new Schema<IMarketSavedSearch>({
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  phrase: { type: String, required: true, maxlength: 100 }, category: { type: String, default: "", maxlength: 80 },
  scope: { type: String, enum: ["OFFICIAL", "SELLER"], default: "SELLER" },
}, { timestamps: true, versionKey: false })
searchSchema.index({ userId: 1, phrase: 1, category: 1, scope: 1 }, { unique: true })
export const MarketSavedSearch = registerModel<IMarketSavedSearch>("MarketplaceSavedSearch", searchSchema)
export interface IMarketRestockWatch extends Document {
  userId: Types.ObjectId
  productId: Types.ObjectId
  notifiedAt?: Date
}
const restockSchema = new Schema<IMarketRestockWatch>({
  userId: { type: Schema.Types.ObjectId, required: true }, productId: { type: Schema.Types.ObjectId, required: true },
  notifiedAt: Date,
}, { timestamps: true, versionKey: false })
restockSchema.index({ userId: 1, productId: 1 }, { unique: true })
restockSchema.index({ productId: 1, notifiedAt: 1 })
export const MarketRestockWatch = registerModel<IMarketRestockWatch>("MarketplaceRestockWatch", restockSchema)
export interface IMarketProductQuestion extends Document {
  productId: Types.ObjectId
  storeId: Types.ObjectId
  buyerId: Types.ObjectId
  question: string
  answer: string
  answeredAt?: Date
  hidden: boolean
  createdAt: Date
}
const qnaSchema = new Schema<IMarketProductQuestion>({
  productId: { type: Schema.Types.ObjectId, required: true, index: true },
  storeId: { type: Schema.Types.ObjectId, required: true }, buyerId: { type: Schema.Types.ObjectId, required: true },
  question: { type: String, required: true, maxlength: 800 }, answer: { type: String, default: "", maxlength: 1200 },
  answeredAt: Date, hidden: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false })
qnaSchema.index({ productId: 1, hidden: 1, createdAt: -1 })
export const MarketProductQuestion = registerModel<IMarketProductQuestion>("MarketplaceProductQuestion", qnaSchema)
export interface IMarketStaff extends Document {
  storeId: Types.ObjectId
  userId: Types.ObjectId
  grantedBy: Types.ObjectId
  role: "PRODUCTS" | "ORDERS" | "SUPPORT"
  active: boolean
  createdAt: Date
}
const staffSchema = new Schema<IMarketStaff>({
  storeId: { type: Schema.Types.ObjectId, required: true, index: true },
  userId: { type: Schema.Types.ObjectId, required: true }, grantedBy: { type: Schema.Types.ObjectId, required: true },
  role: { type: String, enum: ["PRODUCTS", "ORDERS", "SUPPORT"], required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false })
staffSchema.index({ storeId: 1, userId: 1 }, { unique: true })
export const MarketStaff = registerModel<IMarketStaff>("MarketplaceStaff", staffSchema)
export interface IMarketBuyerRequest extends Document {
  buyerId: Types.ObjectId
  title: string
  category: string
  description: string
  budget: number
  status: "OPEN" | "ACCEPTED" | "CLOSED"
  acceptedQuoteId?: Types.ObjectId
  createdAt: Date
}
const requestSchema = new Schema<IMarketBuyerRequest>({
  buyerId: { type: Schema.Types.ObjectId, required: true, index: true },
  title: { type: String, required: true, maxlength: 120 },
  category: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 2000 },
  budget: { type: Number, required: true, min: 1000, max: 100000000 },
  status: { type: String, enum: ["OPEN", "ACCEPTED", "CLOSED"], default: "OPEN", index: true },
  acceptedQuoteId: Schema.Types.ObjectId,
}, { timestamps: true, versionKey: false })
requestSchema.index({ status: 1, createdAt: -1 })
export const MarketBuyerRequest = registerModel<IMarketBuyerRequest>("MarketplaceBuyerRequest", requestSchema)
export interface IMarketQuote extends Document {
  requestId: Types.ObjectId
  storeId: Types.ObjectId
  sellerId: Types.ObjectId
  productId: Types.ObjectId
  quantity: number
  amount: number
  description: string
  status: "OFFERED" | "ACCEPTED" | "PURCHASED"
  cartGroupId?: Types.ObjectId
  createdAt: Date
}
const quoteSchema = new Schema<IMarketQuote>({
  requestId: { type: Schema.Types.ObjectId, required: true, index: true },
  storeId: { type: Schema.Types.ObjectId, required: true }, sellerId: { type: Schema.Types.ObjectId, required: true },
  productId: { type: Schema.Types.ObjectId, required: true },
  status: { type: String, enum: ["OFFERED", "ACCEPTED", "PURCHASED"], default: "OFFERED" },
  cartGroupId: Schema.Types.ObjectId,
  quantity: { type: Number, default: 1, min: 1, max: 500 },
  amount: { type: Number, required: true, min: 1000 },
  description: { type: String, required: true, maxlength: 1200 },
}, { timestamps: true, versionKey: false })
quoteSchema.index({ requestId: 1, storeId: 1 }, { unique: true })
export const MarketQuote = registerModel<IMarketQuote>("MarketplaceQuote", quoteSchema)
export interface IMarketFeatureSettings extends Document {
  key: string
  warranty: boolean
  orderChat: boolean
  chatAttachments: boolean
  favorites: boolean
  sellerVouchers: boolean
  follows: boolean
  savedSearches: boolean
  productQuestions: boolean
  buyerRequests: boolean
  flashSales: boolean
  marketplaceAffiliate: boolean
  sellerBundles: boolean
  postSettlementRecovery: boolean
  sellerPromotions: boolean
  wholesale: boolean
  negotiations: boolean
  stockReservations: boolean
  recurringPurchases: boolean
  milestoneContracts: boolean
  stockBatches: boolean
  sellerAutomation: boolean
  qualityPolicies: boolean
}
const featureSchema = new Schema<IMarketFeatureSettings>({
  key: { type: String, default: "global", unique: true },
  warranty: { type: Boolean, default: true }, orderChat: { type: Boolean, default: true },
  chatAttachments: { type: Boolean, default: false },
  favorites: { type: Boolean, default: true }, follows: { type: Boolean, default: true },
  savedSearches: { type: Boolean, default: true }, productQuestions: { type: Boolean, default: true },
  buyerRequests: { type: Boolean, default: false }, sellerVouchers: { type: Boolean, default: false },
  flashSales: { type: Boolean, default: false }, marketplaceAffiliate: { type: Boolean, default: false },
  sellerBundles: { type: Boolean, default: false },
  postSettlementRecovery: { type: Boolean, default: false }, sellerPromotions: { type: Boolean, default: false },
  wholesale: { type: Boolean, default: false }, negotiations: { type: Boolean, default: false },
  stockReservations: { type: Boolean, default: false }, recurringPurchases: { type: Boolean, default: false },
  milestoneContracts: { type: Boolean, default: false }, stockBatches: { type: Boolean, default: false },
  sellerAutomation: { type: Boolean, default: false }, qualityPolicies: { type: Boolean, default: false },
}, { timestamps: true, versionKey: false })
export const MarketFeatureSettings = registerModel<IMarketFeatureSettings>("MarketplaceFeatureSettings", featureSchema)
export interface IMarketFeatureAudit extends Document {
  adminId: Types.ObjectId
  previous: Record<string, boolean>
  next: Record<string, boolean>
  createdAt: Date
}
const featureAudit = new Schema<IMarketFeatureAudit>({
  adminId: { type: Schema.Types.ObjectId, required: true },
  previous: { type: Schema.Types.Mixed, required: true },
  next: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true, versionKey: false })
featureAudit.index({ createdAt: -1 })
export const MarketFeatureAudit = registerModel<IMarketFeatureAudit>("MarketplaceFeatureAudit", featureAudit)
