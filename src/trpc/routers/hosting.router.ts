import { z } from "zod"
import { isValidObjectId } from "mongoose"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, baseProcedure as publicProcedure, protectedProcedure } from "../init"
import { LegacyHostingInstance, LegacyHostingPackage } from "@/models/legacy-hosting.model"
import { LegacyVpsPlan, LegacyVpsAddon } from "@/models/legacy-vps.model"
import { CLOUDNEST_VPS_PLANS, VPS_OS_LIST } from "@/lib/vps-catalog"
import { HostingOrder, VpsOrder } from "@/models/service-order.model"
import { assertHostingCommerceEnabled, assertVpsCommerceEnabled, isProviderProvisioningEnabled } from "@/lib/service-commerce-flags"
import { consumeRateLimit, composeKey, mutationLimiter, strictLimiter } from "@/lib/rate-limit"
import { createHostingOrder, quoteHostingOrder, findHostingPackage } from "@/services/hosting-order.service"
import { createVpsOrder } from "@/services/vps-order.service"
import { validateCouponForUser } from "@/services/coupon.service"
import { listHostingCyclesForUi } from "@/services/hosting-durations.service"
import { insertLog } from "@/services/log.service"
import { runCustomerServiceAction } from "@/services/customer-service-actions.service"
import { decryptValue } from "@/lib/encryption"
import { getSiteOption } from "@/models/setting.model"
import { listVpsRenewalOptions } from "@/lib/vps-renewal"
import { getProviderVps, providerVpsInfo } from "@/services/providers/vps-agency.client"
import { getVpsPowerActionStatus, getActiveVpsPowerActionStatus } from "@/services/vps-action.service"

const serviceTypeSchema = z.enum(["hosting", "vps"])

function packageType(pkg: { features?: Record<string, unknown> }) {
  const type = pkg.features?.serviceType ?? pkg.features?.type
  return type === "vps" ? "vps" : "hosting"
}

async function findHostingOrderRecord(id: string, ownershipFilter: Record<string, any>) {
  const idStr = String(id || "").trim()
  if (!idStr) return null

  if (isValidObjectId(idStr)) {
    const byId = await HostingOrder.findOne({ _id: idStr, ...ownershipFilter }).lean()
    if (byId) return byId
  }

  const legacyNum = Number(idStr)
  const orConditions: any[] = [
    { orderId: idStr },
    { legacyId: idStr },
    { domain: idStr },
    { domainName: idStr },
  ]
  if (!Number.isNaN(legacyNum) && legacyNum > 0) {
    orConditions.push({ id: legacyNum }, { legacyId: legacyNum })
  }

  const order = await HostingOrder.findOne({
    $or: orConditions,
    ...ownershipFilter,
  }).lean()
  if (order) return order

  const legacyConditions: any[] = [
    { domain: idStr },
    { domainName: idStr },
  ]
  if (isValidObjectId(idStr)) {
    legacyConditions.push({ _id: idStr })
  }
  if (!Number.isNaN(legacyNum) && legacyNum > 0) {
    legacyConditions.push({ legacyId: legacyNum }, { id: legacyNum })
  }

  const legacyInstance = (await LegacyHostingInstance.findOne({
    $or: legacyConditions,
    ...ownershipFilter,
  }).lean()) as any

  if (legacyInstance) {
    legacyInstance.domainName = legacyInstance.domainName || legacyInstance.domain
    return legacyInstance
  }

  return null
}

async function findVpsOrderRecord(id: string, ownershipFilter: Record<string, any>) {
  const idStr = String(id || "").trim()
  if (!idStr) return null

  if (isValidObjectId(idStr)) {
    const byId = await VpsOrder.findOne({ _id: idStr, ...ownershipFilter }).lean()
    if (byId) return byId
  }

  const legacyNum = Number(idStr)
  const orConditions: any[] = [
    { orderId: idStr },
    { legacyId: idStr },
    { remoteId: idStr },
    { vpsId: idStr },
  ]
  if (!Number.isNaN(legacyNum) && legacyNum > 0) {
    orConditions.push(
      { id: legacyNum },
      { legacyId: legacyNum },
      { remoteId: String(legacyNum) },
      { vpsId: legacyNum }
    )
  }

  return await VpsOrder.findOne({
    $or: orConditions,
    ...ownershipFilter,
  }).lean()
}

export const hostingRouter = createTRPCRouter({
  packages: publicProcedure
    .input(z.object({ type: serviceTypeSchema.optional() }).optional())
    .query(async ({ input }) => {
      if (input?.type === "vps") {
        const plans = await LegacyVpsPlan.find({ visible: { $ne: false }, status: "active" })
          .sort({ price: 1, name: 1 })
          .lean()
        return plans.map((plan: any) => ({
          id: plan._id.toString(),
          legacyId: plan.legacyId,
          type: "vps" as const,
          name: plan.name,
          description: String(plan.metadata?.description ?? ""),
          price: plan.price,
          billingCycle: plan.billingCycle,
          cpuCores: plan.cpuCores,
          ramMb: plan.ramMb,
          storageGb: plan.storageGb,
          bandwidthGb: plan.bandwidthGb,
          metadata: { ...(plan.metadata ?? {}), site: plan.providerSite ?? plan.metadata?.site },
        }))
      }
      const packages = await LegacyHostingPackage.find({ active: true })
        .sort({ price: 1, name: 1 })
        .lean()

      return packages
        .filter((pkg) => !input?.type || packageType(pkg) === input.type)
        .map((pkg) => ({
          id: pkg._id.toString(),
          legacyId: pkg.legacyId,
          type: packageType(pkg),
          name: pkg.name,
          description: pkg.description,
          price: pkg.price,
          billingCycle: pkg.billingCycle,
          diskMb: pkg.diskMb,
          bandwidthGb: pkg.bandwidthGb,
          cpuCores: (pkg as any).cpuCores ?? null,
          ramMb: (pkg as any).ramMb ?? null,
          storageGb: (pkg as any).storageGb ?? null,
          metadata: (pkg as any).metadata ?? {},
          features: pkg.features ?? {},
        }))
    }),

  packageById: publicProcedure
    .input(z.object({ id: z.string().trim().min(1).max(128) }).strict())
    .query(async ({ input }) => {
      const pkg = await findHostingPackage(input.id)
      if (!pkg) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói Hosting khả dụng" })
      }
      const cycles = await listHostingCyclesForUi(pkg.legacyId, Number(pkg.price))
      return {
        id: pkg._id.toString(),
        legacyId: pkg.legacyId,
        type: packageType(pkg),
        name: pkg.name,
        description: pkg.description,
        price: pkg.price,
        billingCycle: pkg.billingCycle,
        diskMb: pkg.diskMb,
        bandwidthGb: pkg.bandwidthGb,
        features: pkg.features ?? {},
        domainLimit: pkg.domainLimit ?? (pkg.features?.domain_limit ?? 1),
        subdomainLimit: pkg.subdomainLimit ?? (pkg.features?.subdomain_limit ?? "Không giới hạn"),
        ftpLimit: pkg.ftpLimit ?? (pkg.features?.ftp_limit ?? "Không giới hạn"),
        emailLimit: pkg.emailLimit ?? (pkg.features?.email_limit ?? "Không giới hạn"),
        databaseLimit: pkg.databaseLimit ?? (pkg.features?.database_limit ?? "Không giới hạn"),
        cycles,
      }
    }),

  cycles: publicProcedure
    .input(z.object({ packageId: z.string().trim().min(1).max(128) }).strict())
    .query(async ({ input }) => {
      const pkg = await findHostingPackage(input.packageId)
      if (!pkg || packageType(pkg) === "vps") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói Hosting khả dụng" })
      }

      return listHostingCyclesForUi(pkg.legacyId, Number(pkg.price))
    }),

  quote: publicProcedure
    .input(
      z
        .object({
          packageId: z.string().trim().min(1).max(128),
          months: z.number().int().min(1).max(120),
          coupon: z.string().trim().max(64).optional(),
          couponCode: z.string().trim().max(64).optional(),
          domain: z.string().trim().optional(),
        })
        .strict()
    )
    .query(async ({ ctx, input }) => {
      return quoteHostingOrder({
        packageId: input.packageId,
        months: input.months,
        coupon: input.coupon || input.couponCode,
        userId: ctx.userId ?? undefined,
      })
    }),

  orderById: protectedProcedure
    .input(z.object({ type: serviceTypeSchema, id: z.string().trim().min(1).max(128) }).strict())
    .query(async ({ ctx, input }) => {
      const ownershipFilter = ctx.user.admin === 1 ? {} : { userId: ctx.user._id }
      const order: any =
        input.type === "hosting"
          ? await findHostingOrderRecord(input.id, ownershipFilter)
          : await findVpsOrderRecord(input.id, ownershipFilter)

      if (!order) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập",
        })
      }
      if (input.type === "vps") {
        const safe: any = { ...order, id: String(order._id) }
        delete safe._id
        delete safe.__v
        delete safe.apiResponse
        delete safe.infoPackage
        let info = (safe.info as Record<string, any>) || {}

        // Kiểm tra xem VPS có đang pending / chờ cấp IP không
        const currentIp = String(info.ip || info["ip-address"] || safe.ip || "").trim()
        const currentVpsStatus = String(info["vps-status"] || safe.status || "").toLowerCase().trim()
        const isPending =
          !currentIp ||
          currentIp === "Đang khởi tạo..." ||
          currentVpsStatus === "progressing" ||
          currentVpsStatus === "pending" ||
          currentVpsStatus === "installing" ||
          safe.status === "pending" ||
          safe.status === "queued"

        const remoteId = String(
          order.remoteId ||
          info["vps-id"] ||
          info["vps_id"] ||
          order.vpsId ||
          ""
        ).trim()

        if (isPending && remoteId && isProviderProvisioningEnabled()) {
          try {
            const providerRes = await getProviderVps(String(order.site || "VNCLOUD"), remoteId)
            const liveObj = providerVpsInfo(providerRes)
            if (liveObj && typeof liveObj === "object" && Object.keys(liveObj).length > 0) {
              const liveIp = String(liveObj.ip || liveObj.ip_address || liveObj["ip-address"] || "").trim()
              const liveStatus = String(liveObj["vps-status"] || liveObj.status || "").toLowerCase().trim()
              const livePassword = String(liveObj.password || liveObj.root_password || "").trim()

              const mergedInfo = { ...info, ...liveObj }
              if (liveIp) mergedInfo.ip = liveIp
              if (livePassword) mergedInfo.password = livePassword

              let newOrderStatus = order.status
              if (liveStatus === "on" || liveStatus === "active" || (liveIp && liveStatus !== "deleted" && liveStatus !== "cancelled")) {
                // Provider power state can be active even when the paid term has expired.
                // Do not turn an expired subscription back into an active paid service.
                newOrderStatus = String(order.status || "").toLowerCase() === "expired" ? "expired" : "active"
                if (!mergedInfo["vps-status"] || mergedInfo["vps-status"] === "progressing") {
                  mergedInfo["vps-status"] = "on"
                }
              } else if (liveStatus) {
                mergedInfo["vps-status"] = liveStatus
              }

              await VpsOrder.updateOne(
                { _id: order._id },
                {
                  $set: {
                    info: mergedInfo,
                    status: newOrderStatus,
                    provisioningState: newOrderStatus === "active" ? "active" : order.provisioningState,
                  },
                }
              )

              info = mergedInfo
              safe.info = mergedInfo
              safe.status = newOrderStatus
            }
          } catch {
            // Không làm gián đoạn UI nếu API nhà cung cấp lỗi/chưa phản hồi
          }
        }

        // Keep the subscription state separate from the provider power state.
        // A provider may still report "running" while the paid term has expired.
        safe.serviceStatus = String(order.status || "").toLowerCase()
        safe.providerStatus = String(info["vps-status"] || info.status || "").toLowerCase()
        safe.name = info["text-config"] || info.product_name || `VPS #${safe.vpsId || safe.id}`
        safe.label = info.product_name || info["text-config"] || `Cloud VPS #${safe.vpsId || safe.id}`
        safe.ip = info.ip || info["ip-address"] || safe.ip || ""
        safe.username = info.username || safe.username || (info.os && String(info.os).toLowerCase().includes("win") ? "Administrator" : "root")
        safe.password = info.password || safe.password || ""
        safe.osName = info.os || info["os-name"] || safe.os || ""
        safe.cpu = info.cpu != null ? `${info.cpu} Core` : ""
        safe.ram = info.ram != null ? `${info.ram} GB` : ""
        safe.disk = info.disk != null ? `${info.disk} GB` : ""
        safe.billingCycle = info["billing-cycle"] || safe.billingCycle || "1 Tháng"
        safe.expiryDate = info.next_due || info["next-due-date"] || info["next_due_date"] || order.endDate || order.expiredAt || null
        safe.endDate = safe.expiryDate || safe.createdAt
        // `status` remains the provider status for backwards compatibility; use
        // `serviceStatus` when deciding whether the paid subscription has expired.
        safe.status = info["vps-status"] || safe.status || "active"
        safe.vpsStatus = info["vps-status"] || safe.status || "active"
        safe.renewalOptions = listVpsRenewalOptions(order)
        return safe
      }
      const safe: any = { ...order, id: String(order._id) }
      delete safe._id
      delete safe.__v
      delete safe.password
      delete safe.passwordEnc
      delete safe.apiResponse
      delete safe.infoPackage
      return safe
    }),

  dashboardDetail: protectedProcedure
    .input(z.object({ id: z.string().trim().min(1).max(128) }).strict())
    .query(async ({ ctx, input }) => {
      const ownershipFilter = ctx.user.admin === 1 ? {} : { userId: ctx.user._id }
      const order: any = await findHostingOrderRecord(input.id, ownershipFilter)
      if (!order) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy dịch vụ Hosting" })
      }

      const pkg: any = await findHostingPackage(order.packageId)
      const password = order.passwordEnc ? decryptValue(order.passwordEnc) : (order.password || null)
      let serverIp = order.serverIp || order.serverWhm?.ip || "103.74.120.18"
      try {
        const { ServiceProviderConfig } = await import("@/models/service-provider-config.model")
        const serverDoc = (await ServiceProviderConfig.findOne({
          kind: "whm",
          $or: [
            ...(order.whmServerId ? [{ site: order.whmServerId }] : []),
            ...(order.serverWhm?.site ? [{ site: order.serverWhm.site }] : []),
            ...(order.serverWhm?.id && isValidObjectId(order.serverWhm.id) ? [{ _id: order.serverWhm.id }] : []),
            ...(order.whmServerId && isValidObjectId(order.whmServerId) ? [{ _id: order.whmServerId }] : []),
          ],
        }).lean()) as any
        if (serverDoc && serverDoc.host) {
          serverIp = serverDoc.host
        }
      } catch {
        // fallback
      }

      const orderMonth = Number(order.month) || 1
      const orderPrice = Number(order.price || order.total || 0)
      const pkgMonthlyPrice = Number(pkg?.price || 0)
      const monthlyPrice = pkgMonthlyPrice > 0
        ? pkgMonthlyPrice
        : (orderMonth > 0 ? Math.round(orderPrice / orderMonth) : orderPrice)

      let renewalCycles: Array<{ months: number; label: string; price: number; discountPercent?: number }> = []
      if (pkg?.legacyId) {
        try {
          const uiCycles = await listHostingCyclesForUi(pkg.legacyId, monthlyPrice)
          if (uiCycles && uiCycles.length > 0) {
            renewalCycles = uiCycles.map((c) => ({
              months: c.months,
              label: `${c.months} Tháng`,
              price: c.price,
              discountPercent: c.discountPercent,
            }))
          }
        } catch {
          // ignore
        }
      }

      if (renewalCycles.length === 0) {
        renewalCycles = [1, 3, 6, 12].map((m) => ({
          months: m,
          label: `${m} Tháng`,
          price: monthlyPrice * m,
          discountPercent: 0,
        }))
      }

      return {
        id: order._id.toString(),
        domain: order.domainName || order.domain,
        domainName: order.domainName || order.domain,
        username: order.username,
        password,
        serverIp,
        ip: serverIp,
        status: order.status,
        provisioningState: order.provisioningState,
        packageId: order.packageId,
        packageName: order.infoPackage?.name || pkg?.name || order.packageId || "cPanel Hosting",
        price: order.price,
        total: order.total,
        month: order.month,
        monthlyPrice,
        renewalCycles,
        startDate: order.startDate || order.createdAt,
        endDate: order.endDate || order.nextDueDate,
        createdAt: order.createdAt,
        diskMb: Number(pkg?.diskMb || 0),
        bandwidthGb: Number(pkg?.bandwidthGb || 0) > 0 && Number(pkg?.bandwidthGb || 0) < 100000 ? Number(pkg?.bandwidthGb) : 0,
        nameservers: [
          (await getSiteOption("hosting_ns1"))?.trim() || "ns1.vnhost.vn",
          (await getSiteOption("hosting_ns2"))?.trim() || "ns2.vnhost.vn",
        ],
        ns1: (await getSiteOption("hosting_ns1"))?.trim() || "ns1.vnhost.vn",
        ns2: (await getSiteOption("hosting_ns2"))?.trim() || "ns2.vnhost.vn",
        cpanelUrl: (await getSiteOption("hosting_cpanel_link"))?.trim() || `http://${serverIp}:2082`,
        cpanelLink: (await getSiteOption("hosting_cpanel_link"))?.trim() || `http://${serverIp}:2082`,
        autoRenew: Boolean(order.extend === 1),
      }
    }),

  orders: protectedProcedure
    .input(
      z.object({
        type: serviceTypeSchema,
        provider: z.enum(["VNCLOUD", "CLOUDNEST", "H2CLOUD"]).optional(),
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(50).default(10),
        q: z.string().trim().max(100).optional(),
        status: z.string().trim().max(50).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const skip = (input.page - 1) * input.limit
      const baseFilter: Record<string, any> =
        input.type === "vps"
          ? { userId: ctx.user._id, ...(input.provider ? { site: input.provider } : {}) }
          : { userId: ctx.user._id }

      const filter: Record<string, any> = { ...baseFilter }

      if (input.status) {
        if (input.status === "active") {
          filter.status = "active"
        } else if (input.status === "pending") {
          filter.status = { $in: ["pending", "queued"] }
        } else if (input.status === "off") {
          filter.status = { $in: ["off", "suspended", "pending", "queued"] }
        } else if (input.status === "expired") {
          filter.status = { $in: ["expired", "cancelled", "cancel", "failed"] }
        } else {
          filter.status = input.status
        }
      }

      if (input.q) {
        const regex = { $regex: input.q, $options: "i" }
        if (input.type === "hosting") {
          filter.$or = [{ domainName: regex }, { packageId: regex }]
        } else {
          filter.$or = [
            { vpsId: regex },
            { "info.ip": regex },
            { "info.text-config": regex },
            { "info.product_name": regex },
          ]
        }
      }

      let rows: any[] = []
      let filteredTotal = 0
      let summary = { total: 0, active: 0, pending: 0, stopped: 0, expired: 0 }

      if (input.type === "hosting") {
        const [r, count, allCount, activeCount, pendingCount, expiredCount] = await Promise.all([
          HostingOrder.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(input.limit).lean(),
          HostingOrder.countDocuments(filter),
          HostingOrder.countDocuments(baseFilter),
          HostingOrder.countDocuments({ ...baseFilter, status: "active" }),
          HostingOrder.countDocuments({ ...baseFilter, status: { $in: ["pending", "queued"] } }),
          HostingOrder.countDocuments({ ...baseFilter, status: { $in: ["expired", "cancelled", "cancel", "failed"] } }),
        ])
        rows = r
        filteredTotal = count
        summary = {
          total: allCount,
          active: activeCount,
          pending: pendingCount,
          stopped: pendingCount,
          expired: expiredCount,
        }
      } else {
        const [r, count, allCount, activeCount, stoppedCount, expiredCount] = await Promise.all([
          VpsOrder.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(input.limit).lean(),
          VpsOrder.countDocuments(filter),
          VpsOrder.countDocuments(baseFilter),
          VpsOrder.countDocuments({ ...baseFilter, status: "active" }),
          VpsOrder.countDocuments({ ...baseFilter, status: { $in: ["off", "suspended", "pending", "queued"] } }),
          VpsOrder.countDocuments({ ...baseFilter, status: { $in: ["expired", "cancelled", "cancel", "failed"] } }),
        ])
        rows = r
        filteredTotal = count
        summary = {
          total: allCount,
          active: activeCount,
          pending: stoppedCount,
          stopped: stoppedCount,
          expired: expiredCount,
        }
      }

      return {
        page: input.page,
        limit: input.limit,
        total: filteredTotal,
        totalPages: Math.max(1, Math.ceil(filteredTotal / input.limit)),
        summary,
        items: rows.map((order: any) => ({
          id: order._id.toString(),
          type: input.type,
          packageName:
            input.type === "vps"
              ? order.info?.["text-config"] || order.info?.product_name || `VPS #${order.vpsId}` || "—"
              : order.packageId ?? order.packageName ?? "—",
          domain: input.type === "hosting" ? order.domainName ?? order.domain ?? null : null,
          provider: input.type === "vps" ? order.site : order.provider ?? null,
          status: order.status,
          paymentStatus: order.paymentStatus ?? null,
          provisioningState: order.provisioningState ?? null,
          price: input.type === "vps" ? order.price ?? order.totalPrice ?? 0 : order.price ?? order.total ?? 0,
          total: input.type === "vps" ? order.price ?? order.totalPrice ?? 0 : order.total ?? order.price ?? 0,
          totalPrice: input.type === "vps" ? order.totalPrice ?? order.price ?? 0 : order.total ?? order.price ?? 0,
          dueDate:
            input.type === "vps"
              ? order.info?.next_due_date ?? null
              : order.endDate ?? order.expiredAt ?? null,
          billingCycle: input.type === "vps" ? order.billingCycle ?? null : null,
          ip: input.type === "vps" ? order.info?.ip ?? null : null,
          vpsId: input.type === "vps" ? order.vpsId ?? null : null,
          createdAt: order.createdAt,
        })),
      }
    }),

  myServices: protectedProcedure
    .input(z.object({ type: serviceTypeSchema.optional() }).optional())
    .query(async ({ ctx, input }) => {
      const filter: Record<string, unknown> = { userId: ctx.user._id }
      if (input?.type) filter.serviceType = input.type

      const services = await LegacyHostingInstance.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .lean()

      const legacyServices = services.map((service) => ({
        id: service._id.toString(),
        legacyId: service.legacyId,
        type: service.serviceType,
        packageName: service.packageName,
        domain: service.domain,
        status: service.status,
        provisioningState: service.status === "active" ? "active" : null,
        nextDueDate: service.nextDueDate,
        createdAt: service.createdAt,
      }))

      if (input?.type && input.type !== "hosting") return legacyServices

      const orders = await HostingOrder.find({ userId: ctx.user._id, trash: 0 })
        .sort({ createdAt: -1, _id: -1 })
        .lean()

      const hostingOrders = orders.map((order) => ({
        id: order._id.toString(),
        legacyId: null,
        type: "hosting" as const,
        packageName: order.packageId,
        domain: order.domainName,
        status: order.status,
        provisioningState: order.provisioningState,
        nextDueDate: order.endDate,
        createdAt: order.createdAt,
      }))

      return [...hostingOrders, ...legacyServices].sort(
        (a, b) =>
          (b.createdAt ? new Date(b.createdAt).getTime() : 0) -
          (a.createdAt ? new Date(a.createdAt).getTime() : 0)
      )
    }),

  vpsActionStatus: protectedProcedure
    .input(z.object({ id: z.string().trim().min(1).max(128) }).strict())
    .query(async ({ ctx, input }) => {
      const status = await getVpsPowerActionStatus(ctx.user._id as any, input.id)
      if (!status) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy yêu cầu thao tác VPS" })
      return status
    }),

  vpsActiveAction: protectedProcedure
    .input(z.object({ id: z.string().trim().min(1).max(128) }).strict())
    .query(async ({ ctx, input }) => {
      const order = await findVpsOrderRecord(input.id, { userId: ctx.user._id })
      if (!order) return null
      return getActiveVpsPowerActionStatus(ctx.user._id as any, (order as any)._id)
    }),

  action: protectedProcedure
    .input(
      z
        .object({
          type: serviceTypeSchema,
          id: z.string().trim().min(1).max(128),
          action: z.string().trim().min(1).max(32),
          data: z.record(z.string(), z.unknown()).optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(
        mutationLimiter,
        composeKey(`service.action:${input.type}`, String(ctx.user._id)),
        "service.action"
      )
      const result = await runCustomerServiceAction(
        ctx.user._id as any,
        input.type,
        input.id,
        input.action,
        input.data ?? {},
        ctx.user.admin === 1
      )
      insertLog({
        userId: ctx.user._id,
        action: `Customer ${input.type} action: ${input.action} (${input.id})`,
        ip: ctx.ip,
        device: ctx.headers.get("user-agent"),
      }).catch(() => {})
      return result
    }),

  checkout: protectedProcedure
    .input(
      z
        .object({
          packageId: z.string().trim().min(1).max(128),
          domain: z.string().trim().min(1).max(253),
          months: z.number().int().min(1).max(120),
          idempotencyKey: z.string().trim().min(1).max(128),
          coupon: z.string().trim().max(64).optional(),
          couponCode: z.string().trim().max(64).optional(),
          username: z.string().trim().min(3).max(16).regex(/^[a-z0-9]+$/).optional(),
          cpanelUsername: z.string().trim().min(3).max(16).regex(/^[a-z0-9]+$/).optional(),
          password: z.string().min(8).max(128).optional(),
          cpanelPassword: z.string().min(8).max(128).optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      assertHostingCommerceEnabled()
      await consumeRateLimit(strictLimiter, composeKey("hosting.checkout", String(ctx.user._id)), "hosting.checkout")
      await consumeRateLimit(mutationLimiter, composeKey("hosting.checkout:ip", ctx.ip), "hosting.checkout.ip")

      const payload = {
        packageId: input.packageId,
        domain: input.domain,
        months: input.months,
        idempotencyKey: input.idempotencyKey,
        coupon: input.coupon || input.couponCode,
        username: input.username || input.cpanelUsername,
        password: input.password || input.cpanelPassword,
      }

      const result = await createHostingOrder(ctx.user._id as any, payload)
      insertLog({
        userId: ctx.user._id,
        action: `Thanh toán Hosting: ${input.domain} - ${result.amount.toLocaleString()}đ`,
        ip: ctx.ip,
        device: ctx.headers.get("user-agent"),
      }).catch(() => {})

      return result
    }),

  vpsPlanById: publicProcedure
    .input(z.object({ id: z.string().trim().min(1).max(128) }).strict())
    .query(async ({ input }) => {
      const id = input.id
      let planDoc: any = null
      if (isValidObjectId(id)) {
        planDoc = await LegacyVpsPlan.findById(id).lean()
      }
      if (!planDoc) {
        const numId = Number(id)
        const orClauses: any[] = [
          { legacyId: id },
          { providerProductId: id },
          { slug: id },
          { "metadata.product_id": isNaN(numId) ? id : numId },
        ]
        if (!isNaN(numId)) {
          orClauses.push({ package_id: numId })
        }
        planDoc = await LegacyVpsPlan.findOne({ $or: orClauses }).lean()
      }
      if (!planDoc) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy gói Cloud VPS" })
      }

      const metadata = (planDoc.metadata || {}) as Record<string, any>
      const name = String(planDoc.name || "").trim()
      const price = Number(planDoc.price)
      const sourcePrice = Number(planDoc.sourcePrice)
      const cpu = Number(planDoc.cpuCores)
      const ram = planDoc.ramMb ? Math.round(Number(planDoc.ramMb) / 1024) : 0
      const disk = Number(planDoc.storageGb)
      const site = String(planDoc.providerSite || metadata.site || "").trim()

      if (!name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(cpu) || cpu <= 0 || ram <= 0 || !Number.isFinite(disk) || disk <= 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thông tin gói Cloud VPS trong hệ thống chưa đầy đủ" })
      }

      // Build pricing cycles
      const ratio = sourcePrice > 0 && price > 0 ? price / sourcePrice : 1
      const defaultCycles = [
        { key: "monthly", label: "1 Tháng", months: 1 },
        { key: "twomonthly", label: "2 Tháng", months: 2 },
        { key: "quarterly", label: "3 Tháng", months: 3 },
        { key: "semiannually", label: "6 Tháng", months: 6, alt: "semi_annually" },
        { key: "annually", label: "1 Năm", months: 12 },
        { key: "biennially", label: "2 Năm", months: 24 },
        { key: "triennially", label: "3 Năm", months: 36 },
      ]

      const pricing: Record<string, { billing_cycle: string; label: string; months: number; amount: number }> = {}
      for (const c of defaultCycles) {
        let amount: number
        const customAmount =
          planDoc?.metadata?.price?.[c.key]?.amount ??
          (c.alt ? planDoc?.metadata?.price?.[c.alt]?.amount : undefined)
        if (customAmount) {
          amount = Number(customAmount)
        } else {
          const sourceAmount =
            planDoc?.metadata?.pricing?.[c.key]?.amount ??
            (c.alt ? planDoc?.metadata?.pricing?.[c.alt]?.amount : undefined)
          if (sourceAmount) {
            amount = Math.round(Number(sourceAmount) * ratio)
          } else {
            amount = Math.round(price * c.months)
          }
        }
        pricing[c.key] = {
          billing_cycle: c.key,
          label: c.label,
          months: c.months,
          amount,
        }
      }

      return {
        id: planDoc._id.toString(),
        legacyId: planDoc.legacyId,
        mongoId: planDoc._id.toString(),
        providerProductId: planDoc.providerProductId,
        slug: planDoc.slug,
        name,
        badge: String(metadata.badge || "Tiêu chuẩn"),
        popular: Boolean(metadata.popular),
        site,
        cpu,
        ram,
        disk,
        diskType: String(metadata.diskType || "SSD NVMe"),
        bandwidth: String(metadata.bandwidth || "Theo cấu hình gói"),
        networkPort: String(metadata.networkPort || "Theo cấu hình gói"),
        ipv4: Number(metadata.ipv4 ?? 1),
        backup: String(metadata.backup || "Theo cấu hình gói"),
        uptime: String(metadata.uptime || "Theo cấu hình gói"),
        support: String(metadata.support || "Theo cấu hình gói"),
        description: String(metadata.description || ""),
        monthlyPrice: price,
        pricing,
      }
    }),

  vpsOsList: publicProcedure.query(async () => {
    return VPS_OS_LIST
  }),

  vpsAddons: publicProcedure
    .input(z.object({ site: z.string().optional() }).optional())
    .query(async ({ input }) => {
      const site = (input?.site || "CLOUDNEST").toUpperCase()
      const addons = await LegacyVpsAddon.find({ site, status: "active" }).lean()
      const cpu = addons.find((a) => a.typeAddon === "addon_cpu")?.price ?? 40000
      const ram = addons.find((a) => a.typeAddon === "addon_ram")?.price ?? 35000
      const disk = addons.find((a) => a.typeAddon === "addon_disk")?.price ?? 25000
      return {
        cpu: Number(cpu),
        ram: Number(ram),
        disk: Number(disk),
      }
    }),

  vpsCheckout: protectedProcedure
    .input(
      z
        .object({
          packageId: z.string().trim().min(1).max(128),
          site: z.enum(["VNCLOUD", "CLOUDNEST", "H2CLOUD"]),
          billingCycle: z.string().trim().min(1).max(64),
          os: z.string().trim().min(1).max(128),
          cpu: z.number().int().min(1).max(256),
          ram: z.number().int().min(1).max(1048576),
          disk: z.number().int().min(1).max(1048576),
          quantity: z.number().int().min(1).max(50).default(1).optional(),
          coupon: z.string().trim().max(64).optional(),
          idempotencyKey: z.string().trim().min(1).max(128),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      assertVpsCommerceEnabled()
      await consumeRateLimit(strictLimiter, composeKey("vps.checkout", String(ctx.user._id)), "vps.checkout")
      await consumeRateLimit(mutationLimiter, composeKey("vps.checkout:ip", ctx.ip), "vps.checkout.ip")

      const result = await createVpsOrder(ctx.user._id as any, input)
      insertLog({
        userId: ctx.user._id,
        action: `Thanh toán VPS: ${input.packageId} - ${result.amount.toLocaleString()}đ`,
        ip: ctx.ip,
        device: ctx.headers.get("user-agent"),
      }).catch(() => {})

      return result
    }),

  validateCoupon: publicProcedure
    .input(
      z
        .object({
          code: z.string().trim().min(1).max(64),
          orderAmount: z.number().int().min(0).max(10_000_000_000),
          scope: z.enum(["hosting", "vps"]),
          hasAddons: z.boolean().optional(),
          action: z.enum(["new", "renewal"]).optional(),
        })
        .strict()
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.userId ?? undefined
      const rateLimitKey = userId
        ? composeKey("coupon", userId)
        : composeKey("coupon_ip", ctx.ip || "anon")
      await consumeRateLimit(strictLimiter, rateLimitKey, "validateCoupon")
      const result = await validateCouponForUser(
        userId as any,
        input.code,
        input.orderAmount,
        input.scope,
        { hasAddons: input.hasAddons, action: input.action }
      )
      return {
        ...result,
        message: `Áp dụng mã giảm giá thành công (-${result.discount}%)`,
      }
    }),
})
