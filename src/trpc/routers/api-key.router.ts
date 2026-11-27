/** API credentials (Username / App / Secret) for Developer REST API. */
import { z } from "zod"
import { createTRPCRouter, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import {
  createApiCredential,
  listMyApiCredentials,
  updateApiCredential,
  revokeApiCredential,
  rotateApiCredential,
  invalidateCredentialCache,
} from "@/services/api-credential.service"
import { listAuditLogs, countRequestsInRange } from "@/services/api-key.service"
import { API_KEY_SCOPES } from "@/models/api-key.model"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"

const scopeSchema = z.union([z.literal("*"), z.enum(API_KEY_SCOPES)])
const ipWhitelistSchema = z.array(z.string().trim().min(1).max(64)).max(50).optional().default([])

export const apiKeyRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    return listMyApiCredentials(ctx.user._id)
  }),

  create: protectedProcedure.input(z.object({
    apiUsername: z.string().trim().min(3).max(64).regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/),
    apiApp: z.string().trim().min(2).max(64).regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/),
    scopes: z.array(scopeSchema).min(1).default(["*"]),
    ipWhitelist: ipWhitelistSchema,
    rateLimitPerMin: z.number().int().min(1).max(1000).default(60),
    expiresAt: z.coerce.date().nullable().optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("apiCredential.create", String(ctx.user._id)), "create")
    await connectDB()
    return createApiCredential({ userId: ctx.user._id, ...input, expiresAt: input.expiresAt ?? null })
  }),

  update: protectedProcedure.input(z.object({
    id: z.string().regex(/^[a-f0-9]{24}$/i),
    scopes: z.array(scopeSchema).min(1).optional(),
    ipWhitelist: ipWhitelistSchema,
    rateLimitPerMin: z.number().int().min(1).max(1000).optional(),
    status: z.enum(["active", "disabled"]).optional(),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("apiCredential.update", String(ctx.user._id)), "update")
    await connectDB()
    const { id, ...patch } = input
    await updateApiCredential(ctx.user._id, id, patch)
    invalidateCredentialCache(id)
  }),

  revoke: protectedProcedure.input(z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("apiCredential.revoke", String(ctx.user._id)), "revoke")
    await connectDB()
    await revokeApiCredential(ctx.user._id, input.id)
    invalidateCredentialCache(input.id)
  }),

  rotate: protectedProcedure.input(z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i) }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("apiCredential.rotate", String(ctx.user._id)), "rotate")
    await connectDB()
    return rotateApiCredential(ctx.user._id, input.id)
  }),

  auditLogs: protectedProcedure.input(z.object({
    apiKeyId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
    limit: z.number().int().min(1).max(500).default(100),
  }).strict()).query(async ({ ctx, input }) => {
    await connectDB()
    return listAuditLogs(ctx.user._id, input.apiKeyId, input.limit)
  }),

  usageStats: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const since30d = new Date(Date.now() - 30 * 86400_000)
    const since24h = new Date(Date.now() - 86400_000)
    const [d30, d24] = await Promise.all([
      countRequestsInRange(ctx.user._id, since30d),
      countRequestsInRange(ctx.user._id, since24h),
    ])
    return { last30d: d30, last24h: d24 }
  }),

  availableScopes: protectedProcedure.query(() => ["*", ...API_KEY_SCOPES]),
})
