import { z } from "zod"
import { childCheckoutKeyInfo, rotateMyChildCheckoutKey, revokeMyChildCheckoutKey } from "@/services/smm/tenant-checkout.service"
import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { SmmHistoricalOrder } from "@/models/smm-historical-order.model"
import { SMM_TENANT_ACCENTS } from "@/lib/smm/child-panel"
import { provisionChildPanelTls, refreshChildPanelTls } from "@/services/smm/child-panel-saas.service"
import { mySmmTenant, saveMySmmTenant, verifyMySmmTenantDomain } from "@/services/smm/child-panel.service"
import { listMySmmSupportGrants, decideMySmmSupportGrant } from "@/services/smm/support-access.service"
import { cookies } from "next/headers"
import { previewSmmBatch } from "@/services/smm/batch-preview.service"
import { smmApiKeyInfo, rotateSmmApiKey, revokeSmmApiKey } from "@/services/smm/api-key.service"
import { insertLog } from "@/services/log.service"
import { listMyBrowserSessions, revokeMyBrowserSession } from "@/services/smm/session-control.service"
import { getSmmMenu } from "@/services/smm/menu.service"
import { recordConsentUtm } from "@/services/smm/utm.service"
import { createTRPCRouter, protectedProcedure } from "../init"
import { getSmmQuote, listSmmCatalog } from "@/services/smm/catalog.service"
import { smmMode } from "@/lib/smm/core"
import { smmReadOnlyApiEnabled } from "@/lib/smm/api-contract"
import { smmV2WriteApiEnabled } from "@/lib/smm/api-v2-live"
import { consumeRateLimit, readLimiter, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { listSmmDisplayRates } from "@/services/smm/currency.service"
import { getMySmmNotificationPreferences, saveMySmmNotificationPreferences } from "@/services/smm/notification.service"
import { consultSmmAi, draftSmmComments } from "@/services/smm/assistant.service"
import { listMySmmAftercareOrders, listMySmmAftercareRequests, requestSmmAftercare } from "@/services/smm/aftercare.service"
export const smmRouter = createTRPCRouter({
  browserSessions: protectedProcedure.query(async ({ ctx }) => {
    const token = (await cookies()).get("token")?.value
    if (!token) return { enabled: false, sessions: [] }
    return listMyBrowserSessions(String(ctx.user._id), token)
  }),
  revokeBrowserSession: protectedProcedure.input(z.object({ sessionId: z.string().regex(/^[a-f0-9]{24}$/i) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("smm.session-revoke", String(ctx.user._id)), "smm.session-revoke")
      const token = (await cookies()).get("token")?.value
      if (!token) throw new Error("AUTH_REQUIRED")
      const result = await revokeMyBrowserSession(String(ctx.user._id), token, input.sessionId)
      await insertLog({ userId: ctx.user._id, action: "Thu hồi phiên đăng nhập khác", ip: ctx.ip }).catch(() => {})
      return result
    }),
  menu: protectedProcedure.query(() => getSmmMenu()),
  recordUtm: protectedProcedure.input(z.object({ consent: z.literal(true),
    source: z.string().min(1).max(60), medium: z.string().max(60).optional(), campaign: z.string().max(60).optional() }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("smm.utm.consent", String(ctx.user._id)), "smm.utm.consent")
      return recordConsentUtm(input)
    }),
  info: protectedProcedure.query(() => ({ mode: smmMode(process.env.SMM_MODE), checkoutEnabled: false as const, readOnlyApiEnabled: smmReadOnlyApiEnabled(process.env.SMM_MODE, process.env.SMM_READONLY_API_ENABLED), writeApiEnabled: smmV2WriteApiEnabled({ mode: process.env.SMM_MODE, flag: process.env.SMM_V2_WRITE_API_ENABLED, checkout: process.env.SMM_CHECKOUT_ENABLED, send: process.env.SMM_LIVE_SEND_ENABLED, nodeEnv: process.env.NODE_ENV }), aftercareRequestsEnabled: process.env.SMM_MODE === "live" && process.env.SMM_AFTERCARE_REQUESTS_ENABLED === "true", aiConsultEnabled: smmMode(process.env.SMM_MODE) !== "disabled" && process.env.SMM_AI_CONSULT_ENABLED === "true", aiDraftEnabled: smmMode(process.env.SMM_MODE) !== "disabled" && process.env.SMM_AI_DRAFT_ENABLED === "true" })),
  catalog: protectedProcedure.query(({ ctx }) => listSmmCatalog(String(ctx.user._id))),
  displayRates: protectedProcedure.query(() => smmMode(process.env.SMM_MODE) === "disabled" ? [] : listSmmDisplayRates()),
  quote: protectedProcedure.input(z.object({ serviceId: z.string().regex(/^[a-f0-9]{24}$/i), quantity: z.number().int().positive().max(1_000_000_000),
    couponCode: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9_-]+$/).optional() }).strict())
    .query(async ({ ctx, input }) => {
      // Prevent enumeration of valid coupon codes by unrestricted queries.
      await consumeRateLimit(readLimiter, composeKey("smm.quote", String(ctx.user._id)), "smm.quote")
      return getSmmQuote(input.serviceId, input.quantity, String(ctx.user._id), input.couponCode)
    }),
  apiKeyInfo: protectedProcedure.query(({ ctx }) => smmApiKeyInfo(String(ctx.user._id))),
  rotateApiKey: protectedProcedure.input(z.object({ label: z.string().trim().min(2).max(80), scope: z.enum(["read", "orders.write"]).default("read"),
    ipWhitelist: z.array(z.string().min(3).max(45)).max(10).default([]) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("smm.rotate-key", String(ctx.user._id)), "smm.rotate-key")
      const result = await rotateSmmApiKey(String(ctx.user._id), input.label, input.scope, input.ipWhitelist)
      await insertLog({ userId: ctx.user._id, action: `SMM: cấp/đổi khóa API (${input.scope})`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  revokeApiKey: protectedProcedure.mutation(async ({ ctx }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.revoke-key", String(ctx.user._id)), "smm.revoke-key")
    const result = await revokeSmmApiKey(String(ctx.user._id))
    await insertLog({ userId: ctx.user._id, action: "SMM: thu hồi khóa API chỉ đọc", ip: ctx.ip }).catch(() => {})
    return result
  }),
  previewBatch: protectedProcedure.input(z.object({
    serviceId: z.string().regex(/^[a-f0-9]{24}$/i),
    links: z.array(z.string().trim().min(1).max(2048)).min(1).max(20),
    quantityPerLink: z.number().int().positive().max(1_000_000_000),
    runs: z.number().int().min(1).max(20),
    intervalMinutes: z.number().int().min(0).max(43200),
    startAt: z.string().datetime({ offset: false }),
  }).strict()).query(async ({ ctx, input }) => {
    await consumeRateLimit(readLimiter, composeKey("smm.preview-batch", String(ctx.user._id)), "smm.preview-batch")
    return previewSmmBatch(String(ctx.user._id), input)
  }),
  // A10 legacy history is read-only, tenant/user-filtered and NEVER dispatchable.
  historicalOrders: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const rows = await SmmHistoricalOrder.find({ userId: new Types.ObjectId(String(ctx.user._id)) })
      .select("sourceId legacyOrderId serviceExternalId link quantity amountVnd status placedAt")
      .sort({ placedAt: -1 }).limit(100).lean()
    return rows.map(row => ({ id: String(row._id), source: row.sourceId, legacyOrderId: row.legacyOrderId,
      serviceExternalId: row.serviceExternalId, link: row.link, quantity: row.quantity,
      amountVnd: row.amountVnd, status: row.status, placedAt: row.placedAt }))
  }),
  aftercareOrders: protectedProcedure.query(({ ctx }) => listMySmmAftercareOrders(String(ctx.user._id))),
  aftercareRequests: protectedProcedure.query(({ ctx }) => listMySmmAftercareRequests(String(ctx.user._id))),
  requestAftercare: protectedProcedure.input(z.object({ orderId: z.string().regex(/^[0-9a-f]{24}$/i),
    kind: z.enum(["CANCEL", "REFILL"]), reason: z.string().trim().min(3).max(500) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("smm.aftercare", String(ctx.user._id)), "smm.aftercare")
      const result = await requestSmmAftercare(String(ctx.user._id), input.orderId, input.kind, input.reason)
      await insertLog({ userId: ctx.user._id, action: `SMM: tạo yêu cầu ${input.kind} ${input.orderId}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  notificationPreferences: protectedProcedure.query(({ ctx }) =>
    getMySmmNotificationPreferences(String(ctx.user._id))),
  setNotificationPreferences: protectedProcedure.input(z.object({
    emailEnabled: z.boolean(), telegramEnabled: z.boolean(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.notify-prefs", String(ctx.user._id)), "smm.notify-prefs")
    const result = await saveMySmmNotificationPreferences(String(ctx.user._id), input)
    await insertLog({ userId: ctx.user._id, action: "SMM: cập nhật tùy chọn nhận thông báo đơn hàng", ip: ctx.ip }).catch(() => {})
    return result
  }),
  aiConsult: protectedProcedure.input(z.object({ question: z.string().trim().min(3).max(500) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("smm.ai.consult", String(ctx.user._id)), "smm.ai.consult")
      return consultSmmAi(String(ctx.user._id), ctx.ip || "unknown", input.question)
    }),
  aiCommentDraft: protectedProcedure.input(z.object({
    brief: z.string().trim().min(3).max(400), count: z.number().int().min(1).max(5),
    language: z.enum(["vi", "en"]), serviceId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.ai.draft", String(ctx.user._id)), "smm.ai.draft")
    return draftSmmComments(String(ctx.user._id), ctx.ip || "unknown", input)
  }),
  // A11: owner-only Child Panel management; DNS proof, Cloudflare TLS lifecycle and scoped tenant API.
  childPanel: protectedProcedure.query(({ ctx }) => mySmmTenant(String(ctx.user._id))),
  saveChildPanel: protectedProcedure.input(z.object({ slug: z.string().trim().min(3).max(40),
    brandName: z.string().trim().min(2).max(80), domain: z.string().trim().min(8).max(253),
    accent: z.enum(SMM_TENANT_ACCENTS) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.child.save", String(ctx.user._id)), "smm.child.save")
    const result = await saveMySmmTenant(String(ctx.user._id), input)
    await insertLog({ userId: ctx.user._id, action: "SMM: cấu hình Child Panel (chưa triển khai tên miền)", ip: ctx.ip }).catch(() => {})
    return result
  }),
  verifyChildDomain: protectedProcedure.mutation(async ({ ctx }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.child.verify", String(ctx.user._id)), "smm.child.verify")
    const result = await verifyMySmmTenantDomain(String(ctx.user._id))
    await insertLog({ userId: ctx.user._id, action: "SMM: xác minh DNS Child Panel", ip: ctx.ip }).catch(() => {})
    return result
  }),
  provisionChildTls: protectedProcedure.mutation(async ({ ctx }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.child.tls.provision", String(ctx.user._id)), "smm.child.tls.provision")
    return provisionChildPanelTls(String(ctx.user._id))
  }),
  refreshChildTls: protectedProcedure.mutation(async ({ ctx }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.child.tls.refresh", String(ctx.user._id)), "smm.child.tls.refresh")
    return refreshChildPanelTls(String(ctx.user._id))
  }),
  childCheckoutKeyInfo: protectedProcedure.query(({ ctx }) => childCheckoutKeyInfo(String(ctx.user._id))),
  rotateChildCheckoutKey: protectedProcedure.input(z.object({ ipWhitelist: z.array(z.string().min(3).max(45)).min(1).max(10) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("smm.child.key", String(ctx.user._id)), "smm.child.key")
      const output = await rotateMyChildCheckoutKey(String(ctx.user._id), input.ipWhitelist)
      await insertLog({ userId: ctx.user._id, action: "SMM: rotate tenant checkout API key", ip: ctx.ip }).catch(() => {})
      return output
    }),
  revokeChildCheckoutKey: protectedProcedure.mutation(async ({ ctx }) => {
    const result = await revokeMyChildCheckoutKey(String(ctx.user._id))
    await insertLog({ userId: ctx.user._id, action: "SMM: revoke tenant checkout API key", ip: ctx.ip }).catch(() => {})
    return result
  }),
  // X08: explicit opt-in read-only grant; no impersonation, password/cookie access or wallet access.
  mySupportGrants: protectedProcedure.query(({ ctx }) => listMySmmSupportGrants(String(ctx.user._id))),
  decideSupportGrant: protectedProcedure.input(z.object({ grantId: z.string().regex(/^[a-f0-9]{24}$/i),
    decision: z.enum(["APPROVE", "DENY", "REVOKE"]) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.support.decide", String(ctx.user._id)), "smm.support.decide")
    return decideMySmmSupportGrant(String(ctx.user._id), input.grantId, input.decision)
  }),
  // Still no checkout endpoint or settlement; aftercare is INTERNAL request only.
})
