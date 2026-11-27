import { getMarketplaceFlags, canApplySeller } from "@/features/marketplace/visibility"
import { z } from "zod"
import { TRPCError } from "@trpc/server"
import { createTRPCRouter, protectedProcedure, adminProcedure } from "../init"
import { connectDB } from "@/lib/db"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
import { createForUser } from "@/services/notification.service"
import { SellerApplication, MarketStore } from "@/features/marketplace/models"
import { withMarketTransaction } from "@/features/marketplace/finance"
const sellerForm = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^\+?[0-9 .-]{9,20}$/, "Số điện thoại không hợp lệ"),
  contactEmail: z.email().max(254),
  shopName: z.string().trim().min(3).max(100),
  shopSlug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/, "Đường dẫn phải dùng chữ thường, số và dấu gạch ngang"),
  category: z.string().trim().min(2).max(80),
  announcement: z.string().trim().max(1200).default(""),
  supportTimezone: z.string().trim().min(2).max(80).default("Asia/Ho_Chi_Minh"),
  description: z.string().trim().min(30).max(2000),
  sourceDeclaration: z.string().trim().min(20).max(2000),
  acceptTerms: z.literal(true),
}).strict()
const RESERVED_SLUGS = new Set(["admin", "vnhost", "support", "api", "system", "root", "official", "vnhost-official", "marketplace"])
export const marketplaceSellerRouter = createTRPCRouter({
  myApplication: protectedProcedure.query(async ({ ctx }) => {
    await connectDB()
    const [application, store] = await Promise.all([
      SellerApplication.findOne({ userId: ctx.user._id }).lean(),
      MarketStore.findOne({ ownerId: ctx.user._id }).lean(),
    ])
    return {
      application: application ? {
        id: String(application._id), fullName: application.fullName, phone: application.phone,
        contactEmail: application.contactEmail, shopName: application.shopName,
        shopSlug: application.shopSlug, category: application.category,
        description: application.description, sourceDeclaration: application.sourceDeclaration,
        status: application.status, adminNote: application.adminNote,
        submittedAt: application.submittedAt,
      } : null,
      store: store ? { id: String(store._id), name: store.name, slug: store.slug, status: store.status } : null,
    }
  }),
  submit: protectedProcedure.input(sellerForm).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.apply", String(ctx.user._id)), "seller application")
    await connectDB()
    if (!canApplySeller(await getMarketplaceFlags()))
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "VNHost đang tạm ngừng nhận hồ sơ Seller mới" })
    if (RESERVED_SLUGS.has(input.shopSlug))
      throw new TRPCError({ code: "BAD_REQUEST", message: "Đường dẫn gian hàng không được sử dụng" })
    const existingStore = await MarketStore.findOne({ ownerId: ctx.user._id })
    if (existingStore)
      throw new TRPCError({ code: "CONFLICT", message: "Tài khoản đã có gian hàng" })
    const occupied = await MarketStore.exists({ slug: input.shopSlug, ownerId: { $ne: ctx.user._id } })
    if (occupied)
      throw new TRPCError({ code: "CONFLICT", message: "Đường dẫn gian hàng đã được dùng" })
    const existing = await SellerApplication.findOne({ userId: ctx.user._id })
    if (existing && !["NEEDS_INFO", "REJECTED", "WITHDRAWN"].includes(existing.status)) {
      throw new TRPCError({ code: "CONFLICT", message: "Hồ sơ đang chờ xử lý hoặc đã được duyệt" })
    }
    const fields = {
      fullName: input.fullName, phone: input.phone, contactEmail: input.contactEmail.toLowerCase(),
      shopName: input.shopName, shopSlug: input.shopSlug, category: input.category,
      announcement: input.announcement, supportTimezone: input.supportTimezone,
      description: input.description, sourceDeclaration: input.sourceDeclaration,
      termsAcceptedAt: new Date(), submittedAt: new Date(), status: "PENDING" as const, adminNote: "",
    }
    if (existing) {
const updated = await SellerApplication.findOneAndUpdate({ _id: existing._id, status: { $in: ["NEEDS_INFO", "REJECTED",
        "WITHDRAWN"] } }, { $set: fields, $unset: { reviewedBy: 1, reviewedAt: 1 } }, { new: true })
      if (!updated)
        throw new TRPCError({ code: "CONFLICT", message: "Hồ sơ đang được xử lý, vui lòng tải lại" })
    }
    else {
      try {
        await SellerApplication.create({ userId: ctx.user._id, ...fields })
      }
      catch (e) {
        if ((e as {
          code?: number
        }).code === 11000)
          throw new TRPCError({ code: "CONFLICT", message: "Bạn đã có hồ sơ đăng ký" })
        throw e
      }
    }
    return { ok: true, message: "Đã gửi hồ sơ. Vui lòng chờ Admin xét duyệt." }
  }),
})
const reviewInput = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i), note: z.string().trim().max(2000).default("") }).strict()
export const adminMarketplaceSellerRouter = createTRPCRouter({
list: adminProcedure.input(z.object({ status: z.enum(["ALL", "PENDING", "NEEDS_INFO", "APPROVED", "REJECTED",
    "WITHDRAWN"]).default("PENDING"), page: z.number().int().min(1).default(1) })).query(async ({ input }) => {
    await connectDB()
    const filter = input.status === "ALL" ? {} : { status: input.status }
    const [items, total] = await Promise.all([
      SellerApplication.find(filter).sort({ submittedAt: -1 }).skip((input.page - 1) * 20).limit(20).lean(),
      SellerApplication.countDocuments(filter),
    ])
    return {
      total, items: items.map(a => ({
        id: String(a._id), userId: String(a.userId), fullName: a.fullName, phone: a.phone,
        contactEmail: a.contactEmail, shopName: a.shopName, shopSlug: a.shopSlug, category: a.category,
        description: a.description, sourceDeclaration: a.sourceDeclaration, status: a.status,
        submittedAt: a.submittedAt, adminNote: a.adminNote
      }))
    }
  }),
  review: adminProcedure.input(reviewInput.extend({ action: z.enum(["APPROVE", "REJECT", "NEEDS_INFO"]) })).mutation(async ({ ctx, input }) => {
    await consumeRateLimit(mutationLimiter, composeKey("market.seller.review", String(ctx.user._id)), "review seller")
    await connectDB()
    if (input.action !== "APPROVE" && input.note.length < 10)
      throw new TRPCError({ code: "BAD_REQUEST", message: "Vui lòng nhập lý do (ít nhất 10 ký tự)" })
    const a = await SellerApplication.findOne({ _id: input.id, status: "PENDING" })
    if (!a)
      throw new TRPCError({ code: "CONFLICT", message: "Hồ sơ không còn ở trạng thái chờ duyệt" })
    if (input.action === "APPROVE") {
      const taken = await MarketStore.exists({ slug: a.shopSlug, ownerId: { $ne: a.userId } })
      if (taken)
        throw new TRPCError({ code: "CONFLICT", message: "Slug gian hàng đã được sử dụng, yêu cầu Seller sửa lại" })
      // Approval + store activation MUST be all-or-nothing. Without this
      // transaction, a process crash after APPROVED would permanently strand
      // the Seller without an actual store or permission to publish products.
      try {
        await withMarketTransaction(async (session) => {
          const updated = await SellerApplication.findOneAndUpdate({ _id: a._id, status: "PENDING" }, {
            $set: {
              status: "APPROVED", reviewedBy: ctx.user._id,
              reviewedAt: new Date(), adminNote: input.note
            }
          }, { new: true, session })
          if (!updated)
            throw new TRPCError({ code: "CONFLICT", message: "Hồ sơ vừa được xử lý bởi Admin khác" })
          const currentStore = await MarketStore.findOne({ ownerId: a.userId }).session(session)
          if (currentStore)
            throw new TRPCError({ code: "CONFLICT", message: "Tài khoản đã có gian hàng" })
          await MarketStore.create([{
            ownerId: a.userId, ownerType: "SELLER", slug: a.shopSlug, name: a.shopName,
            category: a.category, description: a.description, announcement: a.announcement || "", supportTimezone: a.supportTimezone || "Asia/Ho_Chi_Minh",
            policies: a.policies || [], faqs: a.faqs || [], supportSchedule: a.supportSchedule || [], status: "ACTIVE"
          }], { session })
        })
      }
      catch (error) {
        if ((error as {
          code?: number
        }).code === 11000)
          throw new TRPCError({ code: "CONFLICT", message: "Tên gian hàng hoặc tài khoản bị trùng" })
        throw error
      }
      void createForUser(a.userId, {
        type: "system", title: "Hồ sơ Seller được phê duyệt",
        content: "Gian hàng đã được kích hoạt. Bạn có thể đăng bán sản phẩm hợp lệ ngay.", link: "/seller/dashboard"
      })
      return { ok: true, message: "Đã duyệt hồ sơ và kích hoạt gian hàng" }
    }
    const state = input.action === "REJECT" ? "REJECTED" : "NEEDS_INFO"
    const updated = await SellerApplication.findOneAndUpdate({ _id: a._id, status: "PENDING" }, {
      $set: { status: state, adminNote: input.note, reviewedBy: ctx.user._id, reviewedAt: new Date() },
    })
    if (!updated)
      throw new TRPCError({ code: "CONFLICT", message: "Hồ sơ đã được xử lý" })
    void createForUser(a.userId, {
      type: "system", title: state === "REJECTED" ? "Hồ sơ Seller bị từ chối" : "Hồ sơ Seller cần bổ sung",
      content: input.note, link: "/seller/application"
    })
    return { ok: true, message: state === "REJECTED" ? "Đã từ chối hồ sơ" : "Đã yêu cầu bổ sung" }
  }),
})
