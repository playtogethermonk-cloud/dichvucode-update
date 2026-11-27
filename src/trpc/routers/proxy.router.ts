import { z } from "zod"
import { createTRPCRouter, protectedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { readLimiter, strictLimiter, consumeRateLimit, composeKey } from "@/lib/rate-limit"
import {
  buyProxyForUser,
  listMyProxyInstances,
  listMyProxyOrders,
  listSellableProxyProducts,
  quoteProxyPurchase,
} from "@/services/proxy-commerce.service"
import {
  changeProxyCredentialsForUser,
  changeProxyTypeForUser,
  checkProxyForUser,
  exportMyActiveProxies,
  listMyUnresolvedProxyOperations,
  quoteProxyRenewal,
  quoteProxyTypeChange,
  refreshProxyInstanceForUser,
  renewProxyForUser,
} from "@/services/proxy-lifecycle.service"

const proxyType = z.enum(["http", "socks5"])

export const proxyRouter = createTRPCRouter({
  products: protectedProcedure.query(async ({ ctx }) => {
    await consumeRateLimit(readLimiter, composeKey("proxy.products", String(ctx.user._id)), "proxy.products")
    await connectDB()
    return listSellableProxyProducts()
  }),
  quote: protectedProcedure
    .input(z.object({
      product: z.string().trim().min(1).max(100),
      days: z.number().int().min(1).max(365),
      quantity: z.number().int().min(1).max(500),
      type: proxyType,
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.quote", String(ctx.user._id)), "proxy.quote")
      await connectDB()
      return quoteProxyPurchase(input)
    }),
  purchase: protectedProcedure
    .input(z.object({
      product: z.string().trim().min(1).max(100),
      days: z.number().int().min(1).max(365),
      quantity: z.number().int().min(1).max(500),
      type: proxyType,
      username: z.string().trim().max(32).optional(),
      password: z.string().trim().max(64).optional(),
      idempotencyKey: z.string().trim().min(12).max(100),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.purchase", String(ctx.user._id)), "proxy.purchase")
      await connectDB()
      return buyProxyForUser(ctx.user._id, input)
    }),
  myInstances: protectedProcedure
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(20),
      status: z.enum(["active", "expired", "deleted"]).optional(),
      type: proxyType.optional(),
      search: z.string().trim().max(100).optional(),
    }).strict())
    .query(async ({ ctx, input }) => {
      await consumeRateLimit(readLimiter, composeKey("proxy.instances", String(ctx.user._id)), "proxy.instances")
      await connectDB()
      return listMyProxyInstances(ctx.user._id, input)
    }),
  quoteRenewal: protectedProcedure
    .input(z.object({ proxyId: z.string().min(1), days: z.number().int().min(1).max(365) }).strict())
    .query(async ({ ctx, input }) => {
      await consumeRateLimit(readLimiter, composeKey("proxy.quote-renewal", String(ctx.user._id)), "proxy.quote-renewal")
      await connectDB()
      return quoteProxyRenewal(ctx.user._id, input)
    }),
  quoteTypeChange: protectedProcedure
    .input(z.object({ proxyId: z.string().min(1), type: proxyType }).strict())
    .query(async ({ ctx, input }) => {
      await consumeRateLimit(readLimiter, composeKey("proxy.quote-type-change", String(ctx.user._id)), "proxy.quote-type-change")
      await connectDB()
      return quoteProxyTypeChange(ctx.user._id, input)
    }),
  renew: protectedProcedure
    .input(z.object({ proxyId: z.string().min(1), days: z.number().int().min(1).max(365), idempotencyKey: z.string().trim().min(12).max(100) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.renew", String(ctx.user._id)), "proxy.renew")
      await connectDB()
      return renewProxyForUser(ctx.user._id, input)
    }),
  changeType: protectedProcedure
    .input(z.object({ proxyId: z.string().min(1), type: proxyType, quotedTotalVnd: z.number().int().min(0).max(100_000_000), idempotencyKey: z.string().trim().min(12).max(100) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.change-type", String(ctx.user._id)), "proxy.change-type")
      await connectDB()
      return changeProxyTypeForUser(ctx.user._id, input)
    }),
  changeCredentials: protectedProcedure
    .input(z.object({
      proxyId: z.string().min(1),
      username: z.string().trim().min(4).max(32).optional(),
      password: z.string().trim().min(6).max(64).optional(),
      idempotencyKey: z.string().trim().min(12).max(100),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.change-credentials", String(ctx.user._id)), "proxy.change-credentials")
      await connectDB()
      return changeProxyCredentialsForUser(ctx.user._id, input)
    }),
  check: protectedProcedure
    .input(z.object({ proxyId: z.string().min(1) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.check", String(ctx.user._id)), "proxy.check")
      await connectDB()
      return checkProxyForUser(ctx.user._id, input.proxyId)
    }),
  refresh: protectedProcedure
    .input(z.object({ proxyId: z.string().min(1) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.refresh", String(ctx.user._id)), "proxy.refresh")
      await connectDB()
      return refreshProxyInstanceForUser(ctx.user._id, input.proxyId)
    }),
  export: protectedProcedure
    .mutation(async ({ ctx }) => {
      await consumeRateLimit(strictLimiter, composeKey("proxy.export", String(ctx.user._id)), "proxy.export")
      await connectDB()
      // Export only this customer’s records. CloudNest /export is account-wide and
      // must never be exposed to an individual VNHOST customer.
      return exportMyActiveProxies(ctx.user._id)
    }),
  unresolvedOperations: protectedProcedure
    .query(async ({ ctx }) => {
      await consumeRateLimit(readLimiter, composeKey("proxy.unresolved-operations", String(ctx.user._id)), "proxy.unresolved-operations")
      await connectDB()
      return listMyUnresolvedProxyOperations(ctx.user._id)
    }),
  myOrders: protectedProcedure
    .input(z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(100).default(20) }).strict())
    .query(async ({ ctx, input }) => {
      await consumeRateLimit(readLimiter, composeKey("proxy.orders", String(ctx.user._id)), "proxy.orders")
      await connectDB()
      return listMyProxyOrders(ctx.user._id, input.page, input.limit)
    }),
})
