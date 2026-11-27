import { adminListChildPanels, adminSuspendChildPanel } from "@/services/smm/child-panel.service"
import { adminListSmmSupportGrants, adminRequestSmmSupport, adminViewSmmSupportSummary } from "@/services/smm/support-access.service"
import { SMM_MENU_KEYS, SMM_ACCENTS } from "@/lib/smm/menu"
import { getSmmMenu, saveSmmMenu } from "@/services/smm/menu.service"
import { listSmmUtmSummary } from "@/services/smm/utm.service"
import { z } from "zod"
import { assertSmmAdminPermission, assignSmmAdminRole, listSmmAdminAssignments } from "@/services/smm/admin-rbac.service"
import { getSmmAdminReport } from "@/services/smm/report.service"
import { createTRPCRouter, adminProcedure } from "../init"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { adminCreateSmmProvider, adminListSmmProviders, adminListSmmServices, adminSetSmmVisibility, adminSyncSmmProvider, adminPreviewSmmProviderSync, adminTestSmmProvider, adminUpdateSmmProvider } from "@/services/smm/catalog.service"
import { pollOneLiveSmmOrderStatus, liveStatusConfigured, listLiveSmmExceptions } from "@/services/smm/live-status.service"
import { proposeLiveUnknownResolution, approveLiveUnknownResolution, listPendingLiveUnknownReviews } from "@/services/smm/live-review.service"
import { proposeLiveTerminalSettlement, approveLiveTerminalSettlement, listPendingLiveTerminalSettlements } from "@/services/smm/live-terminal-settlement.service"
import { smmMode } from "@/lib/smm/core"
import { insertLog } from "@/services/log.service"
import { adminSetSmmTierDiscounts, adminSetUserSmmTier } from "@/services/smm/pricing.service"
import { SMM_CUSTOMER_TIERS } from "@/lib/smm/pricing"
import { SMM_DISPLAY_CURRENCIES } from "@/lib/smm/currency"
import { listSmmDisplayRates, adminSetSmmDisplayRate } from "@/services/smm/currency.service"
import { listSmmReconciliationOrders, listSmmOrderObservations, adminPollSmmOrderStatus } from "@/services/smm/reconciliation.service"
import { adminListSmmAftercare, adminReviewSmmAftercare } from "@/services/smm/aftercare.service"
import { listLiveAftercareAttempts } from "@/services/smm/live-aftercare.service"
import { adminSmmNotificationOutboxSummary } from "@/services/smm/notification.service"
const id = z.string().regex(/^[a-f0-9]{24}$/i)
const currency = z.enum(["USD", "VND"])
const price = z.string().trim().regex(/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$/)
export const adminSmmRouter = createTRPCRouter({
  info: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.read"); return next({ ctx }) }).query(() => ({ mode: smmMode(process.env.SMM_MODE), checkoutEnabled: false as const, statusReconciliationEnabled: process.env.SMM_MODE === "live" && process.env.SMM_STATUS_RECONCILIATION_ENABLED === "true" && process.env.SMM_CHECKOUT_ENABLED === "false", liveStatusReconciliationEnabled: liveStatusConfigured(),
    liveAftercareEnabled: process.env.NODE_ENV === "production" && process.env.SMM_MODE === "live" &&
      process.env.SMM_LIVE_AFTERCARE_ENABLED === "true", statusSchedulerEnabled: process.env.SMM_MODE === "live" && process.env.SMM_STATUS_RECONCILIATION_ENABLED === "true" && process.env.SMM_CHECKOUT_ENABLED === "false" && process.env.SMM_STATUS_SCHEDULER_ENABLED === "true", aftercareRequestsEnabled: process.env.SMM_MODE === "live" && process.env.SMM_AFTERCARE_REQUESTS_ENABLED === "true" })),
  financeReport: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "reports.read"); return next({ ctx }) }).input(z.object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30),
    dataScope: z.enum(["qa", "production"]).default("production") }).strict())
    .query(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.financial-report", String(ctx.user._id)), "admin.smm.financial-report")
      return getSmmAdminReport(input)
    }),
  providers: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.read"); return next({ ctx }) }).query(() => adminListSmmProviders()),
  notificationOutboxSummary: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "notification.read"); return next({ ctx }) }).query(() => adminSmmNotificationOutboxSummary()),
  reconciliationOrders: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "orders.read"); return next({ ctx }) }).query(() => listSmmReconciliationOrders()),
  liveExceptions: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "orders.read"); return next({ ctx }) }).query(() => listLiveSmmExceptions()),
  liveAftercareAttempts: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "orders.read"); return next({ ctx }) }).query(() => listLiveAftercareAttempts()),
  livePendingReviews: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "orders.read"); return next({ ctx })
  }).query(() => listPendingLiveUnknownReviews()),
  proposeLiveUnknown: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "orders.review"); return next({ ctx })
  }).input(z.object({ orderId: id, decision: z.enum(["PROVIDER_ACCEPTED", "NO_UPSTREAM_ORDER"]),
    evidenceRef: z.string().min(12).max(160), upstreamOrderId: z.string().min(1).max(100).nullable().optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.live-propose", String(ctx.user._id)), "smm.live-propose")
    const result = await proposeLiveUnknownResolution({ ...input, actorId: String(ctx.user._id) })
    await insertLog({ userId: ctx.user._id, action: `SMM LIVE UNKNOWN PROPOSE ${input.orderId} ${input.decision}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  approveLiveUnknown: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "orders.review"); return next({ ctx })
  }).input(z.object({ orderId: id, decision: z.enum(["PROVIDER_ACCEPTED", "NO_UPSTREAM_ORDER"]),
    evidenceRef: z.string().min(12).max(160), upstreamOrderId: z.string().min(1).max(100).nullable().optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.live-approve", String(ctx.user._id)), "smm.live-approve")
    const result = await approveLiveUnknownResolution({ ...input, actorId: String(ctx.user._id) })
    await insertLog({ userId: ctx.user._id, action: `SMM LIVE UNKNOWN APPROVE ${input.orderId} ${input.decision}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  livePendingTerminalSettlements: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "orders.read"); return next({ ctx })
  }).query(() => listPendingLiveTerminalSettlements()),
  proposeLiveTerminalSettlement: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "orders.review"); return next({ ctx })
  }).input(z.object({ orderId: id, observationId: id, refundVnd: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    evidenceRef: z.string().min(12).max(160),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.terminal-propose", String(ctx.user._id)), "smm.terminal-propose")
    const result = await proposeLiveTerminalSettlement({ ...input, actorId: String(ctx.user._id) })
    await insertLog({ userId: ctx.user._id,
      action: `SMM LIVE TERMINAL PROPOSE ${input.orderId} VND=${input.refundVnd}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  approveLiveTerminalSettlement: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "orders.review"); return next({ ctx })
  }).input(z.object({ orderId: id, observationId: id, refundVnd: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    evidenceRef: z.string().min(12).max(160),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.terminal-approve", String(ctx.user._id)), "smm.terminal-approve")
    const result = await approveLiveTerminalSettlement({ ...input, actorId: String(ctx.user._id) })
    await insertLog({ userId: ctx.user._id,
      action: `SMM LIVE TERMINAL APPROVE ${input.orderId} VND=${result.refundedVnd}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  pollLiveProviderStatus: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "orders.review"); return next({ ctx }) }).input(z.object({ orderId: id }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.live-status", String(ctx.user._id)), "live-status")
      const result = await pollOneLiveSmmOrderStatus(input.orderId)
      await insertLog({ userId: ctx.user._id,
        action: `SMM LIVE STATUS ${input.orderId}: ${result.upstreamStatus}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  aftercareRequests: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "orders.read"); return next({ ctx }) }).query(() => adminListSmmAftercare()),
  reviewAftercare: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "aftercare.review"); return next({ ctx }) }).input(z.object({ requestId: id,
    decision: z.enum(["APPROVED", "DECLINED"]), adminNote: z.string().trim().min(3).max(500) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.aftercare", String(ctx.user._id)), "admin.smm.aftercare")
      const result = await adminReviewSmmAftercare(input.requestId, String(ctx.user._id), input.decision, input.adminNote)
      await insertLog({ userId: ctx.user._id, action: `SMM: quyết định hậu mãi ${result.id} -> ${result.status}; outbox=${result.supplierOutboxCreated}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  reconciliationObservations: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "orders.read"); return next({ ctx }) }).input(z.object({ orderId: id }).strict())
    .query(({ input }) => listSmmOrderObservations(input.orderId)),
  pollProviderStatus: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "orders.review"); return next({ ctx }) }).input(z.object({ orderId: id }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.poll-status", String(ctx.user._id)), "poll-status")
      const result = await adminPollSmmOrderStatus(input.orderId)
      await insertLog({ userId: ctx.user._id,
        action: `SMM: quan sát trạng thái NCC đơn ${input.orderId} (${result.upstreamStatus})`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  displayRates: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "pricing.read"); return next({ ctx }) }).query(() => listSmmDisplayRates(true)),
  setDisplayRate: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "pricing.write"); return next({ ctx }) }).input(z.object({ currency: z.enum(SMM_DISPLAY_CURRENCIES),
    fxVndPerCurrency: price, enabled: z.boolean() }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.display-rate", String(ctx.user._id)), "display-rate")
    const result = await adminSetSmmDisplayRate(input, String(ctx.user._id))
    await insertLog({ userId: ctx.user._id, action: `SMM: cập nhật tỷ giá ${input.currency}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  setTierDiscounts: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "pricing.write"); return next({ ctx }) }).input(z.object({ id,
    vipDiscountBps: z.number().int().min(0).max(1000000),
    ctvDiscountBps: z.number().int().min(0).max(1000000),
    agencyDiscountBps: z.number().int().min(0).max(1000000) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.tier-prices", String(ctx.user._id)), "tier-prices")
      const { id: providerId, ...values } = input
      const result = await adminSetSmmTierDiscounts(providerId, values)
      await insertLog({ userId: ctx.user._id, action: `SMM: cập nhật giá theo hạng NCC ${providerId}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  assignCustomerTier: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "pricing.write"); return next({ ctx }) }).input(z.object({ userId: id, tier: z.enum(SMM_CUSTOMER_TIERS) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.assign-tier", String(ctx.user._id)), "assign-tier")
      const result = await adminSetUserSmmTier(input.userId, input.tier, String(ctx.user._id))
      await insertLog({ userId: ctx.user._id, action: `SMM: gán hạng ${input.tier} cho ${input.userId}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  services: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.read"); return next({ ctx }) }).query(() => adminListSmmServices()),
  createProvider: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.write"); return next({ ctx }) }).input(z.object({ name: z.string().trim().min(2).max(120),
    endpoint: z.string().url().max(500), apiKey: z.string().min(8).max(500), currency,
    fxVndPerCurrency: price, markupBps: z.number().int().min(0).max(1000000).default(2000) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.create", String(ctx.user._id)), "create")
      const result = await adminCreateSmmProvider(input)
      await insertLog({ userId: ctx.user._id, action: `SMM: thêm NCC ID ${result.id} (tắt)`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  updateProvider: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.write"); return next({ ctx }) }).input(z.object({ id, name: z.string().trim().min(2).max(120).optional(),
    enabled: z.boolean().optional(), apiKey: z.string().min(8).max(500).optional(), currency: currency.optional(),
    fxVndPerCurrency: price.optional(), markupBps: z.number().int().min(0).max(1000000).optional() }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.provider", String(ctx.user._id)), "update")
      const { id: providerId, ...patch } = input
      const result = await adminUpdateSmmProvider(providerId, patch)
      await insertLog({ userId: ctx.user._id, action: `SMM: cập nhật NCC ID ${providerId}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  testConnection: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.write"); return next({ ctx }) }).input(z.object({ id }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.test", String(ctx.user._id)), "test")
    return adminTestSmmProvider(input.id)
  }),
  previewSync: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.write"); return next({ ctx }) })
    .input(z.object({ id }).strict()).mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.preview-sync", String(ctx.user._id)), "preview-sync")
      return adminPreviewSmmProviderSync(input.id)
    }),
  sync: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.write"); return next({ ctx }) }).input(z.object({ id }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.sync", String(ctx.user._id)), "sync")
    const result = await adminSyncSmmProvider(input.id)
    await insertLog({ userId: ctx.user._id, action: `SMM: đồng bộ ${result.processed} dịch vụ NCC ${input.id}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  visibility: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.write"); return next({ ctx }) }).input(z.object({ id, visible: z.boolean() }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.smm.visibility", String(ctx.user._id)), "visibility")
    const result = await adminSetSmmVisibility(input.id, input.visible)
    await insertLog({ userId: ctx.user._id, action: `SMM: ${input.visible ? "duyệt" : "ẩn"} dịch vụ ${input.id}`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  smmAccessAssignments: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "access.manage"); return next({ ctx })
  }).query(({ ctx }) => listSmmAdminAssignments(String(ctx.user._id))),
  assignSmmAccess: adminProcedure.use(async ({ ctx, next }) => {
    await assertSmmAdminPermission(String(ctx.user._id), "access.manage"); return next({ ctx })
  }).input(z.object({ userId: id, role: z.enum(["MANAGER", "OPERATIONS", "SUPPORT", "AUDITOR"]) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.access", String(ctx.user._id)), "access")
      const result = await assignSmmAdminRole(String(ctx.user._id), input.userId, input.role)
      await insertLog({ userId: ctx.user._id, action: `SMM RBAC: ${input.userId} => ${input.role}`, ip: ctx.ip }).catch(() => {})
      return result
    }),

  menuConfig: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "catalog.read"); return next({ ctx }) })
    .query(() => getSmmMenu()),
  saveMenuConfig: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "access.manage"); return next({ ctx }) })
    .input(z.object({ accent: z.enum(SMM_ACCENTS), entries: z.array(z.object({ key: z.enum(SMM_MENU_KEYS), enabled: z.boolean() }).strict()).length(SMM_MENU_KEYS.length) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.menu", String(ctx.user._id)), "admin.smm.menu")
      const result = await saveSmmMenu(input as Parameters<typeof saveSmmMenu>[0], String(ctx.user._id))
      await insertLog({ userId: ctx.user._id, action: "SMM: cập nhật menu và màu giao diện SMM", ip: ctx.ip }).catch(() => {})
      return result
    }),
  utmSummary: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "reports.read"); return next({ ctx }) })
    .query(() => listSmmUtmSummary()),

  // A11 Child Panel review is restricted to existing VNHOST admins holding SMM tenant.review.
  childPanels: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "tenant.review"); return next({ ctx }) })
    .query(({ ctx }) => adminListChildPanels(String(ctx.user._id))),
  suspendChildPanel: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "tenant.review"); return next({ ctx }) })
    .input(z.object({ tenantId: id }).strict()).mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.tenant.suspend", String(ctx.user._id)), "admin.smm.tenant.suspend")
      const result = await adminSuspendChildPanel(String(ctx.user._id), input.tenantId)
      await insertLog({ userId: ctx.user._id, action: `SMM: tạm dừng Child Panel ${input.tenantId}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  // X08 server-enforced individual consent. Snapshot contains only username, order count and statuses.
  supportRequests: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "support.view"); return next({ ctx }) })
    .query(({ ctx }) => adminListSmmSupportGrants(String(ctx.user._id))),
  requestSupport: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "support.view"); return next({ ctx }) })
    .input(z.object({ userId: id, reason: z.string().trim().min(10).max(300) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.support.request", String(ctx.user._id)), "admin.smm.support.request")
      const result = await adminRequestSmmSupport(String(ctx.user._id), input.userId, input.reason)
      await insertLog({ userId: ctx.user._id, action: `SMM: xin ủy quyền xem trạng thái ${input.userId}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  viewSupport: adminProcedure.use(async ({ ctx, next }) => { await assertSmmAdminPermission(String(ctx.user._id), "support.view"); return next({ ctx }) })
    .input(z.object({ grantId: id }).strict()).mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.smm.support.view", String(ctx.user._id)), "admin.smm.support.view")
      return adminViewSmmSupportSummary(String(ctx.user._id), input.grantId)
    }),
})
