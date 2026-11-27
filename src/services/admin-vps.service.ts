import { TRPCError } from "@trpc/server"
import mongoose, { isValidObjectId } from "mongoose"
import { connectDB } from "@/lib/db"
import { VpsOrder, type IVpsOrder, type VpsOrderStatus, type VpsSite, VPS_SITES } from "@/models/service-order.model"
import { User } from "@/models/user.model"
import { logger } from "@/lib/logger"
import {
  notifyRenewVps,
  notifyVpsExpired,
  notifyVpsDelete,
  notifyVpsReminder,
  notifyVpsOverdueReminder,
} from "@/services/notify.service"
import {
  getProviderOsList,
  getProviderVps,
  providerVpsInfo,
  vpsAction,
  providerSucceeded,
  providerMessage,
} from "@/services/providers/vps-agency.client"

export interface ListAdminVpsInput {
  page?: number
  limit?: number
  site?: string
  search?: string
  username?: string
  ip?: string
  status?: string
  shortByDate?: string // '1' = today, '2' = this week, '3' = this month
  dateFrom?: string
  dateTo?: string
  sortBy?: string
  sortOrder?: "asc" | "desc"
}

export interface UpdateAdminVpsInput {
  id: string
  vpsId?: string
  remoteId?: string
  site?: VpsSite
  status?: VpsOrderStatus | string
  ip?: string
  username?: string
  password?: string
  os?: string
  price?: number
  cost?: number
  totalPrice?: number
  totalCost?: number
  billingCycle?: string
  billingCycleDay?: number
  nextDueDate?: string
  textConfig?: string
}

export interface CreateAdminVpsInput {
  userId?: string
  email?: string
  vpsId?: string
  remoteId: string
  site: VpsSite
  billingCycle: string
  billingCycleDay?: number
  price: number
  cost: number
  ip?: string
  username?: string
  password?: string
  os?: string
  textConfig?: string
  status?: VpsOrderStatus | string
}

/**
 * Tìm VpsOrder theo _id (ObjectId), legacyId hoặc remoteId
 */
export async function findVpsOrder(id: string): Promise<IVpsOrder | null> {
  await connectDB()
  const trimmed = String(id || "").trim()
  if (!trimmed) return null

  if (isValidObjectId(trimmed)) {
    const doc = await VpsOrder.findById(trimmed)
    if (doc) return doc
  }

  const legacyNum = Number(trimmed)
  if (!Number.isNaN(legacyNum) && Number.isFinite(legacyNum)) {
    const doc = await VpsOrder.findOne({
      $or: [
        { legacyId: String(legacyNum) },
        { remoteId: String(legacyNum) },
        { vpsId: String(legacyNum) },
      ],
    })
    if (doc) return doc
  }

  return await VpsOrder.findOne({
    $or: [
      { remoteId: trimmed },
      { vpsId: trimmed },
      { "info.vps-id": trimmed },
      { "info.vps_id": trimmed },
    ],
  })
}

export function parseCustomDate(val: any): Date | null {
  if (!val) return null
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val
  if (typeof val === "string") {
    const s = val.trim()
    if (!s) return null
    // Detect DD-MM-YYYY or DD/MM/YYYY
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(.*)$/)
    if (dmy) {
      const day = dmy[1].padStart(2, "0")
      const month = dmy[2].padStart(2, "0")
      const year = dmy[3]
      const rest = dmy[4] ? dmy[4].trim() : ""
      const iso = rest ? `${year}-${month}-${day}T${rest.replace(/^T/, "")}` : `${year}-${month}-${day}T00:00:00.000Z`
      const d = new Date(iso)
      if (!isNaN(d.getTime())) return d
    }
    const d = new Date(s)
    if (!isNaN(d.getTime())) return d
  }
  return null
}

export function formatCustomDateVi(d: Date | null): string {
  if (!d || isNaN(d.getTime())) return ""
  const day = String(d.getDate()).padStart(2, "0")
  const month = String(d.getMonth() + 1).padStart(2, "0")
  const year = d.getFullYear()
  return `${day}/${month}/${year}`
}

/**
 * Lấy danh sách VPS kèm thống kê tài chính và trạng thái đồng bộ
 */
export async function listAdminVps(input: ListAdminVpsInput) {
  await connectDB()

  const page = Math.max(1, input.page ?? 1)
  const limit = Math.max(1, Math.min(1000, input.limit ?? 20))
  const skip = (page - 1) * limit

  const query: Record<string, unknown> = {}

  // Lọc theo Site / Provider
  if (input.site && input.site !== "all") {
    const upperSite = input.site.toUpperCase()
    if (VPS_SITES.includes(upperSite as VpsSite)) {
      query.site = upperSite
    }
  }

  // Lọc theo trạng thái
  if (input.status && input.status !== "all") {
    const st = input.status.toLowerCase().trim()
    if (st === "on" || st === "active") {
      query.$or = [{ status: "active" }, { "info.vps-status": "on" }]
    } else if (st === "off") {
      query.$or = [{ status: "suspended" }, { "info.vps-status": "off" }]
    } else if (st === "expire" || st === "expired") {
      query.$or = [{ status: "expired" }, { "info.vps-status": "expire" }]
    } else if (st === "suspend" || st === "suspended") {
      query.$or = [{ status: "suspended" }, { "info.vps-status": "suspend" }]
    } else if (st === "delete_vps" || st === "cancelled" || st === "cancel") {
      query.$or = [{ status: { $in: ["cancelled", "deleted", "cancel"] } }, { "info.vps-status": "delete_vps" }]
    } else if (st === "progressing" || st === "waiting" || st === "rebuild") {
      query.$or = [{ status: "pending" }, { "info.vps-status": st }]
    } else {
      query.$or = [{ status: st }, { "info.vps-status": st }]
    }
  }

  // Lọc theo thời gian shortByDate
  if (input.shortByDate) {
    const now = new Date()
    if (input.shortByDate === "1") {
      // Hôm nay
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
      query.createdAt = { $gte: startOfDay, $lte: endOfDay }
    } else if (input.shortByDate === "2") {
      // Tuần này
      const day = now.getDay()
      const diff = now.getDate() - day + (day === 0 ? -6 : 1) // Thứ Hai
      const startOfWeek = new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0)
      const endOfWeek = new Date(now.getFullYear(), now.getMonth(), diff + 6, 23, 59, 59, 999)
      query.createdAt = { $gte: startOfWeek, $lte: endOfWeek }
    } else if (input.shortByDate === "3") {
      // Tháng này
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0)
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
      query.createdAt = { $gte: startOfMonth, $lte: endOfMonth }
    }
  }

  if (input.dateFrom || input.dateTo) {
    const dateRange: Record<string, unknown> = {}
    if (input.dateFrom) dateRange.$gte = new Date(input.dateFrom)
    if (input.dateTo) dateRange.$lte = new Date(input.dateTo)
    query.createdAt = dateRange
  }

  // Tìm kiếm theo username nếu có
  let userFilterIds: mongoose.Types.ObjectId[] | null = null
  if (input.username && input.username.trim()) {
    const users = await User.find({
      username: { $regex: input.username.trim(), $options: "i" },
    }).select("_id").lean()
    userFilterIds = users.map((u) => u._id as mongoose.Types.ObjectId)
    query.userId = { $in: userFilterIds }
  }

  // Tìm kiếm tổng hợp theo search keyword
  if (input.search && input.search.trim()) {
    const q = input.search.trim()
    const users = await User.find({
      $or: [
        { username: { $regex: q, $options: "i" } },
        { email: { $regex: q, $options: "i" } },
        { name: { $regex: q, $options: "i" } },
      ],
    }).select("_id").lean()
    const foundUserIds = users.map((u) => u._id as mongoose.Types.ObjectId)

    const searchConditions: any[] = [
      { "info.ip": { $regex: q, $options: "i" } },
      { "info.text-config": { $regex: q, $options: "i" } },
      { "info.username": { $regex: q, $options: "i" } },
      { remoteId: { $regex: q, $options: "i" } },
      { vpsId: { $regex: q, $options: "i" } },
      { legacyId: { $regex: q, $options: "i" } },
    ]

    if (foundUserIds.length > 0) {
      searchConditions.push({ userId: { $in: foundUserIds } })
    }

    if (query.$or) {
      query.$and = [{ $or: query.$or }, { $or: searchConditions }]
      delete query.$or
    } else {
      query.$or = searchConditions
    }
  }

  // Lọc theo IP cụ thể
  if (input.ip && input.ip.trim()) {
    query["info.ip"] = { $regex: input.ip.trim(), $options: "i" }
  }

  // Lấy dữ liệu danh sách
  const sortOption: Record<string, 1 | -1> = {}
  if (input.sortBy) {
    sortOption[input.sortBy] = input.sortOrder === "asc" ? 1 : -1
  } else {
    sortOption.createdAt = -1
  }
  // Stable tie-breaker prevents the same timestamp rows shifting across pages.
  sortOption._id = input.sortOrder === "asc" ? 1 : -1

  const [pageResult] = await VpsOrder.aggregate([
    { $match: query },
    { $sort: { ...sortOption, _id: -1 } },
    {
      $addFields: {
        __providerVpsKey: {
          $concat: [
            { $ifNull: ["$site", "VNCLOUD"] },
            ":",
            {
              $convert: {
                input: { $ifNull: ["$remoteId", { $ifNull: ["$vpsId", "$info.vps-id"] }] },
                to: "string",
                onError: "",
                onNull: "",
              },
            },
          ],
        },
      },
    },
    {
      $group: {
        _id: {
          $cond: [
            { $eq: ["$__providerVpsKey", { $concat: [{ $ifNull: ["$site", "VNCLOUD"] }, ":"] }] },
            { $concat: ["order:", { $toString: "$_id" }] },
            "$__providerVpsKey",
          ],
        },
        order: { $first: "$$ROOT" },
      },
    },
    { $replaceRoot: { newRoot: "$order" } },
    { $sort: { ...sortOption, _id: -1 } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: limit }],
        total: [{ $count: "count" }],
      },
    },
  ])
  const rawOrders = pageResult?.items ?? []
  const total = pageResult?.total?.[0]?.count ?? 0

  // Lấy thông tin Users liên quan
  const userIds = Array.from(new Set(rawOrders.map((o: any) => String(o.userId)).filter(Boolean)))
  const users = await User.find({ _id: { $in: userIds } })
    .select("_id username email name phone balance")
    .lean()
  const userMap = new Map<string, any>(users.map((u) => [String(u._id), u]))

  // Thống kê tổng hợp (toàn bộ theo query site hiện tại để người quản trị nắm tài chính)
  const statsFilter: Record<string, unknown> = {}
  if (query.site) {
    statsFilter.site = query.site
  }

  const allSiteOrders = await VpsOrder.find(statsFilter)
    .select("site remoteId vpsId status price cost totalPrice totalCost info")
    .lean()

  let statOrders = 0
  let statActive = 0
  let statExpire = 0
  let statPrice = 0
  let statCost = 0
  const seenStatsVps = new Set<string>()

  for (const item of allSiteOrders) {
    const detail = (item.info && typeof item.info === "object" ? item.info : {}) as Record<string, any>
    const remoteId = String((item as any).remoteId || (item as any).vpsId || detail["vps-id"] || detail.vps_id || "").trim()
    const key = remoteId ? `${String((item as any).site || "VNCLOUD").toUpperCase()}:${remoteId}` : `order:${String((item as any)._id)}`
    if (seenStatsVps.has(key)) continue
    seenStatsVps.add(key)
    statOrders++

    const rawSt = String(detail["vps-status"] || item.status || "").toLowerCase()
    if (rawSt === "on" || rawSt === "active" || item.status === "active") {
      statActive++
    }
    if (rawSt === "expire" || rawSt === "expired" || item.status === "expired") {
      statExpire++
    }

    const priceVal = Number(item.totalPrice || item.price || 0)
    const costVal = Number(item.totalCost || item.cost || 0)
    statPrice += priceVal
    statCost += costVal
  }

  const statProfit = statPrice - statCost
  const statMargin = statPrice > 0 ? Math.round((statProfit / statPrice) * 100) : 0

  // Format từng row. Dữ liệu đã được khử trùng lặp theo provider + remote ID ở pipeline phân trang.
  const items = rawOrders.map((order: any) => {
    const user = userMap.get(String(order.userId))
    const detail = (order.info && typeof order.info === "object" ? order.info : {}) as Record<string, any>

    const remoteId = String(
      order.remoteId ||
      order.vpsId ||
      detail["vps-id"] ||
      detail["vps_id"] ||
      ""
    ).trim()

    const ip = String(detail.ip || "").trim()
    const vpsUsername = String(detail.username || "root").trim()
    const vpsPassword = String(detail.password || "").trim()
    const textConfig = String(
      detail["text-config"] ||
      detail.textConfig ||
      detail.config ||
      `${detail.cpu || 0} CPU - ${detail.ram || 0} GB RAM - ${detail.disk || 0} GB Disk`
    ).trim()
    const os = String(detail.os || detail["operating-system"] || "").trim()
    const parsedCreate = parseCustomDate(detail.date_create || detail.dateCreate || order.createdAt)
    const dateCreate = parsedCreate ? formatCustomDateVi(parsedCreate) : ""

    const rawDueDate = detail.next_due || detail.next_due_date || detail.nextDueDate || order.endDate
    const parsedDue = parseCustomDate(rawDueDate)
    const nextDueDate = parsedDue ? formatCustomDateVi(parsedDue) : ""
    const daysLeft = parsedDue ? Math.ceil((parsedDue.getTime() - Date.now()) / (24 * 60 * 60 * 1000)) : ""

    const price = Number(order.price || 0)
    const cost = Number(order.cost || 0)
    const totalPrice = Number(order.totalPrice || order.price || 0)
    const totalCost = Number(order.totalCost || order.cost || 0)
    const profit = totalPrice - totalCost

    const rawStatus = String(detail["vps-status"] || order.status || "").toLowerCase()
    let statusLabel = "Đang xử lý"
    let statusColor = "secondary"

    if (rawStatus === "on" || rawStatus === "active") {
      statusLabel = "Đang bật"
      statusColor = "success"
    } else if (rawStatus === "off") {
      statusLabel = "Đã tắt"
      statusColor = "dark"
    } else if (rawStatus === "progressing" || rawStatus === "waiting") {
      statusLabel = "Đang tạo"
      statusColor = "warning"
    } else if (rawStatus === "rebuild") {
      statusLabel = "Đang cài lại"
      statusColor = "info"
    } else if (rawStatus === "expire" || rawStatus === "expired") {
      statusLabel = "Hết hạn"
      statusColor = "danger"
    } else if (rawStatus === "suspend" || rawStatus === "suspended") {
      statusLabel = "Đã khóa"
      statusColor = "danger"
    } else if (rawStatus === "delete_vps" || rawStatus === "cancelled" || rawStatus === "cancel") {
      statusLabel = "Đã xóa"
      statusColor = "danger"
    }

    return {
      id: String(order._id),
      legacyId: order.legacyId ? String(order.legacyId) : null,
      vpsId: String(order.vpsId || ""),
      remoteId,
      site: order.site || "VNCLOUD",
      userId: String(order.userId),
      customerUsername: user?.username || "N/A",
      customerEmail: user?.email || "N/A",
      customerName: user?.name || "",
      ip,
      vpsUsername,
      vpsPassword,
      os,
      planName: textConfig,
      billingCycle: order.billingCycle || detail["billing-cycle"] || "1 Tháng",
      billingCycleDay: order.billingCycleDay || 30,
      dateCreate,
      nextDueDate,
      daysLeft,
      price,
      cost,
      totalPrice,
      totalCost,
      profit,
      status: order.status,
      rawStatus,
      statusLabel,
      statusColor,
      htmlStatus: detail["html-vps-status"] || "",
      provisioningState: order.provisioningState || "active",
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      detail,
    }
  })

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    stats: {
      orders: statOrders,
      active: statActive,
      expire: statExpire,
      price: statPrice,
      cost: statCost,
      profit: statProfit,
      margin: statMargin,
    },
  }
}

/**
 * Lấy chi tiết đơn hàng VPS cho Admin, kèm danh sách OS hỗ trợ từ nhà cung cấp
 */
export async function getAdminVpsDetail(id: string) {
  await connectDB()
  const order = await findVpsOrder(id)
  if (!order) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy đơn hàng VPS với mã #${id}` })
  }

  const user = await User.findById(order.userId).select("_id username email name phone balance").lean()
  const detail = (order.info && typeof order.info === "object" ? order.info : {}) as Record<string, any>

  const remoteId = String(
    order.remoteId ||
    order.vpsId ||
    detail["vps-id"] ||
    detail["vps_id"] ||
    ""
  ).trim()

  // Lấy danh sách OS từ Provider (hoặc fallback)
  let osList: Array<{ id: string; name: string }> = []
  try {
    const res: any = await getProviderOsList(order.site || "VNCLOUD")
    const rawList = Array.isArray(res) ? res : res?.data || res?.metadata?.data || res?.result || []
    if (Array.isArray(rawList)) {
      osList = rawList
        .map((item: any) => ({
          id: String(item.id ?? item["os-id"] ?? item.os_id ?? item.name ?? ""),
          name: String(item.name ?? item["os-name"] ?? item.title ?? item.id ?? "Hệ điều hành"),
        }))
        .filter((item: any) => item.id)
    }
  } catch (err) {
    logger.warn("Không thể tải danh sách OS từ provider VPS", { site: order.site, error: err })
  }

  if (osList.length === 0) {
    osList = [
      { id: "ubuntu-22.04", name: "Ubuntu 22.04 LTS (64-bit)" },
      { id: "ubuntu-20.04", name: "Ubuntu 20.04 LTS (64-bit)" },
      { id: "debian-12", name: "Debian 12 Bookworm (64-bit)" },
      { id: "debian-11", name: "Debian 11 Bullseye (64-bit)" },
      { id: "almalinux-9", name: "AlmaLinux 9 (64-bit)" },
      { id: "rocky-9", name: "Rocky Linux 9 (64-bit)" },
      { id: "centos-7", name: "CentOS 7 (64-bit)" },
      { id: "windows-2019", name: "Windows Server 2019 Standard" },
      { id: "windows-2022", name: "Windows Server 2022 Standard" },
    ]
  }

  const rawOrder = order as any
  const legacyId = rawOrder.legacyId ? String(rawOrder.legacyId) : null
  const ip = String(detail.ip || detail["ip-address"] || "").trim()
  const username = String(detail.username || detail.user || "root").trim()
  const password = String(detail.password || "").trim()
  const os = String(detail.os || detail["operating-system"] || "").trim()
  const textConfig = String(detail.textConfig || detail.config || "").trim()
  const rawDue = detail.next_due || detail.next_due_date || detail.nextDueDate || rawOrder.endDate
  const parsedDue = parseCustomDate(rawDue)
  const nextDueDate = parsedDue ? parsedDue.toISOString().slice(0, 10) : ""

  return {
    id: String(order._id),
    _id: String(order._id),
    legacyId,
    userId: String(order.userId),
    vpsId: String(order.vpsId || ""),
    remoteId,
    site: (order.site || "VNCLOUD") as "VNCLOUD" | "CLOUDNEST" | "H2CLOUD",
    billingCycle: order.billingCycle || "monthly",
    billingCycleDay: order.billingCycleDay || 30,
    price: order.price,
    cost: order.cost,
    totalPrice: order.totalPrice,
    totalCost: order.totalCost,
    status: order.status,
    ip,
    username,
    password,
    os,
    textConfig,
    nextDueDate,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    customerUsername: user?.username || "N/A",
    customerEmail: user?.email || "N/A",
    customerBalance: (user as any)?.money || 0,
    remoteInfo: detail || null,
    detail,
    osList,
    order: {
      _id: String(order._id),
      legacyId,
      userId: String(order.userId),
      vpsId: String(order.vpsId || ""),
      remoteId,
      site: order.site || "VNCLOUD",
      billingCycle: order.billingCycle || "monthly",
      billingCycleDay: order.billingCycleDay || 30,
      price: order.price,
      cost: order.cost,
      totalPrice: order.totalPrice,
      totalCost: order.totalCost,
      status: order.status,
      provisioningState: order.provisioningState,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    },
    user: user ? {
      id: String(user._id),
      username: user.username,
      email: user.email,
      money: (user as any).money || 0,
    } : null,
  }
}

/**
 * Cập nhật thông tin đơn hàng VPS
 */
export async function updateAdminVps(input: UpdateAdminVpsInput) {
  await connectDB()
  const order = await findVpsOrder(input.id)
  if (!order) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy đơn hàng VPS với mã #${input.id}` })
  }

  const currentDetail = (order.info && typeof order.info === "object" ? { ...order.info } : {}) as Record<string, any>

  if (input.vpsId !== undefined) {
    order.vpsId = input.vpsId
    currentDetail["vps-id"] = input.vpsId
  }

  if (input.remoteId !== undefined) {
    order.remoteId = input.remoteId
    currentDetail["vps-id"] = input.remoteId
  }

  if (input.site !== undefined) {
    order.site = input.site
  }

  if (input.status !== undefined) {
    order.status = input.status as VpsOrderStatus
  }

  if (input.price !== undefined) {
    order.price = input.price
  }

  if (input.cost !== undefined) {
    order.cost = input.cost
  }

  if (input.totalPrice !== undefined) {
    order.totalPrice = input.totalPrice
  }

  if (input.totalCost !== undefined) {
    order.totalCost = input.totalCost
  }

  if (input.billingCycle !== undefined) {
    order.billingCycle = input.billingCycle
    currentDetail["billing-cycle"] = input.billingCycle
  }

  if (input.billingCycleDay !== undefined) {
    order.billingCycleDay = input.billingCycleDay
  }

  if (input.ip !== undefined) {
    currentDetail.ip = input.ip
  }

  if (input.username !== undefined) {
    currentDetail.username = input.username
  }

  if (input.password !== undefined) {
    currentDetail.password = input.password
  }

  if (input.os !== undefined) {
    currentDetail.os = input.os
  }

  if (input.nextDueDate !== undefined) {
    currentDetail.next_due_date = input.nextDueDate
    currentDetail.next_due = input.nextDueDate
  }

  if (input.textConfig !== undefined) {
    currentDetail["text-config"] = input.textConfig
  }

  order.info = currentDetail
  await order.save()

  return { success: true, message: "Cập nhật đơn hàng VPS thành công!" }
}

/**
 * Thực hiện hành động quản trị VPS (Start, Stop, Restart, Rebuild, Renew, Sync, Transfer)
 */
export async function performAdminVpsAction(input: {
  id: string
  action: string | number
  osId?: string
  targetEmail?: string
}) {
  await connectDB()
  const order = await findVpsOrder(input.id)
  if (!order) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy đơn hàng VPS với mã #${input.id}` })
  }

  const detail = (order.info && typeof order.info === "object" ? order.info : {}) as Record<string, any>
  const remoteId = String(
    order.remoteId ||
    order.vpsId ||
    detail["vps-id"] ||
    detail["vps_id"] ||
    ""
  ).trim()

  const actionStr = String(input.action).toLowerCase().trim()

  // Đồng bộ chi tiết từ Provider
  if (actionStr === "sync" || actionStr === "detail") {
    if (!remoteId) {
      return { success: true, message: "Chưa có Remote ID từ nhà cung cấp", detail }
    }
    try {
      const live = await getProviderVps(order.site || "VNCLOUD", remoteId)
      if (live && typeof live === "object") {
        const liveObj = providerVpsInfo(live)
        if (liveObj && typeof liveObj === "object" && Object.keys(liveObj).length > 0) {
          order.info = { ...detail, ...liveObj }
          if (liveObj.ip) (order.info as any).ip = liveObj.ip
          if (liveObj["vps-status"]) {
            (order.info as any)["vps-status"] = liveObj["vps-status"]
            const st = String(liveObj["vps-status"]).toLowerCase()
            if (st === "active" || st === "on") order.status = "active"
            else if (st === "delete_vps" || st === "deleted") order.status = "cancelled"
            else if (st === "suspend" || st === "suspended") order.status = "suspended"
          }
          if (liveObj["vps-id"] || remoteId) {
            order.remoteId = String(liveObj["vps-id"] || remoteId)
          }
          await order.save()
          return { success: true, message: "Đồng bộ từ nhà cung cấp thành công!", detail: order.info }
        }
      }
      return { success: true, message: "Đã kiểm tra nhà cung cấp", detail }
    } catch (err: any) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: `Đồng bộ thất bại: ${err?.message || "Lỗi kết nối Provider"}`,
      })
    }
  }

  // Chuyển giao quyền sở hữu VPS cho khách hàng khác
  if (actionStr === "transfer") {
    const targetEmail = String(input.targetEmail || "").trim().toLowerCase()
    if (!targetEmail) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng cung cấp email khách hàng nhận VPS" })
    }
    const target = await User.findOne({ email: targetEmail }).select("_id email").lean()
    if (!target) {
      throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy khách hàng với email ${targetEmail}` })
    }
    order.userId = target._id as any
    await order.save()
    return { success: true, message: `Đã chuyển đơn hàng VPS sang tài khoản ${targetEmail}!` }
  }

  if (!remoteId) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "VPS chưa có mã máy chủ từ nhà cung cấp (Remote ID). Vui lòng kiểm tra lại cấu hình.",
    })
  }

  let providerAction = actionStr
  let actionLabel = "Thao tác VPS"

  if (actionStr === "1" || actionStr === "start" || actionStr === "on") {
    providerAction = "on"
    actionLabel = "Khởi động VPS"
  } else if (actionStr === "2" || actionStr === "stop" || actionStr === "off") {
    providerAction = "off"
    actionLabel = "Tắt VPS"
  } else if (actionStr === "3" || actionStr === "restart" || actionStr === "reboot") {
    providerAction = "restart"
    actionLabel = "Khởi động lại VPS"
  } else if (actionStr === "4" || actionStr === "rebuild" || actionStr === "reinstall") {
    providerAction = "confirm-rebuild-vps"
    actionLabel = "Cài lại hệ điều hành (Rebuild)"
  } else if (actionStr === "5" || actionStr === "renew") {
    providerAction = "renew"
    actionLabel = "Gia hạn VPS"
  }

  const payload: any = {
    action: providerAction,
    remoteId,
  }

  if (input.osId) {
    payload.osId = String(input.osId)
  }

  try {
    const res = await vpsAction(order.site || "VNCLOUD", payload)
    if (!providerSucceeded(res)) {
      const msg = providerMessage(res, `${actionLabel} thất bại từ nhà cung cấp`)
      throw new TRPCError({ code: "BAD_REQUEST", message: msg })
    }

    // Cập nhật trạng thái sau khi thao tác thành công
    const nextDetail = { ...detail }
    if (providerAction === "on") {
      nextDetail["vps-status"] = "on"
      order.status = "active"
    } else if (providerAction === "off") {
      nextDetail["vps-status"] = "off"
      order.status = "suspended"
    } else if (providerAction === "confirm-rebuild-vps") {
      nextDetail["vps-status"] = "rebuild"
      if (input.osId) nextDetail.os = input.osId
    }

    order.info = nextDetail
    await order.save()

    if (providerAction === "renew") {
      void notifyRenewVps({
        userId: String(order.userId),
        orderId: (order as any).orderId || (order as any).transId || String(order._id),
        packageName: (order as any).packageName || (order as any).planName || "VPS",
        billingCycle: (order as any).billingCycle || "1 tháng",
        total: Number((order as any).amount || (order as any).price || 0),
      })
    }

    return { success: true, message: `${actionLabel} thành công!` }
  } catch (err: any) {
    if (err instanceof TRPCError) throw err
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `${actionLabel} thất bại: ${err?.message || "Lỗi không xác định"}`,
    })
  }
}

/**
 * Đồng bộ toàn bộ dữ liệu VPS từ Provider API theo từng nhà cung cấp
 */
export async function syncAllAdminVps(site?: string, limit?: number) {
  await connectDB()

  const query: Record<string, unknown> = {}
  if (site && site !== "all") {
    query.site = site.toUpperCase()
  }

  let queryBuilder = VpsOrder.find(query).sort({ updatedAt: -1 })
  if (limit && limit > 0) {
    queryBuilder = queryBuilder.limit(limit)
  }

  const orders = await queryBuilder.lean()
  const results: Array<{ id: string; remoteId: string; ok: boolean; message: string }> = []

  let succeeded = 0
  let failed = 0

  for (const order of orders) {
    const detail = (order.info && typeof order.info === "object" ? order.info : {}) as Record<string, any>
    const remoteId = String(
      order.remoteId ||
      detail["vps-id"] ||
      detail["vps_id"] ||
      order.vpsId ||
      ""
    ).trim()

    try {
      let liveObj: Record<string, any> = {}
      if (remoteId) {
        try {
          const live = await getProviderVps(order.site || "VNCLOUD", remoteId)
          if (live && typeof live === "object") {
            liveObj = providerVpsInfo(live) || {}
          }
        } catch (err: any) {
          logger.warn("Lỗi khi lấy thông tin VPS từ nhà cung cấp", { err: err?.message, remoteId, orderId: String(order._id) })
        }
      }

      const merged = { ...detail, ...liveObj }
      const updateDoc: any = { info: merged }

      const liveIp = String(liveObj.ip || liveObj.ip_address || liveObj["ip-address"] || "").trim()
      if (liveIp) {
        merged.ip = liveIp
      }
      const livePassword = String(liveObj.password || liveObj.root_password || "").trim()
      if (livePassword) {
        merged.password = livePassword
      }
      const liveOs = liveObj.operating_system || liveObj.os || liveObj["operating-system"]
      if (liveOs) {
        merged.os = liveOs
      }
      const liveNextDue = liveObj.next_due || liveObj["next-due-date"] || liveObj["next_due_date"]
      if (liveNextDue) {
        merged.next_due = liveNextDue
      }

      if (liveObj["vps-id"] || remoteId) {
        updateDoc.remoteId = String(liveObj["vps-id"] || remoteId)
      }

      const liveStatus = String(liveObj["vps-status"] || liveObj.status || detail["vps-status"] || "").toLowerCase().trim()
      if (liveStatus) {
        merged["vps-status"] = liveStatus
      }

      // Logic Vòng đời & Hết hạn (Lifecycle Engine)
      const now = Date.now()
      const rawOrder = order as any
      const dueDateRaw = rawOrder.endDate || rawOrder.expiredAt || merged.next_due || merged["next-due-date"] || merged["next_due_date"]
      let dueTime = 0
      if (dueDateRaw) {
        const parsed = new Date(dueDateRaw).getTime()
        if (!isNaN(parsed) && parsed > 0) {
          dueTime = parsed
        }
      }

      const vpsName = detail["text-config"] || detail.product_name || `Cloud VPS #${order.vpsId || order._id}`
      const vpsIp = merged.ip || rawOrder.ip || ""
      const GRACE_PERIOD_MS = 7 * 24 * 60 * 60 * 1000 // 7 ngày quá hạn nhà cung cấp mới xóa hoàn toàn

      let finalStatus = order.status

      if (liveStatus === "delete_vps" || liveStatus === "deleted") {
        finalStatus = "cancelled"
        merged["vps-status"] = "deleted"
        if (order.notificationDelete !== 1) {
          updateDoc.notificationDelete = 1
          void notifyVpsDelete({
            userId: String(order.userId),
            orderId: String(order._id),
            vpsName,
            ip: vpsIp,
          })
        }
      } else if (dueTime > 0 && now > dueTime + GRACE_PERIOD_MS) {
        // Quá hạn 7 ngày -> Nhà cung cấp xóa hoàn toàn -> Hủy / Xóa VPS
        finalStatus = "cancelled"
        merged["vps-status"] = "deleted"
        if (order.notificationDelete !== 1) {
          updateDoc.notificationDelete = 1
          void notifyVpsDelete({
            userId: String(order.userId),
            orderId: String(order._id),
            vpsName,
            ip: vpsIp,
          })
        }
      } else if (dueTime > 0 && now > dueTime) {
        // Đã đến ngày hết hạn nhưng chưa quá 7 ngày -> Expired (quá hạn)
        finalStatus = "expired"
        merged["vps-status"] = "expired"

        const daysOverdue = Math.min(7, Math.max(1, Math.floor((now - dueTime) / (24 * 60 * 60 * 1000)) + 1))
        const daysUntilDelete = Math.max(0, 7 - Math.floor((now - dueTime) / (24 * 60 * 60 * 1000)))

        if (order.notificationExpired !== 1) {
          updateDoc.notificationExpired = 1
          merged.lastOverdueDay = daysOverdue
          void notifyVpsExpired({
            userId: String(order.userId),
            orderId: String(order._id),
            vpsName,
            ip: vpsIp,
            daysUntilDelete,
          })
        } else if (merged.lastOverdueDay !== daysOverdue) {
          // Nhắc nhở quá hạn định kỳ theo ngày trong thời gian ân hạn 7 ngày
          merged.lastOverdueDay = daysOverdue
          void notifyVpsOverdueReminder({
            userId: String(order.userId),
            orderId: String(order._id),
            vpsName,
            ip: vpsIp,
            daysOverdue,
            daysUntilDelete,
          })
        }
      } else if (liveStatus === "suspend" || liveStatus === "suspended") {
        finalStatus = "suspended"
      } else if (liveStatus === "active" || liveStatus === "on" || (merged.ip && liveStatus !== "off" && liveStatus !== "stopped")) {
        finalStatus = "active"
        updateDoc.provisioningState = "active"
        if (!merged["vps-status"] || merged["vps-status"] === "progressing") {
          merged["vps-status"] = "on"
        }
      }

      // Nhắc nhở trước khi hết hạn (trước tối đa 7 ngày)
      if (dueTime > 0 && dueTime > now && (dueTime - now) <= 7 * 24 * 60 * 60 * 1000) {
        const daysLeft = Math.max(1, Math.ceil((dueTime - now) / (24 * 60 * 60 * 1000)))
        // Gửi nhắc nhở khi phát hiện trong vòng 7 ngày và định kỳ vào các mốc 7, 5, 3, 2, 1 ngày
        if (order.notified !== 1 || (merged.lastReminderDaysLeft !== daysLeft && [7, 5, 3, 2, 1].includes(daysLeft))) {
          merged.lastReminderDaysLeft = daysLeft
          updateDoc.notified = 1
          void notifyVpsReminder({
            userId: String(order.userId),
            orderId: String(order._id),
            vpsName,
            ip: vpsIp,
            daysLeft,
          })
        }
      }

      updateDoc.status = finalStatus
      updateDoc.info = merged

      await VpsOrder.updateOne({ _id: order._id }, { $set: updateDoc })
      results.push({
        id: String(order._id),
        remoteId: String(liveObj["vps-id"] || remoteId || "N/A"),
        ok: true,
        message: `Đồng bộ thành công (${finalStatus})`,
      })
      succeeded++
    } catch (err: any) {
      results.push({
        id: String(order._id),
        remoteId: remoteId || "N/A",
        ok: false,
        message: err?.message || "Lỗi đồng bộ",
      })
      failed++
    }
  }

  return {
    total: orders.length,
    succeeded,
    failed,
    details: results,
  }
}

/**
 * Thêm / Gắn VPS thủ công cho khách hàng
 */
export async function createAdminVps(input: CreateAdminVpsInput) {
  await connectDB()

  let user = null
  if (input.userId && isValidObjectId(input.userId)) {
    user = await User.findById(input.userId).select("_id username email fullname").lean()
  }
  if (!user && input.email) {
    user = await User.findOne({ email: input.email.trim().toLowerCase() }).select("_id username email fullname").lean()
  }
  if (!user) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy người dùng phù hợp` })
  }

  const detail: Record<string, any> = {
    "vps-id": input.remoteId,
    ip: input.ip || "",
    username: input.username || "root",
    password: input.password || "",
    os: input.os || "",
    "text-config": input.textConfig || "",
    "billing-cycle": input.billingCycle || "monthly",
    "vps-status": input.status === "active" ? "on" : "progressing",
    date_create: new Date().toLocaleDateString("vi-VN"),
  }

  // Tự động đồng bộ IP, HĐH, cấu hình từ API nhà cung cấp
  if (input.remoteId) {
    try {
      const live = await getProviderVps(input.site || "CLOUDNEST", input.remoteId)
      if (live && typeof live === "object") {
        const liveObj = providerVpsInfo(live)
        if (liveObj && typeof liveObj === "object") {
          Object.assign(detail, liveObj)
          if (liveObj.ip) detail.ip = liveObj.ip
          const liveOs = liveObj.os || liveObj.os_name || liveObj.osname
          if (liveOs) detail.os = liveOs
          const liveConfig = liveObj.config || liveObj["text-config"] || liveObj.textConfig
          if (liveConfig) detail["text-config"] = liveConfig
          if (liveObj["vps-status"]) {
            detail["vps-status"] = liveObj["vps-status"]
            const st = String(liveObj["vps-status"]).toLowerCase()
            if (st === "active" || st === "on") input.status = "active"
            else if (st === "delete_vps" || st === "deleted") input.status = "cancelled"
            else if (st === "suspend" || st === "suspended") input.status = "suspended"
          }
          if (liveObj["vps-id"]) {
            input.remoteId = String(liveObj["vps-id"])
          }
        }
      }
    } catch (err) {
      logger.warn("Tự động đồng bộ VPS từ API khi tạo mới thất bại, dùng dữ liệu mặc định", { module: "admin-vps", err: String(err) })
    }
  }

  if (!detail["text-config"]) {
    detail["text-config"] = `Cloud VPS #${input.remoteId}`
  }

  const priceVal = Number(input.price) || 0
  const costVal = Number(input.cost) || 0

  const order = new VpsOrder({
    userId: user._id,
    vpsId: input.vpsId || input.remoteId,
    remoteId: input.remoteId,
    site: input.site,
    billingCycle: input.billingCycle || "monthly",
    billingCycleDay: input.billingCycleDay || 30,
    price: priceVal,
    cost: costVal,
    totalPrice: priceVal,
    totalCost: costVal,
    status: input.status || (detail.ip ? "active" : "pending"),
    provisioningState: "active",
    paymentStatus: "paid",
    info: detail,
  })

  await order.save()
  return { success: true, message: "Tạo và đồng bộ VPS thành công!", id: String(order._id) }
}

/**
 * Xóa đơn hàng VPS
 */
export async function deleteAdminVps(id: string) {
  await connectDB()
  const order = await findVpsOrder(id)
  if (!order) {
    throw new TRPCError({ code: "NOT_FOUND", message: `Không tìm thấy đơn hàng VPS với mã #${id}` })
  }

  await VpsOrder.deleteOne({ _id: order._id })
  return { success: true, message: `Đã xóa đơn hàng VPS #${id} thành công!` }
}
