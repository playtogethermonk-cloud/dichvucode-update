import { TRPCError } from "@trpc/server"
import { MarketRankingConfig, MarketProductRanking } from "@/features/marketplace/ranking-models"
import { MarketOrder, MarketProduct } from "@/features/marketplace/models"
import { User } from "@/models/user.model"
/** Only completed, non-self, above-minimum, sufficiently aged BUYERS count.
 * Aggregate is analytics only; never used to refund/charge or to ban accounts.
 * VND is the only currency presently supported by VNHost marketplace orders.
 */
/**
 * Tính lại thứ hạng sản phẩm từ đơn hoàn tất hợp lệ trong 90 ngày.
 * Ngưỡng giá trị đơn và tuổi Buyer được lấy từ cấu hình Admin.
 * Điểm xếp hạng chỉ dùng để hiển thị, không quyết định khóa tài khoản.
 */
export async function rebuildMarketRankings() {
  const now = new Date(), leaseUntil = new Date(Date.now() + 3 * 60000)
  await MarketRankingConfig.updateOne({ key: "global" }, { $setOnInsert: { minimumOrderVnd: 10000, minimumBuyerAgeDays: 7 } }, { upsert: true })
const config = await MarketRankingConfig.findOneAndUpdate({ key: "global", $or: [{ leaseUntil: { $exists: false } },
    { leaseUntil: { $lt: now } }] }, { $set: { leaseUntil } }, { new: true })
  if (!config)
    throw new TRPCError({ code: "CONFLICT", message: "Đang tính thứ hạng ở tiến trình khác" })
  try {
    const data = await MarketOrder.aggregate<{
      _id: unknown
      storeId: unknown
      uniqueBuyers: number
      completedOrders: number
      score: number
    }>([
{ $match: { status: "COMPLETED", paymentStatus: "CHARGED", total: { $gte: config.minimumOrderVnd },
        createdAt: { $gte: new Date(Date.now() - 90 * 86400000) } } },
      { $match: { $expr: { $ne: ["$buyerId", "$sellerId"] } } },
      { $lookup: { from: User.collection.name, localField: "buyerId", foreignField: "_id", as: "buyer" } },
      { $unwind: "$buyer" },
{ $match: { $expr: { $and: [{ $ne: ["$buyer.banned", 1] }, { $lte: ["$buyer.createdAt", { $subtract: ["$createdAt",
        config.minimumBuyerAgeDays * 86400000] }] }] } } },
      { $group: { _id: { productId: "$productId", buyerId: "$buyerId", storeId: "$storeId" }, count: { $sum: 1 } } },
      { $group: { _id: "$_id.productId", storeId: { $first: "$_id.storeId" }, uniqueBuyers: { $sum: 1 }, completedOrders: { $sum: { $min: ["$count", 5] } } } },
      { $addFields: { score: { $add: [{ $multiply: ["$uniqueBuyers", 100] }, { $multiply: ["$completedOrders", 5] }] } } },
    ]).option({ maxTimeMS: 45000 })
    await MarketProductRanking.updateMany({}, { $set: { score: 0, uniqueBuyers: 0, completedOrders: 0, computedAt: now } })
    for (let i = 0; i < data.length; i += 500) {
await MarketProductRanking.bulkWrite(data.slice(i, i + 500).map(row => ({ updateOne: { filter: { productId: row._id },
        update: { $set: { storeId: row.storeId, uniqueBuyers: row.uniqueBuyers, completedOrders: row.completedOrders, score: row.score,
        computedAt: now } }, upsert: true } })))
    }
    await MarketRankingConfig.updateOne({ _id: config._id }, { $set: { lastBuiltAt: new Date() } })
    return { products: data.length }
  }
  finally {
    await MarketRankingConfig.updateOne({ _id: config._id, leaseUntil }, { $unset: { leaseUntil: "" } })
  }
}
