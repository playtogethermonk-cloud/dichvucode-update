import mongoose, { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { SMM_ADMIN_ROLES, type SmmAdminRole } from "@/lib/smm/admin-rbac"
/** Grants ONLY restrict already-existing VNHOST admins; never elevate regular users. */
export interface ISmmAdminAssignment extends Document {
  userId: mongoose.Types.ObjectId
  role: SmmAdminRole
  assignedBy: mongoose.Types.ObjectId
  updatedAt: Date
}
const schema = new Schema<ISmmAdminAssignment>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  role: { type: String, enum: SMM_ADMIN_ROLES, required: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true, collection: "smm_admin_assignments" })
export const SmmAdminAssignment = registerModel<ISmmAdminAssignment>("SmmAdminAssignment", schema)
