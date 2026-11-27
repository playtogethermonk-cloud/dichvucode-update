import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

export const VPS_ACTION_JOB_STATUSES = ["pending", "running", "completed", "failed", "unknown"] as const
export type VpsActionJobStatus = (typeof VPS_ACTION_JOB_STATUSES)[number]
export type VpsPowerAction = "on" | "off" | "restart"

export interface IVpsActionJob extends Document {
  orderId: Schema.Types.ObjectId | string
  userId: Schema.Types.ObjectId | string
  provider: string
  remoteId: string
  action: VpsPowerAction
  requestKey: string
  /** Unique lock key while a command is unresolved; unset on terminal result. */
  activeKey?: string
  expiresAt?: Date | null
  status: VpsActionJobStatus
  workerId: string | null
  leaseUntil: Date | null
  runAfter: Date
  attempt: number
  message: string | null
  error: string | null
  providerStatus: number | null
  startedAt: Date | null
  finishedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const vpsActionJobSchema = new Schema<IVpsActionJob>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "VpsOrder", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, required: true, trim: true },
    remoteId: { type: String, required: true, trim: true },
    action: { type: String, enum: ["on", "off", "restart"], required: true },
    requestKey: { type: String, required: true, trim: true },
    activeKey: { type: String, trim: true, default: undefined },
    expiresAt: { type: Date, default: null },
    status: { type: String, enum: VPS_ACTION_JOB_STATUSES, default: "pending", index: true },
    workerId: { type: String, default: null },
    leaseUntil: { type: Date, default: null, index: true },
    runAfter: { type: Date, default: Date.now, index: true },
    attempt: { type: Number, default: 0 },
    message: { type: String, default: null },
    error: { type: String, default: null },
    providerStatus: { type: Number, default: null },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false, collection: "vps_action_jobs" }
)

vpsActionJobSchema.index({ userId: 1, requestKey: 1 }, { unique: true })
vpsActionJobSchema.index({ status: 1, runAfter: 1, createdAt: 1 })
vpsActionJobSchema.index({ status: 1, leaseUntil: 1 })
// At most one unresolved power command per VPS. A sparse unique key avoids relying
// on partial-index operators that may differ between MongoDB server versions.
vpsActionJobSchema.index({ activeKey: 1 }, { unique: true, sparse: true })
// Retain unresolved jobs indefinitely; expire only completed/failed audit records.
vpsActionJobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

export const VpsActionJob = registerModel<IVpsActionJob>("VpsActionJob", vpsActionJobSchema)

let indexesReady: Promise<unknown> | null = null
/** Ensure the unique active-command lock and TTL indexes exist before accepting jobs. */
export async function ensureVpsActionJobIndexes(): Promise<void> {
  if (!indexesReady) {
    indexesReady = VpsActionJob.createIndexes().catch((error) => {
      indexesReady = null
      throw error
    })
  }
  await indexesReady
}
