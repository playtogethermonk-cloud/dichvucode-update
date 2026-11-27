import { z } from "zod"
import { createTRPCRouter, adminProcedure, loggedProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { MarketSettings, MarketSettingsAudit } from "@/features/marketplace/finance-models"
import { MARKETPLACE_FLAGS_DEFAULT, getMarketplaceFlags } from "@/features/marketplace/visibility"
import { withMarketTransaction } from "@/features/marketplace/finance"

const flagSchema = z.object(Object.fromEntries(Object.keys(MARKETPLACE_FLAGS_DEFAULT).map(k => [k, z.boolean()])) as {
  [K in keyof typeof MARKETPLACE_FLAGS_DEFAULT]: z.ZodBoolean
}).strict()

export const marketplaceConfigRouter = createTRPCRouter({
  public: loggedProcedure.query(async () => {
    await connectDB()
    return getMarketplaceFlags()
  }),
})
export const adminMarketplaceConfigRouter = createTRPCRouter({
  get: adminProcedure.query(async () => {
    await connectDB()
    return getMarketplaceFlags()
  }),
  update: adminProcedure.input(flagSchema).mutation(async ({ ctx, input }) => {
    await connectDB()
    // Updating switches and recording the audit event are atomic.
    return withMarketTransaction(async session => {
      const previous = await getMarketplaceFlags(session)
      await MarketSettings.updateOne({ key: "global" }, { $set: input }, { upsert: true, runValidators: true, session })
      await MarketSettingsAudit.create([{ adminId: ctx.user._id, previous, next: input, changedAt: new Date() }], { session })
      return { ok: true }
    })
  }),
  audit: adminProcedure.query(async () => {
    await connectDB()
    const items = await MarketSettingsAudit.find().sort({ changedAt: -1 }).limit(30).lean()
    return items.map(item => ({
      id: String(item._id), adminId: String(item.adminId), previous: item.previous,
      next: item.next, changedAt: item.changedAt,
    }))
  }),
})
