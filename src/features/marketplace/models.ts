import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
export const APPLICATION_STATES = ["PENDING", "NEEDS_INFO", "APPROVED", "REJECTED", "WITHDRAWN"] as const
export type ApplicationState = (typeof APPLICATION_STATES)[number]
export const DELIVERY_MODES = ["INSTANT_STOCK", "MANUAL", "SUPPLIER_API"] as const
export type DeliveryMode = (typeof DELIVERY_MODES)[number]
export interface ISellerApplication extends Document {
  userId: mongoose.Types.ObjectId
  fullName: string
  phone: string
  contactEmail: string
  shopName: string
  shopSlug: string
  announcement?: string
  supportTimezone?: string
  policies?: Array<{
    id: string
    type: string
    title: string
    content: string
  }>
  faqs?: Array<{
    id: string
    question: string
    answer: string
  }>
  supportSchedule?: Array<{
    dayOfWeek: number
    open: string
    close: string
  }>
  category: string
  description: string
  sourceDeclaration: string
  termsAcceptedAt: Date
  status: ApplicationState
  adminNote: string
  reviewedBy?: mongoose.Types.ObjectId
  reviewedAt?: Date
  submittedAt: Date
  createdAt: Date
  updatedAt: Date
}
const applicationSchema = new Schema<ISellerApplication>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  fullName: { type: String, required: true, maxlength: 100 },
  phone: { type: String, required: true, maxlength: 20 },
  contactEmail: { type: String, required: true, maxlength: 254 },
  shopName: { type: String, required: true, maxlength: 100 },
  shopSlug: { type: String, required: true, maxlength: 60 },
  announcement: { type: String, default: "", maxlength: 1200 },
  supportTimezone: { type: String, default: "Asia/Ho_Chi_Minh", maxlength: 80 },
  policies: [{ _id: false, id: String, type: String, title: String, content: String }],
  faqs: [{ _id: false, id: String, question: String, answer: String }],
  supportSchedule: [{ _id: false, dayOfWeek: Number, open: String, close: String }],
  category: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 2000 },
  sourceDeclaration: { type: String, required: true, maxlength: 2000 },
  termsAcceptedAt: { type: Date, required: true },
  status: { type: String, enum: APPLICATION_STATES, default: "PENDING", index: true },
  adminNote: { type: String, default: "" },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
  submittedAt: { type: Date, default: Date.now },
}, { timestamps: true, versionKey: false })
applicationSchema.index({ status: 1, submittedAt: 1 })
export const SellerApplication = registerModel<ISellerApplication>("MarketplaceSellerApplication", applicationSchema)
export interface IMarketStore extends Document {
  ownerId?: mongoose.Types.ObjectId
  ownerType: "SELLER" | "SYSTEM"
  slug: string
  name: string
  description: string
  category: string
  acceptingOrders?: boolean
  logoUrl?: string
  bannerUrl?: string
  announcement?: string
  supportTimezone?: string
  supportSchedule?: Array<{
    dayOfWeek: number
    open: string
    close: string
  }>
  policies?: Array<{
    id: string
    type: string
    title: string
    content: string
  }>
  faqs?: Array<{
    id: string
    question: string
    answer: string
  }>
  featuredProductIds?: mongoose.Types.ObjectId[]
  collections?: Array<{
    id: string
    title: string
    productIds: mongoose.Types.ObjectId[]
  }>
  policyVersion?: number
  status: "ACTIVE" | "SUSPENDED" | "CLOSED"
  createdAt: Date
  updatedAt: Date
}
const storeSchema = new Schema<IMarketStore>({
  ownerId: { type: Schema.Types.ObjectId, ref: "User", unique: true, sparse: true },
  ownerType: { type: String, enum: ["SELLER", "SYSTEM"], default: "SELLER", required: true },
  slug: { type: String, required: true, lowercase: true, unique: true },
  name: { type: String, required: true, maxlength: 100 },
  description: { type: String, default: "", maxlength: 2000 },
  category: { type: String, default: "Tài nguyên MMO" },
  acceptingOrders: { type: Boolean, default: true },
  logoUrl: { type: String, default: "", maxlength: 1024 },
  bannerUrl: { type: String, default: "", maxlength: 1024 },
  announcement: { type: String, default: "", maxlength: 1200 },
  supportTimezone: { type: String, default: "Asia/Ho_Chi_Minh", maxlength: 80 },
  supportSchedule: [{ _id: false, dayOfWeek: { type: Number, min: 0, max: 6 }, open: String, close: String }],
  policies: [{ _id: false, id: String, type: String, title: String, content: String }],
  faqs: [{ _id: false, id: String, question: String, answer: String }],
  featuredProductIds: [{ type: Schema.Types.ObjectId, ref: "MarketplaceProduct" }],
collections: [{ _id: false, id: { type: String, maxlength: 50 }, title: { type: String, maxlength: 80 },
    productIds: [{ type: Schema.Types.ObjectId, ref: "MarketplaceProduct" }] }],
  policyVersion: { type: Number, default: 1, min: 1 },
  status: { type: String, enum: ["ACTIVE", "SUSPENDED", "CLOSED"], default: "ACTIVE", index: true },
}, { timestamps: true, versionKey: false })
storeSchema.index({ status: 1, createdAt: -1 })
export const MarketStore = registerModel<IMarketStore>("MarketplaceStore", storeSchema)
export interface IMarketProduct extends Document {
  storeId: mongoose.Types.ObjectId
  ownerId?: mongoose.Types.ObjectId
  ownerType: "SELLER" | "SYSTEM"
  slug: string
  name: string
  category: string
  description: string
  price: number
  deliveryMode: DeliveryMode
  manualHours: number
  warrantyHours?: number
  /** Service term, in days, for pro-rata eligibility; immutable in purchased order. */
  serviceDurationDays?: number
  imageUrl?: string
  variationGroup?: string
  variationLabel?: string
  salePrice?: number
  saleStartsAt?: Date
  saleEndsAt?: Date
  status: "ACTIVE" | "PAUSED" | "RESTRICTED" | "DELETED"
  deletedAt?: Date
  createdAt: Date
  updatedAt: Date
}
const marketProductSchema = new Schema<IMarketProduct>({
  storeId: { type: Schema.Types.ObjectId, ref: "MarketplaceStore", required: true, index: true },
  ownerId: { type: Schema.Types.ObjectId, required: true, index: true },
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true, maxlength: 160 },
  category: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 5000 },
  price: { type: Number, required: true, min: 1000 },
  deliveryMode: { type: String, enum: DELIVERY_MODES, required: true },
  manualHours: { type: Number, default: 24, min: 1, max: 168 },
  warrantyHours: { type: Number, default: 24, min: 0, max: 2160 },
  serviceDurationDays: { type: Number, min: 1, max: 3660 },
  imageUrl: { type: String, default: "", maxlength: 1024 },
  variationGroup: { type: String, default: "", maxlength: 80 },
  variationLabel: { type: String, default: "", maxlength: 100 },
  salePrice: { type: Number, min: 1000 },
  saleStartsAt: Date,
  saleEndsAt: Date,
  deletedAt: Date,
  status: { type: String, enum: ["ACTIVE", "PAUSED", "RESTRICTED", "DELETED"], default: "ACTIVE", index: true },
}, { timestamps: true, versionKey: false })
marketProductSchema.index({ status: 1, createdAt: -1 })
marketProductSchema.index({ storeId: 1, status: 1 })
marketProductSchema.index({ storeId: 1, variationGroup: 1 })
marketProductSchema.index({ name: "text", description: "text" })
export const MarketProduct = registerModel<IMarketProduct>("MarketplaceProduct", marketProductSchema)
export interface IMarketStock extends Document {
  productId: mongoose.Types.ObjectId
  storeId: mongoose.Types.ObjectId
  encryptedContent: string
  contentHash: string
  status: "AVAILABLE" | "RESERVED" | "DELIVERED" | "DISABLED"
  orderId?: mongoose.Types.ObjectId
  batchId?: mongoose.Types.ObjectId
  reservationId?: mongoose.Types.ObjectId
  batchQuarantined?: boolean
  disabledReason?: string
  deliveredAt?: Date
}
const stockSchema = new Schema<IMarketStock>({
  productId: { type: Schema.Types.ObjectId, ref: "MarketplaceProduct", required: true },
  storeId: { type: Schema.Types.ObjectId, ref: "MarketplaceStore", required: true },
  encryptedContent: { type: String, required: true, select: false },
  contentHash: { type: String, required: true, select: false },
  status: { type: String, enum: ["AVAILABLE", "RESERVED", "DELIVERED", "DISABLED"], default: "AVAILABLE" },
  orderId: { type: Schema.Types.ObjectId, ref: "MarketplaceOrder" },
  batchId: { type: Schema.Types.ObjectId, ref: "MarketplaceStockBatch", index: true },
  reservationId: { type: Schema.Types.ObjectId, ref: "MarketplaceStockReservation", index: true },
  batchQuarantined: { type: Boolean, default: false },
  disabledReason: { type: String, default: "", maxlength: 80 },
  deliveredAt: Date,
}, { timestamps: true, versionKey: false })
stockSchema.index({ productId: 1, status: 1, _id: 1 })
stockSchema.index({ storeId: 1, contentHash: 1 }, { unique: true })
stockSchema.index({ orderId: 1 })
export const MarketStock = registerModel<IMarketStock>("MarketplaceStock", stockSchema)
export interface IMarketOrder extends Document {
  buyerId: mongoose.Types.ObjectId
  sellerId: mongoose.Types.ObjectId
  referrerId?: mongoose.Types.ObjectId
  storeId: mongoose.Types.ObjectId
  productId: mongoose.Types.ObjectId
  productName: string
  productDescription?: string
  warrantyHours?: number
  serviceDurationDays?: number
  productTerms?: string
  storePolicyVersion?: number
  storePolicySnapshot?: Array<{
    type: string
    title: string
    content: string
  }>
  quantity: number
  unitPrice: number
  costSnapshot?: number
  total: number
  refundedAmount?: number
  postSettlementClaimOpenedAt?: Date
  deliveredQuantity?: number
  settlementAmount?: number
  releasedAmount?: number
  deliveryMode: DeliveryMode
status: "PENDING_PAYMENT" | "AWAITING_SELLER" | "PROCESSING" | "DELIVERED" | "COMPLETED" | "RECONCILING" | "CANCELLING" | "CANCELLED" | "DISPUTED" | "REFUNDED"
  paymentStatus: "PENDING" | "RESERVED" | "CHARGED" | "RELEASED" | "REFUNDED"
  referenceId: string
  idempotencyKey: string
  encryptedDelivery?: string
  deliveredAt?: Date
  /** Snapshot at purchase; Admin configuration affects only new orders. */
  escrowHours?: number
  /** Calculated ONCE at completed delivery; immutable through subsequent policy changes. */
  reviewDeadlineAt?: Date
  receiptAcknowledgedAt?: Date
  escrowReminderSentAt?: Date
  disputeResolvedAt?: Date
  disputeResolvedBy?: mongoose.Types.ObjectId
  disputeResolutionNote?: string
  deadlineAt?: Date
  disputedAt?: Date
  disputeReason?: string
  cancelReason?: string
  cancelRequestedAt?: Date
  createdAt: Date
  updatedAt: Date
}
const orderSchema = new Schema<IMarketOrder>({
  buyerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  sellerId: { type: Schema.Types.ObjectId, required: true },
  referrerId: { type: Schema.Types.ObjectId, ref: "User" },
  storeId: { type: Schema.Types.ObjectId, ref: "MarketplaceStore", required: true },
  productId: { type: Schema.Types.ObjectId, ref: "MarketplaceProduct", required: true },
  productName: { type: String, required: true },
  productDescription: { type: String, default: "", maxlength: 5000 },
  warrantyHours: { type: Number, default: 48, min: 0, max: 2160 },
  serviceDurationDays: { type: Number, min: 1, max: 3660 },
  productTerms: { type: String, default: "", maxlength: 2000 },
  storePolicyVersion: { type: Number, default: 1, min: 1 },
  storePolicySnapshot: [{ _id: false, type: String, title: String, content: String }],
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 0 },
  costSnapshot: { type: Number, min: 0 },
  total: { type: Number, required: true, min: 0 },
  refundedAmount: { type: Number, default: 0, min: 0 },
  postSettlementClaimOpenedAt: Date,
  deliveredQuantity: { type: Number, default: 0, min: 0 },
  settlementAmount: { type: Number, min: 0 },
  releasedAmount: { type: Number, default: 0, min: 0 },
  deliveryMode: { type: String, enum: DELIVERY_MODES, required: true },
status: { type: String, enum: ["PENDING_PAYMENT", "AWAITING_SELLER", "PROCESSING", "DELIVERED", "COMPLETED", "RECONCILING",
    "CANCELLING", "CANCELLED", "DISPUTED", "REFUNDED"], default: "PENDING_PAYMENT" },
  paymentStatus: { type: String, enum: ["PENDING", "RESERVED", "CHARGED", "RELEASED", "REFUNDED"], default: "PENDING" },
  referenceId: { type: String, required: true, unique: true },
  idempotencyKey: { type: String, required: true },
  encryptedDelivery: { type: String, select: false },
  deliveredAt: Date,
  escrowHours: { type: Number, min: 1, max: 720 },
  reviewDeadlineAt: Date,
  receiptAcknowledgedAt: Date,
  escrowReminderSentAt: Date,
  disputeResolvedAt: Date,
  disputeResolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  disputeResolutionNote: { type: String, maxlength: 1000 },
  deadlineAt: Date,
  disputedAt: Date,
  disputeReason: { type: String, maxlength: 2000 },
  cancelReason: { type: String, maxlength: 1200 },
  cancelRequestedAt: Date,
}, { timestamps: true, versionKey: false })
orderSchema.index({ buyerId: 1, idempotencyKey: 1 }, { unique: true })
orderSchema.index({ sellerId: 1, createdAt: -1 })
orderSchema.index({ buyerId: 1, createdAt: -1 })
orderSchema.index({ status: 1, deadlineAt: 1 })
orderSchema.index({ status: 1, paymentStatus: 1, reviewDeadlineAt: 1 })
orderSchema.index({ createdAt: -1, storeId: 1, status: 1 })
export const MarketOrder = registerModel<IMarketOrder>("MarketplaceOrder", orderSchema)
