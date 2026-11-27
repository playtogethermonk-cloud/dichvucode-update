import { randomBytes } from "node:crypto"
import { resolveTxt } from "node:dns/promises"
import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { childAccent, childBrand, childPanelEnabled, dnsProofMatches, dnsProofName,
  normalizeChildDomain, normalizeChildSlug, type SmmTenantAccent } from "@/lib/smm/child-panel"
import { SmmTenant } from "@/models/smm-tenant.model"
import { assertSmmAdminPermission } from "@/services/smm/admin-rbac.service"
const oid = (id: string) => new Types.ObjectId(id)
function ensureEnabled() {
  if (!childPanelEnabled(process.env.SMM_CHILD_PANEL_ENABLED)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Child Panel chưa được bật" })
}
function publicTenant(row: { _id: unknown; slug: string; brandName: string; accent: string; domain: string; state: string; verifiedAt?: Date | null; proofToken?: string; tlsStatus?: string | null; cloudflareStatus?: string | null }) {
  return { id: String(row._id), slug: row.slug, brandName: row.brandName, accent: row.accent,
    domain: row.domain, state: row.state, tlsStatus: row.tlsStatus ?? null, cloudflareStatus: row.cloudflareStatus ?? null,
    cnameTarget: process.env.SMM_CHILD_SAAS_CNAME_TARGET || null, verifiedAt: row.verifiedAt?.toISOString() ?? null,
    dnsRecord: dnsProofName(row.domain), dnsValue: row.proofToken ? `vnhost-smm=${row.proofToken}` : null }
}
export async function mySmmTenant(ownerId: string) {
  if (!childPanelEnabled(process.env.SMM_CHILD_PANEL_ENABLED)) return { enabled: false, tenant: null }
  await connectDB()
  const row = await SmmTenant.findOne({ ownerId: oid(ownerId) }).select("+proofToken").lean()
  return { enabled: true, tenant: row ? publicTenant(row) : null }
}
/** One panel per owner; changing domain invalidates previous DNS verification. Never provisions DNS/SSL. */
export async function saveMySmmTenant(ownerId: string, input: { slug: string; brandName: string; accent: SmmTenantAccent; domain: string }) {
  ensureEnabled()
  const slug = normalizeChildSlug(input.slug)
  const brandName = childBrand(input.brandName)
  const domain = normalizeChildDomain(input.domain)
  const accent = childAccent(input.accent)
  await connectDB()
  const owner = oid(ownerId)
  try {
    const current = await SmmTenant.findOne({ ownerId: owner }).select("+proofToken")
    if (current?.state === "SUSPENDED") throw new TRPCError({ code: "FORBIDDEN", message: "Child Panel đã bị tạm dừng" })
    if (current) {
      const domainChanged = current.domain !== domain
      if (domainChanged && (current.cloudflareCustomHostnameId ||
          ["PROVISIONING", "TLS_PENDING", "ACTIVE"].includes(current.state))) {
        throw new TRPCError({ code: "CONFLICT", message: "Tên miền đã phát hành TLS; cần admin tháo Cloudflare trước khi thay tên miền" })
      }
      const change = { slug, brandName, domain, accent, ...(domainChanged ? {
        proofToken: randomBytes(24).toString("hex"), state: "PENDING_DOMAIN" as const,
        verifiedAt: null, cloudflareStatus: null, tlsStatus: null, provisionToken: null,
      } : {}) }
      const row = await SmmTenant.findOneAndUpdate({ _id: current._id, ownerId: owner, state: { $ne: "SUSPENDED" },
        ...(domainChanged ? { domain: current.domain } : {}) }, { $set: change }, { new: true, runValidators: true }).select("+proofToken")
      if (!row) throw new TRPCError({ code: "CONFLICT", message: "Cấu hình đã thay đổi, vui lòng tải lại" })
      return publicTenant(row)
    }
    const row = await SmmTenant.create({ ownerId: owner, slug, brandName, domain, accent,
      proofToken: randomBytes(24).toString("hex"), state: "PENDING_DOMAIN", verifiedAt: null })
    return publicTenant(row)
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new TRPCError({ code: "CONFLICT", message: "Tên panel hoặc tên miền đã có người dùng" })
    throw error
  }
}
export async function verifyMySmmTenantDomain(ownerId: string) {
  ensureEnabled()
  await connectDB()
  const row = await SmmTenant.findOne({ ownerId: oid(ownerId), state: "PENDING_DOMAIN" }).select("+proofToken")
  if (!row) throw new TRPCError({ code: "BAD_REQUEST", message: "Không có tên miền cần xác minh" })
  let records: string[][]
  try { records = await resolveTxt(dnsProofName(row.domain)) }
  catch { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chưa tìm thấy DNS TXT xác minh" }) }
  if (!dnsProofMatches(records, row.proofToken)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "DNS TXT không khớp" })
  const verifiedAt = new Date()
  const updated = await SmmTenant.findOneAndUpdate({ _id: row._id, ownerId: oid(ownerId), domain: row.domain,
    proofToken: row.proofToken, state: "PENDING_DOMAIN" }, { $set: { state: "VERIFIED", verifiedAt } },
  { new: true, runValidators: true }).select("+proofToken")
  if (!updated) throw new TRPCError({ code: "CONFLICT", message: "Tên miền đã thay đổi" })
  return publicTenant(updated)
}
export async function adminListChildPanels(adminId: string) {
  ensureEnabled()
  await assertSmmAdminPermission(adminId, "tenant.review")
  await connectDB()
  const rows = await SmmTenant.find().select("ownerId slug brandName accent domain state verifiedAt updatedAt")
    .sort({ updatedAt: -1 }).limit(100).lean()
  return rows.map(row => ({ id: String(row._id), ownerId: String(row.ownerId), slug: row.slug,
    brandName: row.brandName, domain: row.domain, state: row.state,
    verifiedAt: row.verifiedAt?.toISOString() ?? null }))
}
export async function adminSuspendChildPanel(adminId: string, tenantId: string) {
  ensureEnabled()
  await assertSmmAdminPermission(adminId, "tenant.review")
  await connectDB()
  const row = await SmmTenant.findOneAndUpdate({ _id: oid(tenantId), state: { $ne: "SUSPENDED" } },
    { $set: { state: "SUSPENDED", suspendedBy: oid(adminId) } }, { new: true })
  return { suspended: Boolean(row) }
}
