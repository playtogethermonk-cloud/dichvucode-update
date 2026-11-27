import { Types } from "mongoose"
import { TRPCError } from "@trpc/server"
import { connectDB } from "@/lib/db"
import { type SmmCustomerTier, type SmmTierDiscounts, assertTierDiscounts, effectiveMarkupBps } from "@/lib/smm/pricing"
import { SmmCustomerTier as SmmCustomerTierModel } from "@/models/smm-customer-tier.model"
import { SmmProvider } from "@/models/smm-provider.model"
import { User } from "@/models/user.model"

export async function getUserSmmTier(userId: string): Promise<SmmCustomerTier> {
  await connectDB()
  const row = await SmmCustomerTierModel.findOne({ userId: new Types.ObjectId(userId) }).select("tier").lean()
  return row?.tier ?? "STANDARD"
}
export function priceMarkupForTier(provider: { markupBps: number } & SmmTierDiscounts, tier: SmmCustomerTier): number {
  return effectiveMarkupBps(provider.markupBps, tier, provider)
}
export async function adminSetSmmTierDiscounts(
  providerId: string,
  values: Required<SmmTierDiscounts>
) {
  assertTierDiscounts(values)
  await connectDB()
  const p = await SmmProvider.findByIdAndUpdate(new Types.ObjectId(providerId), { $set: values }, { new: true }).lean()
  if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy NCC" })
  return { providerId: String(p._id), ...values }
}
export async function adminSetUserSmmTier(userId: string, tier: SmmCustomerTier, adminId: string) {
  await connectDB()
  if (!await User.exists({ _id: new Types.ObjectId(userId) })) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy khách hàng" })
  await SmmCustomerTierModel.updateOne({ userId: new Types.ObjectId(userId) }, {
    $set: { tier, updatedBy: new Types.ObjectId(adminId) },
    $setOnInsert: { userId: new Types.ObjectId(userId) },
  }, { upsert: true })
  return { userId, tier }
}
