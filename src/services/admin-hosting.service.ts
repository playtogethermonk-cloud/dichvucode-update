import { TRPCError } from "@trpc/server"
import crypto from "crypto"
import mongoose, { isValidObjectId, type Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { HostingOrder, type IHostingOrder, type HostingOrderStatus } from "@/models/service-order.model"
import { HostingProvisionJob } from "@/models/hosting-provision-job.model"
import { LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { ServiceProviderConfig } from "@/models/service-provider-config.model"
import { User } from "@/models/user.model"
import { decryptValue, encryptValue } from "@/lib/encryption"
import { logger } from "@/lib/logger"
import { enqueueHostingProvision } from "@/services/hosting-provision.service"
import {
  loadWhmCredentials,
  createUserSession,
  createHosting,
  suspendHosting,
  unsuspendHosting,
  changeHostingPassword,
  modifyHostingDomain,
  changeHostingPackage,
  removeHosting,
  accountSummary,
  whmSucceeded,
  whmMessage,
} from "@/services/providers/whm.client"

export interface ListAdminHostingsInput {
  page?: number
  limit?: number
  search?: string
  status?: string
  whmServerId?: string
  packageId?: string
  dateFrom?: string
  dateTo?: string
  sortBy?: string
  sortOrder?: "asc" | "desc"
}

export interface UpdateAdminHostingInput {
  userId?: string
  domainName?: string
  domain_name?: string
  username?: string
  password?: string
  status?: HostingOrderStatus
  packageId?: string
  whmServerId?: string
  serverIp?: string
  startDate?: string | Date | null
  start_date?: string | Date | null
  endDate?: string | Date | null
  end_date?: string | Date | null
  month?: number
  total?: number
  price?: number
  extend?: number
  provisioningState?: "queued" | "blocked" | "provider_created_db_pending" | "active" | "failed"
  syncToCpanel?: boolean
}

/**
 * Tìm HostingOrder theo _id (ObjectId) hoặc legacyId / id chuỗi
 */
async function findHostingOrder(id: string): Promise<IHostingOrder | null> {
  if (isValidObjectId(id)) {
    const doc = await HostingOrder.findById(id)
    if (doc) return doc
  }
  const num = Number(id)
  if (!Number.isNaN(num) && Number.isFinite(num)) {
    const doc = await HostingOrder.findOne({
      $or: [{ id: num }, { orderId: String(num) }],
    })
    if (doc) return doc
  }
  return await HostingOrder.findOne({
    $or: [{ orderId: id }, { _id: id as any }],
  })
}

/**
 * Lấy danh sách Hosting kèm thống kê tổng quan và thông tin liên kết
 */
export async function listAdminHostings(input: ListAdminHostingsInput) {
  await connectDB()

  const page = Math.max(1, input.page ?? 1)
  const limit = Math.max(1, Math.min(100, input.limit ?? 20))
  const skip = (page - 1) * limit

  // Mặc định không đưa hosting đã soft-delete vào danh sách quản lý.
  // Bộ lọc trạng thái "deleted" vẫn cho phép xem lại lịch sử.
  const baseFilter: Record<string, unknown> = {
    $and: [
      { $or: [{ trash: { $exists: false } }, { trash: { $ne: 1 } }] },
      { status: { $ne: "deleted" } },
    ],
  }

  const query: Record<string, unknown> = {
    $and: [
      { $or: [{ trash: { $exists: false } }, { trash: { $ne: 1 } }] },
    ],
  }
  if (!input.status || input.status === "all") {
    ;(query.$and as Record<string, unknown>[]).push({ status: { $ne: "deleted" } })
  }

  // Search
  if (input.search && input.search.trim().length > 0) {
    const term = input.search.trim()
    const regex = new RegExp(term, "i")

    // Tìm user ID trùng khớp
    const matchedUsers = await User.find({
      $or: [{ username: regex }, { email: regex }, { fullname: regex }],
    })
      .select("_id")
      .limit(50)
      .lean()

    const userIds = matchedUsers.map((u) => u._id)

    const searchConditions: any[] = [
      { domainName: regex },
      { username: regex },
      { serverIp: regex },
      { orderId: regex },
      { packageId: regex },
    ]

    if (userIds.length > 0) {
      searchConditions.push({ userId: { $in: userIds } })
    }

    if (isValidObjectId(term)) {
      searchConditions.push({ _id: new mongoose.Types.ObjectId(term) })
      searchConditions.push({ userId: new mongoose.Types.ObjectId(term) })
    }

    const num = Number(term)
    if (!Number.isNaN(num) && Number.isFinite(num)) {
      searchConditions.push({ id: num })
    }

    ;(query.$and as Record<string, unknown>[]).push({ $or: searchConditions })
  }

  // Filter Status
  if (input.status && input.status !== "all") {
    if (input.status === "pending") {
      query.status = { $in: ["pending", "queued"] }
    } else {
      query.status = input.status
    }
  }

  // Filter WHM Server
  if (input.whmServerId && input.whmServerId !== "all") {
    const sId = input.whmServerId.trim()
    ;(query.$and as Record<string, unknown>[]).push({
      $or: [
        { whmServerId: sId },
        { provider: sId },
        { "serverWhm.site": sId },
        { "serverWhm.id": sId },
      ],
    })
  }

  // Filter Package
  if (input.packageId && input.packageId !== "all") {
    query.packageId = input.packageId
  }

  // Filter Date Range
  if (input.dateFrom || input.dateTo) {
    const dateQuery: Record<string, unknown> = {}
    if (input.dateFrom) {
      dateQuery.$gte = new Date(input.dateFrom)
    }
    if (input.dateTo) {
      const end = new Date(input.dateTo)
      end.setHours(23, 59, 59, 999)
      dateQuery.$lte = end
    }
    query.createdAt = dateQuery
  }

  // Sắp xếp
  const sortField = input.sortBy || "createdAt"
  const sortDirection = input.sortOrder === "asc" ? 1 : -1
  const sortObj: Record<string, 1 | -1> = { [sortField]: sortDirection, _id: -1 }

  // Lấy danh sách ID của admin để loại trừ khỏi tổng doanh thu bán
  const adminUsers = await User.find({ admin: 1 }).select("_id").lean()
  const adminUserIds = adminUsers.map((u: any) => u._id)

  // Query dữ liệu và summary song song
  const [
    rows,
    filteredTotal,
    totalCount,
    activeCount,
    suspendedCount,
    expiredCount,
    pendingCount,
    failedCount,
    revenueAgg,
  ] = await Promise.all([
    HostingOrder.find(query).sort(sortObj).skip(skip).limit(limit).lean(),
    HostingOrder.countDocuments(query),
    HostingOrder.countDocuments(baseFilter),
    HostingOrder.countDocuments({ ...baseFilter, status: "active" }),
    HostingOrder.countDocuments({ ...baseFilter, status: "suspended" }),
    HostingOrder.countDocuments({ ...baseFilter, status: "expired" }),
    HostingOrder.countDocuments({
      ...baseFilter,
      status: { $in: ["pending", "queued"] },
    }),
    HostingOrder.countDocuments({
      ...baseFilter,
      status: { $in: ["failed", "cancelled", "cancel"] },
    }),
    HostingOrder.aggregate([
      {
        $match: {
          ...baseFilter,
          status: { $ne: "cancelled" },
          userId: { $nin: adminUserIds },
        },
      },
      { $group: { _id: null, total: { $sum: "$total" } } },
    ]),
  ])

  // Lấy danh sách IDs để enrich
  const userIds = Array.from(new Set(rows.map((r) => String(r.userId)).filter(Boolean)))
  const packageIds = Array.from(new Set(rows.map((r) => String(r.packageId)).filter(Boolean)))

  const [users, packages, servers] = await Promise.all([
    User.find({ _id: { $in: userIds } })
      .select("username email fullname avatar phone")
      .lean(),
    LegacyHostingPackage.find({
      $or: [
        { legacyId: { $in: packageIds } },
        { _id: { $in: packageIds.filter((id) => isValidObjectId(id)) } },
      ],
    })
      .select("legacyId name diskMb bandwidthGb features")
      .lean(),
    ServiceProviderConfig.find({ kind: "whm" })
      .select("site label host username")
      .lean(),
  ])

  const userMap = new Map<string, any>(users.map((u: any) => [String(u._id), u]))
  const packageMap = new Map<string, any>()
  packages.forEach((pkg: any) => {
    packageMap.set(String(pkg.legacyId), pkg)
    packageMap.set(String(pkg._id), pkg)
  })
  const serverMap = new Map<string, any>(servers.map((s: any) => [String(s.site), s]))

  const items = rows.map((order: any) => {
    const user = userMap.get(String(order.userId)) || null
    const pkg = packageMap.get(String(order.packageId)) || null
    const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
    const server = serverMap.get(serverKey) || null

    let decryptedPass: string | null = null
    try {
      if (order.passwordEnc) {
        decryptedPass = decryptValue(order.passwordEnc)
      }
    } catch {
      decryptedPass = null
    }

    return {
      id: String(order._id),
      orderId: order.orderId || String(order.id ?? order._id),
      domainName: order.domainName || order.domain || "",
      username: order.username || null,
      password: decryptedPass,
      status: order.status || "pending",
      provisioningState: order.provisioningState || "queued",
      provider: order.provider || "WHM",
      whmServerId: order.whmServerId || order.serverWhm?.site || null,
      serverName: server?.label || server?.site || order.whmServerId || null,
      serverIp: order.serverIp || server?.host || null,
      packageId: order.packageId || null,
      packageName: pkg?.name || order.infoPackage?.name || "Hosting",
      whmPackage: (pkg as any)?.packageName || (pkg?.features as any)?.whmPackage || null,
      package: pkg
        ? {
            id: String(pkg._id),
            name: pkg.name,
            legacyId: (pkg as any).legacyId,
          }
        : order.packageName
        ? { id: order.packageId || "", name: order.packageName }
        : null,
      server: server
        ? {
            id: String((server as any)._id || server.site),
            name: server.label || server.site,
            host: server.host,
            site: server.site,
          }
        : order.serverIp
        ? { id: "", name: order.serverIp, host: order.serverIp }
        : null,
      price: Number(order.price || 0),
      month: Number(order.month || 1),
      total: Number(order.total || 0),
      extend: Number(order.extend || 0),
      startDate: order.startDate ? new Date(order.startDate).toISOString() : null,
      endDate: order.endDate ? new Date(order.endDate).toISOString() : null,
      createdAt: order.createdAt ? new Date(order.createdAt).toISOString() : null,
      updatedAt: order.updatedAt ? new Date(order.updatedAt).toISOString() : null,
      user: user
        ? {
            id: String(user._id),
            _id: String(user._id),
            username: user.username,
            email: user.email,
            fullname: user.fullname,
            avatar: user.avatar,
          }
        : null,
      apiResponse: order.apiResponse || null,
    }
  })

  const uniqueItems: typeof items = []
  const seenHostingKeys = new Set<string>()
  for (const it of items) {
    const key = it.username && it.domainName
      ? `${it.username}_${it.domainName}_${it.createdAt || ""}`
      : it.id
    if (!seenHostingKeys.has(key)) {
      seenHostingKeys.add(key)
      uniqueItems.push(it)
    }
  }

  return {
    items: uniqueItems,
    total: filteredTotal,
    page,
    limit,
    pages: Math.ceil(filteredTotal / limit) || 1,
    summary: {
      total: totalCount,
      active: activeCount,
      suspended: suspendedCount,
      expired: expiredCount,
      pending: pendingCount,
      failed: failedCount,
      revenue: Number(revenueAgg?.[0]?.total || 0),
    },
  }
}

/**
 * Lấy chi tiết 1 hosting đơn hàng
 */
export async function getAdminHostingDetail(id: string) {
  await connectDB()

  const order = await findHostingOrder(id)
  if (!order) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Không tìm thấy đơn hàng Hosting [${id}]`,
    })
  }

  // Load User
  const user = await User.findById(order.userId)
    .select("username email fullname avatar money totalMoney createdAt")
    .lean()

  // Load Package
  let pkg: any = null
  if (order.packageId) {
    pkg = await LegacyHostingPackage.findOne({
      $or: [
        { legacyId: order.packageId },
        ...(isValidObjectId(order.packageId) ? [{ _id: order.packageId }] : []),
      ],
    }).lean()
  }

  // Load Server
  const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
  const server = await ServiceProviderConfig.findOne({
    kind: "whm",
    $or: [{ site: serverKey }, { host: order.serverIp || "" }],
  }).lean()

  // Load latest provisioning job
  const latestJob = await HostingProvisionJob.findOne({ orderId: order._id })
    .sort({ createdAt: -1 })
    .lean()

  let decryptedPass: string | null = null
  try {
    if (order.passwordEnc) {
      decryptedPass = decryptValue(order.passwordEnc)
    }
  } catch {
    decryptedPass = null
  }

  const pkgName = pkg ? ((pkg as any).packageName || (pkg as any).package_name || (pkg.features as any)?.whmPackage || pkg.name) : null

  return {
    id: String(order._id),
    orderId: (order as any).orderId || String((order as any).id ?? order._id),
    domainName: order.domainName || (order as any).domain || "",
    username: order.username || null,
    password: decryptedPass,
    status: order.status || "pending",
    provisioningState: order.provisioningState || "queued",
    provider: order.provider || "WHM",
    whmServerId: order.whmServerId || order.serverWhm?.site || null,
    serverIp: order.serverIp || server?.host || null,
    packageId: order.packageId || null,
    price: Number(order.price || 0),
    month: Number(order.month || 1),
    total: Number(order.total || 0),
    extend: Number(order.extend || 0),
    startDate: order.startDate ? new Date(order.startDate).toISOString() : null,
    endDate: order.endDate ? new Date(order.endDate).toISOString() : null,
    createdAt: (order as any).createdAt ? new Date((order as any).createdAt).toISOString() : null,
    updatedAt: (order as any).updatedAt ? new Date((order as any).updatedAt).toISOString() : null,
    user: user
      ? {
          id: String(user._id),
          username: user.username,
          email: user.email,
          fullname: user.fullname,
          avatar: user.avatar,
          phone: (user as any).phone || null,
          money: user.money,
          totalMoney: user.totalMoney,
        }
      : null,
    package: pkg
      ? {
          id: String(pkg._id),
          legacyId: pkg.legacyId,
          name: pkg.name,
          packageName: pkgName,
          diskMb: pkg.diskMb,
          bandwidthGb: pkg.bandwidthGb,
          price: pkg.price,
          features: pkg.features || {},
        }
      : null,
    server: server
      ? {
          site: server.site,
          label: server.label || server.site,
          host: server.host,
          username: server.username,
          enabled: server.enabled,
        }
      : null,
    job: latestJob
      ? {
          id: String(latestJob._id),
          status: latestJob.status,
          attempt: latestJob.attempt,
          error: latestJob.error,
          startedAt: latestJob.startedAt ? new Date(latestJob.startedAt).toISOString() : null,
          runAfter: latestJob.runAfter ? new Date(latestJob.runAfter).toISOString() : null,
        }
      : null,
    apiResponse: order.apiResponse || null,
    serverWhm: order.serverWhm || null,
    infoPackage: order.infoPackage || null,
  }
}

function parseCustomDate(val: any): Date | null {
  if (!val) return null
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val
  const str = String(val).trim()
  if (!str) return null
  const dmyMatch = str.match(/^(?:(\d{1,2}):(\d{1,2}):(\d{1,2})\s+)?(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (dmyMatch) {
    const [, h = "0", m = "0", s = "0", day, month, year] = dmyMatch
    const d = new Date(Number(year), Number(month) - 1, Number(day), Number(h), Number(m), Number(s))
    if (!isNaN(d.getTime())) return d
  }
  const d = new Date(str)
  return isNaN(d.getTime()) ? null : d
}

/**
 * Cập nhật thông tin đơn hàng Hosting (có tuỳ chọn đồng bộ sang WHM cPanel)
 */
export async function updateAdminHosting(id: string, input: UpdateAdminHostingInput) {
  await connectDB()

  const order = await findHostingOrder(id)
  if (!order) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Không tìm thấy đơn hàng Hosting [${id}]`,
    })
  }

  const updates: Record<string, unknown> = {}

  // Domain change
  const targetDomain = (input.domainName || input.domain_name)?.trim().toLowerCase()
  if (targetDomain && targetDomain !== order.domainName) {
    updates.domainName = targetDomain
    updates.domain = targetDomain
    if (input.syncToCpanel && order.username) {
      try {
        const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
        const credentials = await loadWhmCredentials(serverKey)
        const res = await modifyHostingDomain(credentials, order.username, targetDomain)
        if (!whmSucceeded(res)) {
          logger.warn("WHM modifyHostingDomain returned warning/error", { res })
        }
      } catch (err: any) {
        logger.error("Failed to sync domain to WHM", err)
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: `Lỗi khi đổi tên miền trên WHM: ${err.message || String(err)}`,
        })
      }
    }
  }

  // Transfer owner / user change
  if (input.userId !== undefined && String(input.userId) !== String(order.userId || (order as any).id_user)) {
    const targetUser = await User.findById(input.userId).lean()
    if (!targetUser) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `Không tìm thấy người dùng đích [${input.userId}]`,
      })
    }
    updates.userId = targetUser._id
    updates.id_user = targetUser._id
    updates.user = targetUser.username
  }

  // Username change
  if (input.username !== undefined && input.username !== order.username) {
    updates.username = input.username?.trim() || null
  }

  // Password change
  if (input.password && input.password.trim().length > 0) {
    const newPass = input.password.trim()
    updates.passwordEnc = encryptValue(newPass)

    if (input.syncToCpanel && order.username) {
      try {
        const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
        const credentials = await loadWhmCredentials(serverKey)
        const res = await changeHostingPassword(credentials, order.username, newPass)
        if (!whmSucceeded(res)) {
          logger.warn("WHM changeHostingPassword returned warning/error", { res })
        }
      } catch (err: any) {
        logger.error("Failed to sync password to WHM", err)
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: `Lỗi khi đổi mật khẩu trên WHM: ${err.message || String(err)}`,
        })
      }
    }
  }

  // Status change
  if (input.status && input.status !== order.status) {
    updates.status = input.status

    if (input.syncToCpanel && order.username) {
      try {
        const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
        const credentials = await loadWhmCredentials(serverKey)

        if (input.status === "suspended") {
          await suspendHosting(credentials, order.username, "Tạm dừng từ Admin")
        } else if (input.status === "active") {
          await unsuspendHosting(credentials, order.username)
        }
      } catch (err: any) {
        logger.error("Failed to sync status to WHM", err)
        // Lưu ý: không throw nếu lỗi kết nối WHM khi admin muốn chỉnh status DB, nhưng có log
      }
    }
  }

  // Package change
  if (input.packageId && input.packageId !== order.packageId) {
    updates.packageId = input.packageId

    if (input.syncToCpanel && order.username) {
      try {
        const targetPkg = await LegacyHostingPackage.findOne({
          $or: [
            { legacyId: input.packageId },
            ...(isValidObjectId(input.packageId) ? [{ _id: input.packageId }] : []),
          ],
        }).lean()

        const targetPkgName = (targetPkg as any)?.packageName || (targetPkg as any)?.package_name || (targetPkg?.features as any)?.whmPackage || targetPkg?.name
        if (targetPkgName) {
          const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
          const credentials = await loadWhmCredentials(serverKey)
          await changeHostingPackage(credentials, order.username, targetPkgName)
        }
      } catch (err: any) {
        logger.error("Failed to sync package change to WHM", err)
      }
    }
  }

  // Server IP / WHM Server
  if (input.whmServerId !== undefined) {
    updates.whmServerId = input.whmServerId
  }
  if (input.serverIp !== undefined) {
    updates.serverIp = input.serverIp
  }

  // Dates
  const rawStartDate = input.startDate !== undefined ? input.startDate : input.start_date
  if (rawStartDate !== undefined) {
    updates.startDate = rawStartDate ? parseCustomDate(rawStartDate) : null
  }
  const rawEndDate = input.endDate !== undefined ? input.endDate : input.end_date
  if (rawEndDate !== undefined) {
    updates.endDate = rawEndDate ? parseCustomDate(rawEndDate) : null
  }

  // Month / Pricing / Extend
  if (input.month !== undefined) {
    updates.month = input.month
  }
  if (input.total !== undefined) {
    updates.total = input.total
  }
  if (input.price !== undefined) {
    updates.price = input.price
  }
  if (input.extend !== undefined) {
    updates.extend = input.extend
  }
  if (input.provisioningState !== undefined) {
    updates.provisioningState = input.provisioningState
  }

  const updated = await HostingOrder.findByIdAndUpdate(
    order._id,
    { $set: updates },
    { new: true }
  )

  return {
    success: true,
    message: "Cập nhật thông tin Hosting thành công",
    order: updated,
  }
}

/**
 * Xoá đơn hàng Hosting
 */
export async function deleteAdminHosting(
  id: string,
  options?: { deleteOnServer?: boolean }
) {
  await connectDB()

  const order = await findHostingOrder(id)
  if (!order) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Không tìm thấy đơn hàng Hosting [${id}]`,
    })
  }

  if (order.status === "deleted") {
    return { success: true, alreadyDeleted: true, message: "Hosting đã được đánh dấu xoá trước đó" }
  }

  // Chỉ đánh dấu DB sau khi WHM xác nhận xoá (hoặc xác nhận tài khoản vốn không còn tồn tại).
  if (options?.deleteOnServer) {
    if (!order.username) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Hosting chưa có username cPanel, không thể xoá trên WHM" })
    }
    const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")
    const credentials = await loadWhmCredentials(serverKey)
    const res = await removeHosting(credentials, order.username)
    if (!whmSucceeded(res)) {
      const reason = whmMessage(res, "WHM từ chối xoá tài khoản hosting")
      const accountMissing = /(?:account|user|username).{0,50}(?:not found|does not exist|not exist|missing)|(?:not found|does not exist|not exist).{0,50}(?:account|user|username)|no such account/i.test(reason)
      if (!accountMissing) {
        logger.error("WHM refused hosting deletion; database record retained", { orderId: String(order._id), username: order.username, reason })
        throw new TRPCError({ code: "BAD_GATEWAY", message: `Không thể xoá hosting trên WHM: ${reason}` })
      }
      logger.info("WHM account already absent; completing soft delete", { orderId: String(order._id), username: order.username })
    }
  }

  // Theo chính sách đã xác nhận: luôn soft-delete, không xoá vật lý bản ghi/job.
  await HostingOrder.updateOne(
    { _id: order._id, status: { $ne: "deleted" } },
    { $set: { status: "deleted" }, $unset: { trash: 1 } }
  )

  return {
    success: true,
    message: options?.deleteOnServer
      ? "Đã xử lý WHM và chuyển Hosting sang trạng thái Đã xoá"
      : "Đã chuyển Hosting sang trạng thái Đã xoá (tài khoản WHM được giữ nguyên)",
  }
}

/**
 * Thực hiện các thao tác quản trị trên Hosting (cPanel SSO, Tạm dừng, Đổi mật khẩu...)
 */
export async function performAdminHostingAction(
  id: string,
  action: string,
  data?: Record<string, any>
) {
  await connectDB()

  const order = await findHostingOrder(id)
  if (!order) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Không tìm thấy đơn hàng Hosting [${id}]`,
    })
  }

  const serverKey = String(order.whmServerId ?? order.serverWhm?.site ?? order.serverWhm?.id ?? order.provider ?? "")

  switch (action) {
    case "cpanelLogin": {
      if (!order.username) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tài khoản Hosting chưa có username cPanel",
        })
      }
      const credentials = await loadWhmCredentials(serverKey)
      const app = typeof data?.app === "string" ? data.app : undefined
      const sessionRes = await createUserSession(credentials, order.username, "cpaneld", app)
      const url = sessionRes?.data?.url
      if (!url) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: whmMessage(sessionRes, "Không thể tạo phiên đăng nhập cPanel"),
        })
      }
      return { success: true, url, message: "Tạo link đăng nhập cPanel thành công" }
    }

    case "suspend":
    case "suspended": {
      if (!order.username) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tài khoản Hosting chưa có username cPanel",
        })
      }
      const credentials = await loadWhmCredentials(serverKey)
      const reason = data?.reason || "Quản trị viên tạm dừng dịch vụ"
      const res = await suspendHosting(credentials, order.username, reason)
      if (!whmSucceeded(res)) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: whmMessage(res, "Không thể tạm dừng tài khoản trên WHM"),
        })
      }
      await HostingOrder.updateOne({ _id: order._id }, { $set: { status: "suspended" } })
      return { success: true, message: "Đã tạm dừng tài khoản Hosting thành công" }
    }

    case "unsuspend":
    case "active": {
      if (!order.username) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tài khoản Hosting chưa có username cPanel",
        })
      }
      const credentials = await loadWhmCredentials(serverKey)
      const res = await unsuspendHosting(credentials, order.username)
      if (!whmSucceeded(res)) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: whmMessage(res, "Không thể kích hoạt lại tài khoản trên WHM"),
        })
      }
      await HostingOrder.updateOne({ _id: order._id }, { $set: { status: "active" } })
      return { success: true, message: "Đã kích hoạt lại tài khoản Hosting thành công" }
    }

    case "changePassword":
    case "changepassword":
    case "change-password": {
      if (!order.username) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tài khoản Hosting chưa có username cPanel",
        })
      }
      let newPassword = String(data?.password ?? "").trim()
      if (!newPassword) {
        const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*"
        newPassword = Array.from(crypto.randomBytes(16)).map((b) => chars[b % chars.length]).join("")
      } else if (newPassword.length < 6) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Mật khẩu mới phải có ít nhất 6 ký tự",
        })
      }
      const credentials = await loadWhmCredentials(serverKey)
      const res = await changeHostingPassword(credentials, order.username, newPassword)
      if (!whmSucceeded(res)) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: whmMessage(res, "Không thể đổi mật khẩu trên WHM"),
        })
      }
      await HostingOrder.updateOne(
        { _id: order._id },
        { $set: { passwordEnc: encryptValue(newPassword) } }
      )
      return { success: true, message: `Đã đổi mật khẩu Hosting thành công (${newPassword})`, password: newPassword }
    }

    case "changeDomain":
    case "change-domain": {
      if (!order.username) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tài khoản Hosting chưa có username cPanel",
        })
      }
      const newDomain = String(data?.domain ?? data?.domainName ?? data?.domain_name ?? "").trim().toLowerCase()
      if (!newDomain || !newDomain.includes(".")) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Tên miền mới không hợp lệ",
        })
      }
      const credentials = await loadWhmCredentials(serverKey)
      const res = await modifyHostingDomain(credentials, order.username, newDomain)
      if (!whmSucceeded(res)) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: whmMessage(res, "Không thể đổi tên miền trên WHM"),
        })
      }
      await HostingOrder.updateOne({ _id: order._id }, { $set: { domainName: newDomain, domain: newDomain } })
      return { success: true, message: "Đã đổi tên miền Hosting thành công" }
    }

    case "changePackage":
    case "change-package": {
      const pkgId = String(data?.packageId ?? data?.package_id ?? "").trim()
      if (!pkgId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Vui lòng chọn gói hosting mới",
        })
      }
      const pkg = await LegacyHostingPackage.findOne({
        $or: [{ legacyId: pkgId }, ...(isValidObjectId(pkgId) ? [{ _id: pkgId }] : [])],
      }).lean()
      if (!pkg) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Không tìm thấy gói hosting [${pkgId}]`,
        })
      }
      if (order.username) {
        try {
          const credentials = await loadWhmCredentials(serverKey)
          const whmPkgName = (pkg as any).packageName || (pkg as any).package_name || (pkg.features as any)?.whmPackage || pkg.name
          const res = await changeHostingPackage(credentials, order.username, whmPkgName)
          if (!whmSucceeded(res)) {
            logger.warn("WHM changeHostingPackage warning", { res })
          }
        } catch (err: any) {
          logger.error("Failed to sync package to WHM", err)
        }
      }
      await HostingOrder.updateOne(
        { _id: order._id },
        { $set: { packageId: String(pkg.legacyId || pkg._id), packageName: pkg.name } }
      )
      return { success: true, message: `Đổi sang gói ${pkg.name} thành công` }
    }

    case "transferOwner":
    case "transfer-owner": {
      const emailOrUser = String(data?.email ?? data?.ownerEmail ?? data?.userId ?? "").trim()
      if (!emailOrUser) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Vui lòng nhập email hoặc username người nhận",
        })
      }
      const newOwner = await User.findOne({
        $or: [
          { email: emailOrUser.toLowerCase() },
          { username: emailOrUser },
          ...(isValidObjectId(emailOrUser) ? [{ _id: emailOrUser }] : []),
        ],
      }).lean()
      if (!newOwner) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Không tìm thấy người dùng [${emailOrUser}]`,
        })
      }
      await HostingOrder.updateOne(
        { _id: order._id },
        { $set: { userId: newOwner._id, id_user: newOwner._id, user: newOwner.username } }
      )
      return { success: true, message: `Đã chuyển chủ sở hữu hosting sang cho ${newOwner.username} (${newOwner.email})` }
    }

    case "syncFromWhm": {
      if (!order.username) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tài khoản Hosting chưa có username cPanel",
        })
      }
      const credentials = await loadWhmCredentials(serverKey)
      const res = await accountSummary(credentials, order.username)
      if (!whmSucceeded(res)) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: whmMessage(res, "Không thể lấy thông tin tài khoản từ WHM"),
        })
      }
      const acct = res?.data?.acct?.[0] || res?.acct?.[0]
      if (acct) {
        const updateObj: Record<string, unknown> = {
          serverIp: acct.ip || order.serverIp,
        }
        if (acct.suspended === 1 || acct.suspended === "1") {
          updateObj.status = "suspended"
        } else if (order.status === "suspended") {
          updateObj.status = "active"
        }
        await HostingOrder.updateOne({ _id: order._id }, { $set: updateObj })
      }
      return {
        success: true,
        data: acct || res,
        message: "Đồng bộ thông tin từ WHM thành công",
      }
    }

    case "retryProvision": {
      await HostingOrder.updateOne(
        { _id: order._id },
        { $set: { status: "pending", provisioningState: "queued" } }
      )
      await enqueueHostingProvision(order._id)
      return {
        success: true,
        message: "Đã đưa tài khoản Hosting vào hàng đợi khởi tạo lại",
      }
    }

    default:
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Hành động [${action}] không được hỗ trợ`,
      })
  }
}

/**
 * Bulk delete hosting orders
 */
export async function bulkDeleteAdminHosting(
  ids: string[],
  options?: { deleteOnServer?: boolean }
) {
  await connectDB()
  let succeeded = 0
  let failed = 0
  const errors: { id: string; message: string }[] = []

  for (const id of ids) {
    try {
      await deleteAdminHosting(id, options)
      succeeded++
    } catch (err: any) {
      failed++
      errors.push({ id, message: err?.message || "Lỗi khi xoá" })
    }
  }

  return {
    succeeded,
    failed,
    total: ids.length,
    errors,
  }
}

/**
 * Helper sinh mật khẩu an toàn
 */
function generateSecurePassword(length = 14): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*"
  let pass = ""
  for (let i = 0; i < length; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return pass
}

/**
 * Bulk change password
 */
export async function bulkChangePasswordAdminHosting(
  ids: string[],
  fixedPassword?: string
) {
  await connectDB()
  let succeeded = 0
  let failed = 0
  const errors: { id: string; message: string }[] = []

  for (const id of ids) {
    try {
      const pwd = fixedPassword && fixedPassword.trim().length > 0 ? fixedPassword.trim() : generateSecurePassword()
      await performAdminHostingAction(id, "changePassword", { password: pwd })
      succeeded++
    } catch (err: any) {
      failed++
      errors.push({ id, message: err?.message || "Lỗi khi đổi mật khẩu" })
    }
  }

  return {
    succeeded,
    failed,
    total: ids.length,
    errors,
  }
}

/**
 * Bulk sync WHM
 */
export async function bulkSyncWhmAdminHosting(ids: string[]) {
  await connectDB()
  let succeeded = 0
  let failed = 0
  const errors: { id: string; message: string }[] = []

  for (const id of ids) {
    try {
      await performAdminHostingAction(id, "syncWhm")
      succeeded++
    } catch (err: any) {
      failed++
      errors.push({ id, message: err?.message || "Lỗi khi đồng bộ" })
    }
  }

  return {
    succeeded,
    failed,
    total: ids.length,
    errors,
  }
}

export interface ProvisionAdminHostingInput {
  userId: string
  packageId: string
  whmServerId?: string
  domain: string
  username?: string
  password?: string
  serverIp?: string
  accountServer?: string
  months?: number
  price?: number
  status?: HostingOrderStatus
  mode: "auto" | "manual"
}

/**
 * Admin tạo mới tài khoản Hosting (Tự động gọi WHM hoặc lưu thủ công vào DB)
 */
export async function provisionAdminHosting(input: ProvisionAdminHostingInput) {
  await connectDB()

  // 1. Verify user
  const user = await User.findById(input.userId).lean()
  if (!user) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy người dùng [${input.userId}]` })
  }

  // 2. Verify package
  const pkg = await LegacyHostingPackage.findOne({
    $or: [
      { legacyId: input.packageId },
      ...(isValidObjectId(input.packageId) ? [{ _id: input.packageId }] : []),
    ],
  }).lean()
  if (!pkg) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy gói Hosting [${input.packageId}]` })
  }

  // 3. Normalize domain
  const domain = input.domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  if (!domain || !domain.includes(".")) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Tên miền không hợp lệ" })
  }

  // 4. Generate/validate username
  let username = input.username?.trim().toLowerCase()
  if (input.mode === "manual") {
    if (!username) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng nhập tài khoản cPanel cho chế độ thủ công" })
    }
  } else {
    if (!username) {
      const clean = domain.replace(/[^a-z0-9]/g, "").slice(0, 8)
      username = clean.length >= 3 ? clean : "u" + Math.random().toString(36).substring(2, 9)
      if (/^[0-9]/.test(username)) {
        username = "u" + username.slice(1)
      }
    }
  }
  if (!/^[a-z][a-z0-9]{2,15}$/.test(username)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Username cPanel phải từ 3-16 ký tự, bắt đầu bằng chữ cái thường và chỉ chứa chữ cái và số" })
  }

  // 5. Generate/validate password
  let password = input.password?.trim()
  if (input.mode === "manual") {
    if (!password) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng nhập mật khẩu cPanel cho chế độ thủ công" })
    }
  } else {
    if (!password) {
      password = generateSecurePassword(14)
    }
  }

  const months = Math.max(1, input.months || 1)
  const price = input.price !== undefined ? input.price : (pkg.price || 0)
  const total = price * months
  const now = new Date()
  const endDate = new Date(now.getTime() + months * 30 * 86400000)

  // 6. Resolve server
  let serverKey = input.whmServerId
  if (!serverKey) {
    const pkgServer = (pkg as any).serverWhm?.id || (pkg as any).serverWhm?.site || (pkg as any).provider
    if (pkgServer) serverKey = String(pkgServer)
  }

  let serverIp = input.serverIp?.trim() || ""
  if (input.mode === "auto") {
    if (!serverKey) {
      const defaultServer = await ServiceProviderConfig.findOne({
        kind: "whm",
        enabled: true,
      }).lean()
      if (defaultServer) {
        serverKey = defaultServer.site || String(defaultServer._id)
      }
    }

    if (!serverKey) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng chọn Server WHM để khởi tạo tự động" })
    }

    const credentials = await loadWhmCredentials(serverKey)
    serverIp = credentials.host

    const whmPkgName = (pkg as any)?.packageName || (pkg as any)?.package_name || (pkg?.features as any)?.whmPackage || pkg?.name

    const res = await createHosting(credentials, {
      username,
      domain,
      email: (user as any).email || `admin@${domain}`,
      packageName: whmPkgName,
      password,
    })

    if (!whmSucceeded(res)) {
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: whmMessage(res, "Khởi tạo tài khoản trên máy chủ WHM thất bại"),
      })
    }
  } else {
    if (!serverIp && serverKey) {
      try {
        const credentials = await loadWhmCredentials(serverKey)
        serverIp = credentials.host
      } catch {
        serverIp = ""
      }
    }
    if (!serverIp) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng nhập địa chỉ IP máy chủ cho chế độ thủ công" })
    }
  }

  const encryptedPassword = encryptValue(password)

  const newOrder = await HostingOrder.create({
    userId: user._id,
    id_user: user._id,
    user: (user as any).username,
    domain,
    domainName: domain,
    username,
    password: encryptedPassword,
    packageId: (pkg as any).legacyId || String(pkg._id),
    packageName: pkg.name,
    whmServerId: serverKey || undefined,
    serverIp: serverIp || undefined,
    serverWhm: {
      ip: serverIp || undefined,
      username: input.accountServer?.trim() || "root",
    },
    startDate: now,
    endDate,
    month: months,
    price,
    total,
    status: input.status || "active",
    provisioningState: "active",
    trash: 0,
    created_at: Math.floor(now.getTime() / 1000),
    updated_at: Math.floor(now.getTime() / 1000),
  })

  return {
    success: true,
    message: input.mode === "auto" ? "Đã khởi tạo tài khoản cPanel và tạo đơn hàng thành công" : "Đã tạo đơn hàng Hosting thủ công vào hệ thống",
    order: newOrder,
    credentials: {
      username,
      password,
      domain,
    },
  }
}

/**
 * Lấy danh sách tất cả các gói Hosting phục vụ thêm đơn hàng
 */
export async function getAdminHostingPackages() {
  await connectDB()
  const packages = await LegacyHostingPackage.find({}).sort({ price: 1, name: 1 }).lean()
  return packages.map((pkg) => ({
    id: String(pkg.legacyId || pkg._id),
    mongoId: String(pkg._id),
    name: pkg.name,
    package_name: (pkg as any).packageName || (pkg as any).package_name || (pkg.features as any)?.whmPackage || pkg.name,
    price: Number(pkg.price || 0),
    durations: (pkg as any).durations || [1, 3, 6, 12, 24, 36],
  }))
}

/**
 * Tìm kiếm khách hàng theo ID, username, email
 */
export async function searchAdminUsers(query: string) {
  await connectDB()
  const trimmed = query.replace(/^#/, "").trim()
  if (!trimmed) {
    const users = await User.find({ banned: { $ne: 1 } })
      .select("username email fullname avatar money totalMoney")
      .sort({ _id: -1 })
      .limit(20)
      .lean()
    return users.map((u) => ({
      id: String(u._id),
      username: u.username,
      email: u.email,
      name: u.fullname || u.username,
      money: u.money || 0,
    }))
  }

  const regex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
  const conditions: any[] = [{ username: regex }, { email: regex }]
  if (isValidObjectId(trimmed)) {
    conditions.push({ _id: trimmed })
  }
  const users = await User.find({
    banned: { $ne: 1 },
    $or: conditions,
  })
    .select("username email fullname avatar money totalMoney")
    .sort({ _id: -1 })
    .limit(30)
    .lean()

  return users.map((u) => ({
    id: String(u._id),
    username: u.username,
    email: u.email,
    name: u.fullname || u.username,
    money: u.money || 0,
  }))
}
