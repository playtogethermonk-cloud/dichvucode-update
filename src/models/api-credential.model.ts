import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { API_KEY_SCOPES } from "@/models/api-key.model"

export const API_CREDENTIAL_STATUSES = ["active", "disabled", "revoked"] as const
export type ApiCredentialStatus = (typeof API_CREDENTIAL_STATUSES)[number]

export interface IApiCredential extends Document {
  _id: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  apiUsername: string
  apiApp: string
  secretHash: string
  legacyApiKeyId?: mongoose.Types.ObjectId | null
  scopes: string[]
  ipWhitelist: string[]
  rateLimitPerMin: number
  status: ApiCredentialStatus
  lastUsedAt: Date | null
  lastUsedIp: string | null
  expiresAt: Date | null
  cachedToken: string | null
  cachedTokenExpiresAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const apiCredentialSchema = new Schema<IApiCredential>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    apiUsername: { type: String, required: true, trim: true, lowercase: true, minlength: 3, maxlength: 64 },
    apiApp: { type: String, required: true, trim: true, lowercase: true, minlength: 2, maxlength: 64 },
    secretHash: { type: String, required: true, select: false, maxlength: 64 },
    legacyApiKeyId: { type: Schema.Types.ObjectId, ref: "ApiKey", default: undefined },
    scopes: { type: [String], enum: ["*", ...API_KEY_SCOPES], default: ["*"] },
    ipWhitelist: { type: [String], default: [] },
    rateLimitPerMin: { type: Number, default: 60, min: 1, max: 1000 },
    status: { type: String, enum: API_CREDENTIAL_STATUSES, default: "active", index: true },
    lastUsedAt: { type: Date, default: null },
    lastUsedIp: { type: String, default: null, maxlength: 64 },
    expiresAt: { type: Date, default: null },
    cachedToken: { type: String, default: null, select: false, maxlength: 2000 },
    cachedTokenExpiresAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false, collection: "api_credentials" }
)

apiCredentialSchema.index({ apiUsername: 1, apiApp: 1 }, { unique: true })
apiCredentialSchema.index({ userId: 1, createdAt: -1 })
apiCredentialSchema.index({ legacyApiKeyId: 1 }, { unique: true, sparse: true })
apiCredentialSchema.index({ status: 1, expiresAt: 1 })

export const ApiCredential = registerModel<IApiCredential>("ApiCredential", apiCredentialSchema)
