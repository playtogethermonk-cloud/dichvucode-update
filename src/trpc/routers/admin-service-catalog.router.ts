import { z } from "zod"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { zObjectId } from "@/lib/zod-schemas"
import { mutationLimiter, consumeRateLimit, composeKey } from "@/lib/rate-limit"
import { insertLog } from "@/services/log.service"
import { getSiteOptions, setSiteOptions } from "@/models/setting.model"
import { ServiceProviderConfig } from "@/models/service-provider-config.model"
import { saveProviderConfig } from "@/services/admin-provider-config.service"
import { decryptValue } from "@/lib/encryption"
import { createAdminHostingPackage, createAdminVpsPlan, deleteAdminHostingPackage, deleteAdminVpsPlan, deleteAdminVpsPlansBatch,
  listAdminHostingPackages, listAdminVpsPlans, updateAdminHostingPackage, updateAdminVpsPlan, fetchProviderVpsCatalog,
  addOrSyncProviderVpsPlan, syncProviderVpsPlans, getAdminHostingPackageById, toggleAdminHostingPackageStatus, toggleAdminVpsPlanStatus,
  listAdminHostingDurations, createAdminHostingDuration, updateAdminHostingDuration, toggleAdminHostingDurationStatus,
  deleteAdminHostingDuration, listAdminVpsAddons, updateAdminVpsAddon, deleteAdminVpsAddon, deleteAdminVpsAddonsBatch,
  syncProviderVpsAddons, getAdminVpsPlanById, updateAdminVpsPlanPricing, getAdminVpsAddonById, } from "@/services/admin-service-catalog.service"
const vpsSite = z.enum(["VNCLOUD", "CLOUDNEST", "H2CLOUD"])
const listInput = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(1000).default(20),
  keyword: z.string().trim().max(100).optional(),
  providerSite: z.string().trim().max(100).optional(),
  status: z.string().trim().max(100).optional(),
  name: z.string().trim().max(100).optional(),
  package_name: z.string().trim().max(100).optional(),
}).strict()
const hostingCreateInput = z.object({
  legacyId: z.string().trim().max(191).optional(),
  legacySource: z.string().trim().max(191).optional(),
  name: z.string().trim().min(1).max(191),
  package_name: z.string().trim().max(191).optional(),
  description: z.string().max(5000).nullable().optional(),
  price: z.number().min(0).max(1000000000).optional(),
  billingCycle: z.string().trim().min(1).max(32).optional(),
  diskMb: z.number().int().min(0).nullable().optional(),
  bandwidthGb: z.number().min(0).nullable().optional(),
  disk_quota: z.union([z.string(), z.number()]).optional(),
  bandwidth_limit: z.string().optional(),
  max_subdomains: z.string().optional(),
  max_parked_domains: z.string().optional(),
  max_addon_domains: z.string().optional(),
  language: z.string().optional(),
  cpanel_module: z.string().optional(),
  features: z.record(z.string(), z.unknown()).optional(),
  status: z.number().int().min(0).max(1).optional(),
  active: z.boolean().optional(),
}).passthrough()
const vpsInput = z.object({
  legacyId: z.string().trim().min(1).max(191), legacySource: z.string().trim().max(191).optional(),
  name: z.string().trim().min(1).max(191), cpuCores: z.number().min(0).nullable().optional(),
  ramMb: z.number().int().min(0).nullable().optional(), storageGb: z.number().min(0).nullable().optional(),
  bandwidthGb: z.number().min(0).nullable().optional(), price: z.number().min(0).max(1000000000),
  billingCycle: z.string().trim().min(1).max(32), status: z.enum(["active", "pending", "suspended", "cancelled",
    "unknown"]).default("active"), metadata: z.record(z.string(), z.unknown()).default({}), batchId: z.string().trim().max(191).optional(),
  providerSite: z.string().trim().optional(), providerProductId: z.string().trim().optional(),
  sourcePrice: z.number().min(0).nullable().optional(), visible: z.boolean().default(true).optional()
}).strict()
export const adminServiceCatalogRouter = createTRPCRouter({
  listHostingPackages: adminProcedure.input(listInput).query(async ({ input }) => {
    await connectDB()
    return listAdminHostingPackages(input)
  }),
  getHostingPackage: adminProcedure.input(z.object({ id: z.string().trim().min(1) }).strict()).query(async ({ input }) => {
    await connectDB()
    return getAdminHostingPackageById(input.id)
  }),
  createHostingPackage: adminProcedure.input(hostingCreateInput).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.package.create", String(ctx.user._id)), "createHostingPackage")
    await connectDB()
    const result = await createAdminHostingPackage(input)
    insertLog({ userId: ctx.user._id, action: `Tạo gói Hosting ${input.name}`, ip: ctx.ip }).catch(() => { })
    return result
  }),
updateHostingPackage: adminProcedure.input(z.object({ id: z.string().trim().min(1), data: z.record(z.string(), z.unknown()) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.package.update", String(ctx.user._id)), "updateHostingPackage")
    await connectDB()
    await updateAdminHostingPackage(input.id, input.data)
    insertLog({ userId: ctx.user._id, action: `Cập nhật gói Hosting ID: ${input.id}`, ip: ctx.ip }).catch(() => { })
    return { success: true }
  }),
toggleHostingPackageStatus: adminProcedure.input(z.object({ id: z.string().trim().min(1), status: z.number().int().min(0).max(1) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.package.toggle", String(ctx.user._id)), "toggleHostingPackageStatus")
    await connectDB()
    const result = await toggleAdminHostingPackageStatus(input.id, input.status)
    insertLog({ userId: ctx.user._id, action: `Đổi trạng thái gói Hosting ${input.id} -> ${input.status}`, ip: ctx.ip }).catch(() => { })
    return result
  }),
  deleteHostingPackage: adminProcedure.input(z.object({ id: z.string().trim().min(1) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.package.delete", String(ctx.user._id)), "deleteHostingPackage")
    await connectDB()
    await deleteAdminHostingPackage(input.id)
    insertLog({ userId: ctx.user._id, action: `Xóa gói Hosting ${input.id}`, ip: ctx.ip }).catch(() => { })
    return { success: true }
  }),
  // Hosting Durations
  listHostingDurations: adminProcedure.input(z.object({ packageId: z.string().trim().min(1) }).strict()).query(async ({ input }) => {
    await connectDB()
    return listAdminHostingDurations(input.packageId)
  }),
  createHostingDuration: adminProcedure.input(z.object({
    packageId: z.string().trim().min(1),
    months: z.number().int().min(1).max(120),
    price: z.number().min(0).max(1000000000),
    discountPercent: z.number().min(0).max(100).optional(),
    description: z.string().max(255).optional(),
    status: z.number().int().min(0).max(1).optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.duration.create", String(ctx.user._id)), "createHostingDuration")
    await connectDB()
    const result = await createAdminHostingDuration(input)
    insertLog({ userId: ctx.user._id, action: `Thêm thời hạn ${input.months} tháng cho gói ${input.packageId}`, ip: ctx.ip }).catch(() => { })
    return result
  }),
  updateHostingDuration: adminProcedure.input(z.object({
    id: z.string().trim().min(1),
    data: z.object({
      months: z.number().int().min(1).max(120).optional(),
      price: z.number().min(0).max(1000000000).optional(),
      discountPercent: z.number().min(0).max(100).optional(),
      description: z.string().max(255).nullable().optional(),
      status: z.number().int().min(0).max(1).optional(),
    }),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.duration.update", String(ctx.user._id)), "updateHostingDuration")
    await connectDB()
    await updateAdminHostingDuration(input.id, input.data)
    insertLog({ userId: ctx.user._id, action: `Cập nhật thời hạn ${input.id}`, ip: ctx.ip }).catch(() => { })
    return { success: true }
  }),
toggleHostingDurationStatus: adminProcedure.input(z.object({ id: z.string().trim().min(1), status: z.number().int().min(0).max(1) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.duration.toggle", String(ctx.user._id)), "toggleHostingDurationStatus")
    await connectDB()
    const result = await toggleAdminHostingDurationStatus(input.id, input.status)
    insertLog({ userId: ctx.user._id, action: `Đổi trạng thái thời hạn ${input.id} -> ${input.status}`, ip: ctx.ip }).catch(() => { })
    return result
  }),
  deleteHostingDuration: adminProcedure.input(z.object({ id: z.string().trim().min(1) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.hosting.duration.delete", String(ctx.user._id)), "deleteHostingDuration")
    await connectDB()
    await deleteAdminHostingDuration(input.id)
    insertLog({ userId: ctx.user._id, action: `Xóa thời hạn ${input.id}`, ip: ctx.ip }).catch(() => { })
    return { success: true }
  }),
  listVpsPlans: adminProcedure.input(listInput).query(async ({ input }) => { await connectDB(); return listAdminVpsPlans(input) }),
  getVpsPlan: adminProcedure
    .input(z.object({ id: z.string().trim().min(1) }).strict())
    .query(async ({ input }) => {
      await connectDB()
      return getAdminVpsPlanById(input.id)
    }),
  updateVpsPlanPricing: adminProcedure
    .input(z.object({
      id: z.string().trim().min(1),
      prices: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
      status: z.string().trim().optional(),
      name: z.string().trim().optional(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.update_pricing", String(ctx.user._id)), "updateVpsPlanPricing")
      await connectDB()
      const { id, ...data } = input
      const result = await updateAdminVpsPlanPricing(id, data)
      insertLog({ userId: ctx.user._id, action: `Cập nhật bảng giá gói VPS ${id}`, ip: ctx.ip }).catch(() => { })
      return result
    }),
createVpsPlan: adminProcedure.input(vpsInput).mutation(async ({ ctx, input }) => { await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.create", String(ctx.user._id)), "createVpsPlan"); await connectDB(); const result = await createAdminVpsPlan(input); insertLog({ userId: ctx.user._id, action: `Tạo plan VPS ${input.name}`, ip: ctx.ip }).catch(() => { }); return result }),
updateVpsPlan: adminProcedure.input(z.object({ id: zObjectId, data: vpsInput }).strict()).mutation(async ({ ctx, input }) => { await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.update", String(ctx.user._id)), "updateVpsPlan"); await connectDB(); await updateAdminVpsPlan(input.id, input.data); return { success: true } }),
deleteVpsPlan: adminProcedure.input(z.object({ id: zObjectId }).strict()).mutation(async ({ ctx, input }) => { await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.delete", String(ctx.user._id)), "deleteVpsPlan"); await connectDB(); await deleteAdminVpsPlan(input.id); return { success: true } }),
  deleteVpsPlansBatch: adminProcedure
    .input(z.object({ ids: z.array(z.string().trim().min(1)).min(1) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.delete_batch", String(ctx.user._id)), "deleteVpsPlansBatch")
      await connectDB()
      const result = await deleteAdminVpsPlansBatch(input.ids)
      insertLog({ userId: ctx.user._id, action: `Xóa hàng loạt ${result.deletedCount} gói VPS`, ip: ctx.ip }).catch(() => { })
      return result
    }),
  toggleVpsPlanStatus: adminProcedure
    .input(z.object({ id: zObjectId, status: z.enum(["active", "suspended", "cancelled", "pending", "unknown"]) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.toggle", String(ctx.user._id)), "toggleVpsPlanStatus")
      await connectDB()
      const result = await toggleAdminVpsPlanStatus(input.id, input.status as any)
      insertLog({ userId: ctx.user._id, action: `Đổi trạng thái plan VPS ${input.id} -> ${input.status}`, ip: ctx.ip }).catch(() => { })
      return result
    }),
  fetchProviderCatalog: adminProcedure.input(z.object({ site: vpsSite }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.vps.catalog.fetch", String(ctx.user._id)), "fetchProviderCatalog")
    await connectDB()
    return fetchProviderVpsCatalog(input.site)
  }),
  addProviderVpsPlan: adminProcedure.input(z.object({
    site: vpsSite,
    productId: z.string().trim().min(1),
    markupPercent: z.number().min(0).max(500).optional(),
    markupFixed: z.number().min(0).max(100000000).optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.add_provider", String(ctx.user._id)), "addProviderVpsPlan")
    await connectDB()
    const result = await addOrSyncProviderVpsPlan(input)
    insertLog({ userId: ctx.user._id, action: `Thêm plan VPS từ ${input.site} (#${input.productId})`, ip: ctx.ip }).catch(() => { })
    return result
  }),
  syncProviderVpsPlans: adminProcedure.input(z.object({
    site: vpsSite,
    markupPercent: z.number().min(0).max(500).optional(),
    markupFixed: z.number().min(0).max(100000000).optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.vps.plan.sync_provider", String(ctx.user._id)), "syncProviderVpsPlans")
    await connectDB()
    const result = await syncProviderVpsPlans(input)
    insertLog({ userId: ctx.user._id, action: `Đồng bộ toàn bộ plan VPS từ ${input.site}`, ip: ctx.ip }).catch(() => { })
    return result
  }),
  listVpsAddons: adminProcedure
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(500).default(20),
      keyword: z.string().trim().max(100).optional(),
      site: z.string().trim().max(50).optional(),
    }).strict())
    .query(async ({ input }) => {
      await connectDB()
      return listAdminVpsAddons(input)
    }),
  getVpsAddon: adminProcedure
    .input(z.object({ id: z.string().trim().min(1) }).strict())
    .query(async ({ input }) => {
      await connectDB()
      return getAdminVpsAddonById(input.id)
    }),
  updateVpsAddon: adminProcedure
    .input(z.object({
      id: z.string().trim().min(1),
      name: z.string().trim().optional(),
      price: z.number().min(0).optional(),
      pricing: z.record(z.string(), z.unknown()).optional(),
      prices: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
      status: z.string().trim().optional(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.addon.update", String(ctx.user._id)), "updateVpsAddon")
      await connectDB()
      const { id, ...data } = input
      const result = await updateAdminVpsAddon(id, data)
      insertLog({ userId: ctx.user._id, action: `Cập nhật VPS Addon ${id}`, ip: ctx.ip }).catch(() => { })
      return result
    }),
  deleteVpsAddon: adminProcedure
    .input(z.object({ id: z.string().trim().min(1) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.addon.delete", String(ctx.user._id)), "deleteVpsAddon")
      await connectDB()
      const result = await deleteAdminVpsAddon(input.id)
      insertLog({ userId: ctx.user._id, action: `Xóa VPS Addon ${input.id}`, ip: ctx.ip }).catch(() => { })
      return result
    }),
  deleteVpsAddonsBatch: adminProcedure
    .input(z.object({ ids: z.array(z.string().trim().min(1)).min(1) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.addon.delete_batch", String(ctx.user._id)), "deleteVpsAddonsBatch")
      await connectDB()
      const result = await deleteAdminVpsAddonsBatch(input.ids)
      insertLog({ userId: ctx.user._id, action: `Xóa hàng loạt ${result.deletedCount} VPS Addon`, ip: ctx.ip }).catch(() => { })
      return result
    }),
  syncProviderVpsAddons: adminProcedure
    .input(z.object({
      site: vpsSite,
      markupPercent: z.number().min(0).max(500).optional(),
      markupFixed: z.number().min(0).max(100000000).optional(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.addon.sync_provider", String(ctx.user._id)), "syncProviderVpsAddons")
      await connectDB()
      const result = await syncProviderVpsAddons(input)
      insertLog({ userId: ctx.user._id, action: `Đồng bộ VPS Addon từ ${input.site}`, ip: ctx.ip }).catch(() => { })
      return result
    }),
  getVpsCategories: adminProcedure.query(async () => {
    await connectDB()
    const opts = await getSiteOptions([
      "name_vncloud",
      "status_name_vncloud",
      "name_cloudnest",
      "status_name_cloudnest",
      "name_h2cloud",
      "status_name_h2cloud",
    ])
    return {
      name_vncloud: opts.name_vncloud || "",
      status_name_vncloud: opts.status_name_vncloud !== undefined && opts.status_name_vncloud !== "" ? opts.status_name_vncloud : "1",
      name_cloudnest: opts.name_cloudnest || "",
      status_name_cloudnest: opts.status_name_cloudnest !== undefined && opts.status_name_cloudnest !== "" ? opts.status_name_cloudnest : "1",
      name_h2cloud: opts.name_h2cloud || "",
      status_name_h2cloud: opts.status_name_h2cloud !== undefined && opts.status_name_h2cloud !== "" ? opts.status_name_h2cloud : "0",
    }
  }),
  updateVpsCategories: adminProcedure
    .input(z.object({
      name_vncloud: z.string().optional(),
      status_name_vncloud: z.string().optional(),
      name_cloudnest: z.string().optional(),
      status_name_cloudnest: z.string().optional(),
      name_h2cloud: z.string().optional(),
      status_name_h2cloud: z.string().optional(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.categories.update", String(ctx.user._id)), "updateVpsCategories")
      await connectDB()
      const entries: Record<string, string> = {}
      for (const [k, v] of Object.entries(input)) {
        if (v !== undefined) {
          entries[k] = String(v)
        }
      }
      await setSiteOptions(entries)
      insertLog({ userId: ctx.user._id, action: "Cập nhật danh mục VPS", ip: ctx.ip }).catch(() => { })
      return { success: true }
    }),
  getVpsConfig: adminProcedure.query(async () => {
    await connectDB()
    const keys = [
"status_name_vncloud", "name_vncloud", "api_username", "api_app", "api_secret", "ck_vncloud", "price_ck_vncloud", "addon_ck_vncloud", "addon_price_ck_vncloud",
"status_name_cloudnest", "name_cloudnest", "api_username_cloudnest", "api_app_cloudnest", "api_secret_cloudnest", "ck_cloudnest", "price_ck_cloudnest", "addon_ck_cloudnest", "addon_price_ck_cloudnest",
"status_name_h2cloud", "name_h2cloud", "api_username_h2cloud", "api_app_h2cloud", "api_secret_h2cloud", "ck_h2cloud", "price_ck_h2cloud", "addon_ck_h2cloud", "addon_price_ck_h2cloud",
    ] as const
    const opts = await getSiteOptions([...keys])
    const result: Record<string, string> = {}
    for (const k of keys) {
      result[k] = opts[k] ?? ""
    }
    if (!result.status_name_vncloud)
      result.status_name_vncloud = "1"
    if (!result.status_name_cloudnest)
      result.status_name_cloudnest = "1"
    if (!result.status_name_h2cloud)
      result.status_name_h2cloud = "0"
    const providerConfigs = await ServiceProviderConfig.find({
      kind: "vps_agency",
      site: { $in: ["VNCLOUD", "CLOUDNEST", "H2CLOUD"] },
    }).lean()
    for (const pc of providerConfigs) {
      const site = pc.site
      const username = pc.apiUsername ? decryptValue(pc.apiUsername) || pc.apiUsername : ""
      const app = pc.apiApp ? decryptValue(pc.apiApp) || pc.apiApp : ""
      const secret = pc.apiSecretEnc ? decryptValue(pc.apiSecretEnc) || "" : ""
      if (site === "VNCLOUD") {
        if (!result.api_username && username)
          result.api_username = username
        if (!result.api_app && app)
          result.api_app = app
        if (!result.api_secret && secret)
          result.api_secret = secret
      }
      else if (site === "CLOUDNEST") {
        if (!result.api_username_cloudnest && username)
          result.api_username_cloudnest = username
        if (!result.api_app_cloudnest && app)
          result.api_app_cloudnest = app
        if (!result.api_secret_cloudnest && secret)
          result.api_secret_cloudnest = secret
      }
      else if (site === "H2CLOUD") {
        if (!result.api_username_h2cloud && username)
          result.api_username_h2cloud = username
        if (!result.api_app_h2cloud && app)
          result.api_app_h2cloud = app
        if (!result.api_secret_h2cloud && secret)
          result.api_secret_h2cloud = secret
      }
    }
    return result
  }),
  updateVpsConfig: adminProcedure
    .input(z.record(z.string(), z.string()))
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.vps.config.update", String(ctx.user._id)), "updateVpsConfig")
      await connectDB()
      const keys = [
"status_name_vncloud", "name_vncloud", "api_username", "api_app", "api_secret", "ck_vncloud", "price_ck_vncloud", "addon_ck_vncloud", "addon_price_ck_vncloud",
"status_name_cloudnest", "name_cloudnest", "api_username_cloudnest", "api_app_cloudnest", "api_secret_cloudnest", "ck_cloudnest", "price_ck_cloudnest", "addon_ck_cloudnest", "addon_price_ck_cloudnest",
"status_name_h2cloud", "name_h2cloud", "api_username_h2cloud", "api_app_h2cloud", "api_secret_h2cloud", "ck_h2cloud", "price_ck_h2cloud", "addon_ck_h2cloud", "addon_price_ck_h2cloud",
      ] as const
      const entries: Record<string, string> = {}
      for (const k of keys) {
        if (input[k] !== undefined) {
          entries[k] = String(input[k])
        }
      }
      await setSiteOptions(entries)
      const syncProvider = async (site: "VNCLOUD" | "CLOUDNEST" | "H2CLOUD", userKey: string, appKey: string, secretKey: string, statusKey: string) => {
        const username = input[userKey]?.trim() || ""
        const app = input[appKey]?.trim() || ""
        const secret = input[secretKey]?.trim() || ""
        const enabled = input[statusKey] !== "0"
        if (username || app || secret) {
          await saveProviderConfig({
            kind: "vps_agency",
            site,
            apiUsername: username || undefined,
            apiApp: app || undefined,
            apiSecret: secret || undefined,
            enabled,
          })
        }
      }
      await syncProvider("VNCLOUD", "api_username", "api_app", "api_secret", "status_name_vncloud")
      await syncProvider("CLOUDNEST", "api_username_cloudnest", "api_app_cloudnest", "api_secret_cloudnest", "status_name_cloudnest")
      await syncProvider("H2CLOUD", "api_username_h2cloud", "api_app_h2cloud", "api_secret_h2cloud", "status_name_h2cloud")
      insertLog({ userId: ctx.user._id, action: "Cập nhật cấu hình API Cloud VPS", ip: ctx.ip }).catch(() => { })
      return { success: true }
    }),
})
