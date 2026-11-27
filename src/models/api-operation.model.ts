import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export type ApiOperationStatus = "processing" | "completed" | "failed" | "reconciliation_required"
export interface IApiOperation extends Document {
  credentialId: Schema.Types.ObjectId
  userId: Schema.Types.ObjectId
  idempotencyKey: string
  requestHash: string
  resourceType: "hosting" | "vps"
  resourceId: string
  action: "renew" | "cancel"
  status: ApiOperationStatus
  result: Record<string, unknown> | null
  errorMessage: string | null
  createdAt: Date
  updatedAt: Date
}

const apiOperationSchema = new Schema<IApiOperation>({
  credentialId: { type: Schema.Types.ObjectId, ref: "ApiCredential", required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  idempotencyKey: { type: String, required: true, trim: true, maxlength: 128 },
  requestHash: { type: String, required: true, maxlength: 64 },
  resourceType: { type: String, enum: ["hosting", "vps"], required: true },
  resourceId: { type: String, required: true, maxlength: 128 },
  action: { type: String, enum: ["renew", "cancel"], required: true },
  status: { type: String, enum: ["processing", "completed", "failed", "reconciliation_required"], default: "processing", index: true },
  result: { type: Schema.Types.Mixed, default: null },
  errorMessage: { type: String, default: null, maxlength: 1000 },
}, { timestamps: true, versionKey: false, collection: "api_operations" })

apiOperationSchema.index({ credentialId: 1, idempotencyKey: 1 }, { unique: true })
apiOperationSchema.index({ userId: 1, createdAt: -1 })
apiOperationSchema.index({ status: 1, updatedAt: 1 })

export const ApiOperation = registerModel<IApiOperation>("ApiOperation", apiOperationSchema)
