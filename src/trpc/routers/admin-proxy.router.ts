import { z } from "zod"
import { createTRPCRouter, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { consumeRateLimit, mutationLimiter, readLimiter, composeKey } from "@/lib/rate-limit"
import { insertLog } from "@/services/log.service"
import {
  listAdminProxyOrders,
  listAdminProxyProducts,
  reconcileProxyOrderByAdmin,
  syncProxyCatalog,
  updateProxyProductPricing,
} from "@/services/proxy-commerce.service"
import {
  listAdminProxyOperations,
  reconcileProxyOperationFailedByAdmin,
  reconcileProxyOperationCompletedByAdmin,
  refreshProxyOperationAsAdmin,
} from "@/services/proxy-lifecycle.service"

export const adminProxyRouter = createTRPCRouter({
  products: adminProcedure.query(async ({ ctx }) => {
    await consumeRateLimit(readLimiter, composeKey("admin.proxy.products", String(ctx.user._id)), "admin.proxy.products")
    await connectDB()
    return listAdminProxyProducts()
  }),
  syncCatalog: adminProcedure.mutation(async ({ ctx }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.proxy.sync", String(ctx.user._id)), "admin.proxy.sync")
    await connectDB()
    const result = await syncProxyCatalog()
    insertLog({ userId: ctx.user._id, action: `Đồng bộ catalog CloudNest Proxy: ${result.synced} sản phẩm`, ip: ctx.ip }).catch(() => {})
    return result
  }),
  updateProduct: adminProcedure
    .input(z.object({
      id: z.string().min(1),
      markupPercent: z.number().min(0).max(500),
      markupFixedPerDayVnd: z.number().int().min(0).max(100_000_000),
      typeChangeSellFeeVnd: z.number().int().min(0).max(100_000_000),
      visible: z.boolean(),
    }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.proxy.update-product", String(ctx.user._id)), "admin.proxy.update-product")
      await connectDB()
      const result = await updateProxyProductPricing(input)
      insertLog({ userId: ctx.user._id, action: `Cập nhật giá bán Proxy ${result.code}`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  orders: adminProcedure
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(20),
      status: z.enum(["processing", "pending", "reconciliation_required", "delivered", "partial", "failed"]).optional(),
    }).strict())
    .query(async ({ ctx, input }) => {
      await consumeRateLimit(readLimiter, composeKey("admin.proxy.orders", String(ctx.user._id)), "admin.proxy.orders")
      await connectDB()
      return listAdminProxyOrders(input)
    }),
  operations: adminProcedure
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(30),
      status: z.enum(["processing", "pending", "reconciliation_required", "completed", "failed"]).optional(),
    }).strict())
    .query(async ({ ctx, input }) => {
      await consumeRateLimit(readLimiter, composeKey("admin.proxy.operations", String(ctx.user._id)), "admin.proxy.operations")
      await connectDB()
      return listAdminProxyOperations(input)
    }),
  refreshOperation: adminProcedure
    .input(z.object({ operationId: z.string().min(1) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.proxy.refresh-operation", String(ctx.user._id)), "admin.proxy.refresh-operation")
      await connectDB()
      const result = await refreshProxyOperationAsAdmin(input.operationId)
      insertLog({ userId: ctx.user._id, action: `Đồng bộ thao tác Proxy ${input.operationId} từ CloudNest`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  reconcileOperationFailed: adminProcedure
    .input(z.object({ operationId: z.string().min(1), evidence: z.string().trim().min(5).max(1000) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.proxy.reconcile-operation", String(ctx.user._id)), "admin.proxy.reconcile-operation")
      await connectDB()
      const result = await reconcileProxyOperationFailedByAdmin(input)
      insertLog({ userId: ctx.user._id, action: `Đối soát thao tác Proxy ${input.operationId}: xác nhận thất bại`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  reconcileOperationCompleted: adminProcedure
    .input(z.object({ operationId: z.string().min(1), evidence: z.string().trim().min(5).max(1000) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.proxy.reconcile-operation-completed", String(ctx.user._id)), "admin.proxy.reconcile-operation-completed")
      await connectDB()
      const result = await reconcileProxyOperationCompletedByAdmin(input)
      insertLog({ userId: ctx.user._id, action: `Đối soát thao tác Proxy ${input.operationId}: xác nhận đã thực hiện`, ip: ctx.ip }).catch(() => {})
      return result
    }),
  reconcileFailed: adminProcedure
    .input(z.object({ orderId: z.string().min(1), evidence: z.string().trim().min(5).max(1000) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("admin.proxy.reconcile", String(ctx.user._id)), "admin.proxy.reconcile")
      await connectDB()
      const result = await reconcileProxyOrderByAdmin({ ...input, outcome: "failed" })
      insertLog({ userId: ctx.user._id, action: `Đối soát đơn Proxy ${input.orderId}: xác nhận thất bại`, ip: ctx.ip }).catch(() => {})
      return result
    }),
})
