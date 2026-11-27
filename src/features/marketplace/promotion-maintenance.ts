/** Worker operations: expiry and one-time Premium renewal reminders.
 * Never charges the Seller or renews a plan without new manual Admin approval.
 */
import { Schema, type Document, type Types } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { MarketPromotionRequest } from "@/features/marketplace/promotion-models"
import { createForUser } from "@/services/notification.service"
interface IPremiumNotice extends Document {
  promotionId: Types.ObjectId
  kind: "EXPIRING"
  createdAt: Date
}
const schema = new Schema<IPremiumNotice>({
  promotionId: { type: Schema.Types.ObjectId, required: true }, kind: { type: String, required: true, enum: ["EXPIRING"] },
}, { timestamps: { createdAt: true, updatedAt: false }, versionKey: false })
schema.index({ promotionId: 1, kind: 1 }, { unique: true })
export const MarketPremiumReminder = registerModel<IPremiumNotice>("MarketplacePremiumReminder", schema)
export async function processPremiumMaintenance() {
  const now = new Date(), soon = new Date(now.getTime() + 72 * 3600000)
  const expired = await MarketPromotionRequest.updateMany({ status: "ACTIVE", endsAt: { $lte: now } }, { $set: { status: "EXPIRED" } })
  const due = await MarketPromotionRequest.find({ type: "SELLER_PREMIUM", status: "ACTIVE", endsAt: { $gt: now, $lte: soon } })
    .sort({ endsAt: 1 }).limit(30).select("_id sellerId endsAt").lean()
  let notices = 0
  for (const r of due) {
    try {
      await MarketPremiumReminder.create({ promotionId: r._id, kind: "EXPIRING" })
    }
    catch (e) {
      if ((e as {
        code?: number
      }).code === 11000)
        continue
      throw e
    }
    try {
      await createForUser(r.sellerId, {
        type: "system", title: "Gói Seller Premium sắp hết hạn",
        content: `Gói Premium hết hạn ${r.endsAt?.toLocaleString("vi-VN")}. Nếu muốn gia hạn, gửi yêu cầu mới để Admin đối soát khoản chuyển khoản.`, link: "/seller/promotions"
      })
      notices++
    }
    catch { /* A failed notification cannot renew, charge or change a benefit. */ }
  }
  return { expired: expired.modifiedCount, notices }
}
