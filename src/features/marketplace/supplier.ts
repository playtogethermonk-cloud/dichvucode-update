import { assertPublicSupplierHost, requestSupplierJson } from "@/features/marketplace/supplier-network.mjs"
/** Admin-managed ShopClone7 provider adapter; URLs are stored in MongoDB, not .env. */
import { Schema, type Document } from "mongoose"
import { registerModel } from "@/lib/register-model"
import { decryptValue } from "@/lib/encryption"
import { TRPCError } from "@trpc/server"

export interface IMarketSupplier extends Document {
  name: string
  origin: string
  encryptedApiKey: string
  active: boolean
  createdAt: Date
  createdBy?: import("mongoose").Types.ObjectId
  updatedBy?: import("mongoose").Types.ObjectId
  lastSyncAttemptAt?: Date
}
const schema = new Schema<IMarketSupplier>({
  name: { type: String, required: true, maxlength: 100 },
  origin: { type: String, required: true, maxlength: 255 },
  encryptedApiKey: { type: String, required: true, select: false },
  active: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, ref: "User" },
  updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  lastSyncAttemptAt: Date,
}, { timestamps: true, versionKey: false })
schema.index({ createdAt: -1 })
export const MarketSupplier = registerModel<IMarketSupplier>("MarketplaceSupplier", schema)

export function validateSupplierOrigin(value: string) {
  let u: URL
  try { u = new URL(value.trim()) }
  catch { throw new TRPCError({ code: "BAD_REQUEST", message: "URL nhà cung cấp không hợp lệ" }) }
  // A provider is an HTTPS ORIGIN, never a URL including credentials, arbitrary
  // endpoints, a custom port, fragments or query strings.
  if (u.protocol !== "https:" || !u.hostname || u.username || u.password || u.port ||
      u.pathname !== "/" || u.search || u.hash || value.length > 255) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Nhập URL gốc HTTPS, ví dụ https://shop.example.com" })
  }
  return u.origin
}

export async function readShopclone7(supplier: IMarketSupplier, endpoint: "profile.php" | "products.php") {
  const origin = validateSupplierOrigin(supplier.origin)
  try { await assertPublicSupplierHost(origin) }
  catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Domain API phải phân giải đến địa chỉ công khai hợp lệ" }) }
  const key = decryptValue(supplier.encryptedApiKey)
  if (!key) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "API Key không thể giải mã" })
  const url = new URL(`/api/${endpoint}`, origin)
  url.searchParams.set("api_key", key)
  let response: { status: number; data: any }
  try { response = await requestSupplierJson(url.toString(), { method: "GET", timeoutMs: 10000, maxBytes: 2_000_000 }) }
  catch { throw new TRPCError({ code: "BAD_GATEWAY", message: "Không thể kết nối hoặc đọc JSON từ nhà cung cấp" }) }
  if (response.status !== 200 || response.data?.status !== "success")
    throw new TRPCError({ code: "BAD_GATEWAY", message: `API không trả thành công (HTTP ${response.status})` })
  return response.data
}
