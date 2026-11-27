import { MarketOperationAudit } from "@/features/marketplace/v4-models"
import { validateMarketAttachment } from "@/features/marketplace/attachment-policy.mjs"
import { scanMarketOrderImage } from "@/features/marketplace/attachment-antivirus.mjs"
import { canOpenWarranty, validReplacement, effectiveMarketPrice } from "@/features/marketplace/extension-policies.mjs"
import { z } from "zod"
import { createHmac } from "node:crypto"
import { emitToUser } from "@/lib/realtime/emit"
import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, loggedProcedure, protectedProcedure, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { encryptValue, decryptValue } from "@/lib/encryption"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { createForUser } from "@/services/notification.service"
import { withMarketTransaction } from "@/features/marketplace/finance"
import { MarketProduct, MarketStore, MarketOrder, MarketStock } from "@/features/marketplace/models"
import { User } from "@/models/user.model"
import { MarketWarranty, MarketDeliveryRevision, MarketOrderMessage, MarketOrderAttachment, MarketFavorite, MarketFollow,
  MarketSavedSearch, MarketRestockWatch, MarketProductQuestion, MarketStaff, MarketBuyerRequest, MarketQuote, MarketFeatureSettings,
  MarketFeatureAudit, } from "@/features/marketplace/extension-models"
import { getExtraFlags, requireExtraEnabled, requireOrderParticipant, requireStoreRole, EXTRA_DEFAULTS } from "@/features/marketplace/extension-guards"
const id = z.string().regex(/^[0-9a-f]{24}$/i)
const text = (min: number, max: number) => z.string().trim().min(min).max(max)
const rate = (key: string, user: string) => consumeRateLimit(mutationLimiter, composeKey(key, user), "marketplace")
const oid = (id: unknown) => String(id)
const myId = (ctx: { userId?: string | null; user: Record<string, unknown> }) => {
  const userId = ctx.userId ?? ctx.user._id
  if (!userId) throw new TRPCError({ code: "UNAUTHORIZED" })
  return String(userId)
}
const summarizeWarranty = (w: any) => ({
  id: oid(w._id), orderId: oid(w.orderId), storeId: oid(w.storeId),
  reason: w.reason, sellerNote: w.sellerNote || "", status: w.status,
  createdAt: w.createdAt, updatedAt: w.updatedAt
})
export const marketplaceExtensionsRouter = createTRPCRouter({
  featureFlags: loggedProcedure.query(async () => { await connectDB(); return getExtraFlags() }),
  // Warranties never move money or replace the original delivery evidence. An
  // escalated warranty must be resolved by a separate audited Admin procedure.
  openWarranty: protectedProcedure.input(z.object({ orderId: id, reason: text(20, 2000) })).mutation(async ({ ctx, input }) => {
    await rate("market.warranty.create", myId(ctx))
    await connectDB()
    await requireExtraEnabled("warranty")
    const order = await MarketOrder.findOne({
      _id: input.orderId, buyerId: ctx.user._id, status: { $in: ["DELIVERED", "COMPLETED"] },
      paymentStatus: "CHARGED"
    }).lean()
    if (!order || !order.deliveredAt)
      throw new TRPCError({ code: "CONFLICT", message: "Đơn chưa giao hoặc không đủ điều kiện bảo hành" })
    const product = await MarketProduct.findById(order.productId).select("warrantyHours").lean()
    const allowedHours = order.warrantyHours ?? product?.warrantyHours ?? 48
    if (!canOpenWarranty({
      status: order.status, paymentStatus: order.paymentStatus, deliveredAt: order.deliveredAt,
      warrantyHours: allowedHours, now: Date.now()
    }))
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Đã hết thời hạn bảo hành của đơn" })
    try {
      const w = await MarketWarranty.create({
        orderId: order._id, buyerId: ctx.user._id, storeId: order.storeId,
        sellerId: order.sellerId, reason: input.reason, sellerNote: "", status: "OPEN"
      })
      if (String(order.sellerId) !== String(order.storeId))
        void createForUser(order.sellerId, {
          type: "order", title: "Có yêu cầu bảo hành mới", content: `Đơn ${String(order._id)}`, link: "/seller/warranty"
        })
      return { id: oid(w._id) }
    }
    catch (error) {
      if ((error as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Đơn này đã có phiếu bảo hành" })
      throw error
    }
  }),
  myWarranties: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const docs = await MarketWarranty.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(100).lean()
    return docs.map(summarizeWarranty)
  }),
  sellerWarranties: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await requireStoreRole(myId(ctx), "ORDERS")
    const docs = await MarketWarranty.find({ storeId: store._id }).sort({ createdAt: -1 }).limit(100).lean()
    return docs.map(summarizeWarranty)
  }),
  warrantyDetails: protectedProcedure.input(z.object({ warrantyId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    const w = await MarketWarranty.findById(input.warrantyId).lean()
    if (!w)
      throw new TRPCError({ code: "NOT_FOUND" })
    const order = await requireOrderParticipant(String(w.orderId), myId(ctx))
    const rev = await MarketDeliveryRevision.findOne({ warrantyId: w._id }).select("+encryptedContent").lean()
    // Only the Buyer can retrieve replacement secrets; Seller can view the evidence status.
    const replacement = rev && String(order.buyerId) === myId(ctx) ? decryptValue(rev.encryptedContent) : null
    return { ...summarizeWarranty(w), replacement, quantity: order.quantity, productName: order.productName }
  }),
replaceWarranty: protectedProcedure.input(z.object({ warrantyId: id, lines: z.array(text(1, 3000)).min(1).max(50), note: text(10, 2000) })).mutation(async ({ ctx, input }) => {
    await rate("market.warranty.replace", myId(ctx))
    await connectDB()
    await requireExtraEnabled("warranty")
    const { store } = await requireStoreRole(myId(ctx), "ORDERS")
    const w = await MarketWarranty.findOne({ _id: input.warrantyId, storeId: store._id, status: "OPEN" }).lean()
    if (!w)
      throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu không còn chờ xử lý" })
    const order = await MarketOrder.findOne({ _id: w.orderId, storeId: store._id, status: { $in: ["DELIVERED", "COMPLETED"] } }).lean()
    if (!order || order.deliveryMode === "SUPPLIER_API")
      throw new TRPCError({ code: "FORBIDDEN", message: "Yêu cầu này phải do Admin xử lý" })
    if (!validReplacement(order.quantity, input.lines))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Cần giao đủ số lượng, không trùng tài nguyên" })
    const secret = process.env.MARKETPLACE_STOCK_HASH_SECRET || process.env.ENCRYPTION_KEY
    if (!secret)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chưa cấu hình khóa bảo mật kho" })
    const encryptedContent = encryptValue(input.lines.map((s, i) => `${i + 1}. ${s}`).join("\n"))
    try {
      await withMarketTransaction(async (session) => {
const current = await MarketWarranty.findOneAndUpdate({ _id: w._id, status: "OPEN" }, { $set: { status: "REPLACED", sellerNote: input.note } }, { session, new: true })
        if (!current)
          throw new TRPCError({ code: "CONFLICT", message: "Bảo hành vừa được xử lý" })
        await MarketStock.insertMany(input.lines.map(line => ({
          productId: order.productId, storeId: store._id,
          contentHash: createHmac("sha256", secret).update(line).digest("hex"), encryptedContent: encryptValue(line),
          status: "DELIVERED", orderId: order._id, deliveredAt: new Date()
        })), { session })
        await MarketDeliveryRevision.create([{
          orderId: order._id, warrantyId: w._id,
          deliveredBy: ctx.user._id, encryptedContent
        }], { session })
      })
    }
    catch (error) {
      if ((error as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Tài nguyên thay thế đã được sử dụng trước đó" })
      throw error
    }
void createForUser(w.buyerId, { type: "order", title: "Seller đã giao tài nguyên bảo hành", content: "Xem lại phiếu bảo hành", link: "/customer/marketplace" })
    return { ok: true }
  }),
respondWarranty: protectedProcedure.input(z.object({ warrantyId: id, action: z.enum(["ACCEPT", "ESCALATE"]), note: text(0, 2000) })).mutation(async ({ ctx, input }) => {
    await rate("market.warranty.respond", myId(ctx))
    await connectDB()
    const next = input.action === "ACCEPT" ? "ACCEPTED" : "ESCALATED"
    const updated = await MarketWarranty.findOneAndUpdate({
      _id: input.warrantyId, buyerId: ctx.user._id,
      status: input.action === "ACCEPT" ? "REPLACED" : { $in: ["OPEN", "REPLACED", "REJECTED"] }
    }, { $set: { status: next } }, { new: true })
    if (!updated)
      throw new TRPCError({ code: "CONFLICT", message: "Phiếu bảo hành đã thay đổi" })
    return { ok: true }
  }),
  // Per-order support conversation: visible to Buyer, owning Seller, assigned staff and Admin.
  messages: protectedProcedure.input(z.object({ orderId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    await requireOrderParticipant(input.orderId, myId(ctx))
    const docs = await MarketOrderMessage.find({ orderId: input.orderId }).sort({ createdAt: -1 }).limit(100).lean()
    return docs.reverse().map(m => ({
      id: oid(m._id), senderId: oid(m.senderId), isMine: oid(m.senderId) === myId(ctx), body: m.body, createdAt: m.createdAt,
      attachmentId: m.attachmentId ? oid(m.attachmentId) : null, attachmentName: m.attachmentName || null, attachmentMime: m.attachmentMime || null
    }))
  }),
  attachment: protectedProcedure.input(z.object({ orderId: id, attachmentId: id }).strict()).query(async ({ ctx, input }) => {
    await connectDB()
    await requireOrderParticipant(input.orderId, myId(ctx))
    const file = await MarketOrderAttachment.findOne({ _id: input.attachmentId, orderId: input.orderId }).select("+encryptedBase64").lean()
    if (!file || !["image/png", "image/jpeg", "image/webp"].includes(file.mimeType))
      throw new TRPCError({ code: "NOT_FOUND", message: "Chat chỉ hỗ trợ xem ảnh; tệp video cũ không được phát tại đây" })
    return { mimeType: file.mimeType, fileName: file.fileName, base64: decryptValue(file.encryptedBase64), byteLength: file.byteLength }
  }),
  sendAttachment: protectedProcedure.input(z.object({
    orderId: id, fileName: text(1, 100),
    mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    base64: z.string().min(10).max(800000), caption: text(0, 500).default("")
  }).strict()).mutation(async ({ ctx, input }) => {
    await rate("market.order.attach", myId(ctx))
    await connectDB()
    await requireExtraEnabled("orderChat")
    await requireExtraEnabled("chatAttachments")
    const order = await requireOrderParticipant(input.orderId, myId(ctx))
    let file: ReturnType<typeof validateMarketAttachment>
    try {
      file = validateMarketAttachment(input.base64, input.mimeType)
    }
    catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Chỉ hỗ trợ ảnh PNG/JPEG/WebP tối đa 512KB; không nhận video" })
    }
    // Anti-malware scanner must be running before Admin enables image attachments.
    // Fail closed on scanner timeout/outage and never persist unscanned bytes.
    try {
      await scanMarketOrderImage(Buffer.from(input.base64, "base64"))
    }
    catch (error) {
      if ((error as Error).message === "IMAGE_MALWARE_DETECTED")
        throw new TRPCError({ code: "BAD_REQUEST", message: "Ảnh bị chặn do phát hiện nội dung có hại" })
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Máy chủ kiểm tra an toàn ảnh chưa sẵn sàng; vui lòng thử lại sau" })
    }
    const count = await MarketOrderAttachment.countDocuments({ orderId: order._id })
    if (count >= 20)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Đơn đã đạt giới hạn 20 tệp đính kèm" })
    const name = input.fileName.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 100)
    try {
      await withMarketTransaction(async (session) => {
        const [a] = await MarketOrderAttachment.create([{
          orderId: order._id, senderId: ctx.user._id,
          mimeType: file.mimeType, byteLength: file.bytes, contentHash: file.hash,
          fileName: name, encryptedBase64: encryptValue(input.base64)
        }], { session })
        await MarketOrderMessage.create([{
          orderId: order._id, senderId: ctx.user._id,
          body: input.caption || "Đã gửi tệp đính kèm", attachmentId: a._id, attachmentName: name,
          attachmentMime: file.mimeType
        }], { session })
      })
    }
    catch (error) {
      if ((error as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Tệp đã tồn tại trong đơn này" })
      throw error
    }
    const recipient = myId(ctx) === oid(order.buyerId) ? order.sellerId : order.buyerId
    emitToUser(order.buyerId, "market:order-message", { orderId: input.orderId })
    if (oid(recipient) !== oid(order.storeId))
      emitToUser(recipient, "market:order-message", { orderId: input.orderId })
    return { ok: true }
  }),
  sendMessage: protectedProcedure.input(z.object({ orderId: id, body: text(2, 1500) })).mutation(async ({ ctx, input }) => {
    await rate("market.order.message", myId(ctx))
    await connectDB()
    await requireExtraEnabled("orderChat")
    const order = await requireOrderParticipant(input.orderId, myId(ctx))
    const count = await MarketOrderMessage.countDocuments({ orderId: input.orderId })
    if (count >= 300)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Cuộc trao đổi đã đạt giới hạn" })
    const msg = await MarketOrderMessage.create({ orderId: order._id, senderId: ctx.user._id, body: input.body })
    const recipient = myId(ctx) === oid(order.buyerId) ? order.sellerId : order.buyerId
    if (oid(recipient) !== oid(order.storeId))
void createForUser(recipient, { type: "message", title: "Tin nhắn mới trong đơn MMO", content: "Có phản hồi mới trong đơn của bạn", link: `/customer/orders/${input.orderId}` })
    // Only send an order identifier, never message contents/credentials over the socket.
    // Socket.IO is best effort; persisted messages remain readable if disconnected.
    for (const member of new Set([oid(order.buyerId), oid(order.sellerId)])) {
      emitToUser(member, "market:order-message", { orderId: oid(order._id) })
    }
    return { id: oid(msg._id) }
  }),
  // Buyer watchlists and shop follows. No synthetic rating, inventory or popularity data.
  favorites: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const rows = await MarketFavorite.find({ userId: ctx.user._id }).sort({ createdAt: -1 }).limit(100).lean()
    const products = await MarketProduct.find({ _id: { $in: rows.map(x => x.productId) }, status: "ACTIVE" }).lean()
    return products.map(p => ({ id: oid(p._id), slug: p.slug, name: p.name, price: effectiveMarketPrice(p), deliveryMode: p.deliveryMode }))
  }),
  toggleFavorite: protectedProcedure.input(z.object({ productId: id, enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
    await rate("market.favorite", myId(ctx))
    await connectDB()
    await requireExtraEnabled("favorites")
    if (input.enabled) {
      if (!(await MarketProduct.exists({ _id: input.productId, status: "ACTIVE" })))
        throw new TRPCError({ code: "NOT_FOUND" })
await MarketFavorite.updateOne({ userId: ctx.user._id, productId: input.productId }, { $setOnInsert: { userId: ctx.user._id, productId: input.productId } }, { upsert: true })
    }
    else
      await MarketFavorite.deleteOne({ userId: ctx.user._id, productId: input.productId })
    return { ok: true }
  }),
  followedStores: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const rows = await MarketFollow.find({ userId: ctx.user._id }).sort({ createdAt: -1 }).limit(100).lean()
    const stores = await MarketStore.find({ _id: { $in: rows.map(x => x.storeId) }, status: "ACTIVE" }).lean()
    return stores.map(s => ({ id: oid(s._id), slug: s.slug, name: s.name, description: s.description }))
  }),
  toggleFollow: protectedProcedure.input(z.object({ storeId: id, enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
    await rate("market.follow", myId(ctx))
    await connectDB()
    await requireExtraEnabled("follows")
    const store = await MarketStore.findOne({ _id: input.storeId, status: "ACTIVE" }).lean()
    if (!store)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (oid(store.ownerId) === myId(ctx))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể theo dõi gian hàng của chính mình" })
    if (input.enabled)
await MarketFollow.updateOne({ userId: ctx.user._id, storeId: store._id }, { $setOnInsert: { userId: ctx.user._id, storeId: store._id } }, { upsert: true })
    else
      await MarketFollow.deleteOne({ userId: ctx.user._id, storeId: store._id })
    return { ok: true }
  }),
  savedSearches: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const docs = await MarketSavedSearch.find({ userId: ctx.user._id }).sort({ createdAt: -1 }).limit(30).lean()
    return docs.map(s => ({ id: oid(s._id), phrase: s.phrase, category: s.category, scope: s.scope }))
  }),
saveSearch: protectedProcedure.input(z.object({ phrase: text(2, 100), category: text(0, 80).default(""), scope: z.enum(["OFFICIAL", "SELLER"]).default("SELLER") })).mutation(async ({ ctx, input }) => {
    await rate("market.savedSearch", myId(ctx))
    await connectDB()
    await requireExtraEnabled("savedSearches")
    if (await MarketSavedSearch.countDocuments({ userId: ctx.user._id }) >= 30)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Đã đạt giới hạn 30 tìm kiếm" })
    await MarketSavedSearch.updateOne({ userId: ctx.user._id, ...input }, { $setOnInsert: { userId: ctx.user._id, ...input } }, { upsert: true })
    return { ok: true }
  }),
  removeSavedSearch: protectedProcedure.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    await connectDB()
    await MarketSavedSearch.deleteOne({ _id: input.id, userId: ctx.user._id })
    return { ok: true }
  }),
  watchRestock: protectedProcedure.input(z.object({ productId: id, enabled: z.boolean() })).mutation(async ({ ctx, input }) => {
    await rate("market.restock.watch", myId(ctx))
    await connectDB()
    if (input.enabled) {
      const product = await MarketProduct.findOne({ _id: input.productId, deliveryMode: "INSTANT_STOCK" }).lean()
      if (!product)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Chỉ áp dụng cho sản phẩm kho" })
await MarketRestockWatch.updateOne({ userId: ctx.user._id, productId: product._id }, { $set: { notifiedAt: null }, $setOnInsert: { userId: ctx.user._id, productId: product._id } }, { upsert: true })
    }
    else
      await MarketRestockWatch.deleteOne({ userId: ctx.user._id, productId: input.productId })
    return { ok: true }
  }),
  // Questions and answers are public, but only the actual shop owner can respond.
  questions: loggedProcedure.input(z.object({ productId: id })).query(async ({ input }) => {
    await connectDB()
    const docs = await MarketProductQuestion.find({ productId: input.productId, hidden: false }).sort({ createdAt: -1 }).limit(30).lean()
    return docs.map(q => ({ id: oid(q._id), question: q.question, answer: q.answer, createdAt: q.createdAt }))
  }),
  askQuestion: protectedProcedure.input(z.object({ productId: id, question: text(10, 800) })).mutation(async ({ ctx, input }) => {
    await rate("market.question", myId(ctx))
    await connectDB()
    await requireExtraEnabled("productQuestions")
    const p = await MarketProduct.findOne({ _id: input.productId, status: "ACTIVE" }).lean()
    if (!p)
      throw new TRPCError({ code: "NOT_FOUND" })
    if (oid(p.ownerId) === myId(ctx))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể hỏi sản phẩm của mình" })
    await MarketProductQuestion.create({
      productId: p._id, storeId: p.storeId, buyerId: ctx.user._id,
      question: input.question, answer: "", hidden: false
    })
    return { ok: true }
  }),
  sellerQuestions: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await requireStoreRole(myId(ctx), "SUPPORT")
    const rows = await MarketProductQuestion.find({ storeId: store._id, hidden: false }).sort({ createdAt: -1 }).limit(100).lean()
    return rows.map(q => ({ id: oid(q._id), question: q.question, answer: q.answer, productId: oid(q.productId) }))
  }),
  answerQuestion: protectedProcedure.input(z.object({ questionId: id, answer: text(5, 1200) })).mutation(async ({ ctx, input }) => {
    await rate("market.question.answer", myId(ctx))
    await connectDB()
    await requireExtraEnabled("productQuestions")
    const { store } = await requireStoreRole(myId(ctx), "SUPPORT")
const q = await MarketProductQuestion.findOneAndUpdate({ _id: input.questionId, storeId: store._id, hidden: false, answer: "" }, { $set: { answer: input.answer, answeredAt: new Date() } }, { new: true })
    if (!q)
      throw new TRPCError({ code: "CONFLICT", message: "Câu hỏi đã trả lời hoặc không thuộc gian hàng" })
    return { ok: true }
  }),
  // Quote discovery is non-financial. An accepted quote must still be listed as
  // a normal approved Seller product and checked out through the regular wallet.
  buyerRequests: loggedProcedure.query(async () => {
    await connectDB()
    if (!(await getExtraFlags()).buyerRequests)
      return []
    const rows = await MarketBuyerRequest.find({ status: "OPEN" }).sort({ createdAt: -1 }).limit(60).lean()
    return rows.map(r => ({ id: oid(r._id), title: r.title, category: r.category, description: r.description, budget: r.budget, createdAt: r.createdAt }))
  }),
postBuyerRequest: protectedProcedure.input(z.object({ title: text(5, 120), category: text(2, 80), description: text(30, 2000), budget: z.number().int().min(1000).max(100000000) })).mutation(async ({ ctx, input }) => {
    await rate("market.buyer.request", myId(ctx))
    await connectDB()
    await requireExtraEnabled("buyerRequests")
    if (await MarketBuyerRequest.countDocuments({ buyerId: ctx.user._id, status: "OPEN" }) >= 5)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tối đa 5 yêu cầu đang mở" })
    const row = await MarketBuyerRequest.create({ buyerId: ctx.user._id, ...input, status: "OPEN" })
    return { id: oid(row._id) }
  }),
  myBuyerRequests: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const rows = await MarketBuyerRequest.find({ buyerId: ctx.user._id }).sort({ createdAt: -1 }).limit(60).lean()
return rows.map(r => ({ id: oid(r._id), title: r.title, status: r.status, budget: r.budget, acceptedQuoteId: r.acceptedQuoteId ? oid(r.acceptedQuoteId) : null }))
  }),
  closeBuyerRequest: protectedProcedure.input(z.object({ id })).mutation(async ({ ctx, input }) => {
    await connectDB()
    await MarketBuyerRequest.updateOne({ _id: input.id, buyerId: ctx.user._id, status: "OPEN" }, { $set: { status: "CLOSED" } })
    return { ok: true }
  }),
quoteRequest: protectedProcedure.input(z.object({ requestId: id, productId: id, amount: z.number().int().min(1000).max(100000000), quantity: z.number().int().min(1).max(500).default(1), description: text(20, 1200) })).mutation(async ({ ctx, input }) => {
    await rate("market.seller.quote", myId(ctx))
    await connectDB()
    await requireExtraEnabled("buyerRequests")
    const { store } = await requireStoreRole(myId(ctx))
    if (store.status !== "ACTIVE" || store.acceptingOrders === false)
      throw new TRPCError({ code: "FORBIDDEN", message: "Gian hàng đang tạm ngừng" })
    const req = await MarketBuyerRequest.findOne({ _id: input.requestId, status: "OPEN" }).lean()
    if (!req || oid(req.buyerId) === myId(ctx))
      throw new TRPCError({ code: "BAD_REQUEST" })
    const product = await MarketProduct.findOne({
      _id: input.productId, storeId: store._id,
      deliveryMode: { $in: ["MANUAL", "INSTANT_STOCK"] }, status: "ACTIVE"
    }).lean()
    if (!product)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Hãy chọn sản phẩm đang bán trong gian hàng để gắn vào báo giá" })
    if ((product.deliveryMode === "INSTANT_STOCK" && input.quantity > 50) || input.amount % input.quantity !== 0 || input.amount / input.quantity < 1000)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Tổng báo giá phải chia hết số lượng; đơn giá từ 1.000đ" })
    if (input.amount > req.budget)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Giá báo vượt ngân sách tối đa của Buyer" })
    const existing = await MarketQuote.findOne({ requestId: req._id, storeId: store._id }).lean()
    if (existing && existing.status && existing.status !== "OFFERED")
      throw new TRPCError({ code: "CONFLICT", message: "Báo giá đã được chọn, không thể sửa" })
    await MarketQuote.updateOne({ requestId: req._id, storeId: store._id, status: { $in: ["OFFERED", null] } }, {
      $set: { amount: input.amount, quantity: input.quantity, productId: product._id, description: input.description, status: "OFFERED" },
      $setOnInsert: { requestId: req._id, storeId: store._id, sellerId: ctx.user._id }
    }, { upsert: true })
    void createForUser(req.buyerId, { type: "system", title: "Có báo giá mới từ Seller", content: req.title, link: "/customer/marketplace" })
    return { ok: true }
  }),
  quotesForRequest: protectedProcedure.input(z.object({ requestId: id })).query(async ({ ctx, input }) => {
    await connectDB()
    const req = await MarketBuyerRequest.findOne({ _id: input.requestId, buyerId: ctx.user._id }).lean()
    if (!req)
      throw new TRPCError({ code: "FORBIDDEN" })
    const rows = await MarketQuote.find({ requestId: req._id }).sort({ amount: 1 }).limit(60).lean()
return rows.map(q => ({ id: oid(q._id), storeId: oid(q.storeId), productId: oid(q.productId), amount: q.amount, quantity: q.quantity || 1, description: q.description, status: q.status }))
  }),
  acceptQuote: protectedProcedure.input(z.object({ requestId: id, quoteId: id })).mutation(async ({ ctx, input }) => {
    await rate("market.buyer.quote.accept", myId(ctx))
    await connectDB()
    await requireExtraEnabled("buyerRequests")
    return withMarketTransaction(async (session) => {
      const req = await MarketBuyerRequest.findOne({ _id: input.requestId, buyerId: ctx.user._id, status: "OPEN" }).session(session)
      if (!req)
        throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu đã đóng hoặc không thuộc bạn" })
      const quote = await MarketQuote.findOne({ _id: input.quoteId, requestId: req._id, status: "OFFERED" }).session(session)
      if (!quote)
        throw new TRPCError({ code: "CONFLICT", message: "Báo giá không còn hiệu lực" })
      const store = await MarketStore.findOne({ _id: quote.storeId, ownerType: "SELLER", status: "ACTIVE", acceptingOrders: { $ne: false } }).session(session)
const product = await MarketProduct.findOne({ _id: quote.productId, storeId: quote.storeId, status: "ACTIVE", deliveryMode: { $in: ["MANUAL", "INSTANT_STOCK"] } }).session(session)
      if (!store || !product)
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng hoặc sản phẩm báo giá đã ngừng bán" })
      req.status = "ACCEPTED"
      req.acceptedQuoteId = quote._id as Types.ObjectId
      quote.status = "ACCEPTED"
      await req.save({ session })
      await quote.save({ session })
      return { quoteId: oid(quote._id), productId: oid(product._id), amount: quote.amount, quantity: quote.quantity || 1 }
    })
  }),
  reopenBuyerRequest: protectedProcedure.input(z.object({ requestId: id })).mutation(async ({ ctx, input }) => {
    await rate("market.buyer.quote.reopen", myId(ctx))
    await connectDB()
    await requireExtraEnabled("buyerRequests")
    return withMarketTransaction(async (session) => {
      const req = await MarketBuyerRequest.findOne({ _id: input.requestId, buyerId: ctx.user._id, status: "ACCEPTED" }).session(session)
      if (!req || !req.acceptedQuoteId)
        throw new TRPCError({ code: "CONFLICT", message: "Yêu cầu không ở trạng thái có thể chọn lại" })
const selected = await MarketQuote.findOneAndUpdate({ _id: req.acceptedQuoteId, status: "ACCEPTED", cartGroupId: { $exists: false } }, { $set: { status: "OFFERED" } }, { session, new: true })
      if (!selected)
        throw new TRPCError({ code: "CONFLICT", message: "Báo giá đã được thanh toán, không thể mở lại" })
      req.status = "OPEN"
      req.acceptedQuoteId = undefined
      await req.save({ session })
      return { ok: true }
    })
  }),
  // Seller staff roles deliberately cannot view payouts or supplier API keys.
  staff: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(myId(ctx))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    const rows = await MarketStaff.find({ storeId: store._id }).sort({ createdAt: -1 }).lean()
    return rows.map(r => ({ id: oid(r._id), userId: oid(r.userId), role: r.role, active: r.active }))
  }),
upsertStaff: protectedProcedure.input(z.object({ userId: id, role: z.enum(["PRODUCTS", "ORDERS", "SUPPORT"]), active: z.boolean() })).mutation(async ({ ctx, input }) => {
    await rate("market.staff.edit", myId(ctx))
    await connectDB()
    const { store, isOwner } = await requireStoreRole(myId(ctx))
    if (!isOwner || oid(store.ownerId) === input.userId)
      throw new TRPCError({ code: "FORBIDDEN" })
    if (!await User.exists({ _id: input.userId }))
      throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy tài khoản" })
if (await MarketStaff.countDocuments({ storeId: store._id, active: true }) >= 10 && input.active && !(await MarketStaff.exists({ storeId: store._id, userId: input.userId })))
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng chỉ có tối đa 10 nhân viên" })
    await withMarketTransaction(async (session) => {
      const prior = await MarketStaff.findOne({ storeId: store._id, userId: input.userId }).session(session).lean()
await MarketStaff.updateOne({ storeId: store._id, userId: input.userId }, { $set: { role: input.role, active: input.active }, $setOnInsert: { storeId: store._id, userId: input.userId, grantedBy: ctx.user._id } }, { upsert: true, session })
      await MarketOperationAudit.create([{
        storeId: store._id, actorId: ctx.user._id, entityType: "STAFF", entityId: new Types.ObjectId(input.userId),
        action: "SET_STAFF_ROLE", before: { role: prior?.role || null, active: prior?.active ?? null }, after: { role: input.role, active: input.active }
      }], { session })
    })
    return { ok: true }
  }),
  setVacation: protectedProcedure.input(z.object({ acceptingOrders: z.boolean() })).mutation(async ({ ctx, input }) => {
    await connectDB()
    const { store, isOwner } = await requireStoreRole(myId(ctx))
    if (!isOwner)
      throw new TRPCError({ code: "FORBIDDEN" })
    await MarketStore.updateOne({ _id: store._id }, { $set: { acceptingOrders: input.acceptingOrders } })
    return { ok: true }
  }),
  sellerHealth: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const { store } = await requireStoreRole(myId(ctx))
    const [total, completed, disputed, cancelled, awaiting, reviews] = await Promise.all([
      MarketOrder.countDocuments({ storeId: store._id }), MarketOrder.countDocuments({ storeId: store._id, status: "COMPLETED" }),
      MarketOrder.countDocuments({ storeId: store._id, status: "DISPUTED" }), MarketOrder.countDocuments({ storeId: store._id, status: "CANCELLED" }),
      MarketOrder.countDocuments({ storeId: store._id, status: "AWAITING_SELLER", deadlineAt: { $lt: new Date() } }),
(async () => { const { MarketReview } = await import("@/features/marketplace/trust-models"); return MarketReview.aggregate([{ $match: { storeId: store._id, hidden: false } }, { $group: { _id: null, average: { $avg: "$stars" }, count: { $sum: 1 } } }]) })(),
    ])
    return {
      total, completed, disputed, cancelled, overdue: awaiting,
      averageRating: reviews[0]?.average ?? null, reviewCount: reviews[0]?.count || 0,
      // No synthetic trust badge/score: show factual counts only.
    }
  }),
})
const featureSchema = z.object(Object.fromEntries(Object.keys(EXTRA_DEFAULTS).map(k => [k, z.boolean()])) as {
  [K in keyof typeof EXTRA_DEFAULTS]: z.ZodBoolean
}).strict()
export const adminMarketplaceExtensionsRouter = createTRPCRouter({
  features: adminProcedure.query(async () => { await connectDB(); return getExtraFlags() }),
  saveFeatures: adminProcedure.input(featureSchema).mutation(async ({ ctx, input }) => {
    await connectDB()
    const previous = await getExtraFlags()
    await withMarketTransaction(async (session) => {
      await MarketFeatureSettings.updateOne({ key: "global" }, { $set: input }, { upsert: true, session, runValidators: true })
      await MarketFeatureAudit.create([{ adminId: ctx.user._id, previous, next: input }], { session })
    })
    return { ok: true }
  }),
  featureAudit: adminProcedure.query(async () => {
    await connectDB()
    const rows = await MarketFeatureAudit.find().sort({ createdAt: -1 }).limit(30).lean()
    return rows.map(r => ({ id: oid(r._id), adminId: oid(r.adminId), previous: r.previous, next: r.next, createdAt: r.createdAt }))
  }),
warranties: adminProcedure.input(z.object({ status: z.enum(["ALL", "OPEN", "REPLACED", "ACCEPTED", "ESCALATED", "REJECTED"]).default("ESCALATED") })).query(async ({ input }) => {
    await connectDB()
    const rows = await MarketWarranty.find(input.status === "ALL" ? {} : { status: input.status }).sort({ createdAt: -1 }).limit(100).lean()
    return rows.map(summarizeWarranty)
  }),
replaceOfficialWarranty: adminProcedure.input(z.object({ warrantyId: id, lines: z.array(text(1, 3000)).min(1).max(50), note: text(10, 2000) })).mutation(async ({ ctx, input }) => {
    await rate("market.admin.replaceWarranty", myId(ctx))
    await connectDB()
    const w = await MarketWarranty.findOne({ _id: input.warrantyId, status: "OPEN" }).lean()
    if (!w)
      throw new TRPCError({ code: "CONFLICT", message: "Phiếu bảo hành không còn chờ xử lý" })
    const store = await MarketStore.findOne({ _id: w.storeId, ownerType: "SYSTEM" }).lean()
    const order = await MarketOrder.findOne({ _id: w.orderId, storeId: w.storeId, status: { $in: ["DELIVERED", "COMPLETED"] } }).lean()
    if (!store || !order)
      throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ gian hàng Official có thể dùng thao tác này" })
    if (!validReplacement(order.quantity, input.lines))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Phải giao đủ tài nguyên khác nhau" })
    const secret = process.env.MARKETPLACE_STOCK_HASH_SECRET || process.env.ENCRYPTION_KEY
    if (!secret)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Thiếu khóa mã hóa kho" })
    const encryptedContent = encryptValue(input.lines.map((line, i) => `${i + 1}. ${line}`).join("\n"))
    try {
      await withMarketTransaction(async (session) => {
const current = await MarketWarranty.findOneAndUpdate({ _id: w._id, status: "OPEN" }, { $set: { status: "REPLACED", sellerNote: input.note } }, { session, new: true })
        if (!current)
          throw new TRPCError({ code: "CONFLICT" })
        await MarketStock.insertMany(input.lines.map(line => ({
          productId: order.productId, storeId: w.storeId,
          contentHash: createHmac("sha256", secret).update(line).digest("hex"), encryptedContent: encryptValue(line),
          orderId: order._id, status: "DELIVERED", deliveredAt: new Date()
        })), { session })
        await MarketDeliveryRevision.create([{ orderId: order._id, warrantyId: w._id, deliveredBy: ctx.user._id, encryptedContent }], { session })
      })
    }
    catch (e) {
      if ((e as {
        code?: number
      }).code === 11000)
        throw new TRPCError({ code: "CONFLICT", message: "Tài nguyên đã giao trước đó" })
      throw e
    }
void createForUser(w.buyerId, { type: "system", title: "VNHost đã xử lý bảo hành", content: "Đã có tài nguyên thay thế", link: `/customer/orders/${oid(order._id)}` })
    return { ok: true }
  }),
decideWarranty: adminProcedure.input(z.object({ warrantyId: id, action: z.enum(["REJECT", "ESCALATE"]), note: text(12, 2000) })).mutation(async ({ ctx, input }) => {
    await rate("market.admin.warranty", myId(ctx))
    await connectDB()
    const status = input.action === "REJECT" ? "REJECTED" : "ESCALATED"
const updated = await MarketWarranty.findOneAndUpdate({ _id: input.warrantyId, status: { $in: ["OPEN", "ESCALATED"] } }, { $set: { status, sellerNote: input.note } }, { new: true })
    if (!updated)
      throw new TRPCError({ code: "CONFLICT", message: "Phiếu bảo hành đã xử lý" })
    void createForUser(updated.buyerId, { type: "system", title: "Cập nhật phiếu bảo hành", content: "Xem trạng thái yêu cầu", link: "/customer/marketplace" })
    return { ok: true }
  }),
  hideQuestion: adminProcedure.input(z.object({ questionId: id, hidden: z.boolean() })).mutation(async ({ input }) => {
    await connectDB()
    await MarketProductQuestion.updateOne({ _id: input.questionId }, { $set: { hidden: input.hidden } })
    return { ok: true }
  }),
})
