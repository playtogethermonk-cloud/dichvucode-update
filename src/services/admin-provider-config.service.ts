import { TRPCError } from "@trpc/server"
import mongoose from "mongoose"
import { ServiceProviderConfig, type ProviderConfigKind, type VpsAgencySite } from "@/models/service-provider-config.model"
import { decryptValue, encryptValue } from "@/lib/encryption"

const VPS_SITES: VpsAgencySite[] = ["VNCLOUD", "CLOUDNEST", "H2CLOUD"]

type Input = {
  kind: ProviderConfigKind
  site: string
  label?: string | null
  host?: string | null
  username?: string | null
  password?: string | null
  apiUsername?: string | null
  apiApp?: string | null
  apiSecret?: string | null
  apiKey?: string | null
  apiKeyHeader?: string | null
  authToken?: string | null
  enabled: boolean
}

function validate(input: Input) {
  const site = input.site.trim().toUpperCase()
  if (input.kind === "whm" && !/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(site)) throw new TRPCError({ code: "BAD_REQUEST", message: "Mã máy chủ WHM chỉ được gồm chữ, số, dấu gạch ngang hoặc gạch dưới" })
  if (input.kind === "vps_agency" && !VPS_SITES.includes(site as VpsAgencySite)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Provider VPS không được hỗ trợ" })
  }
  if (input.kind === "proxy_agency" && site !== "CLOUDNEST") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Proxy hiện chỉ hỗ trợ nhà cung cấp CloudNest" })
  }
  if (input.kind === "whm" && (!input.host?.trim() || !input.username?.trim())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "WHM cần host và username" })
  }
  if (input.kind === "vps_agency" && (!input.apiUsername?.trim() || !input.apiApp?.trim())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "API VPS agency cần api username và application" })
  }
  if (input.kind === "proxy_agency" && !input.apiKey?.trim()) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "CloudNest Proxy cần API Key riêng" })
  }
  if (input.kind === "proxy_agency" && !/^[A-Za-z0-9-]{1,64}$/.test((input.apiKeyHeader || "api-key").trim())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Tên header API Key chỉ được gồm chữ, số và dấu gạch ngang (tối đa 64 ký tự)" })
  }
  return site
}

function safe(doc: any) {
  const secretEnc = doc.kind === "whm" ? doc.passwordEnc : doc.apiSecretEnc
  const tokenEnc = doc.authTokenEnc
  return {
    id: String(doc._id), kind: doc.kind, site: doc.site, label: doc.label, host: doc.host,
    username: doc.username, apiUsername: doc.apiUsername, apiApp: doc.apiApp,
    enabled: doc.enabled, hasPassword: !!decryptValue(doc.passwordEnc),
    hasApiSecret: !!decryptValue(doc.apiSecretEnc), hasApiKey: !!decryptValue(doc.apiKeyEnc),
    hasAuthToken: !!decryptValue(doc.authTokenEnc),
    apiKeyHeader: doc.apiKeyHeader || "api-key",
    secretConfigured: !!secretEnc || !!doc.apiKeyEnc, tokenConfigured: !!tokenEnc,
    updatedAt: doc.updatedAt,
  }
}

export async function listProviderConfigs() {
  const docs = await ServiceProviderConfig.find({}).sort({ kind: 1, site: 1 }).lean()
  return docs.map(safe)
}

export async function saveProviderConfig(input: Input) {
  const site = validate(input)
  if (input.kind === "whm" && input.enabled) {
    await ServiceProviderConfig.updateMany({ kind: "whm", site: { $ne: site } }, { $set: { enabled: false } })
  }
  const update: Record<string, unknown> = {
    kind: input.kind, site, label: input.label?.trim() || null,
    host: input.kind === "whm" ? input.host?.trim() || null : null,
    username: input.kind === "whm" ? input.username?.trim() || null : null,
    apiUsername: input.kind === "vps_agency" ? input.apiUsername?.trim() || null : null,
    apiApp: input.kind === "vps_agency" ? input.apiApp?.trim() || null : null,
    enabled: input.enabled,
  }
  if (input.password?.trim()) update.passwordEnc = encryptValue(input.password.trim())
  if (input.kind === "proxy_agency") {
    // Remove the obsolete VPS-style credential fields from the Proxy profile.
    update.apiSecretEnc = null
    update.authTokenEnc = null
    update.apiKeyHeader = (input.apiKeyHeader || "api-key").trim()
    if (input.apiKey?.trim()) update.apiKeyEnc = encryptValue(input.apiKey.trim())
  } else if (input.kind === "vps_agency") {
    if (input.apiSecret?.trim()) update.apiSecretEnc = encryptValue(input.apiSecret.trim())
    if (input.authToken?.trim()) update.authTokenEnc = encryptValue(input.authToken.trim())
  }
  const doc = await ServiceProviderConfig.findOneAndUpdate(
    { kind: input.kind, site }, { $set: update }, { upsert: true, new: true, runValidators: true }
  )
  if (!doc) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không lưu được cấu hình provider" })
  return safe(doc)
}

export async function deleteProviderConfig(kind: ProviderConfigKind, rawSite: string) {
  const site = rawSite.trim().toUpperCase()
  const result = await ServiceProviderConfig.deleteOne({ kind, site })
  return { deleted: result.deletedCount === 1 }
}

export type HostingServerFilter = {
  ip?: string | null
  username?: string | null
  createGettime?: string | null
  shortByDate?: string | null
  page?: number
  limit?: number
}

export type HostingServerItem = {
  id: string
  site: string
  ip: string
  username: string
  status: number
  createdAt: string
  updatedAt: string
}

async function ensureWhmSeeded(): Promise<void> {
  const count = await ServiceProviderConfig.countDocuments({ kind: "whm" })
  if (count > 0) return

  try {
    const db = mongoose.connection.db
    if (!db) return
    const legacyServers = await db.collection("hostingservers").find({
      $or: [{ panelType: "cpanel" }, { host: "160.191.244.151" }],
    }).toArray()

    for (let i = 0; i < legacyServers.length; i++) {
      const s = legacyServers[i]
      if (s.host && s.username) {
        const site = `WHM_${i + 1}`
        const rawPass = String(s.passwordEnc || s.apiToken || "").trim()
        const passEnc = rawPass ? (rawPass.length > 50 && rawPass.includes(":") ? rawPass : encryptValue(rawPass)) : null
        await ServiceProviderConfig.create({
          kind: "whm",
          site,
          label: s.name || `WHM Server ${i + 1}`,
          host: String(s.host).trim(),
          username: String(s.username).trim(),
          passwordEnc: passEnc,
          enabled: s.status === "active",
        })
      }
    }
  } catch {
    // ignore seeding error
  }
}

export async function listHostingServers(filters: HostingServerFilter = {}) {
  await ensureWhmSeeded()

  const limit = Math.max(1, Math.min(1000, Number(filters.limit) || 10))
  const page = Math.max(1, Number(filters.page) || 1)
  const skip = (page - 1) * limit

  const query: Record<string, unknown> = { kind: "whm" }

  if (filters.ip?.trim()) {
    query.host = { $regex: filters.ip.trim(), $options: "i" }
  }
  if (filters.username?.trim()) {
    query.username = { $regex: filters.username.trim(), $options: "i" }
  }

  // Short by date
  const now = new Date()
  if (filters.shortByDate === "1") {
    // Hôm nay
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
    query.createdAt = { $gte: start, $lte: end }
  } else if (filters.shortByDate === "2") {
    // Tuần này (bắt đầu từ Thứ 2)
    const day = now.getDay()
    const diff = (day === 0 ? -6 : 1) - day
    const monday = new Date(now)
    monday.setDate(now.getDate() + diff)
    monday.setHours(0, 0, 0, 0)
    const sunday = new Date(monday)
    sunday.setDate(monday.getDate() + 6)
    sunday.setHours(23, 59, 59, 999)
    query.createdAt = { $gte: monday, $lte: sunday }
  } else if (filters.shortByDate === "3") {
    // Tháng này
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
    query.createdAt = { $gte: start, $lte: end }
  } else if (filters.createGettime?.trim()) {
    const parts = filters.createGettime.replace(/-/g, "/").split(" to ")
    if (parts.length === 2 && parts[0] && parts[1]) {
      const start = new Date(`${parts[0].trim()} 00:00:00`)
      const end = new Date(`${parts[1].trim()} 23:59:59`)
      if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
        query.createdAt = { $gte: start, $lte: end }
      }
    } else if (parts.length === 1 && parts[0]) {
      const date = new Date(parts[0].trim())
      if (!isNaN(date.getTime())) {
        const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
        const end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
        query.createdAt = { $gte: start, $lte: end }
      }
    }
  }

  const [total, docs] = await Promise.all([
    ServiceProviderConfig.countDocuments(query),
    ServiceProviderConfig.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
  ])

  const items: HostingServerItem[] = docs.map((doc: any) => ({
    id: String(doc._id),
    site: String(doc.site || ""),
    ip: String(doc.host || ""),
    username: String(doc.username || ""),
    status: doc.enabled ? 1 : 0,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  }))

  return {
    items,
    total,
    page,
    limit,
  }
}

export async function getHostingServerById(id: string): Promise<HostingServerItem> {
  const doc = await ServiceProviderConfig.findOne({ _id: id, kind: "whm" }).lean() as any
  if (!doc) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Máy chủ không tồn tại" })
  }
  return {
    id: String(doc._id),
    site: String(doc.site || ""),
    ip: String(doc.host || ""),
    username: String(doc.username || ""),
    status: doc.enabled ? 1 : 0,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  }
}

export async function createHostingServer(input: {
  ip: string
  username: string
  password: string
  status?: number
}) {
  const ip = input.ip.trim()
  const username = input.username.trim()
  const password = input.password.trim()
  const status = Number(input.status || 0) ? 1 : 0

  if (!ip || !username || !password) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Vui lòng nhập đủ IP, tài khoản và mật khẩu",
    })
  }

  // Generate unique site identifier
  const baseSite = `WHM_${ip.replace(/[^a-zA-Z0-9]/g, "_")}`.slice(0, 24)
  let site = baseSite
  let counter = 1
  while (await ServiceProviderConfig.exists({ kind: "whm", site })) {
    site = `${baseSite}_${counter}`
    counter++
  }

  // Enforce: "Chỉ được phép có một máy chủ đang hoạt động"
  if (status === 1) {
    await ServiceProviderConfig.updateMany({ kind: "whm" }, { $set: { enabled: false } })
  }

  const doc = await ServiceProviderConfig.create({
    kind: "whm",
    site,
    label: `WHM (${ip})`,
    host: ip,
    username,
    passwordEnc: encryptValue(password),
    enabled: status === 1,
  })

  // Sync to legacy hostingservers
  try {
    const db = mongoose.connection.db
    if (db) {
      if (status === 1) {
        await db.collection("hostingservers").updateMany({ panelType: "cpanel" }, { $set: { status: "inactive" } })
      }
      await db.collection("hostingservers").insertOne({
        name: `cPanel / WHM (${ip})`,
        host: ip,
        panelType: "cpanel",
        username,
        passwordEnc: password,
        status: status === 1 ? "active" : "inactive",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    }
  } catch {
    // Ignore legacy sync failure
  }

  return {
    id: String(doc._id),
    msg: "Đã thêm máy chủ",
  }
}

export async function updateHostingServer(input: {
  id: string
  ip: string
  username: string
  password?: string | null
  status: number
}) {
  const id = input.id.trim()
  const ip = input.ip.trim()
  const username = input.username.trim()
  const status = Number(input.status || 0) ? 1 : 0

  if (!ip || !username) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Vui lòng nhập đủ IP máy chủ và tài khoản",
    })
  }

  const existing = await ServiceProviderConfig.findOne({ _id: id, kind: "whm" })
  if (!existing) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Máy chủ không tồn tại" })
  }

  // Enforce single active server rule
  if (status === 1) {
    await ServiceProviderConfig.updateMany(
      { kind: "whm", _id: { $ne: existing._id } },
      { $set: { enabled: false } }
    )
  }

  existing.host = ip
  existing.username = username
  existing.enabled = status === 1
  if (input.password && input.password.trim()) {
    existing.passwordEnc = encryptValue(input.password.trim())
  }
  await existing.save()

  // Sync to hostingservers
  try {
    const db = mongoose.connection.db
    if (db) {
      if (status === 1) {
        await db.collection("hostingservers").updateMany(
          { panelType: "cpanel", host: { $ne: ip } },
          { $set: { status: "inactive" } }
        )
      }
      await db.collection("hostingservers").updateOne(
        { panelType: "cpanel", host: ip },
        {
          $set: {
            username,
            status: status === 1 ? "active" : "inactive",
            ...(input.password?.trim() ? { passwordEnc: input.password.trim() } : {}),
            updatedAt: new Date(),
          },
        }
      )
    }
  } catch {
    // ignore legacy sync error
  }

  return { msg: "Đã cập nhật máy chủ" }
}

export async function toggleHostingServerStatus(id: string, status: number) {
  const existing = await ServiceProviderConfig.findOne({ _id: id, kind: "whm" })
  if (!existing) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Máy chủ không tồn tại" })
  }

  const nextStatus = Number(status || 0) ? 1 : 0

  if (nextStatus === 1) {
    await ServiceProviderConfig.updateMany(
      { kind: "whm", _id: { $ne: existing._id } },
      { $set: { enabled: false } }
    )
  }

  existing.enabled = nextStatus === 1
  await existing.save()

  try {
    const db = mongoose.connection.db
    if (db) {
      if (nextStatus === 1) {
        await db.collection("hostingservers").updateMany(
          { panelType: "cpanel", host: { $ne: existing.host } },
          { $set: { status: "inactive" } }
        )
      }
      await db.collection("hostingservers").updateOne(
        { panelType: "cpanel", host: existing.host },
        { $set: { status: nextStatus === 1 ? "active" : "inactive", updatedAt: new Date() } }
      )
    }
  } catch {
    // ignore
  }

  return {
    msg: nextStatus === 1 ? "Đã bật máy chủ" : "Đã tắt máy chủ",
    status: nextStatus,
  }
}

export async function deleteHostingServer(id: string) {
  const existing = await ServiceProviderConfig.findOne({ _id: id, kind: "whm" })
  if (!existing) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Máy chủ không tồn tại" })
  }

  const host = existing.host
  await ServiceProviderConfig.deleteOne({ _id: existing._id })

  try {
    const db = mongoose.connection.db
    if (db && host) {
      await db.collection("hostingservers").deleteOne({ panelType: "cpanel", host })
    }
  } catch {
    // ignore
  }

  return { msg: "Đã xóa máy chủ" }
}
