import { z } from "zod"
import { createTRPCRouter, adminProcedure, loggedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { MarketRankingConfig } from "@/features/marketplace/ranking-models"
import { rebuildMarketRankings } from "@/features/marketplace/ranking"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
export const adminMarketplaceRankingRouter = createTRPCRouter({
  settings: adminProcedure.query(async () => {
    await connectDB()
    const s = await MarketRankingConfig.findOne({ key: "global" }).lean()
    return {
      minimumOrderVnd: s?.minimumOrderVnd ?? 10000,
      minimumBuyerAgeDays: s?.minimumBuyerAgeDays ?? 7, lastBuiltAt: s?.lastBuiltAt || null
    }
  }),
  save: adminProcedure.input(z.object({
    minimumOrderVnd: z.number().int().min(1000).max(100000000),
    minimumBuyerAgeDays: z.number().int().min(0).max(90)
}).strict()).mutation(async ({ ctx, input }) => { await connectDB(); await MarketRankingConfig.updateOne({ key: "global" },
    { $set: input }, { upsert: true }); return { ok: true } }),
  rebuild: adminProcedure.mutation(async ({ ctx }) => {
    await consumeRateLimit(mutationLimiter, composeKey("admin.market.rank", String(ctx.user._id)), "rebuild rankings")
    await connectDB()
    return rebuildMarketRankings()
  }),
})
