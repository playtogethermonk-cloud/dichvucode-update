import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import type { Types } from "mongoose"

/** Seller funds are platform liabilities; never mix these figures with User.money (buyer wallet). */
export interface IMarketSellerBalance extends Document {
  storeId: Types.ObjectId
  sellerId: Types.ObjectId
  available: number
  withdrawalHeld: number
  recoveryDebt: number
  totalPaidOut: number
}
const balance = new Schema<IMarketSellerBalance>({
  storeId: { type: Schema.Types.ObjectId, ref: "MarketplaceStore", required: true, unique: true },
  sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  available: { type: Number, default: 0, min: 0 },
  withdrawalHeld: { type: Number, default: 0, min: 0 },
  recoveryDebt: { type: Number, default: 0, min: 0 },
  totalPaidOut: { type: Number, default: 0, min: 0 },
}, { timestamps: true, versionKey: false })
export const MarketSellerBalance = registerModel<IMarketSellerBalance>("MarketplaceSellerBalance", balance)

export interface IMarketSettlement extends Document {
  orderId: Types.ObjectId
  storeId: Types.ObjectId
  sellerId: Types.ObjectId
  gross: number
  fee: number
  net: number
  feeBps: number
  settledAt: Date
}
const settlement = new Schema<IMarketSettlement>({
  orderId: { type: Schema.Types.ObjectId, ref: "MarketplaceOrder", required: true, unique: true },
  storeId: { type: Schema.Types.ObjectId, ref: "MarketplaceStore", required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  gross: { type: Number, required: true }, fee: { type: Number, required: true },
  net: { type: Number, required: true }, feeBps: { type: Number, required: true },
  settledAt: { type: Date, required: true },
}, { timestamps: true, versionKey: false })
export const MarketSettlement = registerModel<IMarketSettlement>("MarketplaceSettlement", settlement)

/** Each immutable journal item records one debit and one credit of the same amount. */
export interface IMarketJournal extends Document {
  createdAt: Date
  eventKey: string
  orderId?: Types.ObjectId
  storeId?: Types.ObjectId
  debit: string
  credit: string
  amount: number
  note: string
}
const journal = new Schema<IMarketJournal>({
  eventKey: { type: String, required: true, unique: true, maxlength: 140 },
  orderId: Schema.Types.ObjectId, storeId: Schema.Types.ObjectId,
  debit: { type: String, required: true }, credit: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 },
  note: { type: String, default: "", maxlength: 350 },
}, { timestamps: true, versionKey: false })
export const MarketJournal = registerModel<IMarketJournal>("MarketplaceJournal", journal)

export interface IMarketWithdrawal extends Document {
  createdAt: Date
  storeId: Types.ObjectId
  sellerId: Types.ObjectId
  amount: number
  bankName: string
  encryptedAccount: string
  accountLast4: string
  accountHolder: string
  status: "REQUESTED" | "PROCESSING" | "PAID" | "REJECTED"
  adminNote: string
  bankReference?: string
  processedBy?: Types.ObjectId
  paidApprovedBy?: Types.ObjectId
  processedAt?: Date
}
const withdrawal = new Schema<IMarketWithdrawal>({
  storeId: { type: Schema.Types.ObjectId, required: true, index: true },
  sellerId: { type: Schema.Types.ObjectId, required: true, index: true },
  amount: { type: Number, required: true, min: 1000 },
  bankName: { type: String, required: true, maxlength: 100 },
  encryptedAccount: { type: String, required: true, select: false },
  accountLast4: { type: String, required: true, maxlength: 4 },
  accountHolder: { type: String, required: true, maxlength: 150 },
  status: { type: String, enum: ["REQUESTED", "PROCESSING", "PAID", "REJECTED"], default: "REQUESTED", index: true },
  adminNote: { type: String, default: "", maxlength: 1000 },
  bankReference: { type: String, maxlength: 160 },
  processedBy: Schema.Types.ObjectId, paidApprovedBy: Schema.Types.ObjectId, processedAt: Date,
}, { timestamps: true, versionKey: false })
withdrawal.index({ sellerId: 1, createdAt: -1 })
withdrawal.index({ bankReference: 1 }, { unique: true, partialFilterExpression: { bankReference: { $type: "string" } } })
export const MarketWithdrawal = registerModel<IMarketWithdrawal>("MarketplaceWithdrawal", withdrawal)

export interface IMarketSettings extends Document {
  key: string
  commissionBps: number
  reviewHours: number
  escrowPolicyVersion?: number
  minWithdrawal: number
  dualApprovalThreshold?: number
  affiliateFeeShareBps?: number
  marketplaceEnabled?: boolean
  officialSalesEnabled?: boolean
  sellerDiscoveryEnabled?: boolean
  sellerSalesEnabled?: boolean
  sellerRegistrationEnabled?: boolean
  adminApiPurchasesEnabled?: boolean
  showPurchaseHistoryMenu?: boolean
}
const settings = new Schema<IMarketSettings>({
  key: { type: String, default: "global", unique: true },
  commissionBps: { type: Number, default: 500, min: 0, max: 3000 },
  reviewHours: { type: Number, default: 168, min: 24, max: 720 },
  escrowPolicyVersion: { type: Number, default: 2, min: 2, max: 2 },
  minWithdrawal: { type: Number, default: 50000, min: 1000 },
  dualApprovalThreshold: { type: Number, default: 10000000, min: 1000000, max: 1000000000 },
  affiliateFeeShareBps: { type: Number, default: 2000, min: 0, max: 3000 },
  marketplaceEnabled: { type: Boolean, default: true },
  officialSalesEnabled: { type: Boolean, default: true },
  sellerDiscoveryEnabled: { type: Boolean, default: true },
  sellerSalesEnabled: { type: Boolean, default: true },
  sellerRegistrationEnabled: { type: Boolean, default: true },
  adminApiPurchasesEnabled: { type: Boolean, default: true },
  showPurchaseHistoryMenu: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false })
export const MarketSettings = registerModel<IMarketSettings>("MarketplaceSettings", settings)


export interface IMarketplaceSettingsAudit extends Document {
  adminId: Types.ObjectId
  previous: Record<string, boolean>
  next: Record<string, boolean>
  changedAt: Date
}
const settingsAuditSchema = new Schema<IMarketplaceSettingsAudit>({
  adminId: { type: Schema.Types.ObjectId, required: true, ref: "User", index: true },
  previous: { type: Schema.Types.Mixed, required: true },
  next: { type: Schema.Types.Mixed, required: true },
  changedAt: { type: Date, default: Date.now, required: true },
}, { timestamps: false, versionKey: false })
settingsAuditSchema.index({ changedAt: -1 })
export const MarketSettingsAudit = registerModel<IMarketplaceSettingsAudit>("MarketplaceSettingsAudit", settingsAuditSchema)

/** Bản ghi thay đổi chính sách tài chính - không lưu khóa bí mật hay dữ liệu ngân hàng. */
export interface IMarketFinanceSettingsAudit extends Document {
  adminId: Types.ObjectId
  before: Record<string, number>
  after: Record<string, number>
  reason: string
  createdAt: Date
}
const financeSettingsAudit = new Schema<IMarketFinanceSettingsAudit>({
  adminId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  before: { type: Schema.Types.Mixed, required: true },
  after: { type: Schema.Types.Mixed, required: true },
  reason: { type: String, required: true, minlength: 12, maxlength: 1000 },
  createdAt: { type: Date, default: Date.now, required: true },
}, { versionKey: false })
financeSettingsAudit.index({ createdAt: -1 })
export const MarketFinanceSettingsAudit = registerModel<IMarketFinanceSettingsAudit>("MarketplaceFinanceSettingsAudit", financeSettingsAudit)
