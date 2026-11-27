import { randomBytes } from "node:crypto"
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { buildDomainHostingUsername } from "@/lib/hosting-username"
import { HostingOrder } from "@/models/service-order.model"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { HostingProvisionJob } from "@/models/hosting-provision-job.model"
import { HostingUsernameReservation } from "@/models/hosting-username-reservation.model"
import { ProvisioningRecovery } from "@/models/provisioning-recovery.model"
import { decryptValue, encryptValue } from "@/lib/encryption"
import { logger } from "@/lib/logger"
import { isProviderProvisioningEnabled } from "@/lib/service-commerce-flags"
import { loadWhmCredentials, createHosting, getWhmDomainInfo, checkWhmUsernameExists, whmMessage, whmSucceeded } from "@/services/providers/whm.client"
import { User } from "@/models/user.model"
import { recordProvisioningRecovery } from "@/services/provisioning-recovery.service"
import { dispatchApiWebhookEvent } from "@/services/api-webhook.service"
const LEASE_MS = 240000
const MAX_ATTEMPTS = 3
let usernameReservationIndexesPromise: Promise<void> | null = null
async function ensureUsernameReservationIndexes(): Promise<void> {
  if (!usernameReservationIndexesPromise) {
    usernameReservationIndexesPromise = HostingUsernameReservation.createIndexes()
      .then(() => undefined)
      .catch((error: unknown) => {
        usernameReservationIndexesPromise = null
        throw error
      })
  }
  await usernameReservationIndexesPromise
}
export async function enqueueHostingProvision(orderId: Types.ObjectId | string): Promise<void> {
  const oid = typeof orderId === "string" ? new Types.ObjectId(orderId) : orderId
  await HostingProvisionJob.updateOne({ orderId: oid }, {
    $setOnInsert: {
      orderId: oid, status: "pending", attempt: 0, error: null, leaseUntil: null, workerId: null, runAfter: new Date(),
    },
  }, { upsert: true })
}
export async function reconcileHostingProvisionQueue(): Promise<number> {
  await connectDB()
  const recovered = { modifiedCount: 0 }
  const orders = await HostingOrder.find({ provisioningState: "queued", status: "pending" })
    .select("_id")
    .limit(100)
    .lean()
  for (const order of orders) {
    await enqueueHostingProvision(order._id)
  }
  // Provider-success recoveries require explicit operator reconciliation: never recreate a WHM account.
  const blocked = await ProvisioningRecovery.countDocuments({ kind: "hosting", status: "provider_created_db_pending" })
  if (blocked)
    logger.warn("Hosting recoveries require manual reconciliation", { module: "hosting-provision", count: blocked })
  return orders.length + recovered.modifiedCount
}
export async function reclaimHostingProvisionJobs(now = new Date()): Promise<number> {
  await connectDB()
  const result = await HostingProvisionJob.updateMany({ status: "running", leaseUntil: { $lt: now } }, {
    $set: {
      status: "retry",
      runAfter: now, leaseUntil: null, workerId: null, error: "Worker lease expired"
    }
  })
  return result.modifiedCount
}
export async function claimHostingProvisionJob(workerId: string): Promise<any | null> {
  const now = new Date()
  return HostingProvisionJob.findOneAndUpdate({
    status: { $in: ["pending", "retry"] },
    runAfter: { $lte: now },
    $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }],
}, { $set: { status: "running", leaseUntil: new Date(now.getTime() + LEASE_MS), workerId, startedAt: now }, $inc: { attempt: 1 } },
    { sort: { runAfter: 1, createdAt: 1 }, new: true }).lean()
}
class HostingProvisionConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "HostingProvisionConflictError"
  }
}
function normalizedDomain(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/\.+$/, "")
}
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
function isValidContactEmail(value: unknown): boolean {
  const email = String(value ?? "").trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return false
  const domain = email.split("@")[1] || ""
  // Các địa chỉ .invalid/.localhost chỉ là placeholder, không được đẩy vào WHM.
  return domain !== "localhost.invalid" && !domain.endsWith(".invalid") && !domain.endsWith(".localhost")
}
function isDuplicateKeyError(error: any): boolean {
  return Number(error?.code) === 11000
}
async function findUsernameInDatabase(orderId: Types.ObjectId, serverId: string, username: string) {
  return HostingOrder.findOne({
    _id: { $ne: orderId },
    username: { $regex: `^${escapeRegex(username)}$`, $options: "i" },
    status: { $in: ["pending", "active", "suspended"] },
    $or: [
      { whmServerId: serverId },
      { "serverWhm.site": serverId },
      { "serverWhm.id": serverId },
      // Đơn cũ chưa lưu serverId được coi là đang giữ username để tránh cấp nhầm.
      { whmServerId: null, provider: "WHM" },
    ],
  }).select("_id domainName").lean()
}
async function reserveHostingUsername(order: any, serverId: string, domain: string, credentials: Awaited<ReturnType<typeof loadWhmCredentials>>): Promise<{
  username: string
  autoGenerated: boolean
}> {
  // Unique index là lớp khóa cuối cùng, bảo vệ kể cả khi nhiều worker chạy đồng thời.
  await ensureUsernameReservationIndexes()
  const existingReservation = await HostingUsernameReservation.findOne({ orderId: order._id }).lean() as any
  if (existingReservation) {
    if (String(existingReservation.serverId) !== serverId) {
      throw new HostingProvisionConflictError("Đơn hàng đã giữ username trên WHM server khác; cần đối soát máy chủ trước khi tiếp tục")
    }
    if (normalizedDomain(existingReservation.domain) !== domain) {
      throw new HostingProvisionConflictError("Đơn hàng đã giữ username cho một domain khác; cần đối soát trước khi tiếp tục")
    }
    order.username = String(existingReservation.username)
    order.usernameAutoGenerated = Boolean(existingReservation.autoGenerated)
    order.whmServerId = serverId
    return { username: String(existingReservation.username), autoGenerated: Boolean(existingReservation.autoGenerated) }
  }
  const reserveCandidate = async (candidate: string, autoGenerated: boolean) => {
    const existingOrder = await findUsernameInDatabase(order._id, serverId, candidate)
    if (existingOrder)
      return false
    if (await checkWhmUsernameExists(credentials, candidate))
      return false
    try {
      await HostingUsernameReservation.create({
        serverId,
        username: candidate,
        orderId: order._id,
        domain,
        autoGenerated,
        status: "reserved",
      })
    }
    catch (error) {
      if (isDuplicateKeyError(error))
        return false
      throw error
    }
    try {
      const result = await HostingOrder.updateOne({ _id: order._id }, { $set: { username: candidate, whmServerId: serverId } })
      if (result.matchedCount !== 1) {
        await HostingUsernameReservation.deleteOne({ orderId: order._id, serverId, status: "reserved" })
        throw new Error("Không thể lưu username vào đơn hàng Hosting")
      }
    }
    catch (error) {
      await HostingUsernameReservation.deleteOne({ orderId: order._id, serverId, status: "reserved" }).catch(() => { })
      if (isDuplicateKeyError(error))
        return false
      throw error
    }
    order.username = candidate
    order.usernameAutoGenerated = autoGenerated
    order.whmServerId = serverId
    return true
  }
  const requestedUsername = String(order.username ?? "").trim().toLowerCase()
  if (requestedUsername && !order.usernameAutoGenerated) {
    if (!/^[a-z][a-z0-9]{2,15}$/.test(requestedUsername)) {
      throw new HostingProvisionConflictError("Username Hosting phải bắt đầu bằng chữ và có từ 3 đến 16 ký tự")
    }
    if (!(await reserveCandidate(requestedUsername, false))) {
      throw new HostingProvisionConflictError(`Username ${requestedUsername} đã được sử dụng hoặc đang được giữ chỗ trên máy chủ WHM`)
    }
    return { username: requestedUsername, autoGenerated: false }
  }
  for (let n = 1; n <= 9999; n++) {
    const candidate = buildDomainHostingUsername(domain, n)
    if (await reserveCandidate(candidate, true)) {
      return { username: candidate, autoGenerated: true }
    }
  }
  throw new HostingProvisionConflictError(`Không tìm được username khả dụng theo domain ${domain}`)
}
async function failJob(jobId: string, workerId: string, error: string, terminal = false) {
  const job = await HostingProvisionJob.findOne({ _id: jobId }).select("attempt orderId").lean()
  const terminalFailure = terminal || (job?.attempt ?? 0) >= MAX_ATTEMPTS
  await HostingProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, terminalFailure
    ? { $set: { status: "failed", error: error.slice(0, 2000), leaseUntil: null, workerId: null } }
    : { $set: { status: "retry", error: error.slice(0, 2000), runAfter: new Date(Date.now() + 60000), leaseUntil: null, workerId: null } })
  if (terminalFailure && job?.orderId) {
logger.error("Hosting provisioning permanently failed", new Error(error), { module: "hosting-provision", orderId: String(job.orderId), jobId, attempt: job.attempt })
await HostingOrder.updateOne({ _id: job.orderId, provisioningState: { $in: ["queued", "blocked", "failed"] } }, { $set: { provisioningState: "failed", status: "failed" } })
  }
}
async function activateHostingOrder(order: any, jobId: string, workerId: string, credentials: Awaited<ReturnType<typeof loadWhmCredentials>>, username: string, password: string, response: any) {
  const result = await HostingOrder.updateOne({ _id: order._id, provisioningState: { $in: ["queued", "blocked", "failed"] } }, {
    $set: {
      username,
      passwordEnc: encryptValue(password),
      serverIp: credentials.host,
      serverWhm: { site: credentials.serverId, id: credentials.serverId, ip: credentials.host, username: credentials.username },
      whmServerId: credentials.serverId,
      apiResponse: response,
      status: "active",
      provisioningState: "active",
      startDate: order.startDate || new Date(),
      endDate: order.endDate || new Date(Date.now() + Math.max(1, Number(order.month) || 1) * 30 * 86400000),
    },
  })
  if (result.matchedCount !== 1) {
    await recordProvisioningRecovery({
      kind: "hosting",
      userId: String(order.userId),
      provider: "WHM",
      remoteId: username,
      status: "provider_created_db_pending",
      payload: { orderId: String(order._id), domain: order.domainName, serverId: credentials.serverId },
      lastError: "Provider created the account but the order was no longer in a persistable state",
    })
await HostingProvisionJob.updateOne({ _id: jobId, workerId, status: "running" }, { $set: { status: "failed", lastStep: "provider_created_db_pending", error: "Provider account created; manual DB reconciliation required", leaseUntil: null, workerId: null } })
    return false
  }
  await HostingUsernameReservation.updateOne({ orderId: order._id, serverId: credentials.serverId }, { $set: { status: "active" } })
  await dispatchApiWebhookEvent({
    userId: String(order.userId),
    eventId: `hosting_created_${String(order._id)}`,
    eventType: "hosting.created",
    data: { orderId: String(order._id), domain: order.domainName, username, status: "active", endDate: order.endDate || null },
  })
await HostingProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "done", lastStep: "completed", leaseUntil: null, workerId: null, error: null } })
  return true
}
export async function processHostingProvisionJob(job: any, workerId: string): Promise<void> {
  const jobId = String(job._id)
  const order = await HostingOrder.findById(job.orderId)
  if (!order || order.provisioningState === "active") {
    if (order?.provisioningState === "active" && order.username) {
      try {
        await dispatchApiWebhookEvent({
          userId: String(order.userId),
          eventId: `hosting_created_${String(order._id)}`,
          eventType: "hosting.created",
          data: { orderId: String(order._id), domain: order.domainName, username: order.username, status: "active", endDate: order.endDate || null },
        })
      }
      catch (error) {
        await failJob(jobId, workerId, error instanceof Error ? error.message : "Unable to queue hosting.created webhook")
        return
      }
    }
    await HostingProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "done", leaseUntil: null, workerId: null } })
    return
  }
  if (!isProviderProvisioningEnabled()) {
await HostingProvisionJob.updateOne({ _id: jobId, workerId }, { $set: { status: "retry", runAfter: new Date(Date.now() + 60000), lastStep: "guarded", leaseUntil: null, workerId: null } })
    return
  }
  try {
    const pkgQuery = Types.ObjectId.isValid(order.packageId)
      ? { $or: [{ _id: new Types.ObjectId(order.packageId) }, { legacyId: order.packageId }], active: true }
      : { legacyId: order.packageId, active: true }
    let pkg = await LegacyHostingPackage.findOne(pkgQuery).lean() as any
    if (!pkg) {
      pkg = (await LegacyHostingPackage.findOne({
        $or: [
          { legacyId: String(order.packageId) },
          { legacyId: Number(order.packageId) || -1 },
          ...(Types.ObjectId.isValid(order.packageId) ? [{ _id: new Types.ObjectId(order.packageId) }] : []),
          ...(order.infoPackage?.id != null ? [{ legacyId: String(order.infoPackage.id) }] : []),
          ...(order.infoPackage?.legacyId ? [{ legacyId: String(order.infoPackage.legacyId) }] : []),
        ],
      }).lean()) as any
    }
    const packageName = String(pkg?.features?.whmPackage ??
      pkg?.features?.packageName ??
      pkg?.name ??
      order.infoPackage?.package_name ??
      order.infoPackage?.packageName ??
      order.infoPackage?.name ??
      "").trim()
    if (!packageName)
      throw new Error("Missing WHM package mapping")
    const credentials = await loadWhmCredentials(String(pkg?.features?.whmServerId ?? "") || null)
    const domain = normalizedDomain(order.domainName)
    if (!domain)
      throw new HostingProvisionConflictError("Tên miền Hosting không hợp lệ")
    // Kiểm tra nội bộ lần nữa, loại trừ chính đơn hàng đang được provision.
    const duplicateDomainOrder = await HostingOrder.findOne({
      _id: { $ne: order._id },
      domainName: { $regex: `^${escapeRegex(domain)}$`, $options: "i" },
      status: { $in: ["pending", "active", "suspended"] },
    }).select("_id").lean()
    if (duplicateDomainOrder) {
      throw new HostingProvisionConflictError(`Tên miền ${domain} đã được một đơn Hosting khác sử dụng trong hệ thống`)
    }
    const previousReservation = order.username
      ? await HostingUsernameReservation.findOne({ orderId: order._id }).select("serverId username domain").lean() as any
      : null
    const previousClaim = Boolean(previousReservation &&
      String(previousReservation.serverId) === credentials.serverId &&
      String(previousReservation.username).toLowerCase() === String(order.username).toLowerCase() &&
      normalizedDomain(previousReservation.domain) === domain)
    const remoteDomain = await getWhmDomainInfo(credentials, domain)
    if (remoteDomain.exists) {
      // Chỉ phục hồi một tài khoản đã được chính đơn này giữ username trên đúng WHM trước đó.
      if (previousClaim && remoteDomain.username?.toLowerCase() === String(order.username).toLowerCase()) {
        const storedPassword = order.passwordEnc ? decryptValue(order.passwordEnc) : null
        if (!storedPassword) {
throw new HostingProvisionConflictError(`Domain ${domain} đã tồn tại trên WHM với username của đơn hàng nhưng không có mật khẩu để đối soát; cần xử lý thủ công`)
        }
        await activateHostingOrder(order, jobId, workerId, credentials, String(order.username), storedPassword, {
          recoveredFromWhm: true,
          domain,
          username: order.username,
        })
        return
      }
      throw new HostingProvisionConflictError(`Tên miền ${domain} đã tồn tại trên máy chủ WHM ${credentials.serverId}; không thử username khác`)
    }
    // Lấy email đã lưu tại thời điểm đặt hàng; các placeholder cũ sẽ được thay bằng email tài khoản.
    let email = String(order.email ?? "").trim().toLowerCase()
    if (!isValidContactEmail(email)) {
      const account = await User.findById(order.userId).select("email").lean() as {
        email?: string
      } | null
      email = String(account?.email ?? "").trim().toLowerCase()
    }
    if (!isValidContactEmail(email)) {
      throw new HostingProvisionConflictError("Không tìm thấy email đăng ký hợp lệ của khách hàng để gửi vào WHM")
    }
    const reservation = await reserveHostingUsername(order, credentials.serverId, domain, credentials)
    const username = reservation.username
    const password = (order.passwordEnc ? decryptValue(order.passwordEnc) : null) || randomBytes(18).toString("base64url")
    await HostingOrder.updateOne({ _id: order._id }, { $set: { email, passwordEnc: encryptValue(password), username, whmServerId: credentials.serverId } })
    order.email = email
    order.passwordEnc = encryptValue(password)
    order.username = username
    order.whmServerId = credentials.serverId
    // Kiểm tra domain lần cuối ngay trước createacct; lỗi domain không được xử lý bằng cách đổi username.
    const finalDomainCheck = await getWhmDomainInfo(credentials, domain)
    if (finalDomainCheck.exists) {
      // Chỉ phục hồi nếu đây là claim đã tồn tại từ một lần chạy trước; không nhận
      // một tài khoản xuất hiện sau bước kiểm tra đầu tiên là tài khoản của đơn này.
      if (previousClaim && finalDomainCheck.username?.toLowerCase() === username.toLowerCase()) {
        await activateHostingOrder(order, jobId, workerId, credentials, username, password, {
          recoveredFromWhm: true,
          domain,
          username,
        })
        return
      }
      throw new HostingProvisionConflictError(`Tên miền ${domain} vừa được tạo trên WHM; không thử username khác`)
    }
    const response = await createHosting(credentials, { username, domain, email, packageName, password })
    if (!whmSucceeded(response)) {
      const message = whmMessage(response)
if (/domain.*(?:already exists|already in use|already assigned|owned by another)|(?:already exists|already in use).*domain|tên miền.*đã tồn tại|đã tồn tại.*tên miền/i.test(message)) {
        throw new HostingProvisionConflictError(`WHM từ chối tạo hosting: tên miền ${domain} đã tồn tại. Hệ thống không thử username khác.`)
      }
if (/username.*(?:already exists|already in use|taken)|user.*(?:already exists|already in use|taken)|account.*already exists/i.test(message) && reservation.autoGenerated) {
        await HostingUsernameReservation.deleteOne({ orderId: order._id, serverId: credentials.serverId, status: "reserved" })
        await HostingOrder.updateOne({ _id: order._id, whmServerId: credentials.serverId, username }, { $unset: { username: "", whmServerId: "" } })
        throw new Error(`Username ${username} vừa được sử dụng trên WHM; hệ thống sẽ chọn số thứ tự tiếp theo`)
      }
      if (/username.*(?:already exists|already in use|taken)|user.*(?:already exists|already in use|taken)|account.*already exists/i.test(message)) {
        throw new HostingProvisionConflictError(`Username ${username} đã tồn tại trên WHM`)
      }
      throw new Error(message)
    }
    await activateHostingOrder(order, jobId, workerId, credentials, username, password, response)
  }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const terminal = error instanceof HostingProvisionConflictError
logger.error("Hosting provisioning failed", error instanceof Error ? error : new Error(String(error)), { module: "hosting-provision", orderId: String(order._id), jobId })
    await failJob(jobId, workerId, message, terminal)
  }
}
