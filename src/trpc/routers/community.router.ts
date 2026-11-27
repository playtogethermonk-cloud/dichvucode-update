import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { createTRPCRouter, loggedProcedure, protectedProcedure, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { User } from "@/models/user.model"
import { MarketProduct, MarketOrder } from "@/features/marketplace/models"
import { createForUser } from "@/services/notification.service"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { ForumSettings, ForumCategory, ForumTopic, ForumPost, ForumReaction, ForumSubscription, ForumModerator, ForumReport, ForumAudit,
  ForumAttachment } from "@/features/community/models"
import { slugifyForum, forumText, forumTags } from "@/features/community/policy"
const id = z.string().regex(/^[0-9a-f]{24}$/i)
const slug = z.string().trim().min(1).max(180).regex(/^[a-z0-9-]+$/)
const title = z.string().trim().min(8).max(180)
const body = z.string().trim().min(20).max(15000)
const type = z.enum(["DISCUSSION", "QUESTION"])
const status = z.enum(["PUBLISHED", "PENDING", "HIDDEN", "REMOVED"])
const settingsInput = z.object({
  enabled: z.boolean(), postingEnabled: z.boolean(), approvalForNewUsers: z.boolean(),
  minimumAccountAgeHours: z.number().int().min(0).max(720), maxTopicsPerDay: z.number().int().min(1).max(50),
  maxRepliesPerDay: z.number().int().min(1).max(200), allowImages: z.boolean(), allowMarketplaceLinks: z.boolean()
}).strict()
const categoryInput = z.object({
  name: z.string().trim().min(2).max(90), description: z.string().trim().max(400),
  order: z.number().int().min(-100).max(1000), enabled: z.boolean(), writeAccess: z.enum(["MEMBER", "MODERATOR", "ADMIN"])
}).strict()
const topicInput = z.object({
  categoryId: id, title, body, tags: z.array(z.string().min(1).max(40)).max(5).default([]),
  type: type.default("DISCUSSION"), productId: id.optional(), attachmentIds: z.array(id).max(3).default([])
}).strict()
const pagination = z.object({ page: z.number().int().min(1).max(50000).default(1), limit: z.number().int().min(1).max(30).default(15) })
const defaults = {
  enabled: false, postingEnabled: false, approvalForNewUsers: true, minimumAccountAgeHours: 24, maxTopicsPerDay: 5,
  maxRepliesPerDay: 30, allowImages: false, allowMarketplaceLinks: true
}
async function settings() {
  const s = await ForumSettings.findOne({ key: "global" }).lean()
  return {
    ...defaults,
    ...(s ? {
      enabled: s.enabled, postingEnabled: s.postingEnabled, approvalForNewUsers: s.approvalForNewUsers,
      minimumAccountAgeHours: s.minimumAccountAgeHours, maxTopicsPerDay: s.maxTopicsPerDay, maxRepliesPerDay: s.maxRepliesPerDay,
      allowImages: s.allowImages, allowMarketplaceLinks: s.allowMarketplaceLinks
    } : {})
  }
}
function requireEnabled(config: typeof defaults) {
  if (!config.enabled)
    throw new TRPCError({ code: "FORBIDDEN", message: "Cộng đồng đang tạm tắt" })
}
async function requirePosting(userId: string, createdAt: Date, mode: "topic" | "reply") {
  const config = await settings()
  requireEnabled(config)
  if (!config.postingEnabled)
    throw new TRPCError({ code: "FORBIDDEN", message: "Diễn đàn tạm ngừng nhận bài mới" })
  const isNew = Date.now() - new Date(createdAt).getTime() < config.minimumAccountAgeHours * 3600000
  const today = new Date(Date.now() - 86400000)
  const count = mode === "topic" ? await ForumTopic.countDocuments({
    authorId: userId,
    createdAt: { $gte: today }
  }) : await ForumPost.countDocuments({ authorId: userId, createdAt: { $gte: today } })
  if (count >= (mode === "topic" ? config.maxTopicsPerDay : config.maxRepliesPerDay))
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Đã đạt giới hạn đăng trong 24 giờ" })
  return { config, isNew }
}
async function role(userId: string, admin = false) {
  if (admin)
    return { moderator: true, global: true, ids: [] as string[] }
  const r = await ForumModerator.findOne({ userId, active: true }).lean()
  return { moderator: !!r, global: !!r && (!r.categoryIds || r.categoryIds.length === 0), ids: (r?.categoryIds || []).map(String) }
}
function canModerate(r: Awaited<ReturnType<typeof role>>, categoryId: unknown) { return r.moderator && (r.global || r.ids.includes(String(categoryId))) }
async function authorMap(ids: string[]) {
  const unique = [...new Set(ids)].filter(x => Types.ObjectId.isValid(x))
  const users = await User.find({ _id: { $in: unique.map(x => new Types.ObjectId(x)) } }).select("_id username fullname avatar publicCoverUrl").lean()
  return new Map(users.map(u => [String(u._id),
  { username: u.username, name: u.fullname || u.username, avatar: u.avatar || null, cover: u.publicCoverUrl || null }]))
}
async function audit(actorId: string, action: string, targetType: string, targetId: unknown, note = "", before?: unknown,
  after?: unknown) { await ForumAudit.create({ actorId, action, targetType, targetId, note, before, after }) }
function asTopic(t: any, a: Map<string, any>) {
  return {
    id: String(t._id), slug: t.slug, title: t.title,
    categoryId: String(t.categoryId), authorId: String(t.authorId), author: a.get(String(t.authorId)) || null, type: t.type,
    status: t.status, pinned: t.pinned, locked: t.locked, tags: t.tags || [], replyCount: t.replyCount || 0, likeCount: t.likeCount || 0,
    viewCount: t.viewCount || 0, productId: t.productId ? String(t.productId) : null, storeId: t.storeId ? String(t.storeId) : null,
    acceptedPostId: t.acceptedPostId ? String(t.acceptedPostId) : null, createdAt: t.createdAt, lastActivityAt: t.lastActivityAt
  }
}
async function claimImages(ownerId: Types.ObjectId, ids: string[], targetId: Types.ObjectId, config: typeof defaults) {
  if (!ids.length)
    return [] as string[]
  if (!config.allowImages)
    throw new TRPCError({ code: "FORBIDDEN", message: "Chức năng ảnh diễn đàn đang tắt" })
  const unique = [...new Set(ids)]
  if (unique.length !== ids.length || ids.length > 3)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Không được trùng ảnh, tối đa 3 ảnh" })
  const records = await ForumAttachment.find({ _id: { $in: ids }, ownerId, status: "STAGED", createdAt: { $gte: new Date(Date.now() - 3600000) } }).lean()
  if (records.length !== ids.length)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Ảnh không hợp lệ, không thuộc bạn hoặc đã dùng" })
  const updated = await ForumAttachment.updateMany({ _id: { $in: ids }, ownerId, status: "STAGED" }, { $set: { status: "PUBLISHED", attachedTo: targetId } })
  if (updated.modifiedCount !== ids.length)
    throw new TRPCError({ code: "CONFLICT", message: "Ảnh đã thay đổi trạng thái" })
  return records.map(r => r.url)
}
async function notifyFollowers(topicId: Types.ObjectId, actorId: string, link: string, title: string) {
  // Explicit limit prevents unbounded synchronous fanout; large deployments should replace with durable queue.
  const rows = await ForumSubscription.find({ topicId, following: true, userId: { $ne: new Types.ObjectId(actorId) } }).select("userId").limit(100).lean()
  await Promise.all(rows.map(r => createForUser(r.userId, { source: "system", type: "community", title, link }).catch(() => { })))
}
/**
 * API đọc công khai: cấu hình, chuyên mục, chủ đề và kho kiến thức.
 * Không yêu cầu đăng nhập chỉ để xem nội dung PUBLISHED của cộng đồng.
 */
export const communityPublicRouter = createTRPCRouter({
  config: loggedProcedure.query(async () => {
    await connectDB()
    const s = await settings()
    return {
      enabled: s.enabled,
      postingEnabled: s.postingEnabled, allowImages: s.allowImages, allowMarketplaceLinks: s.allowMarketplaceLinks
    }
  }),
  categories: loggedProcedure.query(async () => {
    await connectDB()
    const s = await settings()
    if (!s.enabled)
      return []
    const docs = await ForumCategory.find({ enabled: true }).sort({ order: 1, name: 1 }).lean()
    return docs.map(d => ({ id: String(d._id), slug: d.slug, name: d.name, description: d.description, writeAccess: d.writeAccess }))
  }),
  list: loggedProcedure.input(pagination.extend({
    category: z.string().max(65).optional(),
    search: z.string().trim().max(100).default(""), type: z.enum(["ALL", "DISCUSSION", "QUESTION", "KNOWLEDGE",
      "UNANSWERED"]).default("ALL"), sort: z.enum(["LATEST", "POPULAR", "NEWEST"]).default("LATEST"), productId: id.optional(),
    storeId: id.optional()
  })).query(async ({ input }) => {
    await connectDB()
    requireEnabled(await settings())
    const q: Record<string, unknown> = { status: "PUBLISHED" }
    if (input.category) {
      const c = await ForumCategory.findOne({ slug: input.category, enabled: true }).select("_id").lean()
      if (!c)
        return { items: [], total: 0, page: input.page }
      q.categoryId = c._id
    }
    else
      q.categoryId = { $in: await ForumCategory.find({ enabled: true }).distinct("_id") }
    if (input.type === "UNANSWERED") {
      q.type = "QUESTION"
      q.acceptedPostId = { $exists: false }
    }
    else if (input.type !== "ALL")
      q.type = input.type
    if (input.productId)
      q.productId = new Types.ObjectId(input.productId)
    if (input.storeId)
      q.storeId = new Types.ObjectId(input.storeId)
    if (input.search)
      q.$text = { $search: input.search }
    const sortBy: Record<string, 1 | -1> = input.sort === "POPULAR" ? {
      likeCount: -1, replyCount: -1,
      createdAt: -1
    } : input.sort === "NEWEST" ? { createdAt: -1 } : { pinned: -1, lastActivityAt: -1 }
    const [rows, total] = await Promise.all([ForumTopic.find(q).sort(sortBy).skip((input.page - 1) * input.limit).limit(input.limit).lean(),
    ForumTopic.countDocuments(q)])
    const people = await authorMap(rows.map(r => String(r.authorId)))
    return { items: rows.map(r => asTopic(r, people)), total, page: input.page }
  }),
  topic: loggedProcedure.input(z.object({ slug })).query(async ({ input, ctx }) => {
    await connectDB()
    requireEnabled(await settings())
    const t = await ForumTopic.findOne({ slug: input.slug, status: "PUBLISHED" }).lean()
    if (!t)
      return null
    const category = await ForumCategory.findOne({ _id: t.categoryId, enabled: true }).select("name slug").lean()
    if (!category)
      return null
    const users = await authorMap([String(t.authorId)])
    // Increment is best-effort, never used as verified trust ranking or payment-related KPI.
    void ForumTopic.updateOne({ _id: t._id }, { $inc: { viewCount: 1 } }).catch(() => { })
    const follower = ctx.userId ? await ForumSubscription.findOne({ userId: ctx.userId, topicId: t._id }).lean() : null
    // A publicly visible purchase badge is opt-in and always verified server-side.
    let verifiedBuyer = false
    if (t.productId) {
      const author = await User.findById(t.authorId).select("communityPurchaseBadge").lean()
      if (author?.communityPurchaseBadge)
        verifiedBuyer = !!await MarketOrder.exists({ buyerId: t.authorId, productId: t.productId, status: "COMPLETED" })
    }
    const activeProduct = t.productId ? await MarketProduct.findOne({ _id: t.productId, status: "ACTIVE" }).select("slug").lean() : null
    return {
      ...asTopic(t, users), body: t.body, imageUrls: t.imageUrls || [], productSlug: activeProduct?.slug || null,
      canAccept: !!ctx.userId && String(ctx.userId) === String(t.authorId), revision: t.revision, category: {
        name: category.name,
        slug: category.slug
      }, following: !!follower?.following, saved: !!follower?.saved, verifiedBuyer
    }
  }),
  replies: loggedProcedure.input(pagination.extend({ topicSlug: slug })).query(async ({ input }) => {
    await connectDB()
    requireEnabled(await settings())
    const t = await ForumTopic.findOne({ slug: input.topicSlug, status: "PUBLISHED" }).select("_id categoryId").lean()
    if (!t || !await ForumCategory.exists({ _id: t.categoryId, enabled: true }))
      return { items: [], total: 0, page: input.page }
    const q = { topicId: t._id, status: "PUBLISHED" }
    const [rows, total] = await Promise.all([ForumPost.find(q).sort({ createdAt: 1 }).skip((input.page - 1) * input.limit).limit(input.limit).lean(),
    ForumPost.countDocuments(q)])
    const authors = await authorMap(rows.map(r => String(r.authorId)))
    return {
      items: rows.map(r => ({
        id: String(r._id), authorId: String(r.authorId), author: authors.get(String(r.authorId)) || null,
        body: r.body, imageUrls: r.imageUrls || [], likeCount: r.likeCount || 0, createdAt: r.createdAt, updatedAt: r.updatedAt
      })), total, page: input.page
    }
  }),
  knowledge: loggedProcedure.input(pagination).query(async ({ input }) => {
    await connectDB()
    requireEnabled(await settings())
    const q = {
      type: "KNOWLEDGE",
      status: "PUBLISHED", categoryId: { $in: await ForumCategory.find({ enabled: true }).distinct("_id") }
    }
    const [rows, total] = await Promise.all([ForumTopic.find(q).sort({ lastActivityAt: -1 }).skip((input.page - 1) * input.limit).limit(input.limit).lean(),
    ForumTopic.countDocuments(q)])
    const m = await authorMap(rows.map(r => String(r.authorId)))
    return { items: rows.map(t => asTopic(t, m)), total, page: input.page }
  }),
  profile: loggedProcedure.input(z.object({ username: z.string().min(2).max(60) })).query(async ({ input }) => {
    await connectDB()
    requireEnabled(await settings())
    const user = await User.findOne({
      username: input.username.toLowerCase(),
      banned: { $ne: 1 }
    }).select("_id username fullname avatar publicCoverUrl createdAt").lean()
    if (!user)
      return null
    const [topics, posts, accepted] = await Promise.all([ForumTopic.countDocuments({ authorId: user._id, status: "PUBLISHED" }),
    ForumPost.countDocuments({ authorId: user._id, status: "PUBLISHED" }),
    ForumTopic.countDocuments({ acceptedPostId: { $in: await ForumPost.find({ authorId: user._id, status: "PUBLISHED" }).distinct("_id") } })])
    return {
      username: user.username, name: user.fullname || user.username, avatar: user.avatar || null,
      cover: user.publicCoverUrl || null, joined: user.createdAt, topics, posts, accepted
    }
  }),
})
/**
 * API thành viên: đăng bài, trả lời, thích, lưu và theo dõi.
 * Luôn xác thực người dùng, giới hạn tốc độ và kiểm tra quyền từng thao tác.
 */
export const communityRouter = createTRPCRouter({
  myRole: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const r = await role(String(ctx.user._id), ctx.user.admin === 1)
    return {
      admin: ctx.user.admin === 1, moderator: r.moderator,
      communityPurchaseBadge: ctx.user.communityPurchaseBadge === true
    }
  }),
  setPurchaseBadge: protectedProcedure.input(z.object({ enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
    await connectDB()
    requireEnabled(await settings())
    await User.updateOne({ _id: ctx.user._id }, { $set: { communityPurchaseBadge: input.enabled } })
    return { ok: true }
  }),
  createTopic: protectedProcedure.input(topicInput).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("community.topic", String(ctx.user._id)), "đăng chủ đề")
    await connectDB()
    const uid = String(ctx.user._id), admin = ctx.user.admin === 1
    const { config, isNew } = await requirePosting(uid, ctx.user.createdAt, "topic")
    const c = await ForumCategory.findOne({ _id: input.categoryId, enabled: true }).lean()
    if (!c)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Chuyên mục không tồn tại" })
    const r = await role(uid, admin)
    if (c.writeAccess === "ADMIN" && !admin || c.writeAccess === "MODERATOR" && !r.moderator)
      throw new TRPCError({ code: "FORBIDDEN" })
    if (c.writeAccess === "MODERATOR" && !canModerate(r, c._id))
      throw new TRPCError({ code: "FORBIDDEN" })
    let product = null
    if (input.productId) {
      if (!config.allowMarketplaceLinks)
        throw new TRPCError({ code: "FORBIDDEN" })
      product = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE" }).select("_id storeId").lean()
      if (!product)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm không còn công khai" })
    }
    const oid = new Types.ObjectId()
    const isPending = !admin && !r.moderator && config.approvalForNewUsers && isNew
    const imageUrls = await claimImages(ctx.user._id, input.attachmentIds, oid, config)
    const doc = await ForumTopic.create({
      _id: oid, imageUrls, categoryId: c._id, authorId: ctx.user._id,
slug: `${slugifyForum(input.title) || "chu-de"}-${oid.toString().slice(-8)}`, title: forumText(input.title), body: forumText(input.body), type: input.type, tags: forumTags(input.tags), productId: product ? product._id : undefined, storeId: product ? product.storeId : undefined, status: isPending ? "PENDING" : "PUBLISHED", publishAt: isPending ? undefined : new Date(), lastActivityAt: new Date()
    })
    return { slug: doc.slug, status: doc.status }
  }),
  editTopic: protectedProcedure.input(z.object({ topicId: id, title, body, tags: z.array(z.string().max(40)).max(5) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("community.edit", String(ctx.user._id)), "sửa chủ đề")
    await connectDB()
    requireEnabled(await settings())
    const t = await ForumTopic.findById(input.topicId)
    if (!t)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (String(t.authorId) !== String(ctx.user._id) && ctx.user.admin !== 1)
      throw new TRPCError({ code: "FORBIDDEN" })
    if (t.locked && ctx.user.admin !== 1)
      throw new TRPCError({ code: "FORBIDDEN" })
    const previous = { title: t.title, body: t.body }
    t.revisions = [...(t.revisions || []).slice(-9), { editedAt: new Date(), editorId: ctx.user._id, title: t.title, body: t.body }]
    t.title = forumText(input.title)
    t.body = forumText(input.body)
    t.tags = forumTags(input.tags)
    t.revision++
    if (t.status === "PUBLISHED" && ctx.user.admin !== 1) {
      t.status = "PENDING"
    } // Moderators review substantially edited public content.
    await t.save()
    await audit(String(ctx.user._id), "EDIT", "TOPIC", t._id, "", previous, { title: t.title, body: t.body })
    return { ok: true, status: t.status }
  }),
reply: protectedProcedure.input(z.object({ topicId: id, body: z.string().trim().min(3).max(7000), attachmentIds: z.array(id).max(3).default([]) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("community.reply", String(ctx.user._id)), "trả lời")
    await connectDB()
    const { config, isNew } = await requirePosting(String(ctx.user._id), ctx.user.createdAt, "reply")
    const t = await ForumTopic.findOne({ _id: input.topicId, status: "PUBLISHED", locked: false }).lean()
    if (!t)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Chủ đề không cho trả lời" })
    const r = await role(String(ctx.user._id), ctx.user.admin === 1)
    const pending = ctx.user.admin !== 1 && !r.moderator && config.approvalForNewUsers && isNew
    const postId = new Types.ObjectId()
    const imageUrls = await claimImages(ctx.user._id, input.attachmentIds, postId, config)
const p = await ForumPost.create({ _id: postId, topicId: t._id, authorId: ctx.user._id, imageUrls, body: forumText(input.body), status: pending ? "PENDING" : "PUBLISHED" })
    if (!pending) {
      await ForumTopic.updateOne({ _id: t._id }, { $inc: { replyCount: 1 }, $set: { lastActivityAt: new Date() } })
      void notifyFollowers(t._id, String(ctx.user._id), `/community/topic/${t.slug}`, "Có phản hồi mới trong chủ đề đang theo dõi").catch(() => { })
      if (String(t.authorId) !== String(ctx.user._id))
        void createForUser(t.authorId, { type: "community", title: "Chủ đề của bạn có trả lời mới", link: `/community/topic/${t.slug}` }).catch(() => { })
    }
    return { id: String(p._id), status: p.status }
  }),
  editReply: protectedProcedure.input(z.object({ postId: id, body: z.string().trim().min(3).max(7000) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("community.edit.reply", String(ctx.user._id)), "sửa câu trả lời")
    await connectDB()
    requireEnabled(await settings())
    const p = await ForumPost.findById(input.postId)
    if (!p)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (String(p.authorId) !== String(ctx.user._id) && ctx.user.admin !== 1)
      throw new TRPCError({ code: "FORBIDDEN" })
    const old = p.body
    p.revisions = [...(p.revisions || []).slice(-9), { editedAt: new Date(), editorId: ctx.user._id, body: old }]
    p.body = forumText(input.body)
    p.revision++
    if (ctx.user.admin !== 1)
      p.status = "PENDING"
    await p.save()
    await audit(String(ctx.user._id), "EDIT", "POST", p._id, "", { body: old }, { body: p.body })
    return { ok: true, status: p.status }
  }),
  acceptAnswer: protectedProcedure.input(z.object({ topicId: id, postId: id })).mutation(async ({ ctx, input }) => {
    await connectDB()
    requireEnabled(await settings())
    const t = await ForumTopic.findOne({ _id: input.topicId, authorId: ctx.user._id, status: "PUBLISHED", type: "QUESTION" })
    if (!t && ctx.user.admin !== 1)
      throw new TRPCError({ code: "FORBIDDEN" })
    const topic = t || await ForumTopic.findById(input.topicId)
    if (!topic || topic.type !== "QUESTION")
      throw new TRPCError({ code: "BAD_REQUEST" })
    const p = await ForumPost.findOne({ _id: input.postId, topicId: topic._id, status: "PUBLISHED" })
    if (!p)
      throw new TRPCError({ code: "BAD_REQUEST" })
    topic.acceptedPostId = p._id
    await topic.save()
    await audit(String(ctx.user._id), "ACCEPT_ANSWER", "TOPIC", topic._id, "", null, { postId: input.postId })
    return { ok: true }
  }),
toggleReaction: protectedProcedure.input(z.object({ targetType: z.enum(["TOPIC", "POST"]), targetId: id, enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("community.react", String(ctx.user._id)), "reaction")
    await connectDB()
    requireEnabled(await settings())
    const filter = { _id: input.targetId, status: "PUBLISHED" }
    const target = input.targetType === "TOPIC"
      ? await ForumTopic.findOne(filter).select("_id").lean()
      : await ForumPost.findOne(filter).select("_id").lean()
    if (!target)
      throw new TRPCError({ code: "NOT_FOUND" })
    const key = { userId: ctx.user._id, targetType: input.targetType, targetId: new Types.ObjectId(input.targetId) }
    if (input.enabled) {
      try {
        await ForumReaction.create(key)
        if (input.targetType === "TOPIC") await ForumTopic.updateOne({ _id: target._id }, { $inc: { likeCount: 1 } })
        else await ForumPost.updateOne({ _id: target._id }, { $inc: { likeCount: 1 } })
      }
      catch (e) {
        if ((e as {
          code?: number
        }).code !== 11000)
          throw e
      }
    }
    else {
      const removed = await ForumReaction.findOneAndDelete(key)
      if (removed)
        if (input.targetType === "TOPIC") await ForumTopic.updateOne({ _id: target._id, likeCount: { $gt: 0 } }, { $inc: { likeCount: -1 } })
        else await ForumPost.updateOne({ _id: target._id, likeCount: { $gt: 0 } }, { $inc: { likeCount: -1 } })
    }
    return { ok: true }
  }),
subscription: protectedProcedure.input(z.object({ topicId: id, following: z.boolean().optional(), saved: z.boolean().optional() })).mutation(async ({ ctx, input }) => {
    await connectDB()
    requireEnabled(await settings())
    const t = await ForumTopic.exists({ _id: input.topicId, status: "PUBLISHED" })
    if (!t)
      throw new TRPCError({ code: "NOT_FOUND" })
    const set: Record<string, boolean> = {}
    if (input.following !== undefined)
      set.following = input.following
    if (input.saved !== undefined)
      set.saved = input.saved
    if (!Object.keys(set).length)
      throw new TRPCError({ code: "BAD_REQUEST" })
    await ForumSubscription.updateOne({ userId: ctx.user._id, topicId: input.topicId }, { $set: set }, { upsert: true })
    return { ok: true }
  }),
  myFeed: protectedProcedure.input(pagination.extend({ kind: z.enum(["SAVED", "FOLLOWING", "MY_TOPICS"]).default("SAVED") })).query(async ({ ctx, input }) => {
    await connectDB()
    requireEnabled(await settings())
    let ids: Types.ObjectId[] | undefined
    if (input.kind !== "MY_TOPICS")
ids = (await ForumSubscription.find({ userId: ctx.user._id, [input.kind === "SAVED" ? "saved" : "following"]: true }).select("topicId").limit(1000).lean()).map(r => r.topicId)
    const q: Record<string, unknown> = { status: "PUBLISHED" }
    if (ids)
      q._id = { $in: ids }
    else
      q.authorId = ctx.user._id
const [rows, total] = await Promise.all([ForumTopic.find(q).sort({ lastActivityAt: -1 }).skip((input.page - 1) * input.limit).limit(input.limit).lean(), ForumTopic.countDocuments(q)])
    const m = await authorMap(rows.map(t => String(t.authorId)))
    return { items: rows.map(t => asTopic(t, m)), total, page: input.page }
  }),
report: protectedProcedure.input(z.object({ targetType: z.enum(["TOPIC", "POST"]), targetId: id, reason: z.string().trim().min(12).max(1000) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("community.report", String(ctx.user._id)), "báo cáo")
    await connectDB()
    requireEnabled(await settings())
    const target = await (input.targetType === "TOPIC" ? ForumTopic : ForumPost).exists({ _id: input.targetId, status: "PUBLISHED" })
    if (!target)
      throw new TRPCError({ code: "NOT_FOUND" })
    try {
      await ForumReport.create({ reporterId: ctx.user._id, ...input, reason: forumText(input.reason) })
    }
    catch (e) {
      if ((e as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Bạn đã gửi báo cáo chưa được xử lý" })
      throw e
    }
    ;
    return { ok: true }
  }),
})
/**
 * API Moderator: xử lý báo cáo, ghim/khóa/ẩn bài.
 * Kiểm tra quyền theo chuyên mục trước khi can thiệp nội dung.
 */
export const communityModerationRouter = createTRPCRouter({
list: protectedProcedure.input(pagination.extend({ kind: z.enum(["REPORTS", "PENDING_TOPICS", "PENDING_REPLIES", "PUBLISHED_TOPICS"]).default("REPORTS") })).query(async ({ ctx, input }) => {
    await connectDB()
    const r = await role(String(ctx.user._id), ctx.user.admin === 1)
    if (!r.moderator)
      throw new TRPCError({ code: "FORBIDDEN" })
    const skip = (input.page - 1) * input.limit
    if (input.kind === "REPORTS") {
      // Scoped moderators may only see reports in categories they were granted.
      const q = { status: "OPEN" }
      const source = await ForumReport.find(q).sort({ createdAt: 1 }).limit(r.global ? input.limit + skip : 500).lean()
      let rows = source
      if (!r.global) {
        const topicIds = source.filter(x => x.targetType === "TOPIC").map(x => x.targetId)
        const posts = await ForumPost.find({ _id: { $in: source.filter(x => x.targetType === "POST").map(x => x.targetId) } }).select("_id topicId").lean()
const topics = await ForumTopic.find({ _id: { $in: [...topicIds, ...posts.map(x => x.topicId)] }, categoryId: { $in: r.ids.map(x => new Types.ObjectId(x)) } }).select("_id").lean()
        const allowed = new Set(topics.map(x => String(x._id)))
        const postAllowed = new Set(posts.filter(x => allowed.has(String(x.topicId))).map(x => String(x._id)))
        rows = source.filter(x => x.targetType === "TOPIC" ? allowed.has(String(x.targetId)) : postAllowed.has(String(x.targetId)))
      }
return { items: rows.slice(skip, skip + input.limit).map(x => ({ id: String(x._id), type: x.targetType, targetId: String(x.targetId), reason: x.reason, createdAt: x.createdAt })), kind: input.kind }
    }
    if (input.kind === "PENDING_TOPICS") {
      const rows = await ForumTopic.find({ status: "PENDING" }).sort({ createdAt: 1 }).skip(skip).limit(input.limit).lean()
return { items: rows.map(x => ({ id: String(x._id), slug: x.slug, title: x.title, body: x.body, categoryId: String(x.categoryId), createdAt: x.createdAt })), kind: input.kind }
    }
    if (input.kind === "PUBLISHED_TOPICS") {
      const filter = r.global ? { status: "PUBLISHED" } : { status: "PUBLISHED", categoryId: { $in: r.ids.map(x => new Types.ObjectId(x)) } }
      const rows = await ForumTopic.find(filter).sort({ lastActivityAt: -1 }).skip(skip).limit(input.limit).lean()
return { items: rows.map(x => ({ id: String(x._id), slug: x.slug, title: x.title, body: x.body, categoryId: String(x.categoryId), pinned: x.pinned, locked: x.locked, type: x.type, createdAt: x.createdAt })), kind: input.kind }
    }
    const rows = await ForumPost.find({ status: "PENDING" }).sort({ createdAt: 1 }).skip(skip).limit(input.limit).lean()
    return { items: rows.map(x => ({ id: String(x._id), topicId: String(x.topicId), body: x.body, createdAt: x.createdAt })), kind: input.kind }
  }),
moderate: protectedProcedure.input(z.object({ targetType: z.enum(["TOPIC", "POST"]), targetId: id, action: z.enum(["PUBLISH", "HIDE", "RESTORE", "REMOVE", "LOCK", "UNLOCK", "PIN", "UNPIN", "PROMOTE_KNOWLEDGE"]), note: z.string().max(1000).default("") })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("community.moderate", String(ctx.user._id)), "kiểm duyệt")
    await connectDB()
    const r = await role(String(ctx.user._id), ctx.user.admin === 1)
    if (!r.moderator)
      throw new TRPCError({ code: "FORBIDDEN" })
    const target = input.targetType === "TOPIC"
      ? await ForumTopic.findById(input.targetId)
      : await ForumPost.findById(input.targetId)
    if (!target)
      throw new TRPCError({ code: "NOT_FOUND" })
const categoryId = input.targetType === "TOPIC" ? (target as any).categoryId : (await ForumTopic.findById((target as any).topicId).select("categoryId").lean())?.categoryId
    if (!categoryId || !canModerate(r, categoryId))
      throw new TRPCError({ code: "FORBIDDEN" })
    if (["LOCK", "UNLOCK", "PIN", "UNPIN", "PROMOTE_KNOWLEDGE"].includes(input.action) && input.targetType !== "TOPIC")
      throw new TRPCError({ code: "BAD_REQUEST" })
    const old = { status: (target as any).status, type: (target as any).type, pinned: (target as any).pinned, locked: (target as any).locked }
    if (input.action === "PUBLISH" || input.action === "RESTORE")
      (target as any).status = "PUBLISHED"
    if (input.action === "HIDE")
      (target as any).status = "HIDDEN"
    if (input.action === "REMOVE")
      (target as any).status = "REMOVED"
    if (input.action === "LOCK")
      (target as any).locked = true
    if (input.action === "UNLOCK")
      (target as any).locked = false
    if (input.action === "PIN")
      (target as any).pinned = true
    if (input.action === "UNPIN")
      (target as any).pinned = false
    if (input.action === "PROMOTE_KNOWLEDGE")
      (target as any).type = "KNOWLEDGE"
    await target.save()
    if (input.targetType === "POST" && old.status !== "PUBLISHED" && (target as any).status === "PUBLISHED")
      await ForumTopic.updateOne({ _id: (target as any).topicId }, { $inc: { replyCount: 1 }, $set: { lastActivityAt: new Date() } })
    if (input.targetType === "POST" && old.status === "PUBLISHED" && (target as any).status !== "PUBLISHED")
      await ForumTopic.updateOne({ _id: (target as any).topicId, replyCount: { $gt: 0 } }, { $inc: { replyCount: -1 } })
    await audit(String(ctx.user._id), input.action, input.targetType, target._id, input.note, old, { status: (target as any).status })
    return { ok: true }
  }),
resolveReport: protectedProcedure.input(z.object({ reportId: id, action: z.enum(["RESOLVED", "DISMISSED"]), note: z.string().trim().min(5).max(1000) })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const r = await role(String(ctx.user._id), ctx.user.admin === 1)
    if (!r.moderator)
      throw new TRPCError({ code: "FORBIDDEN" })
    const existing = await ForumReport.findOne({ _id: input.reportId, status: "OPEN" }).lean()
    if (!existing)
      throw new TRPCError({ code: "NOT_FOUND" })
    const parentId = existing.targetType === "TOPIC" ? existing.targetId : (await ForumPost.findById(existing.targetId).select("topicId").lean())?.topicId
    const categoryId = parentId ? (await ForumTopic.findById(parentId).select("categoryId").lean())?.categoryId : null
    if (!categoryId || !canModerate(r, categoryId))
      throw new TRPCError({ code: "FORBIDDEN" })
const doc = await ForumReport.findOneAndUpdate({ _id: existing._id, status: "OPEN" }, { $set: { status: input.action, moderatorNote: input.note, resolvedBy: ctx.user._id } }, { new: true })
    if (!doc)
      throw new TRPCError({ code: "NOT_FOUND" })
    await audit(String(ctx.user._id), "REPORT_" + input.action, "REPORT", doc._id, input.note)
    return { ok: true }
  }),
})
/**
 * API quản trị VNHost Community: công tắc, chuyên mục và phân quyền.
 * Không cấp quyền tài chính/VNHost Supplier API cho Moderator.
 */
export const adminCommunityRouter = createTRPCRouter({
  settings: adminProcedure.query(async () => { await connectDB(); return settings() }),
saveSettings: adminProcedure.input(settingsInput).mutation(async ({ ctx, input }) => { await connectDB(); const previous = await settings(); await ForumSettings.updateOne({ key: "global" }, { $set: { ...input, updatedBy: ctx.user._id } }, { upsert: true }); await audit(String(ctx.user._id), "SETTINGS", "SETTINGS", undefined, "", previous, input); return { ok: true } }),
categories: adminProcedure.query(async () => { await connectDB(); const rows = await ForumCategory.find().sort({ order: 1 }).lean(); return rows.map(x => ({ id: String(x._id), slug: x.slug, name: x.name, description: x.description, order: x.order, enabled: x.enabled, writeAccess: x.writeAccess })) }),
  saveCategory: adminProcedure.input(categoryInput.extend({ categoryId: id.optional() })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const { categoryId, ...data } = input
    if (categoryId) {
      const old = await ForumCategory.findById(categoryId)
      if (!old)
        throw new TRPCError({ code: "NOT_FOUND" })
      await ForumCategory.updateOne({ _id: categoryId }, { $set: data })
      await audit(String(ctx.user._id), "CATEGORY_EDIT", "CATEGORY", old._id, "", { name: old.name }, data)
      return { id: categoryId }
    }
    const base = slugifyForum(data.name)
    if (!base)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Tên chuyên mục không hợp lệ" })
    const cat = await ForumCategory.create({ ...data, slug: base })
    await audit(String(ctx.user._id), "CATEGORY_CREATE", "CATEGORY", cat._id)
    return { id: String(cat._id) }
  }),
moderators: adminProcedure.query(async () => { await connectDB(); const rows = await ForumModerator.find().limit(200).lean(); const users = await authorMap(rows.map(r => String(r.userId))); return rows.map(r => ({ userId: String(r.userId), user: users.get(String(r.userId)) || null, categoryIds: (r.categoryIds || []).map(String), active: r.active })) }),
grantModerator: adminProcedure.input(z.object({ username: z.string().min(2).max(60), active: z.boolean(), categoryIds: z.array(id).max(30) })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const user = await User.findOne({ username: input.username.toLowerCase(), banned: { $ne: 1 } }).select("_id").lean()
    if (!user)
      throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy tài khoản" })
    if (String(user._id) === String(ctx.user._id))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Admin đã có quyền quản trị" })
await ForumModerator.updateOne({ userId: user._id }, { $set: { active: input.active, categoryIds: input.categoryIds.map(x => new Types.ObjectId(x)), grantedBy: ctx.user._id } }, { upsert: true })
    await audit(String(ctx.user._id), "MODERATOR_ROLE", "USER", user._id, "", null, { active: input.active, categoryIds: input.categoryIds })
    return { ok: true }
  }),
audit: adminProcedure.input(pagination).query(async ({ input }) => { await connectDB(); const rows = await ForumAudit.find().sort({ createdAt: -1 }).skip((input.page - 1) * input.limit).limit(input.limit).lean(); return rows.map(r => ({ id: String(r._id), actorId: String(r.actorId), action: r.action, targetType: r.targetType, targetId: r.targetId ? String(r.targetId) : "", note: r.note, createdAt: r.createdAt })) }),
})
