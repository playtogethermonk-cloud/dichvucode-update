import { MarketSupplier, readShopclone7 } from "@/features/marketplace/supplier"
import { MarketSupplierMapping, parseRemoteProducts } from "@/features/marketplace/supplier-purchase"
import { MarketProduct } from "@/features/marketplace/models"

/** Shared manual / scheduled sync: never purchases goods, only reads prices/stock. */
export async function syncSupplierListings(supplierId: string) {
  const supplier = await MarketSupplier.findOne({ _id: supplierId, active: true }).select("+encryptedApiKey")
  if (!supplier) throw new Error("SUPPLIER_NOT_ACTIVE")
  const products = parseRemoteProducts(await readShopclone7(supplier, "products.php"))
  const sourceById = new Map(products.map(product => [product.id, product]))
  const mappings = await MarketSupplierMapping.find({ supplierId: supplier._id })
  let updated = 0, paused = 0
  for (const mapping of mappings) {
    const source = sourceById.get(mapping.remoteProductId)
    if (!source || source.price > mapping.maxSourcePrice || source.stock < 1) {
      mapping.remoteStock = source?.stock ?? 0
      mapping.active = false
      mapping.lastSyncedAt = new Date()
      await mapping.save()
      await MarketProduct.updateOne({ _id: mapping.productId }, { $set: { status: "PAUSED" } })
      paused++
      continue
    }
    const price = Math.max(1000, Math.ceil(source.price * (10000 + mapping.markupBps) / 10000))
    if (!Number.isSafeInteger(price)) continue
    mapping.sourcePrice = source.price
    mapping.remoteStock = source.stock
    mapping.lastSyncedAt = new Date()
    await mapping.save()
    // A paused product remains paused unless an Admin deliberately re-enables it.
    await MarketProduct.updateOne({ _id: mapping.productId }, { $set: { price } })
    updated++
  }
  await MarketSupplier.updateOne({ _id: supplier._id }, { $set: { lastSyncAttemptAt: new Date() } })
  return { updated, paused }
}

/** Rate-limited, DB-claimed periodic sync so multiple Node workers don't hammer the same API. */
export async function syncDueSuppliers(maxSuppliers = 3) {
  const since = new Date(Date.now() - 15 * 60_000)
  const ids = await MarketSupplierMapping.distinct("supplierId", {})
  let processed = 0, errors = 0
  for (const id of ids.slice(0, 500)) {
    if (processed >= maxSuppliers) break
    const supplier = await MarketSupplier.findOneAndUpdate({ _id: id, active: true,
      $or: [{ lastSyncAttemptAt: { $exists: false } }, { lastSyncAttemptAt: { $lt: since } }] },
      { $set: { lastSyncAttemptAt: new Date() } }, { new: true })
    if (!supplier) continue
    processed++
    try { await syncSupplierListings(String(id)) } catch { errors++ }
  }
  return { processed, errors }
}
