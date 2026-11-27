import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/**
 * Production API only: durable per-customer UTC-day quota. This counter records
 * committed *reservations*, not supplier invoices. A refund never resets it;
 * otherwise a reseller could recycle the same day's budget indefinitely.
 * The quota increment happens inside the SAME MongoDB transaction as wallet
 * reserve, SMM order, RESERVE journal and supplier outbox creation.
 */
export interface ISmmApiSpendWindow extends Document {
  userId: mongoose.Types.ObjectId
  dayStart: Date
  spentVnd: number
  orderCount: number
}

const schema = new Schema<ISmmApiSpendWindow>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  dayStart: { type: Date, required: true },
  spentVnd: { type: Number, required: true, min: 0, default: 0 },
  orderCount: { type: Number, required: true, min: 0, default: 0 },
}, { timestamps: true, collection: "smm_api_spend_windows" })

schema.index({ userId: 1, dayStart: 1 }, { unique: true })
export const SmmApiSpendWindow = registerModel<ISmmApiSpendWindow>("SmmApiSpendWindow", schema)
