import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, adminProcedure, loggedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { withMarketTransaction } from "@/features/marketplace/finance"
import { MarketplacePresentation, getMarketplacePresentation } from "@/features/marketplace/presentation"
import { MarketOperationAudit } from "@/features/marketplace/v4-models"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"

const inputSchema = z.object({
  officialTitle: z.string().trim().min(3).max(100),
  officialSubtitle: z.string().trim().min(5).max(240),
  shopsTitle: z.string().trim().min(3).max(100),
  shopsSubtitle: z.string().trim().min(5).max(240),
}).strict()

export const marketplacePresentationRouter = createTRPCRouter({
  public: loggedProcedure.query(async () => {
    await connectDB()
    return getMarketplacePresentation()
  }),
  adminGet: adminProcedure.query(async () => {
    await connectDB()
    return getMarketplacePresentation()
  }),
  save: adminProcedure.input(inputSchema).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.presentation.save", String(ctx.user._id)), "market presentation")
    await connectDB()
    return withMarketTransaction(async session => {
      const before = await MarketplacePresentation.findOne({ key: "global" }).lean().session(session)
      const result = await MarketplacePresentation.findOneAndUpdate({ key: "global" }, {
        $set: { ...input, updatedBy: ctx.user._id }, $setOnInsert: { key: "global" },
      }, { upsert: true, new: true, runValidators: true, session })
      if (!result) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Không thể lưu cấu hình hiển thị." })
      await MarketOperationAudit.create([{
        actorId: ctx.user._id, entityType: "PRESENTATION", entityId: result._id,
        action: "UPDATE_PUBLIC_PRESENTATION", before: before ? {
          officialTitle: before.officialTitle, officialSubtitle: before.officialSubtitle,
          shopsTitle: before.shopsTitle, shopsSubtitle: before.shopsSubtitle,
        } : null, after: input,
      }], { session })
      return { ok: true }
    })
  }),
})
