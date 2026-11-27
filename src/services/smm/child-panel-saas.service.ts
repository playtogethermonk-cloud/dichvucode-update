import { randomUUID } from "node:crypto"
import { resolveCname, resolveTxt } from "node:dns/promises"
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { dnsProofMatches, dnsProofName, normalizeChildDomain } from "@/lib/smm/child-panel"
import { SmmTenant } from "@/models/smm-tenant.model"

interface CfHostname { id: string; hostname: string; status?: string; ssl?: { status?: string } }
function config() {
  if (process.env.SMM_CHILD_PANEL_ENABLED !== "true" || process.env.SMM_CHILD_SAAS_ENABLED !== "true") throw new Error("Child SaaS chưa được kích hoạt")
  const token = process.env.SMM_CLOUDFLARE_SAAS_TOKEN
  const zone = process.env.SMM_CLOUDFLARE_SAAS_ZONE_ID
  const target = process.env.SMM_CHILD_SAAS_CNAME_TARGET
  if (!token || token.length < 32 || !zone || !/^[a-f0-9]{32}$/.test(zone) || !target) throw new Error("Cloudflare SaaS chưa cấu hình đầy đủ")
  return { token, zone, target: normalizeChildDomain(target) }
}
async function cfRequest(path: string, token: string, method: "GET" | "POST", body?: unknown): Promise<CfHostname> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    // Fixed Cloudflare API authority; no tenant-supplied URL or redirect target.
    const response = await fetch(`https://api.cloudflare.com/client/v4/${path}`, {
      method, redirect: "error", signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    if (!response.ok) throw new Error("Cloudflare từ chối yêu cầu TLS")
    const payload: unknown = await response.json()
    const data = payload as { success?: unknown; result?: CfHostname }
    if (data.success !== true || !data.result ||
        typeof data.result.id !== "string" || typeof data.result.hostname !== "string") throw new Error("Cloudflare trả dữ liệu TLS không hợp lệ")
    return data.result
  } finally { clearTimeout(timer) }
}
async function proofStillValid(domain: string, token: string) {
  const records = await resolveTxt(dnsProofName(domain))
  if (!dnsProofMatches(records, token)) throw new Error("TXT xác minh tên miền đã mất")
}
async function cnameMatches(domain: string, expected: string) {
  try { return (await resolveCname(domain)).some(c => c.toLowerCase().replace(/\.$/, "") === expected) }
  catch { return false }
}
/** Owner must have completed DNS TXT verification before any Cloudflare write.
 * PROVISIONING is a durable no-retry fence if a network response is ambiguous. */
export async function provisionChildPanelTls(ownerId: string) {
  const cfg = config()
  await connectDB()
  const owner = new Types.ObjectId(ownerId)
  const current = await SmmTenant.findOne({ ownerId: owner, state: "VERIFIED" }).select("+proofToken").lean()
  if (!current) throw new Error("Tên miền chưa xác minh hoặc đang được phát hành")
  await proofStillValid(current.domain, current.proofToken)
  const provisionToken = randomUUID()
  const claimed = await SmmTenant.findOneAndUpdate({ _id: current._id, ownerId: owner,
    domain: current.domain, proofToken: current.proofToken, state: "VERIFIED",
    cloudflareCustomHostnameId: null }, { $set: { state: "PROVISIONING", provisionToken } }, { new: true })
  if (!claimed) throw new Error("Cấu hình vừa thay đổi; không phát hành TLS lần hai")
  // Never retry this POST blindly: Cloudflare may have accepted it before a timeout.
  const result = await cfRequest(`zones/${cfg.zone}/custom_hostnames`, cfg.token, "POST", {
    hostname: current.domain, ssl: { method: "http", type: "dv" },
  })
  if (result.hostname !== current.domain) throw new Error("Phản hồi Cloudflare lệch tên miền; yêu cầu admin đối soát")
  const saved = await SmmTenant.findOneAndUpdate({ _id: current._id, ownerId: owner,
    domain: current.domain, state: "PROVISIONING", provisionToken },
  { $set: { cloudflareCustomHostnameId: result.id, cloudflareStatus: result.status ?? "pending",
    tlsStatus: result.ssl?.status ?? "pending", state: "TLS_PENDING" }, $unset: { provisionToken: "" } }, { new: true })
  if (!saved) throw new Error("Cloudflare có thể đã phát hành; yêu cầu admin đối soát trước khi tiếp tục")
  return { state: saved.state, domain: saved.domain, cnameTarget: cfg.target, tlsStatus: saved.tlsStatus }
}

export async function refreshChildPanelTls(ownerId: string) {
  const cfg = config()
  await connectDB()
  const owner = new Types.ObjectId(ownerId)
  const tenant = await SmmTenant.findOne({ ownerId: owner, state: { $in: ["TLS_PENDING", "ACTIVE"] },
    cloudflareCustomHostnameId: { $type: "string" } }).lean()
  if (!tenant?.cloudflareCustomHostnameId) throw new Error("Chưa có TLS để kiểm tra")
  const result = await cfRequest(`zones/${cfg.zone}/custom_hostnames/${encodeURIComponent(tenant.cloudflareCustomHostnameId)}`, cfg.token, "GET")
  if (result.id !== tenant.cloudflareCustomHostnameId || result.hostname !== tenant.domain) {
    throw new Error("Chứng chỉ Cloudflare không khớp tenant")
  }
  const dnsValid = await cnameMatches(tenant.domain, cfg.target)
  const active = result.status === "active" && result.ssl?.status === "active" && dnsValid
  const state = active ? "ACTIVE" : "TLS_PENDING"
  const saved = await SmmTenant.findOneAndUpdate({ _id: tenant._id, ownerId: owner, domain: tenant.domain,
    state: { $in: ["TLS_PENDING", "ACTIVE"] }, cloudflareCustomHostnameId: result.id },
  { $set: { state, cloudflareStatus: result.status ?? "unknown", tlsStatus: result.ssl?.status ?? "unknown" } }, { new: true })
  if (!saved) throw new Error("Tenant đã đổi trạng thái")
  return { domain: saved.domain, state: saved.state, dnsValid, tlsStatus: saved.tlsStatus,
    cloudflareStatus: saved.cloudflareStatus, cnameTarget: cfg.target }
}
