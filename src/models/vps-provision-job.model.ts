import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const VPS_PROVISION_JOB_STATUSES = ["pending", "running", "retry", "done", "failed"] as const
export type VpsProvisionJobStatus = (typeof VPS_PROVISION_JOB_STATUSES)[number]

export interface IVpsProvisionJob extends Document {
  orderId: Schema.Types.ObjectId | string
  status: VpsProvisionJobStatus
  attempt: number
  runAfter: Date
  leaseUntil: Date | null
  workerId: string | null
  startedAt: Date | null
  lastStep: string | null
  error: string | null
  createdAt: Date
  updatedAt: Date
}

const vpsProvisionJobSchema = new Schema<IVpsProvisionJob>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "VpsOrder", required: true, unique: true },
    status: { type: String, enum: VPS_PROVISION_JOB_STATUSES, default: "pending", index: true },
    attempt: { type: Number, default: 0 },
    runAfter: { type: Date, default: Date.now, index: true },
    leaseUntil: { type: Date, default: null, index: true },
    workerId: { type: String, default: null },
    startedAt: { type: Date, default: null },
    lastStep: { type: String, default: null },
    error: { type: String, default: null },
  },
  { timestamps: true, versionKey: false, collection: "vps_provision_jobs" }
)

vpsProvisionJobSchema.index({ status: 1, runAfter: 1 })
vpsProvisionJobSchema.index({ status: 1, leaseUntil: 1 })

export const VpsProvisionJob = registerModel<IVpsProvisionJob>("VpsProvisionJob", vpsProvisionJobSchema)
