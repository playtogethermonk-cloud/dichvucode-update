/** Seller-only image upload; the browser previews locally and sends bytes only on Save. */
import { NextResponse } from "next/server"
import { randomBytes } from "node:crypto"
import { cookies } from "next/headers"
import { verifyBrowserToken } from "@/services/auth.service"
import { User } from "@/models/user.model"
import { MarketStore } from "@/features/marketplace/models"
import { connectDB } from "@/lib/db"
import { putObject } from "@/services/storage.service"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
export const runtime = "nodejs"
const MAX = 4 * 1024 * 1024
function detect(buf: Buffer) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return { mime: "image/png", ext: "png" }
  if (buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255)
    return { mime: "image/jpeg", ext: "jpg" }
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP")
    return { mime: "image/webp", ext: "webp" }
  return null
}
export async function POST(req: Request) {
  try {
    const token = (await cookies()).get("token")?.value
    const claims = token ? await verifyBrowserToken(token) : null
    if (!claims?.sub)
      return NextResponse.json({ error: "Cần đăng nhập" }, { status: 401 })
    await connectDB()
    const user = await User.findById(claims.sub).select("_id banned").lean()
    if (!user || user.banned === 1)
      return NextResponse.json({ error: "Tài khoản không hợp lệ" }, { status: 403 })
    await consumeRateLimit(mutationLimiter, composeKey("market.store.media", String(user._id)), "store image upload")
    const store = await MarketStore.findOne({ ownerId: user._id, ownerType: "SELLER", status: "ACTIVE" }).select("_id").lean()
    if (!store)
      return NextResponse.json({ error: "Chỉ chủ gian hàng được tải ảnh" }, { status: 403 })
    const form = await req.formData()
    const file = form.get("image"), kind = form.get("kind")
    if (kind !== "logo" && kind !== "banner")
      return NextResponse.json({ error: "Loại ảnh không hợp lệ" }, { status: 400 })
    if (!(file instanceof File) || file.size < 8 || file.size > MAX)
      return NextResponse.json({ error: "Ảnh phải nhỏ hơn 4MB" }, { status: 400 })
    const bytes = Buffer.from(await file.arrayBuffer()), type = detect(bytes)
    if (!type || type.mime !== file.type)
      return NextResponse.json({ error: "Chỉ chấp nhận ảnh PNG/JPEG/WebP hợp lệ" }, { status: 400 })
    const key = `${String(store._id)}-${kind}-${randomBytes(16).toString("hex")}.${type.ext}`
    const url = await putObject({ buffer: bytes, bucket: "marketplace-store", key, contentType: type.mime })
    if (!url.startsWith("https://") && !url.startsWith("/uploads/marketplace-store/"))
      return NextResponse.json({ error: "Kho lưu trữ đám mây chưa có URL công khai hợp lệ" }, { status: 503 })
    return NextResponse.json({ url })
  }
  catch {
    return NextResponse.json({ error: "Không thể lưu ảnh. Vui lòng kiểm tra cấu hình bộ nhớ." }, { status: 500 })
  }
}
