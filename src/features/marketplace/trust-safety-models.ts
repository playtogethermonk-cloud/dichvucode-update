import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Human decisions; never modify funds or user identity based only on IP/device. */
export interface IMarketSellerSanction extends Document {
  storeId: Types.ObjectId; caseId: Types.ObjectId; issuedBy: Types.ObjectId
  level: number; effect: 'WARNING' | 'LISTING_PAUSE' | 'SELLING_PAUSE'
  reason: string; status: 'ACTIVE' | 'REVOKED'; expiresAt?: Date; revokedBy?: Types.ObjectId; revokeReason?: string; revokedAt?: Date
  createdAt: Date
}
const sanction = new Schema<IMarketSellerSanction>({
  storeId: { type: Schema.Types.ObjectId, ref: 'MarketplaceStore', required: true, index: true },
  caseId: { type: Schema.Types.ObjectId, ref: 'MarketplaceRiskCase', required: true, unique: true },
  issuedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  level: { type: Number, required: true, min: 1, max: 4 },
  effect: { type: String, enum: ['WARNING', 'LISTING_PAUSE', 'SELLING_PAUSE'], required: true },
  reason: { type: String, required: true, maxlength: 2000 },
  status: { type: String, enum: ['ACTIVE', 'REVOKED'], default: 'ACTIVE' }, expiresAt: Date,
  revokedBy: { type: Schema.Types.ObjectId, ref: 'User' }, revokedAt: Date,
  revokeReason: { type: String, maxlength: 2000 },
}, { timestamps: true, versionKey: false })
sanction.index({ storeId: 1, status: 1, expiresAt: 1 })
export const MarketSellerSanction = registerModel<IMarketSellerSanction>('MarketplaceSellerSanction', sanction)

export interface IMarketReputationAdjustment extends Document {
  storeId: Types.ObjectId; caseId: Types.ObjectId; issuedBy: Types.ObjectId; delta: number; reason: string; createdAt: Date
}
const adjustment = new Schema<IMarketReputationAdjustment>({
  storeId: { type: Schema.Types.ObjectId, required: true, ref: 'MarketplaceStore', index: true },
  caseId: { type: Schema.Types.ObjectId, required: true, ref: 'MarketplaceRiskCase', unique: true },
  issuedBy: { type: Schema.Types.ObjectId, required: true, ref: 'User' },
  delta: { type: Number, required: true, min: -25, max: 25 }, reason: { type: String, required: true, maxlength: 1200 }
}, { timestamps: true, versionKey: false })
export const MarketReputationAdjustment = registerModel<IMarketReputationAdjustment>('MarketplaceReputationAdjustment', adjustment)

/** Evidence references existing encrypted, access-controlled order attachments.
 * Never ingest cleartext passwords or permit public evidence URLs.
 */
export interface IMarketEvidence extends Document {
  orderId: Types.ObjectId; storeId: Types.ObjectId; createdBy: Types.ObjectId
  actor: 'BUYER' | 'SELLER' | 'ADMIN'; kind: 'SCREENSHOT' | 'DELIVERY' | 'CONVERSATION' | 'OTHER'
  attachmentId?: Types.ObjectId; note: string; contentHash?: string; createdAt: Date
}
const evidence = new Schema<IMarketEvidence>({
  orderId: { type: Schema.Types.ObjectId, ref: 'MarketplaceOrder', required: true },
  storeId: { type: Schema.Types.ObjectId, ref: 'MarketplaceStore', required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actor: { type: String, enum: ['BUYER', 'SELLER', 'ADMIN'], required: true },
  kind: { type: String, enum: ['SCREENSHOT','DELIVERY','CONVERSATION','OTHER'], required: true },
  attachmentId: { type: Schema.Types.ObjectId, ref: 'MarketplaceOrderAttachment' },
  contentHash: { type: String, match: /^[a-f0-9]{64}$/ },
  note: { type: String, required: true, maxlength: 1500 }
}, { timestamps: true, versionKey: false })
evidence.index({ orderId: 1, createdAt: -1 })
evidence.index({ orderId: 1, attachmentId: 1 }, { unique: true, partialFilterExpression: { attachmentId: { $exists: true } } })
export const MarketEvidence = registerModel<IMarketEvidence>('MarketplaceEvidence', evidence)
