/** Bounded, resumable saved-search alerts for newly listed Marketplace products.
 * A durable cursor keeps progress after worker restarts. No sample data is emitted.
 */
import { Schema, Types, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { MarketProduct, MarketStore } from "@/features/marketplace/models"
import { MarketSavedSearch } from "@/features/marketplace/extension-models"
import { getExtraFlags } from "@/features/marketplace/extension-guards"
import { getMarketplaceFlags, canBuyFromStore } from "@/features/marketplace/visibility"
import { createForUser } from "@/services/notification.service"
import { searchMatchesProduct } from "@/features/marketplace/search-alert-policy.mjs"
interface IAlertCursor extends Document {
  key: string
  lastProductId?: Types.ObjectId
  lastSearchId?: Types.ObjectId
}
const cursorSchema = new Schema<IAlertCursor>({
  key: { type: String, required: true, unique: true }, lastProductId: Schema.Types.ObjectId,
  lastSearchId: Schema.Types.ObjectId,
}, { timestamps: true, versionKey: false })
export const MarketAlertCursor = registerModel<IAlertCursor>("MarketplaceAlertCursor", cursorSchema)
interface IAlertSent extends Document {
  searchId: Types.ObjectId
  productId: Types.ObjectId
  userId: Types.ObjectId
}
const sentSchema = new Schema<IAlertSent>({
  searchId: { type: Schema.Types.ObjectId, required: true }, productId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true, versionKey: false })
sentSchema.index({ searchId: 1, productId: 1 }, { unique: true })
export const MarketAlertSent = registerModel<IAlertSent>("MarketplaceAlertSent", sentSchema)
export async function processMarketSearchAlerts(): Promise<{
  scanned: number
  sent: number
  more: boolean
}> {
  const extra = await getExtraFlags()
  if (!extra.savedSearches)
    return { scanned: 0, sent: 0, more: false }
  const cursor = await MarketAlertCursor.findOne({ key: "products" })
  if (!cursor) {
    // Avoid spamming old users about the entire pre-existing catalog on first boot.
    const latest = await MarketProduct.findOne().sort({ _id: -1 }).select("_id").lean()
    await MarketAlertCursor.updateOne({ key: "products" }, { $setOnInsert: { key: "products", lastProductId: latest?._id } }, { upsert: true })
    return { scanned: 0, sent: 0, more: false }
  }
  let product
  if (cursor.lastSearchId && cursor.lastProductId) {
    product = await MarketProduct.findById(cursor.lastProductId).lean()
  }
  else {
    product = await MarketProduct.findOne({ _id: { $gt: cursor.lastProductId || new Types.ObjectId("000000000000000000000000") } }).sort({ _id: 1 }).lean()
  }
  if (!product)
    return { scanned: 0, sent: 0, more: false }
  const options = await getMarketplaceFlags()
  const shop = await MarketStore.findById(product.storeId).lean()
  if (!shop || shop.status !== "ACTIVE" || product.status !== "ACTIVE" ||
    !canBuyFromStore(options, shop.ownerType, product.deliveryMode) || shop.acceptingOrders === false) {
    await MarketAlertCursor.updateOne({ key: "products" }, { $set: { lastProductId: product._id }, $unset: { lastSearchId: 1 } })
    return { scanned: 1, sent: 0, more: true }
  }
  const filters: Record<string, unknown> = { createdAt: { $lte: product.createdAt } }
  if (cursor.lastSearchId)
    filters._id = { $gt: cursor.lastSearchId }
  const searches = await MarketSavedSearch.find(filters).sort({ _id: 1 }).limit(100).lean()
  let sent = 0
  for (const s of searches) {
if (!searchMatchesProduct(s, { name: product.name, description: product.description, category: product.category,
      scope: shop.ownerType === "SYSTEM" ? "OFFICIAL" : "SELLER" }))
      continue
    try {
      await MarketAlertSent.create({ searchId: s._id, productId: product._id, userId: s.userId })
    }
    catch (error) {
      if ((error as {
        code?: number
      }).code === 11000)
        continue
      throw error
    }
    try {
      await createForUser(s.userId, {
        type: "system", title: "Có sản phẩm phù hợp tìm kiếm đã lưu", content: product.name,
        link: `/marketplace/product/${product.slug}`
      })
      sent++
    }
    catch {
      // Alert record is retained; never duplicate-notify or block order processing.
    }
  }
  if (searches.length === 100)
    await MarketAlertCursor.updateOne({ key: "products" }, { $set: { lastProductId: product._id, lastSearchId: searches[searches.length - 1]._id } })
  else
    await MarketAlertCursor.updateOne({ key: "products" }, { $set: { lastProductId: product._id }, $unset: { lastSearchId: 1 } })
  return { scanned: 1, sent, more: true }
}
