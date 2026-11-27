import { Types } from "mongoose"
import { connectDB } from "@/lib/db"
import { decimalUnits } from "@/lib/smm/core"
import { type SmmDisplayCurrency } from "@/lib/smm/currency"
import { SmmDisplayRate } from "@/models/smm-display-rate.model"
export async function listSmmDisplayRates(forAdmin = false) {
  await connectDB()
  const rows = await SmmDisplayRate.find(forAdmin ? {} : { enabled: true })
    .select("currency fxVndPerCurrency enabled updatedAt").sort({ currency: 1 }).lean()
  return rows.map(r => ({ currency: r.currency, fxVndPerCurrency: r.fxVndPerCurrency, enabled: r.enabled }))
}
export async function adminSetSmmDisplayRate(input: {
  currency: SmmDisplayCurrency; fxVndPerCurrency: string; enabled: boolean
}, adminId: string) {
  if (decimalUnits(input.fxVndPerCurrency) <= 0n) throw new Error("Tỷ giá phải lớn hơn 0")
  await connectDB()
  await SmmDisplayRate.updateOne({ currency: input.currency }, {
    $set: { fxVndPerCurrency: input.fxVndPerCurrency, enabled: input.enabled, updatedBy: new Types.ObjectId(adminId) },
    $setOnInsert: { currency: input.currency },
  }, { upsert: true })
  return { ...input }
}
