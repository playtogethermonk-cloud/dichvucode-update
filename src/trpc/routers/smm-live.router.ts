/** Production-only SMM checkout; isolated from legacy read-only SMMv2/API QA routes. */
import { z } from "zod"
import { createTRPCRouter, protectedProcedure } from "../init"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { liveCheckoutConfigured } from "@/lib/smm/live-dispatch"
import { reserveLiveSmmBatch, listMyLiveSmmBatches, cancelUnsentLiveSmmBatch } from "@/services/smm/live-batch.service"
import { reserveLiveSmmOrder, listMyLiveSmmOrders } from "@/services/smm/live-checkout.service"

export const smmLiveRouter = createTRPCRouter({
  status: protectedProcedure.query(() => ({ checkoutEnabled: liveCheckoutConfigured() })),
  orders: protectedProcedure.query(({ ctx }) => listMyLiveSmmOrders(String(ctx.user._id))),
  batches: protectedProcedure.query(({ ctx }) => listMyLiveSmmBatches(String(ctx.user._id))),
  // Atomic A01 scheduled orders, A02 repeated runs and A03 multiple links.
  placeBatch: protectedProcedure.input(z.object({
    serviceId: z.string().regex(/^[a-f\d]{24}$/i),
    links: z.array(z.string().min(1).max(2048)).min(1).max(20),
    quantityPerLink: z.number().int().positive().max(1_000_000_000),
    runs: z.number().int().min(1).max(20),
    intervalMinutes: z.number().int().min(0).max(43200),
    startAt: z.string().datetime({ offset: false }),
    expectedTotalVnd: z.number().int().positive().max(1_000_000_000_000),
    clientBatchKey: z.string().regex(/^[A-Za-z0-9_-]{10,100}$/),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.live.batch", String(ctx.user._id)), "smm.live.batch")
    return reserveLiveSmmBatch({ ...input, userId: String(ctx.user._id) })
  }),
  cancelBatch: protectedProcedure.input(z.object({ batchId: z.string().regex(/^[a-f\d]{24}$/i) }).strict())
    .mutation(async ({ ctx, input }) => {
      await consumeRateLimit(mutationLimiter, composeKey("smm.live.batch.cancel", String(ctx.user._id)), "smm.live.batch.cancel")
      return cancelUnsentLiveSmmBatch(String(ctx.user._id), input.batchId)
    }),
  placeOrder: protectedProcedure.input(z.object({
    serviceId: z.string().regex(/^[a-f\d]{24}$/i),
    targetLink: z.string().trim().min(1).max(2048),
    quantity: z.number().int().positive().max(1_000_000_000),
    expectedTotalVnd: z.number().int().positive().max(1_000_000_000_000),
    clientIdempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{10,100}$/),
  }).strict()).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("smm.live.checkout", String(ctx.user._id)), "smm.live.checkout")
    return reserveLiveSmmOrder({ ...input, userId: String(ctx.user._id) })
  }),
})
