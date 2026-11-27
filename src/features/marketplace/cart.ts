import { MarketWholesale, MarketNegotiation, MarketStockReservation, MarketRecurringRun, MarketMilestoneContract, MarketCategoryPolicy,
  MarketStockBatch, MarketProductCost } from "@/features/marketplace/v4-models"
import { wholesaleUnitPrice } from "@/features/marketplace/v4-policy.mjs"
import { enforceV4CategoryPolicy } from "@/features/marketplace/v4-guards"
import { attributeAdConversions } from "@/features/marketplace/ad-metering"
import { MarketBundle, MarketBundleRedemption } from "@/features/marketplace/bundle-models"
import { MarketFlashCampaign, MarketFlashBuyerUsage } from "@/features/marketplace/flash-campaign-models"
import { planFlashPurchase } from "@/features/marketplace/flash-campaign-policy.mjs"
import { effectiveMarketPrice } from "@/features/marketplace/extension-policies.mjs"
import { createHash } from "node:crypto"
import { normalizeVoucherCode, isVoucherEligible, discountVoucherUnit } from "@/features/marketplace/voucher-policy.mjs"
import { MarketBuyerRequest, MarketQuote } from "@/features/marketplace/extension-models"
import { MarketVoucher, MarketVoucherRedemption } from "@/features/marketplace/voucher-models"
import { getExtraFlags } from "@/features/marketplace/extension-guards"
import { getMarketplaceFlags, canBuyFromStore } from "@/features/marketplace/visibility"
import mongoose, { Schema, Types, type Document } from "mongoose"
import { cartFingerprint, canPurchaseSupplierProduct } from "@/features/marketplace/policies.mjs"
import { TRPCError } from "@trpc/server"
import { registerModel } from "@/lib/register-model"
import { connectDB } from "@/lib/db"
import { assertMarketplaceSellerAction } from "@/features/marketplace/trust-safety"
import { MarketProduct, MarketStore, MarketStock, MarketOrder } from "@/features/marketplace/models"
import { MarketSupplierMapping } from "@/features/marketplace/supplier-purchase"
import { withMarketTransaction, marketSettings } from "@/features/marketplace/finance"
import { escrowDeadline } from "@/features/marketplace/escrow-policy.mjs"
import { User } from "@/models/user.model"
import { createForUser } from "@/services/notification.service"
import { LogBalance } from "@/models/log.model"
import { decryptValue, encryptValue } from "@/lib/encryption"
import { invalidateCurrentUser } from "@/services/auth.service"
import { emitToUser } from "@/lib/realtime/emit"
interface IMarketCartGroup extends Document {
  createdAt: Date
  buyerId: Types.ObjectId
  idempotencyKey: string
  total: number
  cartFingerprint?: string
  voucherCode?: string
  campaignId?: Types.ObjectId
  bundleId?: Types.ObjectId
  negotiationId?: Types.ObjectId
  reservationId?: Types.ObjectId
  recurringRunId?: Types.ObjectId
  milestoneContractId?: Types.ObjectId
  milestoneId?: Types.ObjectId
  discountTotal?: number
  orderIds: Types.ObjectId[]
}
const groupSchema = new Schema<IMarketCartGroup>({
  buyerId: { type: Schema.Types.ObjectId, required: true },
  idempotencyKey: { type: String, required: true },
  total: { type: Number, required: true },
  cartFingerprint: { type: String, match: /^[a-f0-9]{64}$/ },
  voucherCode: { type: String, default: "", maxlength: 24 },
  campaignId: { type: Schema.Types.ObjectId, ref: "MarketplaceFlashCampaign" },
  bundleId: { type: Schema.Types.ObjectId, ref: "MarketplaceBundle" },
  negotiationId: Schema.Types.ObjectId, reservationId: Schema.Types.ObjectId,
  recurringRunId: Schema.Types.ObjectId, milestoneContractId: Schema.Types.ObjectId, milestoneId: Schema.Types.ObjectId,
  discountTotal: { type: Number, default: 0, min: 0 },
  orderIds: [{ type: Schema.Types.ObjectId, required: true }],
}, { timestamps: true, versionKey: false })
groupSchema.index({ buyerId: 1, idempotencyKey: 1 }, { unique: true })
export const MarketCartGroup = registerModel<IMarketCartGroup>("MarketplaceCartGroup", groupSchema)
/** Every local cart row settles in ONE MongoDB transaction; no partial multi-seller charging. */
/**
 * Thanh toán giỏ Marketplace qua MỘT giao dịch MongoDB.
 *
 * Trình tự nghiệp vụ: kiểm tra giỏ → xác định giá và ưu đãi hợp lệ →
 * khóa tiền/kho → ghi đơn và sổ cái → commit → gửi thông báo.
 *
 * Không thêm thanh toán ngoài giao dịch vào đây; `idempotencyKey` dùng để
 * tránh trừ ví hai lần khi Buyer gửi lại yêu cầu.
 * Các hình thức ưu đãi không được cộng chồng trái chính sách.
 */
export async function checkoutMarketCart(buyerId: Types.ObjectId, idempotencyKey: string, rows: Array<{
  productId: string
  quantity: number
}>, voucherInput = "", quoteId = "", campaignId = "", bundleId = "", negotiationId = "", reservationId = "", recurringRunId = "",
  milestoneContractId = "", milestoneId = "") {
  await connectDB()
  if (rows.length < 1 || rows.length > 10 || rows.some(r => !/^[a-f0-9]{24}$/i.test(r.productId)) ||
    new Set(rows.map(r => r.productId.toLowerCase())).size !== rows.length ||
    rows.some(r => !Number.isSafeInteger(r.quantity) || r.quantity < 1 || r.quantity > 500) ||
    rows.reduce((a, r) => a + r.quantity, 0) > 500)
    throw new TRPCError({ code: "BAD_REQUEST", message: "Giỏ hàng không hợp lệ" })
  const v4IDs = [negotiationId, reservationId, recurringRunId, milestoneContractId, milestoneId]
  if (v4IDs.some(v => v && !/^[0-9a-f]{24}$/i.test(v)) ||
    (milestoneId && !milestoneContractId) || (milestoneContractId && !milestoneId))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Mã thao tác Marketplace 4.0 không hợp lệ" })
  const specialModes = [quoteId, campaignId, bundleId, negotiationId, milestoneId].filter(Boolean)
if (specialModes.length > 1 || (reservationId && (voucherInput.trim() || quoteId || negotiationId || campaignId || bundleId || milestoneId)) || (recurringRunId && (voucherInput.trim() || quoteId || negotiationId || campaignId || bundleId || milestoneId)) || (negotiationId && (voucherInput || rows.length !== 1)) ||
    (reservationId && rows.length !== 1) || (recurringRunId && rows.length !== 1) ||
    (milestoneId && (rows.length !== 1 || rows[0].quantity !== 1 || voucherInput)))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Không thể cộng dồn hoặc ghép nguồn giá đặc biệt" })
  // Idempotency keys bind to cart contents AND coupon/quote, never allow swapping an offer.
  if (quoteId && (!/^[a-f0-9]{24}$/i.test(quoteId) || rows.length !== 1 || voucherInput.trim()))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Báo giá chỉ mua được một sản phẩm và không cộng dồn voucher" })
  if (campaignId && (!/^[0-9a-f]{24}$/i.test(campaignId) || rows.length !== 1 || voucherInput.trim() || quoteId))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Flash Sale không cộng dồn voucher, báo giá hoặc nhiều sản phẩm" })
  if (bundleId && (!/^[0-9a-f]{24}$/i.test(bundleId) || rows.length < 2 || rows.length > 5 ||
    rows.some(r => r.quantity !== 1) || voucherInput.trim() || quoteId || campaignId))
    throw new TRPCError({ code: "BAD_REQUEST", message: "Combo ưu đãi không được cộng dồn với mã giảm khác" })
  let fingerprint: string, voucherCode: string
  try {
    voucherCode = normalizeVoucherCode(voucherInput)
    const v4Scope = [negotiationId, reservationId, recurringRunId, milestoneContractId, milestoneId].join(":")
    fingerprint = v4Scope.replace(/:/g, "") ? createHash("sha256").update(cartFingerprint(rows) + ":v4:" + [voucherCode, quoteId,
campaignId, bundleId, v4Scope].join(":")).digest("hex") : bundleId ? createHash("sha256").update(cartFingerprint(rows) + ":bundle:" + bundleId).digest("hex")
      : campaignId ? createHash("sha256").update(cartFingerprint(rows) + ":" + voucherCode + ":" + quoteId + ":" + campaignId).digest("hex")
        : voucherCode || quoteId ? createHash("sha256").update(cartFingerprint(rows) + ":" + voucherCode + ":" + quoteId).digest("hex") : cartFingerprint(rows)
  }
  catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Giỏ hàng không hợp lệ" })
  }
  const canonical = rows.map(r => [r.productId.toLowerCase(), r.quantity] as const)
    .sort((a, b) => a[0].localeCompare(b[0]))
  const assertSameCart = async (group: IMarketCartGroup) => {
    if (group.cartFingerprint && group.cartFingerprint !== fingerprint)
      throw new TRPCError({ code: "CONFLICT", message: "Mã giao dịch đã được dùng với giỏ hàng khác" })
    if (!group.cartFingerprint) {
      if (voucherCode || quoteId || campaignId || bundleId || negotiationId || reservationId || recurringRunId || milestoneId)
        throw new TRPCError({ code: "CONFLICT", message: "Mã giao dịch cũ không dùng ưu đãi/báo giá/Flash Sale" })
      // Phase 2 groups without a fingerprint: compare the original orders.
      const prior = await MarketOrder.find({ _id: { $in: group.orderIds }, buyerId }).lean()
      const previous = prior.map(o => [String(o.productId), o.quantity] as const)
        .sort((a, b) => a[0].localeCompare(b[0]))
      if (JSON.stringify(previous) !== JSON.stringify(canonical))
        throw new TRPCError({ code: "CONFLICT", message: "Mã giao dịch đã được dùng với giỏ hàng khác" })
    }
    return { groupId: String(group._id), orderIds: group.orderIds.map(String), total: group.total, discountTotal: group.discountTotal || 0 }
  }
  const existing = await MarketCartGroup.findOne({ buyerId, idempotencyKey }).lean()
  if (existing)
    return assertSameCart(existing as unknown as IMarketCartGroup)
  const escrowPolicy = await marketSettings()
  let result: {
    groupId: string
    orderIds: string[]
    total: number
  }
  try {
    result = await withMarketTransaction(async (session) => {
      const cached = await MarketCartGroup.findOne({ buyerId, idempotencyKey }).session(session)
      if (cached)
        return assertSameCart(cached)
      const ids = rows.map(r => new Types.ObjectId(r.productId))
      const products = await MarketProduct.find({ _id: { $in: ids }, status: "ACTIVE" }).session(session)
      if (products.length !== rows.length)
        throw new TRPCError({ code: "BAD_REQUEST", message: "Có sản phẩm không còn bán" })
      const shops = await MarketStore.find({ _id: { $in: products.map(p => p.storeId) }, status: "ACTIVE" }).session(session)
      // Check live Admin switches inside the SAME transaction as wallet/stock/order.
      // Completed/pending orders continue to be processed even if sales are later paused.
      const flags = await getMarketplaceFlags(session)
      if (!flags.marketplaceEnabled || products.some(p => {
        const store = shops.find(s => String(s._id) === String(p.storeId))
        return !store || !canBuyFromStore(flags, store.ownerType, p.deliveryMode)
      }))
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Kênh bán hàng đang tạm ngừng nhận đơn mới" })
      if (shops.some(s => s.ownerType !== "SYSTEM" && s.acceptingOrders === false))
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Gian hàng đang tạm nghỉ bán" })
      // Enforce human-reviewed active Seller sanctions in the same transaction as checkout.
      for (const shop of shops) if (shop.ownerType === "SELLER")
        await assertMarketplaceSellerAction(shop._id, "SELL", session)
      const allowedShops = new Set(shops.map(s => String(s._id)))
      const shopById = new Map(shops.map(s => [String(s._id), s]))
      if (products.some(p => !allowedShops.has(String(p.storeId)) ||
        (shopById.get(String(p.storeId))?.ownerType !== "SYSTEM" && String(p.ownerId) === String(buyerId))))
        throw new TRPCError({ code: "BAD_REQUEST", message: "Gian hàng không hợp lệ hoặc không thể tự mua" })
      const productsById = new Map(products.map(p => [String(p._id), p]))
      const now = new Date(), groupId = new Types.ObjectId()
      const extras = await getExtraFlags(session)
      if (rows.some(r => r.quantity > 20) && !extras.wholesale && !quoteId && !negotiationId)
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Mua trên 20 đơn vị yêu cầu bật chính sách mua sỉ" })
      if (rows.some(r => r.quantity > 50 && productsById.get(r.productId.toLowerCase())?.deliveryMode === "INSTANT_STOCK"))
        throw new TRPCError({ code: "BAD_REQUEST", message: "Kho giao ngay tối đa 50 đơn vị mỗi dòng checkout" })
      if (rows.some(r => r.quantity > 20 && productsById.get(r.productId.toLowerCase())?.deliveryMode === "SUPPLIER_API"))
        throw new TRPCError({ code: "BAD_REQUEST", message: "Sản phẩm API chỉ cho phép 20 đơn vị/lần" })
      for (const row of rows) {
        const product = productsById.get(row.productId.toLowerCase())!
        await enforceV4CategoryPolicy(product.category, "PRODUCT", row.quantity, product.warrantyHours, product.manualHours, session)
      }
      let selectedNegotiation: any = null
      if (negotiationId) {
        if (!extras.negotiations)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chức năng thương lượng đang tắt" })
        selectedNegotiation = await MarketNegotiation.findOne({
          _id: negotiationId, buyerId, status: "ACCEPTED", expiresAt: { $gt: now },
          cartGroupId: { $exists: false }
        }).session(session)
        const product = productsById.get(rows[0].productId.toLowerCase())
        const store = product && shopById.get(String(product.storeId))
        if (!selectedNegotiation || !product || !store || store.ownerType !== "SELLER" ||
          String(selectedNegotiation.productId) !== String(product._id) ||
          String(selectedNegotiation.storeId) !== String(store._id) || selectedNegotiation.quantity !== rows[0].quantity ||
          !Number.isSafeInteger(selectedNegotiation.unitPrice) || selectedNegotiation.unitPrice < 1000)
          throw new TRPCError({ code: "CONFLICT", message: "Đề xuất giá không thuộc Buyer hoặc đã hết hạn" })
      }
      let selectedReservation: any = null
      if (reservationId) {
        // An existing paid reservation may complete even if Admin switches off new holds.
        selectedReservation = await MarketStockReservation.findOne({ _id: reservationId, buyerId, status: "HELD", expiresAt: { $gt: now } }).session(session)
if (!selectedReservation || String(selectedReservation.productId) !== rows[0].productId.toLowerCase() || selectedReservation.quantity !== rows[0].quantity || productsById.get(rows[0].productId.toLowerCase())?.deliveryMode !== "INSTANT_STOCK")
          throw new TRPCError({ code: "CONFLICT", message: "Lượt giữ kho đã hết hạn hoặc không khớp giỏ" })
      }
      let selectedRecurringRun: any = null
      if (recurringRunId) {
        selectedRecurringRun = await MarketRecurringRun.findOne({
          _id: recurringRunId, buyerId, status: "DUE",
          cartGroupId: { $exists: false }
        }).session(session)
if (!selectedRecurringRun || String(selectedRecurringRun.productId) !== rows[0].productId.toLowerCase() || selectedRecurringRun.quantity !== rows[0].quantity)
          throw new TRPCError({ code: "CONFLICT", message: "Kỳ mua định kỳ không hợp lệ hoặc đã thanh toán" })
      }
      let selectedContract: any = null, selectedMilestone: any = null
      if (milestoneId) {
        if (!extras.milestoneContracts)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Đơn theo mốc đang tắt nhận mốc mới" })
        selectedContract = await MarketMilestoneContract.findOne({ _id: milestoneContractId, buyerId, status: "ACCEPTED" }).session(session)
        selectedMilestone = selectedContract?.milestones?.find((m: {
          _id: Types.ObjectId
        }) => String(m._id) === milestoneId)
        const product = productsById.get(rows[0].productId.toLowerCase())
        const store = product && shopById.get(String(product.storeId))
        if (!selectedContract || !selectedMilestone || selectedMilestone.orderId || !product || !store ||
          store.ownerType !== "SELLER" || product.deliveryMode !== "MANUAL" ||
          String(selectedContract.productId) !== String(product._id) || String(selectedContract.storeId) !== String(store._id))
          throw new TRPCError({ code: "CONFLICT", message: "Mốc không còn hợp lệ hoặc đã được thanh toán" })
      }
      let selectedQuote: any = null
      if (quoteId) {
        selectedQuote = await MarketQuote.findOne({ _id: quoteId, status: "ACCEPTED" }).session(session)
        if (!selectedQuote || String(selectedQuote.productId) !== rows[0].productId.toLowerCase() || (selectedQuote.quantity || 1) !== rows[0].quantity)
          throw new TRPCError({ code: "CONFLICT", message: "Báo giá không còn hiệu lực hoặc sai sản phẩm" })
        const req = await MarketBuyerRequest.findOne({
          _id: selectedQuote.requestId, buyerId, status: "ACCEPTED",
          acceptedQuoteId: selectedQuote._id
        }).session(session)
        const linked = productsById.get(rows[0].productId.toLowerCase())!
        const store = shopById.get(String(linked.storeId))
        if (!req || !store || store.ownerType !== "SELLER" || String(selectedQuote.storeId) !== String(store._id) ||
          !Number.isSafeInteger(selectedQuote.amount) || selectedQuote.amount < 1000 || selectedQuote.amount > 100000000)
          throw new TRPCError({ code: "FORBIDDEN", message: "Báo giá không thuộc Buyer hoặc gian hàng Seller" })
      }
      // Campaign price is opt-in via campaign ID, only on Official non-API orders.
      // The campaign counters and buyer quota update in the SAME transaction as stock and wallet.
      let selectedCampaign: any = null
      let flashPlan: {
        unitPrice: number
        discount: number
        total: number
      } | null = null
      if (campaignId) {
        const extras = await getExtraFlags(session)
        if (!extras.flashSales || !flags.officialSalesEnabled)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Flash Sale Official đang tạm ngừng" })
        selectedCampaign = await MarketFlashCampaign.findOne({ _id: campaignId, status: "ACTIVE", productId: rows[0].productId }).session(session)
        const linked = productsById.get(rows[0].productId.toLowerCase())
        const linkedStore = linked && shopById.get(String(linked.storeId))
        if (!selectedCampaign || !linked || !linkedStore || linkedStore.ownerType !== "SYSTEM" ||
          !["MANUAL", "INSTANT_STOCK"].includes(linked.deliveryMode))
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chiến dịch không còn hợp lệ" })
        try {
          flashPlan = planFlashPurchase(selectedCampaign, effectiveMarketPrice(linked, now.getTime()), rows[0].quantity, now.getTime())
        }
        catch {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Chiến dịch hết hạn, hết lượt hoặc vượt ngân sách" })
        }
        const used = await MarketFlashBuyerUsage.findOne({ campaignId: selectedCampaign._id, buyerId }).session(session)
        if ((used?.units || 0) + rows[0].quantity > selectedCampaign.perBuyerLimit)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Bạn đã đạt giới hạn mua Flash Sale" })
      }
      // Discounted Seller bundles use the SAME checkout, inventory and wallet transaction.
      // Never let arbitrary clients convert a normal cart into a discount without a real bundle.
      let selectedBundle: any = null
      if (bundleId) {
        const extras = await getExtraFlags(session)
        if (!extras.sellerBundles)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Combo đã ngừng nhận đơn" })
        selectedBundle = await MarketBundle.findOne({ _id: bundleId, active: true }).session(session)
        if (!selectedBundle || !(selectedBundle.discountPercent >= 1 && selectedBundle.discountPercent <= 20) ||
          !Number.isSafeInteger(selectedBundle.maxUses) || !Number.isSafeInteger(selectedBundle.usedCount) ||
          selectedBundle.usedCount >= selectedBundle.maxUses || selectedBundle.productIds.length !== rows.length)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Combo ưu đãi không còn hợp lệ" })
        const bundleStore = shopById.get(String(selectedBundle.storeId))
        if (!bundleStore || bundleStore.ownerType !== "SELLER" || bundleStore.acceptingOrders === false ||
          selectedBundle.productIds.some((pid: Types.ObjectId) => !rows.some(r => r.productId.toLowerCase() === String(pid))) ||
          rows.some(r => String(productsById.get(r.productId.toLowerCase())!.storeId) !== String(selectedBundle.storeId)))
          throw new TRPCError({ code: "BAD_REQUEST", message: "Combo không khớp sản phẩm của Seller" })
        if (await MarketBundleRedemption.exists({ bundleId: selectedBundle._id, buyerId }).session(session))
          throw new TRPCError({ code: "CONFLICT", message: "Bạn đã mua ưu đãi combo này" })
      }
      // Voucher can discount ONE Seller store in this cart. Never discount Official/API.
      let selectedVoucher: any = null
      if (voucherCode) {
        const extras = await getExtraFlags(session)
        if (!extras.sellerVouchers)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Voucher gian hàng chưa được mở" })
        const eligibleStores = shops.filter(s => s.ownerType === "SELLER")
        const candidates = await MarketVoucher.find({ code: voucherCode, storeId: { $in: eligibleStores.map(s => s._id) } }).session(session)
        if (candidates.length !== 1)
          throw new TRPCError({ code: "BAD_REQUEST", message: "Mã giảm giá không thuộc đúng một gian hàng trong giỏ" })
        selectedVoucher = candidates[0]
        const subtotal = rows.reduce((sum, r) => {
          const p = productsById.get(r.productId.toLowerCase())!
          return sum + (String(p.storeId) === String(selectedVoucher.storeId) ? effectiveMarketPrice(p, now.getTime()) * r.quantity : 0)
        }, 0)
        if (!isVoucherEligible(selectedVoucher, now.getTime(), subtotal))
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Voucher hết hạn, hết lượt hoặc không đạt giá trị tối thiểu" })
        if (await MarketVoucherRedemption.exists({ voucherId: selectedVoucher._id, buyerId }).session(session))
          throw new TRPCError({ code: "CONFLICT", message: "Bạn đã sử dụng voucher này" })
      }
      // Snapshot affiliate attribution when the purchase is created; changing
      // referral relationships after checkout cannot retroactively earn commission.
      const payerReferral = await User.findById(buyerId).select("refId").session(session).lean()
      const referrerId = payerReferral?.refId && Types.ObjectId.isValid(payerReferral.refId) && payerReferral.refId !== String(buyerId)
        ? new Types.ObjectId(payerReferral.refId) : undefined
      const orderIds: Types.ObjectId[] = []
      const orders: any[] = []
      const walletReservations: Record<string, unknown> = {}
      let instantAmount = 0, heldAmount = 0, cartTotal = 0, discountTotal = 0
      for (const [i, row] of rows.entries()) {
        const p = productsById.get(row.productId.toLowerCase())!
        const originalUnit = effectiveMarketPrice(p, now.getTime())
        let tierPrice = originalUnit
if (extras.wholesale && row.quantity >= 2 && !selectedQuote && !selectedNegotiation && !selectedMilestone && !selectedBundle && !flashPlan && !selectedVoucher && p.deliveryMode !== "SUPPLIER_API") {
          const tier = await MarketWholesale.findOne({ productId: p._id, storeId: p.storeId, active: true }).session(session)
          if (tier?.tiers?.length) {
            await enforceV4CategoryPolicy(p.category, "WHOLESALE", row.quantity, p.warrantyHours, p.manualHours, session)
            tierPrice = Math.min(originalUnit, wholesaleUnitPrice(p.price, row.quantity, tier.tiers))
          }
        }
const unitPrice = selectedMilestone ? selectedMilestone.amount : selectedNegotiation ? selectedNegotiation.unitPrice : selectedBundle ? discountVoucherUnit(originalUnit,
          selectedBundle.discountPercent)
: flashPlan ? flashPlan.unitPrice : selectedQuote ? Math.round(selectedQuote.amount / row.quantity) : selectedVoucher && String(p.storeId) === String(selectedVoucher.storeId)
            ? discountVoucherUnit(originalUnit, selectedVoucher.percent) : tierPrice
        if (!selectedQuote && !selectedMilestone && !selectedNegotiation)
          discountTotal += (originalUnit - unitPrice) * row.quantity
        if (selectedQuote && selectedQuote.amount % row.quantity !== 0)
          throw new TRPCError({ code: "BAD_REQUEST", message: "Tổng báo giá phải chia hết số lượng" })
        const total = unitPrice * row.quantity
        if (!Number.isSafeInteger(total) || total <= 0)
          throw new TRPCError({ code: "BAD_REQUEST", message: "Giá sản phẩm không hợp lệ" })
        cartTotal += total
        if (!Number.isSafeInteger(cartTotal) || cartTotal > 1000000000)
          throw new TRPCError({ code: "BAD_REQUEST", message: "Giá trị giỏ hàng vượt giới hạn" })
        const orderId = new Types.ObjectId(), referenceId = String(orderId)
        orderIds.push(orderId)
        const store = shopById.get(String(p.storeId))!
        const sellerCost = store.ownerType === "SELLER" ? await MarketProductCost.findOne({ productId: p._id, storeId: p.storeId }).session(session) : null
        const order: Record<string, unknown> = {
          _id: orderId, buyerId, referrerId,
          sellerId: store.ownerType === "SYSTEM" ? store._id : p.ownerId, storeId: p.storeId,
          productId: p._id, productName: p.name, productDescription: p.description,
          warrantyHours: p.warrantyHours ?? 48, serviceDurationDays: p.serviceDurationDays, storePolicyVersion: store.policyVersion || 1,
          storePolicySnapshot: (store.policies || []).map(policy => ({
            type: policy.type, title: policy.title,
            content: policy.content
})), productTerms: `Hình thức giao: ${p.deliveryMode}; thời hạn giao: ${p.manualHours} giờ${selectedVoucher && String(p.storeId) === String(selectedVoucher.storeId) ? `; voucher: ${voucherCode}` : ""}${selectedQuote ? `; Báo giá: ${quoteId}` : ""}${selectedCampaign ? `; Flash Sale: ${campaignId}` : ""}${selectedBundle ? `; Combo: ${bundleId}` : ""}`,
          quantity: row.quantity, unitPrice, total, costSnapshot: sellerCost?.unitCost,
          deliveryMode: p.deliveryMode, escrowHours: escrowPolicy.reviewHours, referenceId, idempotencyKey: `${idempotencyKey}:${i}`
        }
        if (p.deliveryMode === "INSTANT_STOCK") {
          const items = []
          for (let q = 0; q < row.quantity; q++) {
            const item = await MarketStock.findOneAndUpdate(selectedReservation
              ? { productId: p._id, status: "RESERVED", reservationId: selectedReservation._id }
: { productId: p._id, status: "AVAILABLE" }, { $set: { status: "DELIVERED", orderId, deliveredAt: now }, $unset: { reservationId: 1 } }, { session, new: true, sort: { _id: 1 } }).select("+encryptedContent")
            if (!item)
              throw new TRPCError({ code: "CONFLICT", message: `Sản phẩm ${p.name} không đủ hàng` })
            if (item.batchId) {
              const batch = await MarketStockBatch.findOne({ _id: item.batchId, status: "ACTIVE" }).session(session)
              if (!batch)
                throw new TRPCError({ code: "CONFLICT", message: "Lô hàng đã bị cách ly" })
            }
            items.push(item)
          }
          const lines = items.map((item, j) => `${j + 1}. ${decryptValue(item.encryptedContent)}`)
          if (lines.some(s => s.endsWith("undefined")))
            throw new Error("STOCK_DECRYPT_FAILED")
          order.encryptedDelivery = encryptValue(lines.join("\n"))
          order.status = "DELIVERED"
          order.deliveredAt = now
          order.reviewDeadlineAt = escrowDeadline(now, escrowPolicy.reviewHours)
          order.paymentStatus = "CHARGED"
          walletReservations[`balanceReservations.${referenceId}`] = { amount: total, status: "consumed", createdAt: now, updatedAt: now }
          instantAmount += total
        }
        else {
          if (p.deliveryMode === "SUPPLIER_API") {
            // Even if a bad legacy product is somehow marked SUPPLIER_API, never
            // route a Seller-owned product into Admin's supplier purchasing worker.
            const originStore = shopById.get(String(p.storeId))
            if (!originStore || !canPurchaseSupplierProduct({
              storeSlug: originStore.slug,
              deliveryMode: p.deliveryMode, storeType: originStore.ownerType,
              ownerMatches: String(p.storeId) === String(originStore._id)
            }))
              throw new TRPCError({ code: "FORBIDDEN", message: "Chỉ gian hàng chính thức được bán hàng API" })
            if (process.env.MARKETPLACE_ENABLE_LIVE_API_PURCHASES !== "true" ||
              !(await MarketSupplierMapping.exists({ productId: p._id, active: true }).session(session))) {
              throw new TRPCError({ code: "PRECONDITION_FAILED", message: `API của ${p.name} chưa mở bán` })
            }
            order.status = "PROCESSING"
          }
          else {
            order.status = "AWAITING_SELLER"
            order.deadlineAt = new Date(now.getTime() + p.manualHours * 3600000)
          }
          order.paymentStatus = "RESERVED"
          walletReservations[`balanceReservations.${referenceId}`] = { amount: total, status: "reserved", createdAt: now, updatedAt: now }
          heldAmount += total
        }
        orders.push(order)
      }
      if (selectedReservation) {
const committed = await MarketStockReservation.updateOne({ _id: selectedReservation._id, status: "HELD", expiresAt: { $gt: now } }, { $set: { status: "CONSUMED", cartGroupId: groupId } }, { session })
        if (committed.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Giữ kho hết hạn trước thanh toán" })
      }
      if (selectedNegotiation) {
const committed = await MarketNegotiation.updateOne({ _id: selectedNegotiation._id, status: "ACCEPTED", expiresAt: { $gt: now }, cartGroupId: { $exists: false } }, { $set: { status: "PURCHASED", cartGroupId: groupId } }, { session })
        if (committed.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Giá thương lượng đã được sử dụng" })
      }
      if (selectedRecurringRun) {
const committed = await MarketRecurringRun.updateOne({ _id: selectedRecurringRun._id, buyerId, status: "DUE", cartGroupId: { $exists: false } }, { $set: { status: "PAID", cartGroupId: groupId } }, { session })
        if (committed.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Kỳ mua đã được thanh toán" })
      }
      if (selectedContract && selectedMilestone) {
const committed = await MarketMilestoneContract.updateOne({ _id: selectedContract._id, buyerId, status: "ACCEPTED", milestones: { $elemMatch: { _id: selectedMilestone._id, orderId: { $exists: false } } } }, { $set: { "milestones.$.orderId": orderIds[0] } }, { session })
        if (committed.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Mốc đã được thanh toán" })
      }
      if (selectedBundle) {
        if (discountTotal <= 0)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Combo không còn tạo ưu đãi" })
const reserved = await MarketBundle.updateOne({ _id: selectedBundle._id, active: true, usedCount: { $lt: selectedBundle.maxUses } }, { $inc: { usedCount: 1 } }, { session })
        if (reserved.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Combo vừa hết lượt ưu đãi" })
        await MarketBundleRedemption.create([{ bundleId: selectedBundle._id, buyerId, cartGroupId: groupId, discount: discountTotal }], { session })
      }
      if (selectedCampaign && flashPlan) {
        const qty = rows[0].quantity
        const committed = await MarketFlashCampaign.updateOne({
          _id: selectedCampaign._id, status: "ACTIVE",
          startsAt: { $lte: now }, endsAt: { $gt: now },
          usedUnits: { $lte: selectedCampaign.limitUnits - qty },
          usedBudget: { $lte: selectedCampaign.maxBudget - flashPlan.discount }
        }, { $inc: { usedUnits: qty, usedBudget: flashPlan.discount } }, { session })
        if (committed.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Flash Sale vừa hết lượt hoặc ngân sách" })
        const previous = await MarketFlashBuyerUsage.findOne({ campaignId: selectedCampaign._id, buyerId }).session(session)
        if (previous) {
          if (previous.units + qty > selectedCampaign.perBuyerLimit)
            throw new TRPCError({ code: "CONFLICT", message: "Đã vượt lượt mua cá nhân" })
          const changed = await MarketFlashBuyerUsage.updateOne({ _id: previous._id, units: previous.units }, { $inc: { units: qty } }, { session })
          if (changed.modifiedCount !== 1)
            throw new TRPCError({ code: "CONFLICT", message: "Lượt mua Flash Sale đang được cập nhật" })
        }
        else
          await MarketFlashBuyerUsage.create([{ campaignId: selectedCampaign._id, buyerId, units: qty }], { session })
      }
      if (selectedQuote) {
const locked = await MarketQuote.updateOne({ _id: selectedQuote._id, status: "ACCEPTED", cartGroupId: { $exists: false } }, { $set: { status: "PURCHASED", cartGroupId: groupId } }, { session })
        if (locked.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Báo giá đã được sử dụng" })
        await MarketBuyerRequest.updateOne({ _id: selectedQuote.requestId, status: "ACCEPTED" }, { $set: { status: "CLOSED" } }, { session })
      }
      if (selectedVoucher) {
        if (discountTotal <= 0)
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Voucher không làm giảm tổng tiền" })
const used = await MarketVoucher.updateOne({ _id: selectedVoucher._id, active: true, usedCount: { $lt: selectedVoucher.maxUses }, startsAt: { $lte: now }, endsAt: { $gt: now } }, { $inc: { usedCount: 1 } }, { session })
        if (used.modifiedCount !== 1)
          throw new TRPCError({ code: "CONFLICT", message: "Voucher vừa hết lượt" })
        await MarketVoucherRedemption.create([{ voucherId: selectedVoucher._id, buyerId, cartGroupId: groupId, discount: discountTotal }], { session })
      }
      // One atomic wallet mutation for the entire cart. The same transaction includes orders and stock.
      const changed = await User.updateOne({
        _id: buyerId,
        $expr: { $gte: [{ $subtract: [{ $ifNull: ["$money", 0] }, { $ifNull: ["$reservedMoney", 0] }] }, cartTotal] },
      }, { $inc: { money: -instantAmount, reservedMoney: heldAmount }, $set: walletReservations }, { session })
      if (changed.modifiedCount !== 1)
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Không đủ số dư để thanh toán toàn bộ giỏ hàng" })
      await MarketOrder.insertMany(orders, { session })
      await attributeAdConversions(orders, buyerId, session)
      const walletAfter = await User.findById(buyerId).select("money").session(session).lean()
await MarketCartGroup.create([{ _id: groupId, buyerId, idempotencyKey, cartFingerprint: fingerprint, voucherCode, campaignId: selectedCampaign ? selectedCampaign._id : undefined, bundleId: selectedBundle ? selectedBundle._id : undefined, negotiationId: selectedNegotiation ? selectedNegotiation._id : undefined, reservationId: selectedReservation ? selectedReservation._id : undefined, recurringRunId: selectedRecurringRun ? selectedRecurringRun._id : undefined, milestoneContractId: selectedContract ? selectedContract._id : undefined, milestoneId: selectedMilestone ? selectedMilestone._id : undefined, discountTotal, total: cartTotal, orderIds }], { session })
      if (instantAmount > 0 && walletAfter)
        await LogBalance.create([{
          userId: buyerId,
          moneyBefore: walletAfter.money + instantAmount, moneyChange: -instantAmount,
          moneyAfter: walletAfter.money, content: `Giỏ hàng Marketplace ${String(groupId)}`
        }], { session })
      return { groupId: String(groupId), orderIds: orderIds.map(String), total: cartTotal, discountTotal }
    })
  }
  catch (error) {
    // Two identical in-flight requests may race on the unique idempotency index.
    // If one committed, return THAT purchase; never run the cart again.
    if ((error as {
      code?: number
    }).code !== 11000)
      throw error
    const committed = await MarketCartGroup.findOne({ buyerId, idempotencyKey }).lean()
    if (!committed)
      throw error
    return assertSameCart(committed as unknown as IMarketCartGroup)
  }
  // Notification/realtime are best-effort AFTER committing the order. They
  // must never turn a successfully charged checkout into a client error.
  try {
    invalidateCurrentUser(String(buyerId))
    const updated = await User.findById(buyerId).select("money reservedMoney").lean()
    if (updated)
      emitToUser(buyerId, "balance:update", {
        money: updated.money,
        reservedMoney: updated.reservedMoney, availableMoney: updated.money - updated.reservedMoney
      })
  }
  catch { /* the order is already durable; the next read refreshes balance */ }
  void createForUser(buyerId, {
    type: "order", title: "Đặt giỏ hàng MMO thành công",
    content: `Mã nhóm đơn: ${result.groupId}. Theo dõi từng đơn tại lịch sử mua.`, link: "/customer/orders"
  }).catch(() => { })
  return result
}
