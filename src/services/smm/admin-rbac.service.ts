import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { User } from "@/models/user.model"
import { SmmAdminAssignment } from "@/models/smm-admin-assignment.model"
import { canAssignSmmAdminRole, canSmmAdminAccess, type SmmAdminPermission, type SmmAdminRole } from "@/lib/smm/admin-rbac"
const idPattern = /^[a-f0-9]{24}$/i
function oid(id: string) { if (!idPattern.test(id)) throw new TRPCError({ code: "BAD_REQUEST", message: "ID không hợp lệ" }); return new Types.ObjectId(id) }

/** RBAC only restricts existing administrators. No changes to any other VNHOST route. */
export async function assertSmmAdminPermission(userId: string, permission: SmmAdminPermission) {
  await connectDB()
  const [user, assignment] = await Promise.all([
    User.findById(oid(userId)).select("admin banned").lean(),
    SmmAdminAssignment.findOne({ userId: oid(userId) }).select("role").lean(),
  ])
  if (user?.admin !== 1 || user.banned === 1 || !canSmmAdminAccess(true, assignment?.role ?? null, permission)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Bạn không có quyền SMM phù hợp" })
  }
  return { role: assignment?.role ?? "OWNER" }
}

export async function listSmmAdminAssignments(actorId: string) {
  await assertSmmAdminPermission(actorId, "access.manage")
  const assignments = await SmmAdminAssignment.find().sort({ updatedAt: -1 }).limit(100).lean()
  return assignments.map(a => ({ userId: String(a.userId), role: a.role,
    assignedBy: String(a.assignedBy), updatedAt: a.updatedAt }))
}

/** Explicit role assignment; cannot promote non-admins or assign/modify oneself. */
export async function assignSmmAdminRole(actorId: string, targetId: string, role: SmmAdminRole) {
  const { role: actorRole } = await assertSmmAdminPermission(actorId, "access.manage")
  await connectDB()
  const target = await User.findById(oid(targetId)).select("admin banned").lean()
  if (!canAssignSmmAdminRole(true, actorRole, target?.admin === 1 && target.banned !== 1,
    actorId, targetId, role)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Không được gán vai trò SMM cho tài khoản này" })
  }
  const record = await SmmAdminAssignment.findOneAndUpdate({ userId: oid(targetId) },
    { $set: { role, assignedBy: oid(actorId) } }, { upsert: true, new: true, runValidators: true })
  if (!record) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không lưu được vai trò" })
  return { userId: String(record.userId), role: record.role }
}
