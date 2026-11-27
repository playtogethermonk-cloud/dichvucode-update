import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** One all-or-nothing upfront reservation for A01/A02/A03. Child orders use
 * the normal SMM live financial ledger and dispatch outbox, not a second wallet. */
export interface ISmmLiveBatch extends Document {
  userId: mongoose.Types.ObjectId
  serviceId: mongoose.Types.ObjectId
  clientBatchKey: string
  fingerprint: string
  orderIds: mongoose.Types.ObjectId[]
  totalReservedVnd: number
  lineCount: number
  status: "RESERVED" | "CANCELED"
  createdAt: Date
}
const schema = new Schema<ISmmLiveBatch>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  serviceId: { type: Schema.Types.ObjectId, ref: "SmmService", required: true },
  clientBatchKey: { type: String, required: true, maxlength: 100 },
  fingerprint: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  orderIds: { type: [Schema.Types.ObjectId], required: true, default: [] },
  totalReservedVnd: { type: Number, required: true, min: 1 },
  lineCount: { type: Number, required: true, min: 1, max: 200 },
  status: { type: String, enum: ["RESERVED", "CANCELED"], required: true, default: "RESERVED" },
}, { timestamps: true, collection: "smm_live_batches" })
schema.index({ userId: 1, clientBatchKey: 1 }, { unique: true })
export const SmmLiveBatch = registerModel<ISmmLiveBatch>("SmmLiveBatch", schema)
