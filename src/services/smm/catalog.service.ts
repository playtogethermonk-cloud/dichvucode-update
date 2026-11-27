import mongoose, { Types } from "mongoose"
import { randomUUID } from "node:crypto"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { encryptValue } from "@/lib/encryption"
import { calculateSmmQuote, decimalUnits, normalizedProviderEndpoint, smmMode } from "@/lib/smm/core"
import { SmmProvider } from "@/models/smm-provider.model"
import { SmmCategory } from "@/models/smm-category.model"
import { SmmService } from "@/models/smm-service.model"
import { callSmmProvider, parseUpstreamServices, providerAllowlist } from "./provider-client"
import { validateCouponForUser } from "@/services/coupon.service"
import { getUserSmmTier, priceMarkupForTier } from "./pricing.service"
import { planSmmCatalogSnapshot, smmCatalogQaRollbackProbeAllowed } from "@/lib/smm/catalog-snapshot"

function idOrFail(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new TRPCError({ code: "BAD_REQUEST", message: "ID không hợp lệ" })
  return new Types.ObjectId(id)
}
function publicProvider(p: { _id: unknown; name: string; endpoint: string; enabled: boolean; currency: string; fxVndPerCurrency: string; markupBps: number; vipDiscountBps?: number; ctvDiscountBps?: number; agencyDiscountBps?: number; lastSyncedAt?: Date | null; lastSyncError?: string | null }) {
  return { id: String(p._id), name: p.name, endpoint: p.endpoint, enabled: p.enabled,
    currency: p.currency, fxVndPerCurrency: p.fxVndPerCurrency, markupBps: p.markupBps, vipDiscountBps: p.vipDiscountBps ?? 0, ctvDiscountBps: p.ctvDiscountBps ?? 0, agencyDiscountBps: p.agencyDiscountBps ?? 0,
    lastSyncedAt: p.lastSyncedAt ?? null, lastSyncError: p.lastSyncError ?? null }
}

export async function adminListSmmProviders() {
  await connectDB()
  const rows = await SmmProvider.find().sort({ createdAt: -1 }).lean()
  return rows.map(publicProvider) // Never return encryptedApiKey, even for admin.
}
export async function adminCreateSmmProvider(input: { name: string; endpoint: string; apiKey: string; currency: "USD" | "VND"; fxVndPerCurrency: string; markupBps: number }) {
  await connectDB()
  const normalized = normalizedProviderEndpoint(input.endpoint, providerAllowlist())
  if (decimalUnits(input.fxVndPerCurrency) <= 0n) throw new TRPCError({ code: "BAD_REQUEST", message: "Tỷ giá cần lớn hơn 0" })
  const encryptedApiKey = encryptValue(input.apiKey)
  if (!encryptedApiKey) throw new TRPCError({ code: "BAD_REQUEST", message: "API key trống" })
  const created = await SmmProvider.create({ ...input, endpoint: normalized.toString(), encryptedApiKey, enabled: false })
  return { id: String(created._id), enabled: false }
}
export async function adminUpdateSmmProvider(id: string, update: { name?: string; enabled?: boolean; apiKey?: string; currency?: "USD" | "VND"; fxVndPerCurrency?: string; markupBps?: number }) {
  await connectDB()
  const patch: Record<string, unknown> = { ...update }
  if (update.fxVndPerCurrency !== undefined && decimalUnits(update.fxVndPerCurrency) <= 0n) throw new Error("Tỷ giá phải lớn hơn 0")
  if (update.apiKey) { patch.encryptedApiKey = encryptValue(update.apiKey); delete patch.apiKey }
  if (update.enabled && smmMode(process.env.SMM_MODE) === "disabled") throw new Error("SMM_MODE=disabled; không thể bật NCC")
  const result = await SmmProvider.findByIdAndUpdate(idOrFail(id), { $set: patch }, { new: true })
  if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy NCC" })
  return { id: String(result._id), enabled: result.enabled }
}

/** Read-only preview against the currently available supplier IDs. No catalog writes. */
export async function adminPreviewSmmProviderSync(providerId: string) {
  await connectDB()
  const id = idOrFail(providerId)
  const provider = await SmmProvider.findById(id).select("+encryptedApiKey")
  if (!provider) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy NCC" })
  const incoming = parseUpstreamServices(await callSmmProvider(provider, "services"))
  const existing = await SmmService.find({ providerId: id, available: true }).select("externalId").lean()
  return planSmmCatalogSnapshot(existing.map(s => s.externalId), incoming.map(s => s.externalId))
}

/**
 * P30 fail-closed catalog preflight. A missing compound unique index can turn an
 * upsert race into duplicate services. No indexes are created by live sync.
 * Existing standalone MongoDB instances fail closed: multi-collection catalog
 * writes must use an actual replica-set transaction.
 */
async function assertSmmCatalogTransactionalIndexes() {
  const db = mongoose.connection.db
  if (!db) throw new Error("MongoDB chưa kết nối")
  const hello = await db.admin().command({ hello: 1 })
  if (!hello.setName) throw new Error("Đồng bộ nguyên tử yêu cầu MongoDB replica set")
  const required: Array<[string, string[]]> = [
    ["smm_categories", ["providerId", "externalName"]],
    ["smm_services", ["providerId", "externalId"]],
  ]
  for (const [collection, fields] of required) {
    const indexes = await db.collection(collection).listIndexes().toArray()
    const found = indexes.some(index => index.unique === true &&
      Object.keys(index.key).length === fields.length &&
      fields.every((field, i) => Object.keys(index.key)[i] === field && index.key[field] === 1))
    if (!found) throw new Error(`Thiếu unique index trên ${collection}; đồng bộ bị khóa`)
  }
}

/**
 * All provider/category/service writes use the SAME MongoDB session. Lease
 * renewal is the first transaction write and fences out a competing sync that
 * acquired the lease after this worker's supplier request. A bulk failure,
 * expired lease, or failed validation aborts EVERYTHING, including retirement.
 * No caller outside a dedicated staging smoke may request the rollback probe.
 */
export async function commitSmmCatalogSnapshot(input: {
  providerId: Types.ObjectId
  leaseToken: string
  incoming: ReturnType<typeof parseUpstreamServices>
  qaAbortAfterServicesWrite?: boolean
}) {
  if (input.qaAbortAfterServicesWrite && !smmCatalogQaRollbackProbeAllowed({
    nodeEnv: process.env.NODE_ENV, smmMode: process.env.SMM_MODE,
    checkoutFlag: process.env.SMM_CHECKOUT_ENABLED,
    qaAck: process.env.SMM_P30_CATALOG_ACK,
    stagingDbName: process.env.SMM_FINANCE_STAGING_DB_NAME,
    connectedDbName: mongoose.connection.db?.databaseName,
  })) throw new Error("P30 rollback probe chỉ dành cho database staging")
  await assertSmmCatalogTransactionalIndexes()
  const session = await mongoose.startSession()
  try {
    const result = await session.withTransaction(async () => {
      // Write-fence the provider document in this transaction. A newer lease
      // acquisition cannot commit concurrently with this catalog transaction.
      const ownsLeaseBeforeWrite = await SmmProvider.updateOne({
        _id: input.providerId, syncLeaseToken: input.leaseToken,
        syncLeaseUntil: { $gt: new Date() },
      }, { $set: { syncLeaseUntil: new Date(Date.now() + 15 * 60_000) } }, { session })
      if (ownsLeaseBeforeWrite.matchedCount !== 1) throw new Error("Lease đồng bộ NCC đã hết hạn hoặc bị thay thế")

      const current = await SmmService.find({ providerId: input.providerId, available: true })
        .select("externalId").session(session).lean()
      const preview = planSmmCatalogSnapshot(current.map(s => s.externalId), input.incoming.map(s => s.externalId))
      if (preview.blocked) throw new Error(preview.reason ?? "Danh mục thay đổi bất thường")

      const stamp = new Date()
      const categories = [...new Set(input.incoming.map(s => s.category))]
      for (const category of categories) {
        await SmmCategory.updateOne({ providerId: input.providerId, externalName: category },
          { $setOnInsert: { providerId: input.providerId, externalName: category, title: category, active: true } },
          { upsert: true, session })
      }
      const categoryRows = await SmmCategory.find({ providerId: input.providerId })
        .select("_id externalName").session(session).lean()
      const refs = new Map(categoryRows.map(c => [c.externalName, c._id]))
      const operations = input.incoming.map(s => ({ updateOne: {
        filter: { providerId: input.providerId, externalId: s.externalId },
        update: {
          $set: { categoryId: refs.get(s.category), name: s.name, min: s.min, max: s.max,
            type: s.type, ratePerThousand: s.rate, canRefill: s.refill, canCancel: s.cancel,
            canDripfeed: s.dripfeed, available: true, lastSyncedAt: stamp },
          $setOnInsert: { providerId: input.providerId, externalId: s.externalId, visible: false },
        }, upsert: true,
      } }))
      // MongoDB aborts the whole transaction on ANY failed service write.
      await SmmService.bulkWrite(operations, { ordered: true, session })
      if (input.qaAbortAfterServicesWrite) throw new Error("P30_FORCED_CATALOG_ROLLBACK")

      const ownsLeaseBeforeRetirement = await SmmProvider.exists({
        _id: input.providerId, syncLeaseToken: input.leaseToken,
        syncLeaseUntil: { $gt: new Date() },
      }).session(session)
      if (!ownsLeaseBeforeRetirement) throw new Error("Lease NCC hết hạn trước khi ngừng dịch vụ cũ")
      // Compare supplier IDs, not timestamps: two syncs may share a millisecond.
      // The same transaction guarantees retirement cannot be partially committed.
      await SmmService.updateMany({ providerId: input.providerId, available: true,
        externalId: { $nin: input.incoming.map(s => s.externalId) } },
        { $set: { available: false } }, { session })
      const finished = await SmmProvider.updateOne({
        _id: input.providerId, syncLeaseToken: input.leaseToken,
        syncLeaseUntil: { $gt: new Date() },
      }, { $set: { lastSyncedAt: stamp, lastSyncError: null } }, { session })
      if (finished.matchedCount !== 1) throw new Error("Lease NCC bị thay thế khi hoàn tất")
      return { processed: input.incoming.length, categories: categories.length, syncedAt: stamp, preview }
    }, { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" })
    if (!result) throw new Error("Giao dịch đồng bộ NCC không trả kết quả")
    return result
  } finally { await session.endSession() }
}

/**
 * P30: network read takes place outside the transaction. The complete catalog
 * commit (including lease fence, categories, services and retirement) is atomic.
 * Old workers can neither overwrite newer data nor release another lease.
 */
export async function adminSyncSmmProvider(providerId: string) {
  await connectDB()
  const now = new Date()
  const leaseToken = randomUUID()
  const leaseUntil = new Date(now.getTime() + 15 * 60_000)
  // Before even claiming a lease, demand the indexes and topology needed for
  // a transaction; never fall back to unsafe incremental writes.
  await assertSmmCatalogTransactionalIndexes()
  const lease = await SmmProvider.findOneAndUpdate({
    _id: idOrFail(providerId),
    $or: [{ syncLeaseUntil: null }, { syncLeaseUntil: { $lte: now } }],
  }, { $set: { syncLeaseUntil: leaseUntil, syncLeaseToken: leaseToken } }, { new: true }).select("+encryptedApiKey")
  if (!lease) throw new TRPCError({ code: "CONFLICT", message: "Đang đồng bộ hoặc NCC không tồn tại" })
  try {
    const incoming = parseUpstreamServices(await callSmmProvider(lease, "services"))
    return await commitSmmCatalogSnapshot({ providerId: lease._id, leaseToken, incoming })
  } catch (error) {
    // Never include API keys, URLs or upstream response payloads in metadata.
    const safeReason = error instanceof Error && /Danh mục NCC thiếu/.test(error.message)
      ? error.message.slice(0, 300) : "Đồng bộ NCC thất bại; dữ liệu giữ nguyên, cần kiểm tra nguồn"
    await SmmProvider.updateOne({ _id: lease._id, syncLeaseToken: leaseToken },
      { $set: { lastSyncError: safeReason } })
    throw error
  } finally {
    await SmmProvider.updateOne({ _id: lease._id, syncLeaseToken: leaseToken },
      { $set: { syncLeaseUntil: null, syncLeaseToken: null } })
  }
}

export async function adminTestSmmProvider(providerId: string) {
  await connectDB()
  const provider = await SmmProvider.findById(idOrFail(providerId)).select("+encryptedApiKey")
  if (!provider) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy NCC" })
  const response = await callSmmProvider(provider, "balance")
  if (!response || typeof response !== "object" || Array.isArray(response)) throw new Error("NCC trả phản hồi balance không hợp lệ")
  const body = response as Record<string, unknown>
  if (typeof body.error === "string" && body.error) throw new Error("NCC từ chối xác thực hoặc truy vấn số dư")
  const balance = String(body.balance ?? "")
  if (!/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$/.test(balance)) throw new Error("NCC không trả số dư hợp lệ")
  return { ok: true as const, balance, currency: String(body.currency ?? provider.currency).slice(0, 8) }
}

export async function adminListSmmServices() {
  await connectDB()
  const services = await SmmService.find().sort({ updatedAt: -1 }).limit(1000).lean()
  return services.map(s => ({ id: String(s._id), providerId: String(s.providerId), name: s.name,
    externalId: s.externalId, categoryId: String(s.categoryId), type: s.type,
    ratePerThousand: s.ratePerThousand, min: s.min, max: s.max,
    available: s.available, visible: s.visible, canRefill: s.canRefill, canCancel: s.canCancel }))
}
export async function adminSetSmmVisibility(id: string, visible: boolean) {
  await connectDB()
  const service = await SmmService.findByIdAndUpdate(idOrFail(id), { $set: { visible } }, { new: true })
  if (!service) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy dịch vụ" })
  return { id: String(service._id), visible: service.visible }
}

export async function listSmmCatalog(userId: string) {
  if (smmMode(process.env.SMM_MODE) === "disabled") return []
  await connectDB()
  const tier = await getUserSmmTier(userId)
  const services = await SmmService.find({ available: true, visible: true }).limit(500).lean()
  const providers = await SmmProvider.find({ _id: { $in: services.map(s => s.providerId) }, enabled: true }).lean()
  const ref = new Map(providers.map(p => [String(p._id), p]))
  return services.flatMap(s => {
    const provider = ref.get(String(s.providerId))
    if (!provider) return []
    let examplePrice: number
    try { examplePrice = calculateSmmQuote({ sourceRatePerThousand: s.ratePerThousand,
      fxVndPerCurrency: provider.fxVndPerCurrency, quantity: 1000, markupBps: priceMarkupForTier(provider, tier) }) }
    catch { return [] }
    return [{ id: String(s._id), name: s.name, type: s.type, min: s.min, max: s.max,
      priceVndPer1000: examplePrice, pricingTier: tier, canRefill: s.canRefill, canCancel: s.canCancel }]
  })
}
export async function getSmmQuote(serviceId: string, quantity: number, userId?: string, couponCode?: string) {
  if (smmMode(process.env.SMM_MODE) === "disabled") throw new TRPCError({ code: "FORBIDDEN", message: "Dịch vụ SMM đang tắt" })
  await connectDB()
  const service = await SmmService.findOne({ _id: idOrFail(serviceId), visible: true, available: true }).lean()
  if (!service || quantity < service.min || quantity > service.max) throw new TRPCError({ code: "BAD_REQUEST", message: "Dịch vụ hoặc số lượng không hợp lệ" })
  const provider = await SmmProvider.findOne({ _id: service.providerId, enabled: true }).lean()
  if (!provider) throw new TRPCError({ code: "FORBIDDEN", message: "Nhà cung cấp không hoạt động" })
  if (!userId) throw new TRPCError({ code: "UNAUTHORIZED", message: "Cần đăng nhập để xem giá SMM" })
  const tier = await getUserSmmTier(userId)
  const originalVnd = calculateSmmQuote({ sourceRatePerThousand: service.ratePerThousand,
    fxVndPerCurrency: provider.fxVndPerCurrency, quantity, markupBps: priceMarkupForTier(provider, tier) })
  // Preview only: `validateCouponForUser` checks the shared coupon records but
  // does NOT commit CouponUsed or consume any balance. Legacy `all` coupons
  // are expressly excluded from SMM by couponScopeAllowsPurchase().
  const coupon = couponCode ? await validateCouponForUser(userId, couponCode, originalVnd, "smm", { action: "new" }) : null
  return { serviceId: String(service._id), serviceName: service.name, quantity,
    pricingTier: tier, originalVnd, discountVnd: coupon?.discountAmount ?? 0,
    totalVnd: coupon?.finalAmount ?? originalVnd,
    appliedCoupon: coupon?.code ?? null,
    indicative: true as const, checkoutEnabled: false as const,
    note: "Giá tham khảo (kể cả mã giảm giá); không giữ mã/giữ tiền và chưa thể đặt đơn." }
}
