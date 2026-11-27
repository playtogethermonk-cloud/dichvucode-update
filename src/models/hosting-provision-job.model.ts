import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const HOSTING_PROVISION_JOB_STATUSES = ["pending", "running", "retry", "done", "failed"] as const
export type HostingProvisionJobStatus = (typeof HOSTING_PROVISION_JOB_STATUSES)[number]

export interface IHostingProvisionJob extends Document {
  orderId: Schema.Types.ObjectId | string
  status: HostingProvisionJobStatus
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

const hostingProvisionJobSchema = new Schema<IHostingProvisionJob>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "HostingOrder", required: true, unique: true },
    status: { type: String, enum: HOSTING_PROVISION_JOB_STATUSES, default: "pending", index: true },
    attempt: { type: Number, default: 0 },
    runAfter: { type: Date, default: Date.now, index: true },
    leaseUntil: { type: Date, default: null, index: true },
    workerId: { type: String, default: null },
    startedAt: { type: Date, default: null },
    lastStep: { type: String, default: null },
    error: { type: String, default: null },
  },
  { timestamps: true, versionKey: false, collection: "hosting_provision_jobs" }
)

hostingProvisionJobSchema.index({ status: 1, runAfter: 1 })
hostingProvisionJobSchema.index({ status: 1, leaseUntil: 1 })

export const HostingProvisionJob = registerModel<IHostingProvisionJob>(
  "HostingProvisionJob",
  hostingProvisionJobSchema
)
