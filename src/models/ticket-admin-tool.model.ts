import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"

/** Reuses existing Ticket; internal notes must never be included in user ticket API. */
export interface ITicketInternalNote extends Document {
  ticketId: mongoose.Types.ObjectId
  adminId: mongoose.Types.ObjectId
  content: string
  createdAt: Date
}
const noteSchema = new Schema<ITicketInternalNote>({
  ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
  adminId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  content: { type: String, required: true, maxlength: 1500 },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: "ticket_internal_notes" })
noteSchema.index({ ticketId: 1, createdAt: -1 })
export const TicketInternalNote = registerModel<ITicketInternalNote>("TicketInternalNote", noteSchema)

export interface ITicketQuickReply extends Document {
  label: string
  content: string
  active: boolean
  updatedBy: mongoose.Types.ObjectId
}
const replySchema = new Schema<ITicketQuickReply>({
  label: { type: String, required: true, trim: true, maxlength: 80 },
  content: { type: String, required: true, maxlength: 2000 },
  active: { type: Boolean, default: true, index: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true, collection: "ticket_quick_replies" })
replySchema.index({ active: 1, label: 1 })
export const TicketQuickReply = registerModel<ITicketQuickReply>("TicketQuickReply", replySchema)
