import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
/** P4 scheduler structure reserved; no job dispatcher until P4. */
export interface ISmmJob extends Document {
  orderId: mongoose.Types.ObjectId
  jobType: string
  sequence: number
  dueAt: Date
  leaseUntil?: Date | null
  attempts: number
  status: string
}
const schema = new Schema<ISmmJob>({
  orderId: { type: Schema.Types.ObjectId, ref: "SmmOrder", required: true },
  jobType: { type: String, enum: ["DISPATCH", "STATUS", "REFILL", "SCHEDULE", "DRIPFEED"], required: true },
  sequence: { type: Number, default: 0, min: 0 },
  dueAt: { type: Date, required: true },
  leaseUntil: { type: Date, default: null },
  attempts: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ["PENDING", "RUNNING", "DONE", "UNKNOWN", "FAILED"], default: "PENDING" },
}, { timestamps: true, collection: "smm_jobs" })
schema.index({ orderId: 1, jobType: 1, sequence: 1 }, { unique: true })
schema.index({ status: 1, dueAt: 1, leaseUntil: 1 })
export const SmmJob = registerModel<ISmmJob>("SmmJob", schema)
