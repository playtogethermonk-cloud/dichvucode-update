import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const LEGACY_HOSTING_STATUSES = ["active", "pending", "suspended", "cancelled", "unknown"] as const
export type LegacyHostingStatus = (typeof LEGACY_HOSTING_STATUSES)[number]

export interface ILegacyHostingPackage extends Document {
  legacyId: string
  legacySource: string
  name: string
  description: string | null
  price: number
  billingCycle: string
  diskMb: number | null
  bandwidthGb: number | null
  features: Record<string, unknown>
  active: boolean
}

export interface ILegacyHostingInstance extends Document {
  legacyId: string
  legacySource: string
  userId: mongoose.Types.ObjectId | null
  serviceType: "hosting" | "vps"
  packageId: string | null
  packageName: string
  domain: string | null
  status: LegacyHostingStatus
  nextDueDate: Date | null
  createdAt: Date | null
  metadata: Record<string, unknown>
}

const packageSchema = new Schema<ILegacyHostingPackage>(
  {
    legacyId: { type: String, required: true },
    legacySource: { type: String, required: true, default: "vnhost.vn" },
    name: { type: String, required: true },
    description: { type: String, default: null },
    price: { type: Number, default: 0 },
    billingCycle: { type: String, default: "monthly" },
    diskMb: { type: Number, default: null },
    bandwidthGb: { type: Number, default: null },
    features: { type: Schema.Types.Mixed, default: {} },
    active: { type: Boolean, default: true },
  },
  { collection: "legacy_hosting_packages", versionKey: false }
)
packageSchema.index({ legacySource: 1, legacyId: 1 }, { unique: true })
packageSchema.index({ active: 1, name: 1 })

const instanceSchema = new Schema<ILegacyHostingInstance>(
  {
    legacyId: { type: String, required: true },
    legacySource: { type: String, required: true, default: "vnhost.vn" },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    serviceType: { type: String, enum: ["hosting", "vps"], required: true, index: true },
    packageId: { type: String, default: null },
    packageName: { type: String, required: true },
    domain: { type: String, default: null },
    status: { type: String, enum: LEGACY_HOSTING_STATUSES, default: "unknown" },
    nextDueDate: { type: Date, default: null },
    createdAt: { type: Date, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { collection: "legacy_hosting_instances", versionKey: false }
)
instanceSchema.index({ legacySource: 1, legacyId: 1 }, { unique: true })
instanceSchema.index({ userId: 1, serviceType: 1, createdAt: -1 })
instanceSchema.index({ domain: 1 }, { sparse: true })

export const LegacyHostingPackage = registerModel<ILegacyHostingPackage>("LegacyHostingPackage", packageSchema)
export const LegacyHostingInstance = registerModel<ILegacyHostingInstance>("LegacyHostingInstance", instanceSchema)
