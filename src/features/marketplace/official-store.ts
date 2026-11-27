import { TRPCError } from "@trpc/server"
import { MarketStore, MarketProduct } from "@/features/marketplace/models"
import { User } from "@/models/user.model"
/**
 * The official Marketplace store is owned by the platform, never a named Admin.
 * All Admin users with the Admin procedure permission may operate it.
 * This helper also upgrades the old Admin-owned vnhost-official store once.
 * Requires connectDB() at the call site.
 */
export async function ensureOfficialMarketStore() {
  const slug = "vnhost-official"
  const current = await MarketStore.findOne({ slug })
  if (current) {
    if (current.ownerType !== "SYSTEM") {
      // Do not take over an unrelated Seller who registered this slug.
      const originalAdmin = current.ownerId && await User.exists({ _id: current.ownerId, admin: 1 })
      const legacyApiStock = await MarketProduct.exists({ storeId: current._id, deliveryMode: "SUPPLIER_API" })
      if (!originalAdmin && !legacyApiStock) {
throw new TRPCError({ code: "CONFLICT",
          message: "Slug VNHost Official đã tồn tại nhưng không xác minh được nguồn gốc quản trị. Cần kiểm tra dữ liệu cũ." })
      }
      await MarketStore.updateOne({ _id: current._id }, { $set: { ownerType: "SYSTEM" }, $unset: { ownerId: "" } })
      return MarketStore.findById(current._id).then(store => {
        if (!store)
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" })
        return store
      })
    }
    return current
  }
  try {
    return await MarketStore.create({
      slug, ownerType: "SYSTEM", name: "VNHost Chính Thức",
      description: "Gian hàng chính thức của VNHost", category: "Tài nguyên MMO", status: "ACTIVE"
    })
  }
  catch (error) {
    if ((error as {
      code?: number
    }).code !== 11000)
      throw error
    const found = await MarketStore.findOne({ slug, ownerType: "SYSTEM" })
    if (!found)
      throw new TRPCError({ code: "CONFLICT", message: "Gian hàng hệ thống đang được khởi tạo" })
    return found
  }
}
