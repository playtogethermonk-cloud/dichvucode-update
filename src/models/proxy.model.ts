import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export interface ProxyPriceTier {
  minDays: number
  maxDays: number
  pricePerDayVnd: number
}

export interface IProxyProduct extends Document {
  providerProductId: string
  code: string
  name: string
  category: string
  dedicated: boolean
  minDays: number
  maxDays: number
  maxQuantity: number
  typeChangeFeeVnd: number
  typeChangeSellFeeVnd: number
  tiers: ProxyPriceTier[]
  markupPercent: number
  markupFixedPerDayVnd: number
  visible: boolean
  providerEnabled: boolean
  syncedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const proxyProductSchema = new Schema<IProxyProduct>(
  {
    providerProductId: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true, index: true },
    dedicated: { type: Boolean, default: false },
    minDays: { type: Number, required: true, min: 1 },
    maxDays: { type: Number, required: true, min: 1 },
    maxQuantity: { type: Number, required: true, min: 1 },
    typeChangeFeeVnd: { type: Number, default: 0, min: 0 },
    // Explicit VNHOST retail price for protocol changes. 0 means follow provider cost.
    typeChangeSellFeeVnd: { type: Number, default: 0, min: 0 },
    tiers: {
      type: [{ minDays: Number, maxDays: Number, pricePerDayVnd: Number }],
      default: [],
    },
    markupPercent: { type: Number, default: 0, min: 0, max: 500 },
    markupFixedPerDayVnd: { type: Number, default: 0, min: 0 },
    visible: { type: Boolean, default: true, index: true },
    providerEnabled: { type: Boolean, default: true, index: true },
    syncedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false, collection: "proxy_products" }
)
proxyProductSchema.index({ code: 1 }, { unique: true })

export const ProxyProduct = registerModel<IProxyProduct>("ProxyProduct", proxyProductSchema)

export type ProxyOrderStatus = "processing" | "pending" | "reconciliation_required" | "delivered" | "partial" | "failed"
export type ProxyPaymentStatus = "reservation_pending" | "reserved" | "paid" | "partial" | "released"

export interface IProxyOrder extends Document {
  userId: mongoose.Types.ObjectId
  orderNo: string | null
  productCode: string
  productName: string
  productCategory: string
  dedicated: boolean
  days: number
  quantity: number
  fulfilled: number
  type: "http" | "socks5"
  usernameRequested: string | null
  totalPrice: number
  totalCost: number
  chargedAmount: number
  refundedAmount: number
  providerChargedVnd: number | null
  providerRefundedVnd: number
  status: ProxyOrderStatus
  paymentStatus: ProxyPaymentStatus
  idempotencyKey: string
  providerIdempotencyKey: string
  requestFingerprint: string
  providerMessage: string | null
  providerResponse: Record<string, unknown> | null
  balanceReservationStatus: string
  createdAt: Date
  updatedAt: Date
}

const proxyOrderSchema = new Schema<IProxyOrder>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderNo: { type: String, default: null, trim: true, index: true },
    productCode: { type: String, required: true, trim: true, index: true },
    productName: { type: String, required: true, trim: true },
    productCategory: { type: String, required: true, trim: true },
    dedicated: { type: Boolean, default: false },
    days: { type: Number, required: true, min: 1 },
    quantity: { type: Number, required: true, min: 1 },
    fulfilled: { type: Number, default: 0, min: 0 },
    type: { type: String, enum: ["http", "socks5"], required: true },
    usernameRequested: { type: String, default: null },
    totalPrice: { type: Number, required: true, min: 0 },
    totalCost: { type: Number, required: true, min: 0 },
    chargedAmount: { type: Number, default: 0, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    providerChargedVnd: { type: Number, default: null },
    providerRefundedVnd: { type: Number, default: 0 },
    status: { type: String, enum: ["processing", "pending", "reconciliation_required", "delivered", "partial", "failed"], default: "processing", index: true },
    paymentStatus: { type: String, enum: ["reservation_pending", "reserved", "paid", "partial", "released"], default: "reservation_pending", index: true },
    idempotencyKey: { type: String, required: true, trim: true },
    providerIdempotencyKey: { type: String, required: true, trim: true },
    requestFingerprint: { type: String, required: true, select: false },
    providerMessage: { type: String, default: null },
    providerResponse: { type: Schema.Types.Mixed, default: null, select: false },
    balanceReservationStatus: { type: String, default: "reserved" },
  },
  { timestamps: true, versionKey: false, collection: "proxy_orders" }
)
proxyOrderSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true })
proxyOrderSchema.index({ userId: 1, createdAt: -1 })
proxyOrderSchema.index({ status: 1, createdAt: -1 })

export const ProxyOrder = registerModel<IProxyOrder>("ProxyOrder", proxyOrderSchema)

export interface IProxyInstance extends Document {
  userId: mongoose.Types.ObjectId
  orderId: mongoose.Types.ObjectId
  providerProxyId: string
  ip: string
  port: number
  type: "http" | "socks5"
  username: string
  passwordEnc: string | null
  status: string
  expiresAt: Date | null
  daysLeft: number
  autoRenew: boolean
  dedicated: boolean
  health: "healthy" | "unhealthy" | "unknown"
  healthFailureCount: number
  check: Record<string, unknown> | null
  lifecycleLockOperationId: mongoose.Types.ObjectId | null
  lifecycleLockUpdatedAt: Date | null
  providerProductCode: string
  createdAt: Date
  updatedAt: Date
}

const proxyInstanceSchema = new Schema<IProxyInstance>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    orderId: { type: Schema.Types.ObjectId, ref: "ProxyOrder", required: true, index: true },
    providerProxyId: { type: String, required: true, trim: true },
    ip: { type: String, required: true, trim: true },
    port: { type: Number, required: true, min: 1, max: 65535 },
    type: { type: String, enum: ["http", "socks5"], required: true },
    username: { type: String, required: true, trim: true },
    passwordEnc: { type: String, default: null, select: false },
    status: { type: String, default: "active", index: true },
    expiresAt: { type: Date, default: null, index: true },
    daysLeft: { type: Number, default: 0 },
    autoRenew: { type: Boolean, default: false },
    dedicated: { type: Boolean, default: false },
    health: { type: String, enum: ["healthy", "unhealthy", "unknown"], default: "unknown" },
    healthFailureCount: { type: Number, default: 0, min: 0 },
    check: { type: Schema.Types.Mixed, default: null },
    lifecycleLockOperationId: { type: Schema.Types.ObjectId, default: null },
    lifecycleLockUpdatedAt: { type: Date, default: null },
    providerProductCode: { type: String, default: "" },
  },
  { timestamps: true, versionKey: false, collection: "proxy_instances" }
)
proxyInstanceSchema.index({ providerProxyId: 1 }, { unique: true })
proxyInstanceSchema.index({ userId: 1, createdAt: -1 })
proxyInstanceSchema.index({ userId: 1, status: 1, expiresAt: 1 })

export const ProxyInstance = registerModel<IProxyInstance>("ProxyInstance", proxyInstanceSchema)

export type ProxyOperationAction = "renew" | "change_type" | "change_credentials"
export type ProxyOperationStatus = "processing" | "pending" | "reconciliation_required" | "completed" | "failed"

export interface IProxyOperation extends Document {
  userId: mongoose.Types.ObjectId
  instanceId: mongoose.Types.ObjectId
  providerProxyId: string
  action: ProxyOperationAction
  status: ProxyOperationStatus
  paymentStatus: "not_required" | "reservation_pending" | "reserved" | "paid" | "released"
  idempotencyKey: string
  providerIdempotencyKey: string | null
  requestFingerprint: string
  reservedAmount: number
  chargedAmount: number
  providerChargedVnd: number | null
  previousValue: Record<string, unknown> | null
  requestedValue: Record<string, unknown> | null
  resultValue: Record<string, unknown> | null
  providerMessage: string | null
  providerWarning: string | null
  providerResponse: Record<string, unknown> | null
  createdAt: Date
  updatedAt: Date
}

const proxyOperationSchema = new Schema<IProxyOperation>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    instanceId: { type: Schema.Types.ObjectId, ref: "ProxyInstance", required: true, index: true },
    providerProxyId: { type: String, required: true, trim: true, index: true },
    action: { type: String, enum: ["renew", "change_type", "change_credentials"], required: true },
    status: { type: String, enum: ["processing", "pending", "reconciliation_required", "completed", "failed"], default: "processing", index: true },
    paymentStatus: { type: String, enum: ["not_required", "reservation_pending", "reserved", "paid", "released"], default: "not_required", index: true },
    idempotencyKey: { type: String, required: true, trim: true },
    providerIdempotencyKey: { type: String, default: null, trim: true },
    requestFingerprint: { type: String, required: true, select: false },
    reservedAmount: { type: Number, default: 0, min: 0 },
    chargedAmount: { type: Number, default: 0, min: 0 },
    providerChargedVnd: { type: Number, default: null },
    previousValue: { type: Schema.Types.Mixed, default: null },
    requestedValue: { type: Schema.Types.Mixed, default: null },
    resultValue: { type: Schema.Types.Mixed, default: null },
    providerMessage: { type: String, default: null },
    providerWarning: { type: String, default: null },
    providerResponse: { type: Schema.Types.Mixed, default: null, select: false },
  },
  { timestamps: true, versionKey: false, collection: "proxy_operations" }
)
proxyOperationSchema.index({ userId: 1, action: 1, idempotencyKey: 1 }, { unique: true })
proxyOperationSchema.index({ instanceId: 1, status: 1, createdAt: -1 })
proxyOperationSchema.index({ status: 1, createdAt: -1 })

export const ProxyOperation = registerModel<IProxyOperation>("ProxyOperation", proxyOperationSchema)
