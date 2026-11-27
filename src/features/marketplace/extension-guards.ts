import type mongoose from "mongoose"
import { TRPCError } from "@trpc/server"
import { MarketOrder, MarketStore } from "@/features/marketplace/models"
import { MarketFeatureSettings } from "@/features/marketplace/extension-models"
import { MarketStaff } from "@/features/marketplace/extension-models"
import { User } from "@/models/user.model"

export const EXTRA_DEFAULTS = {
  warranty: true, orderChat: true, chatAttachments: false, favorites: true, follows: true,
  savedSearches: true, productQuestions: true, buyerRequests: false, sellerVouchers: false,
  flashSales: false, marketplaceAffiliate: false, sellerBundles: false,
  postSettlementRecovery: false, sellerPromotions: false,
  wholesale: false, negotiations: false, stockReservations: false, recurringPurchases: false,
  milestoneContracts: false, stockBatches: false, sellerAutomation: false, qualityPolicies: false,
} as const
export type ExtraFeature = keyof typeof EXTRA_DEFAULTS
export async function getExtraFlags(session?: mongoose.ClientSession) {
  const query = MarketFeatureSettings.findOne({ key: "global" })
  if (session) query.session(session)
  const config = await query.lean()
  return Object.fromEntries(Object.entries(EXTRA_DEFAULTS).map(([key, fallback]) => [
    key, typeof config?.[key as ExtraFeature] === "boolean" ? config[key as ExtraFeature] : fallback,
  ])) as Record<ExtraFeature, boolean>
}
export async function requireExtraEnabled(key: ExtraFeature) {
  if (!(await getExtraFlags())[key]) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Tính năng đang tạm ngừng" })
}
export async function requireOrderParticipant(orderId: string, userId: string, isAdmin = false) {
  const order = await MarketOrder.findById(orderId).lean()
  if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy đơn" })
  if (isAdmin || String(order.buyerId) === userId || String(order.sellerId) === userId) return order
  // Admin support can read order-scoped evidence only after authenticating as Admin.
  if (await User.exists({ _id: userId, admin: 1, banned: { $ne: 1 } })) return order
  const staff = await MarketStaff.exists({ storeId: order.storeId, userId, active: true, role: { $in: ["ORDERS", "SUPPORT"] } })
  if (!staff) throw new TRPCError({ code: "FORBIDDEN", message: "Bạn không tham gia đơn hàng này" })
  return order
}
export async function requireStoreRole(userId: string, role?: "PRODUCTS"|"ORDERS"|"SUPPORT") {
  const owner = await MarketStore.findOne({ ownerId: userId, ownerType: "SELLER" })
  if (owner) return { store: owner, isOwner: true }
  if (role) {
    const staff = await MarketStaff.findOne({ userId, role, active: true }).lean()
    if (staff) {
      const store = await MarketStore.findOne({ _id: staff.storeId, status: "ACTIVE", ownerType: "SELLER" })
      if (store) return { store, isOwner: false }
    }
  }
  throw new TRPCError({ code: "FORBIDDEN", message: "Bạn không có quyền với gian hàng" })
}
