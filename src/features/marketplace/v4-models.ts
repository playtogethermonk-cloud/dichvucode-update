/** Marketplace 4.0 — all records point to the existing VNHost buyer, store, stock and order data.
 * No secondary wallet or supplier API credentials live in these models.
 */
import { Schema, Types, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

const objectId = Schema.Types.ObjectId
export interface IMarketWholesale extends Document {
  productId: Types.ObjectId; storeId: Types.ObjectId
  tiers: Array<{ minQuantity: number; unitPrice: number }>; active: boolean
}
const wholesaleSchema = new Schema<IMarketWholesale>({
  productId: { type: objectId, required: true, unique: true, ref: "MarketplaceProduct" },
  storeId: { type: objectId, required: true, index: true },
  tiers: [{ minQuantity: { type: Number, required: true, min: 2, max: 500 }, unitPrice: { type: Number, required: true, min: 1000 } }],
  active: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false })
export const MarketWholesale = registerModel<IMarketWholesale>("MarketplaceWholesale", wholesaleSchema)

export interface IMarketNegotiation extends Document {
  buyerId: Types.ObjectId; sellerId: Types.ObjectId; storeId: Types.ObjectId; productId: Types.ObjectId
  quantity: number; unitPrice: number; expiresAt: Date; message: string
  status: "PENDING" | "COUNTERED" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "PURCHASED"
  lastActorId: Types.ObjectId; rounds: number; cartGroupId?: Types.ObjectId
}
const negotiationSchema = new Schema<IMarketNegotiation>({
  buyerId: { type: objectId, required: true, index: true }, sellerId: { type: objectId, required: true },
  storeId: { type: objectId, required: true, index: true }, productId: { type: objectId, required: true },
  quantity: { type: Number, required: true, min: 1, max: 500 },
  unitPrice: { type: Number, required: true, min: 1000 },
  expiresAt: { type: Date, required: true }, message: { type: String, default: "", maxlength: 500 },
  status: { type: String, enum: ["PENDING", "COUNTERED", "ACCEPTED", "DECLINED", "CANCELLED", "PURCHASED"], default: "PENDING", index: true },
  lastActorId: { type: objectId, required: true }, rounds: { type: Number, default: 0 },
  cartGroupId: objectId,
}, { timestamps: true, versionKey: false })
negotiationSchema.index({ buyerId: 1, createdAt: -1 })
export const MarketNegotiation = registerModel<IMarketNegotiation>("MarketplaceNegotiation", negotiationSchema)

export interface IMarketStockReservation extends Document {
  buyerId: Types.ObjectId; productId: Types.ObjectId; storeId: Types.ObjectId
  quantity: number; expiresAt: Date
  status: "HELD" | "CONSUMED" | "EXPIRED" | "CANCELLED"; cartGroupId?: Types.ObjectId
}
const reservationSchema = new Schema<IMarketStockReservation>({
  buyerId: { type: objectId, required: true, index: true }, productId: { type: objectId, required: true },
  storeId: { type: objectId, required: true }, quantity: { type: Number, required: true, min: 1, max: 50 },
  expiresAt: { type: Date, required: true, index: true },
  status: { type: String, enum: ["HELD", "CONSUMED", "EXPIRED", "CANCELLED"], default: "HELD", index: true },
  cartGroupId: objectId,
}, { timestamps: true, versionKey: false })
reservationSchema.index({ status: 1, expiresAt: 1 })
export const MarketStockReservation = registerModel<IMarketStockReservation>("MarketplaceStockReservation", reservationSchema)

export interface IMarketRecurringPlan extends Document {
  buyerId: Types.ObjectId; productId: Types.ObjectId; quantity: number
  intervalDays: number; nextAt: Date; status: "ACTIVE" | "PAUSED" | "CANCELLED"
}
const recurringPlanSchema = new Schema<IMarketRecurringPlan>({
  buyerId: { type: objectId, required: true, index: true }, productId: { type: objectId, required: true },
  quantity: { type: Number, required: true, min: 1, max: 50 },
  intervalDays: { type: Number, required: true, min: 1, max: 365 },
  nextAt: { type: Date, required: true, index: true },
  status: { type: String, enum: ["ACTIVE", "PAUSED", "CANCELLED"], default: "ACTIVE" },
}, { timestamps: true, versionKey: false })
export const MarketRecurringPlan = registerModel<IMarketRecurringPlan>("MarketplaceRecurringPlan", recurringPlanSchema)

export interface IMarketRecurringRun extends Document {
  planId: Types.ObjectId; buyerId: Types.ObjectId; productId: Types.ObjectId; quantity: number
  dueAt: Date; status: "DUE" | "PAID" | "SKIPPED"; cartGroupId?: Types.ObjectId
}
const recurringRunSchema = new Schema<IMarketRecurringRun>({
  planId: { type: objectId, required: true, index: true }, buyerId: { type: objectId, required: true },
  productId: { type: objectId, required: true }, quantity: { type: Number, required: true, min: 1, max: 50 },
  dueAt: { type: Date, required: true },
  status: { type: String, enum: ["DUE", "PAID", "SKIPPED"], default: "DUE" }, cartGroupId: objectId,
}, { timestamps: true, versionKey: false })
recurringRunSchema.index({ planId: 1, dueAt: 1 }, { unique: true })
recurringRunSchema.index({ buyerId: 1, status: 1, dueAt: -1 })
export const MarketRecurringRun = registerModel<IMarketRecurringRun>("MarketplaceRecurringRun", recurringRunSchema)

export interface IMarketMilestoneContract extends Document {
  buyerId: Types.ObjectId; sellerId: Types.ObjectId; storeId: Types.ObjectId; productId: Types.ObjectId
  title: string; status: "PROPOSED" | "ACCEPTED" | "CANCELLED"
  milestones: Array<{ _id: Types.ObjectId; title: string; amount: number; orderId?: Types.ObjectId }>
}
const milestoneSchema = new Schema<IMarketMilestoneContract>({
  buyerId: { type: objectId, required: true, index: true }, sellerId: { type: objectId, required: true },
  storeId: { type: objectId, required: true, index: true }, productId: { type: objectId, required: true },
  title: { type: String, required: true, maxlength: 140 },
  status: { type: String, enum: ["PROPOSED", "ACCEPTED", "CANCELLED"], default: "PROPOSED" },
  milestones: [{ title: { type: String, required: true, maxlength: 140 }, amount: { type: Number, required: true, min: 1000 }, orderId: objectId }],
}, { timestamps: true, versionKey: false })
export const MarketMilestoneContract = registerModel<IMarketMilestoneContract>("MarketplaceMilestoneContract", milestoneSchema)

export interface IMarketStockBatch extends Document {
  createdAt: Date
  storeId: Types.ObjectId; productId: Types.ObjectId; createdBy: Types.ObjectId
  label: string; addedCount: number; duplicateCount: number; status: "ACTIVE" | "QUARANTINED"
}
const batchSchema = new Schema<IMarketStockBatch>({
  storeId: { type: objectId, required: true, index: true }, productId: { type: objectId, required: true },
  createdBy: { type: objectId, required: true }, label: { type: String, required: true, maxlength: 100 },
  addedCount: { type: Number, default: 0 }, duplicateCount: { type: Number, default: 0 },
  status: { type: String, enum: ["ACTIVE", "QUARANTINED"], default: "ACTIVE" },
}, { timestamps: true, versionKey: false })
batchSchema.index({ storeId: 1, createdAt: -1 })
export const MarketStockBatch = registerModel<IMarketStockBatch>("MarketplaceStockBatch", batchSchema)

export interface IMarketPricingRule extends Document {
  storeId: Types.ObjectId; productId: Types.ObjectId; createdBy: Types.ObjectId
  minPrice: number; maxPrice: number; targetPrice: number; stockBelow: number
  mode: "SUGGEST" | "AUTO"; active: boolean; lastEvaluatedAt?: Date
}
const pricingRuleSchema = new Schema<IMarketPricingRule>({
  storeId: { type: objectId, required: true, index: true }, productId: { type: objectId, required: true, unique: true },
  createdBy: { type: objectId, required: true },
  minPrice: { type: Number, required: true, min: 1000 }, maxPrice: { type: Number, required: true, min: 1000 },
  targetPrice: { type: Number, required: true, min: 1000 }, stockBelow: { type: Number, required: true, min: 0, max: 100000 },
  mode: { type: String, enum: ["SUGGEST", "AUTO"], default: "SUGGEST" },
  active: { type: Boolean, default: true }, lastEvaluatedAt: Date,
}, { timestamps: true, versionKey: false })
export const MarketPricingRule = registerModel<IMarketPricingRule>("MarketplacePricingRule", pricingRuleSchema)

export interface IMarketCategoryPolicy extends Document {
  category: string; updatedBy: Types.ObjectId
  enabled: boolean; wholesaleAllowed: boolean; negotiationAllowed: boolean; milestoneAllowed: boolean
  maxQuantity: number; minWarrantyHours: number; maxManualHours: number
  lowStockThreshold: number; overdueAlertHours: number
}
const policySchema = new Schema<IMarketCategoryPolicy>({
  category: { type: String, required: true, trim: true, maxlength: 80, unique: true },
  updatedBy: { type: objectId, required: true }, enabled: { type: Boolean, default: true },
  wholesaleAllowed: { type: Boolean, default: false }, negotiationAllowed: { type: Boolean, default: false },
  milestoneAllowed: { type: Boolean, default: false },
  maxQuantity: { type: Number, default: 20, min: 1, max: 500 },
  minWarrantyHours: { type: Number, default: 0, min: 0, max: 2160 },
  maxManualHours: { type: Number, default: 168, min: 1, max: 168 },
  lowStockThreshold: { type: Number, default: 0, min: 0, max: 100000 },
  overdueAlertHours: { type: Number, default: 24, min: 1, max: 720 },
}, { timestamps: true, versionKey: false })
export const MarketCategoryPolicy = registerModel<IMarketCategoryPolicy>("MarketplaceCategoryPolicy", policySchema)

export interface IMarketOperationAudit extends Document {
  createdAt: Date
  storeId?: Types.ObjectId; actorId: Types.ObjectId; entityType: string; entityId: Types.ObjectId
  action: string; before?: unknown; after?: unknown
}
const operationAuditSchema = new Schema<IMarketOperationAudit>({
  storeId: objectId, actorId: { type: objectId, required: true, index: true },
  entityType: { type: String, required: true, maxlength: 50 }, entityId: { type: objectId, required: true },
  action: { type: String, required: true, maxlength: 80 }, before: Schema.Types.Mixed, after: Schema.Types.Mixed,
}, { timestamps: true, versionKey: false })
operationAuditSchema.index({ storeId: 1, createdAt: -1 })
export const MarketOperationAudit = registerModel<IMarketOperationAudit>("MarketplaceOperationAudit", operationAuditSchema)

export interface IMarketAutomationNotice extends Document { ruleId: Types.ObjectId; storeId: Types.ObjectId; productId: Types.ObjectId; message: string }
const noticeSchema = new Schema<IMarketAutomationNotice>({
  ruleId: { type: objectId, required: true }, storeId: { type: objectId, required: true },
  productId: { type: objectId, required: true }, message: { type: String, required: true, maxlength: 300 },
}, { timestamps: true, versionKey: false })
noticeSchema.index({ storeId: 1, createdAt: -1 })
export const MarketAutomationNotice = registerModel<IMarketAutomationNotice>("MarketplaceAutomationNotice", noticeSchema)

/** Private cost basis entered by Seller. Never publish supplier cost or show it to Buyers. */
export interface IMarketProductCost extends Document {
  storeId: Types.ObjectId; productId: Types.ObjectId; unitCost: number; updatedBy: Types.ObjectId
}
const costSchema = new Schema<IMarketProductCost>({
  storeId: { type: objectId, required: true, index: true }, productId: { type: objectId, required: true, unique: true },
  unitCost: { type: Number, required: true, min: 0, max: 100000000 }, updatedBy: { type: objectId, required: true },
}, { timestamps: true, versionKey: false })
export const MarketProductCost = registerModel<IMarketProductCost>("MarketplaceProductCost", costSchema)

/** Advisory alerts only. Human Admin review is required for any sanction or fund movement. */
export interface IMarketQualityAlert extends Document {
  createdAt: Date
  dedupeKey: string; category: string; entityId: Types.ObjectId; kind: "LOW_STOCK"|"OVERDUE"|"BATCH_QUARANTINE"
  message: string; status: "OPEN"|"ACKNOWLEDGED"; acknowledgedBy?: Types.ObjectId
}
const qualityAlertSchema = new Schema<IMarketQualityAlert>({
  dedupeKey: { type: String, required: true, unique: true, maxlength: 160 },
  category: { type: String, required: true, maxlength: 80 }, entityId: { type: objectId, required: true },
  kind: { type: String, enum: ["LOW_STOCK", "OVERDUE", "BATCH_QUARANTINE"], required: true },
  message: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ["OPEN", "ACKNOWLEDGED"], default: "OPEN" },
  acknowledgedBy: objectId,
}, { timestamps: true, versionKey: false })
qualityAlertSchema.index({ status: 1, createdAt: -1 })
export const MarketQualityAlert = registerModel<IMarketQualityAlert>("MarketplaceQualityAlert", qualityAlertSchema)
