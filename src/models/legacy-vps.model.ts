import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const LEGACY_VPS_STATUSES = ["active", "pending", "suspended", "cancelled", "unknown"] as const
export type LegacyVpsStatus = (typeof LEGACY_VPS_STATUSES)[number]

export interface ILegacyVpsPlan extends Document {
  legacyId: string
  legacySource: string
  name: string
  cpuCores: number | null
  ramMb: number | null
  storageGb: number | null
  bandwidthGb: number | null
  price: number
  billingCycle: string
  status: LegacyVpsStatus
  metadata: Record<string, unknown>
  batchId: string
  importedAt: Date
  providerId?: mongoose.Types.ObjectId | null
  slug?: string | null
  providerSite?: string
  providerProductId?: string
  providerProduct?: Record<string, unknown>
  sourcePrice?: number
  visible?: boolean

  createdAt: Date
  updatedAt: Date
}

const common = {
  legacyId: { type: String, default: null, trim: true },
  legacySource: { type: String, default: "vanchung_mysql", trim: true },
  batchId: { type: String, default: "legacy", index: true },
  importedAt: { type: Date, default: Date.now },
}

export interface ILegacyVpsInstance extends Document {
  legacyId: string
  legacySource: string
  userId: mongoose.Types.ObjectId | null
  planId: mongoose.Types.ObjectId | null
  planLegacyId: string | null
  hostname: string | null
  ipAddress: string | null
  username: string | null
  passwordEnc: string | null
  status: LegacyVpsStatus
  expiresAt: Date | null
  metadata: Record<string, unknown>
  batchId: string
  importedAt: Date
  createdAt: Date
  updatedAt: Date
}

const planSchema = new Schema<ILegacyVpsPlan>(
  {
    ...common,
    providerId: { type: Schema.Types.ObjectId, default: null, index: true },
    slug: { type: String, default: null },
    name: { type: String, required: true, trim: true },
    cpuCores: { type: Number, default: null },
    ramMb: { type: Number, default: null },
    storageGb: { type: Number, default: null },
    bandwidthGb: { type: Number, default: null },
    price: { type: Number, default: 0, min: 0 },
    billingCycle: { type: String, default: "monthly" },
    status: { type: String, enum: LEGACY_VPS_STATUSES, default: "unknown" },
    metadata: { type: Schema.Types.Mixed, default: {} },
    providerSite: { type: String, default: null, index: true },
    providerProductId: { type: String, default: null },
    providerProduct: { type: Schema.Types.Mixed, default: {} },
    sourcePrice: { type: Number, default: null, min: 0 },
    visible: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, versionKey: false, collection: "vpsplans" }
)
planSchema.index({ legacySource: 1, legacyId: 1 }, { unique: true })

const instanceSchema = new Schema<ILegacyVpsInstance>(
  {
    ...common,
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    planId: { type: Schema.Types.ObjectId, ref: "LegacyVpsPlan", default: null },
    planLegacyId: { type: String, default: null },
    hostname: { type: String, default: null, trim: true },
    ipAddress: { type: String, default: null, trim: true },
    username: { type: String, default: null, trim: true },
    passwordEnc: { type: String, default: null },
    status: { type: String, enum: LEGACY_VPS_STATUSES, default: "unknown" },
    expiresAt: { type: Date, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, versionKey: false }
)
instanceSchema.index({ legacySource: 1, legacyId: 1 }, { unique: true })
instanceSchema.index({ hostname: 1 }, { sparse: true })
instanceSchema.index({ ipAddress: 1 }, { sparse: true })

export const LegacyVpsPlan = registerModel<ILegacyVpsPlan>("LegacyVpsPlan", planSchema)
export const LegacyVpsInstance = registerModel<ILegacyVpsInstance>("LegacyVpsInstance", instanceSchema)

export interface ILegacyVpsAddon extends Document {
  legacyId: string
  legacySource: string
  productId: string
  name: string
  typeAddon: string
  site: string
  pricing: Record<string, any>
  price: number
  sourcePrice: number | null
  cpu: number
  ram: number
  disk: number
  status: string
  metadata: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

const addonSchema = new Schema<ILegacyVpsAddon>(
  {
    ...common,
    productId: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    typeAddon: { type: String, default: "", trim: true },
    site: { type: String, required: true, uppercase: true, trim: true },
    pricing: { type: Schema.Types.Mixed, default: {} },
    price: { type: Number, required: true, default: 0 },
    sourcePrice: { type: Number, default: 0 },
    cpu: { type: Number, default: 0 },
    ram: { type: Number, default: 0 },
    disk: { type: Number, default: 0 },
    status: { type: String, default: "active" },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, versionKey: false }
)
addonSchema.index({ site: 1, productId: 1 }, { unique: true })

export const LegacyVpsAddon = registerModel<ILegacyVpsAddon>("LegacyVpsAddon", addonSchema)

