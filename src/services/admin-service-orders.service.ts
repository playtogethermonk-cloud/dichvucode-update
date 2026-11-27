import { HostingOrder, VpsOrder } from "@/models/service-order.model"
import { HostingProvisionJob } from "@/models/hosting-provision-job.model"
import { VpsProvisionJob } from "@/models/vps-provision-job.model"
import { User } from "@/models/user.model"
import { ProvisioningRecovery } from "@/models/provisioning-recovery.model"
type ServiceType = "hosting" | "vps"
type ListInput = {
  page: number
  limit: number
  serviceType?: ServiceType
  status?: string
  provisioningState?: string
}
function clean(value: unknown): unknown {
  if (value instanceof Date)
    return value.toISOString()
  if (Array.isArray(value))
    return value.map(clean)
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, clean(item)]))
  }
  return value
}
function orderProjection(order: any, serviceType: ServiceType, user?: any) {
  return clean({
    id: String(order._id),
    serviceType,
    userId: String(order.userId),
    username: user?.username ?? null,
    email: user?.email ?? null,
    productId: serviceType === "hosting" ? order.packageId : order.vpsId,
    domainName: serviceType === "hosting" ? order.domainName : null,
    provider: serviceType === "hosting" ? order.provider : order.site,
    remoteId: serviceType === "vps" ? order.remoteId : null,
    status: order.status,
    paymentStatus: order.paymentStatus,
    provisioningState: order.provisioningState,
    total: serviceType === "hosting" ? order.total : order.totalPrice,
    billingCycle: serviceType === "hosting" ? `${order.month} tháng` : order.billingCycle,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  })
}
export async function listAdminServiceOrders(input: ListInput) {
  const skip = (input.page - 1) * input.limit
  const hostingQuery: Record<string, unknown> = {}
  const vpsQuery: Record<string, unknown> = {}
  if (input.status) {
    hostingQuery.status = input.status
    vpsQuery.status = input.status
  }
  if (input.provisioningState) {
    hostingQuery.provisioningState = input.provisioningState
    vpsQuery.provisioningState = input.provisioningState
  }
  const includeHosting = !input.serviceType || input.serviceType === "hosting"
  const includeVps = !input.serviceType || input.serviceType === "vps"
  const [hostingRows, vpsRows, hostingTotal, vpsTotal] = await Promise.all([
    includeHosting ? HostingOrder.find(hostingQuery).sort({ createdAt: -1 }).skip(skip).limit(input.limit).lean() : [],
    includeVps ? VpsOrder.find(vpsQuery).sort({ createdAt: -1 }).skip(skip).limit(input.limit).lean() : [],
    includeHosting ? HostingOrder.countDocuments(hostingQuery) : 0,
    includeVps ? VpsOrder.countDocuments(vpsQuery) : 0,
  ])
  const rows = [
    ...hostingRows.map((order) => orderProjection(order, "hosting")),
    ...vpsRows.map((order) => orderProjection(order, "vps")),
  ].sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, input.limit)
  const userIds = [...new Set(rows.map((row: any) => row.userId))]
  const users = await User.find({ _id: { $in: userIds } }).select("username email").lean()
  const userMap = new Map(users.map((user: any) => [String(user._id), user]))
  const result = rows.map((row: any) => ({ ...row, username: userMap.get(row.userId)?.username ?? null, email: userMap.get(row.userId)?.email ?? null }))
  return { items: result, total: hostingTotal + vpsTotal, page: input.page, limit: input.limit, pages: Math.ceil((hostingTotal + vpsTotal) / input.limit) }
}
export async function getAdminServiceProvisionSummary() {
  const statuses = ["pending", "running", "retry", "done", "failed"] as const
  const [hosting, vps] = await Promise.all([
    Promise.all(statuses.map(async (status) => [status, await HostingProvisionJob.countDocuments({ status })] as const)),
    Promise.all(statuses.map(async (status) => [status, await VpsProvisionJob.countDocuments({ status })] as const)),
  ])
const byStatus = Object.fromEntries(statuses.map((status) => [status, (Object.fromEntries(hosting) as any)[status] + (Object.fromEntries(vps) as any)[status]]))
  const [hostingRecovery, vpsRecoveryRecords, vpsUnknownOutcome, queuedHosting, queuedVps] = await Promise.all([
    HostingOrder.countDocuments({ provisioningState: "provider_created_db_pending" }),
ProvisioningRecovery.countDocuments({ kind: { $in: ["vps", "vps_action"] }, status: { $in: ["provider_created_db_pending", "provider_applied_db_pending", "processing", "failed", "retry_failed"] } }),
    // A timeout/5xx after provider submission is not a confirmed failure. These orders
    // deliberately retain the debit and must appear in the admin reconciliation count.
    VpsOrder.countDocuments({ provisioningState: "reconciliation_required" }),
    HostingOrder.countDocuments({ provisioningState: "queued" }),
    VpsOrder.countDocuments({ provisioningState: "queued" }),
  ])
  const vpsRecovery = vpsRecoveryRecords + vpsUnknownOutcome
return { byStatus, recoveryRequired: hostingRecovery + vpsRecovery, queuedOrders: queuedHosting + queuedVps, recovery: { hosting: hostingRecovery, vps: vpsRecovery, vpsUnknownOutcome } }
}
export async function listAdminServiceProvisionJobs(input: {
  page: number
  limit: number
  status?: string
}) {
  const query = input.status ? { status: input.status } : {}
  const skip = (input.page - 1) * input.limit
  const [hosting, vps, hostingTotal, vpsTotal] = await Promise.all([
    HostingProvisionJob.find(query).sort({ updatedAt: -1 }).skip(skip).limit(input.limit).lean(),
    VpsProvisionJob.find(query).sort({ updatedAt: -1 }).skip(skip).limit(input.limit).lean(),
    HostingProvisionJob.countDocuments(query),
    VpsProvisionJob.countDocuments(query),
  ])
  const items = [
...hosting.map((job: any) => ({ id: String(job._id), serviceType: "hosting", orderId: String(job.orderId), status: job.status, attempt: job.attempt, lastStep: job.lastStep, error: job.error, runAfter: job.runAfter, updatedAt: job.updatedAt })),
...vps.map((job: any) => ({ id: String(job._id), serviceType: "vps", orderId: String(job.orderId), status: job.status, attempt: job.attempt, lastStep: job.lastStep, error: job.error, runAfter: job.runAfter, updatedAt: job.updatedAt })),
  ].sort((a: any, b: any) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, input.limit)
return { items: clean(items), total: hostingTotal + vpsTotal, page: input.page, limit: input.limit, pages: Math.ceil((hostingTotal + vpsTotal) / input.limit) }
}
