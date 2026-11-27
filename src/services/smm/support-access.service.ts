import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { User } from "@/models/user.model"
import { SmmOrder } from "@/models/smm-order.model"
import { SmmSupportGrant } from "@/models/smm-support-grant.model"
import { SmmSupportViewAudit } from "@/models/smm-support-view-audit.model"
import { assertSmmAdminPermission } from "@/services/smm/admin-rbac.service"
import { SMM_SUPPORT_APPROVAL_MS, SMM_SUPPORT_AUDIT_RETENTION_MS, SMM_SUPPORT_REQUEST_MS,
  buildSmmSupportSummary, supportAccessEnabled, supportGrantActive, supportReason } from "@/lib/smm/support-access"
const oid = (id: string) => new Types.ObjectId(id)
function enabled() {
  if (!supportAccessEnabled(process.env.SMM_SUPPORT_ACCESS_ENABLED)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Hỗ trợ có ủy quyền chưa được bật" })
}
const id = (value: unknown) => String(value)
function brief(row: { _id: unknown; userId: unknown; adminId: unknown; status: string; reason: string; createdAt: Date;
  requestExpiresAt: Date; approvedUntil?: Date | null; auditEvents: Array<{ action: string; at: Date }> }) {
  return { id: id(row._id), userId: id(row.userId), adminId: id(row.adminId), status: row.status,
    reason: row.reason, createdAt: row.createdAt.toISOString(), requestExpiresAt: row.requestExpiresAt.toISOString(),
    approvedUntil: row.approvedUntil?.toISOString() ?? null,
    audit: row.auditEvents.slice(-8).map(a => ({ action: a.action, at: a.at.toISOString() })) }
}
/** Admin may request, but cannot approve the request for a customer. */
export async function adminRequestSmmSupport(adminId: string, userId: string, message: string) {
  enabled()
  await assertSmmAdminPermission(adminId, "support.view")
  if (adminId === userId) throw new TRPCError({ code: "BAD_REQUEST", message: "Không tự cấp hỗ trợ cho chính mình" })
  const reason = supportReason(message)
  await connectDB()
  const user = await User.exists({ _id: oid(userId), banned: { $ne: 1 } })
  if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy người dùng" })
  const now = new Date()
  // Expired pending grants are not silently treated as consent.
  await SmmSupportGrant.updateMany({ adminId: oid(adminId), userId: oid(userId), status: "PENDING",
    requestExpiresAt: { $lte: now } }, { $set: { status: "EXPIRED" } })
  const open = await SmmSupportGrant.findOne({ adminId: oid(adminId), userId: oid(userId), status: "PENDING",
    requestExpiresAt: { $gt: now } })
  if (open) return brief(open)
  try {
    const row = await SmmSupportGrant.create({ adminId: oid(adminId), userId: oid(userId), reason,
      status: "PENDING", requestExpiresAt: new Date(now.getTime() + SMM_SUPPORT_REQUEST_MS), approvedUntil: null,
      purgeAfter: new Date(now.getTime() + SMM_SUPPORT_AUDIT_RETENTION_MS),
      auditEvents: [{ actorId: oid(adminId), action: "REQUESTED", at: now }] })
    return brief(row)
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const winner = await SmmSupportGrant.findOne({ adminId: oid(adminId), userId: oid(userId), status: "PENDING", requestExpiresAt: { $gt: now } })
      if (winner) return brief(winner)
    }
    throw error
  }
}
export async function listMySmmSupportGrants(userId: string) {
  if (!supportAccessEnabled(process.env.SMM_SUPPORT_ACCESS_ENABLED)) return { enabled: false, requests: [], views: [] }
  await connectDB()
  const [rows, views] = await Promise.all([
    SmmSupportGrant.find({ userId: oid(userId) }).sort({ createdAt: -1 }).limit(30).lean(),
    SmmSupportViewAudit.find({ userId: oid(userId) }).select("grantId adminId viewedAt")
      .sort({ viewedAt: -1 }).limit(30).lean(),
  ])
  return { enabled: true, requests: rows.map(brief), views: views.map(v => ({
    grantId: String(v.grantId), adminId: String(v.adminId), viewedAt: v.viewedAt.toISOString(),
  })) }
}
export async function adminListSmmSupportGrants(adminId: string) {
  enabled()
  await assertSmmAdminPermission(adminId, "support.view")
  await connectDB()
  const rows = await SmmSupportGrant.find({ adminId: oid(adminId) }).sort({ createdAt: -1 }).limit(40).lean()
  return rows.map(brief)
}
/** Atomic state change and embedded audit event; no JWT/session changes and no impersonation. */
export async function decideMySmmSupportGrant(userId: string, grantId: string, decision: "APPROVE" | "DENY" | "REVOKE") {
  enabled()
  await connectDB()
  const now = new Date()
  const query = decision === "REVOKE"
    ? { $or: [{ status: "PENDING", requestExpiresAt: { $gt: now } },
      { status: "APPROVED", approvedUntil: { $gt: now } }] }
    : { status: "PENDING", requestExpiresAt: { $gt: now } }
  const status = decision === "APPROVE" ? "APPROVED" : decision === "DENY" ? "DENIED" : "REVOKED"
  const row = await SmmSupportGrant.findOneAndUpdate({ _id: oid(grantId), userId: oid(userId), ...query }, {
    $set: { status, ...(decision === "APPROVE" ? { approvedUntil: new Date(now.getTime() + SMM_SUPPORT_APPROVAL_MS) } : { approvedUntil: null }) },
    $push: { auditEvents: { actorId: oid(userId), action: decision === "APPROVE" ? "APPROVED" : decision === "DENY" ? "DENIED" : "REVOKED", at: now } },
  }, { new: true, runValidators: true })
  if (!row) throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu đã được xử lý hoặc hết hạn" })
  return brief(row)
}
/** Returns a deliberately narrow summary. Each view is logged before release and checked again for revocation. */
export async function adminViewSmmSupportSummary(adminId: string, grantId: string) {
  enabled()
  await assertSmmAdminPermission(adminId, "support.view")
  await connectDB()
  const now = new Date()
  const query = { _id: oid(grantId), adminId: oid(adminId), status: "APPROVED", approvedUntil: { $gt: now } }
  const grant = await SmmSupportGrant.findOne(query).lean()
  if (!grant || !supportGrantActive({ status: grant.status, adminId: id(grant.adminId), userId: id(grant.userId),
    requestExpiresAt: grant.requestExpiresAt, approvedUntil: grant.approvedUntil }, adminId, now)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Chưa có chấp thuận hợp lệ" })
  }
  // Fail closed if the audit write fails.
  await SmmSupportViewAudit.create({ grantId: grant._id, adminId: oid(adminId), userId: grant.userId,
    viewedAt: new Date(), purgeAfter: new Date(Date.now() + SMM_SUPPORT_AUDIT_RETENTION_MS) })
  const [user, total, rows] = await Promise.all([
    User.findById(grant.userId).select("username banned").lean(),
    SmmOrder.countDocuments({ userId: grant.userId }),
    SmmOrder.find({ userId: grant.userId }).select("status createdAt").sort({ createdAt: -1 }).limit(5).lean(),
  ])
  if (!user || user.banned === 1 || !await SmmSupportGrant.exists({ _id: grant._id, adminId: oid(adminId),
    status: "APPROVED", approvedUntil: { $gt: new Date() } })) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Phiên hỗ trợ đã bị thu hồi hoặc hết hạn" })
  }
  return buildSmmSupportSummary({ username: user.username, count: total,
    orders: rows.map(row => ({ id: String(row._id), status: row.status, createdAt: new Date((row as typeof row & { createdAt: Date }).createdAt) })) })
}
