import type { MetadataRoute } from "next"
import { connectDB } from "@/lib/db"
import mongoose from "mongoose"
import { MarketProduct, MarketStore } from "@/features/marketplace/models"
import { getMarketplaceFlags } from "@/features/marketplace/visibility"
import { ForumSettings, ForumTopic, ForumCategory } from "@/features/community/models"
// Sitemap queries live MongoDB for public shops and published community posts.
// Compute at request time; never require DB credentials during GitHub build.
export const dynamic = "force-dynamic"
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connectDB()
  const flags = await getMarketplaceFlags()
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE_URL, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
    { url: `${BASE_URL}/source-code`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE_URL}/create-website`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE_URL}/create-logo`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE_URL}/domain`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE_URL}/blogs`, lastModified: new Date(), changeFrequency: "daily", priority: 0.8 },
  ]
  if (flags.marketplaceEnabled && flags.officialSalesEnabled)
    staticRoutes.push({ url: `${BASE_URL}/marketplace`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 })
  if (flags.marketplaceEnabled && flags.sellerDiscoveryEnabled)
    staticRoutes.push({ url: `${BASE_URL}/shops`, lastModified: new Date(), changeFrequency: "daily", priority: 0.8 })
  // Community routes must be public AND published; never include pending/private drafts.
  const community = await ForumSettings.findOne({ key: "global", enabled: true }).select("_id").lean()
  if (community) {
    staticRoutes.push({ url: `${BASE_URL}/community`, lastModified: new Date(), changeFrequency: "daily", priority: 0.7 })
    staticRoutes.push({ url: `${BASE_URL}/community/knowledge`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.7 })
    const categories = await ForumCategory.find({ enabled: true }).select("slug updatedAt").limit(100).lean()
    for (const category of categories)
      staticRoutes.push({ url: `${BASE_URL}/community/category/${category.slug}`, lastModified: category.updatedAt || new Date(), changeFrequency: "daily", priority: 0.6 })
    const topics = await ForumTopic.find({ status: "PUBLISHED", categoryId: { $in: await ForumCategory.distinct("_id", { enabled: true }) } }).select("slug updatedAt").sort({ lastActivityAt: -1 }).limit(500).lean()
    for (const topic of topics)
      staticRoutes.push({ url: `${BASE_URL}/community/topic/${topic.slug}`, lastModified: topic.updatedAt || new Date(), changeFrequency: "weekly", priority: 0.6 })
  }
  // Blog posts
  const Post = mongoose.models.Post
  const blogRoutes: MetadataRoute.Sitemap = []
  if (Post) {
    const posts = await Post.find({ status: 1 })
      .select("slug updatedAt")
      .lean()
      .limit(500)
    for (const post of posts) {
      blogRoutes.push({
        url: `${BASE_URL}/blogs/${(post as any).slug}`,
        lastModified: (post as any).updatedAt || new Date(),
        changeFrequency: "weekly",
        priority: 0.7,
      })
    }
  }
  // Source code products
  const Product = mongoose.models.Product
  const productRoutes: MetadataRoute.Sitemap = []
  if (Product) {
    const products = await Product.find({ status: 1 })
      .select("slug updatedAt")
      .lean()
      .limit(500)
    for (const product of products) {
      productRoutes.push({
        url: `${BASE_URL}/source-code/${(product as any).slug}`,
        lastModified: (product as any).updatedAt || new Date(),
        changeFrequency: "weekly",
        priority: 0.8,
      })
    }
  }
  // Logo catalog
  const Logo = mongoose.models.Logo
  const logoRoutes: MetadataRoute.Sitemap = []
  if (Logo) {
    const logos = await Logo.find({ status: 1 })
      .select("slug updatedAt")
      .lean()
      .limit(500)
    for (const logo of logos) {
      logoRoutes.push({
        url: `${BASE_URL}/create-logo/${(logo as any).slug}`,
        lastModified: (logo as any).updatedAt || new Date(),
        changeFrequency: "weekly",
        priority: 0.7,
      })
    }
  }
  // Chỉ index gian hàng đang hoạt động và sản phẩm công khai từ những gian hàng đó.
  const allowedTypes = flags.marketplaceEnabled ? [
    ...(flags.officialSalesEnabled ? ["SYSTEM"] : []),
    ...(flags.sellerDiscoveryEnabled ? ["SELLER"] : []),
  ] : []
  const activeStores = await MarketStore.find({
    status: "ACTIVE", $or: [
      ...(allowedTypes.includes("SYSTEM") ? [{ ownerType: "SYSTEM" }] : []),
      ...(allowedTypes.includes("SELLER") ? [{ ownerType: { $ne: "SYSTEM" } }] : []),
    ]
  })
    .select("_id slug updatedAt").limit(1000).lean()
  const marketStoreRoutes: MetadataRoute.Sitemap = activeStores.map(store => ({
    url: `${BASE_URL}/shop/${encodeURIComponent(store.slug)}`,
    lastModified: store.updatedAt || new Date(),
    changeFrequency: "weekly",
    priority: 0.7,
  }))
  const marketProducts = activeStores.length
    ? await MarketProduct.find({ status: "ACTIVE", storeId: { $in: activeStores.map(s => s._id) } })
      .select("slug updatedAt").limit(5000).lean()
    : []
  const marketProductRoutes: MetadataRoute.Sitemap = marketProducts.map(product => ({
    url: `${BASE_URL}/marketplace/product/${encodeURIComponent(product.slug)}`,
    lastModified: product.updatedAt || new Date(),
    changeFrequency: "weekly",
    priority: 0.8,
  }))
  return [...staticRoutes, ...blogRoutes, ...productRoutes, ...logoRoutes, ...marketStoreRoutes, ...marketProductRoutes]
}
