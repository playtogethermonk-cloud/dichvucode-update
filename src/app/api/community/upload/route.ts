import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { randomBytes } from "node:crypto"
import { verifyBrowserToken } from "@/services/auth.service"
import { connectDB } from "@/lib/db"
import { User } from "@/models/user.model"
import { ForumSettings, ForumAttachment } from "@/features/community/models"
import { scanMarketOrderImage } from "@/features/marketplace/attachment-antivirus.mjs"
import { putObject } from "@/services/storage.service"
import { consumeRateLimit, mutationLimiter, composeKey } from "@/lib/rate-limit"
export const runtime = "nodejs"
export async function POST(req: Request) {
  try {
    const token = (await cookies()).get("token")?.value, claims = token ? await verifyBrowserToken(token) : null
    if (!claims?.sub)
      return NextResponse.json({ error: "Cần đăng nhập" }, { status: 401 })
    await connectDB()
    const user = await User.findById(claims.sub).select("_id banned").lean()
    if (!user || user.banned === 1)
      return NextResponse.json({ error: "Tài khoản không hợp lệ" }, { status: 403 })
    const config = await ForumSettings.findOne({ key: "global" }).select("enabled postingEnabled allowImages").lean()
    if (!config?.enabled || !config.postingEnabled || !config.allowImages)
      return NextResponse.json({ error: "Diễn đàn chưa cho phép tải ảnh" }, { status: 403 })
    await consumeRateLimit(mutationLimiter, composeKey("forum.image", String(user._id)), "forum image upload")
    const form = await req.formData(), file = form.get("image")
    if (!(file instanceof File) || file.size < 8 || file.size > 512 * 1024)
      return NextResponse.json({ error: "Ảnh tối đa 512 KB" }, { status: 400 })
    const bytes = Buffer.from(await file.arrayBuffer())
const format = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? { mime: "image/png",
      ext: "png" } : bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? { mime: "image/jpeg",
      ext: "jpg" } : bytes.length >= 12 && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8,
      12).toString() === "WEBP" ? { mime: "image/webp", ext: "webp" } : null
    if (!format || file.type !== format.mime)
      return NextResponse.json({ error: "Chỉ hỗ trợ PNG/JPEG/WebP hợp lệ" }, { status: 400 })
    await scanMarketOrderImage(bytes) // fail closed if ClamAV is unavailable
    const key = `${user._id}-${randomBytes(18).toString("hex")}.${format.ext}`
    const url = await putObject({ buffer: bytes, bucket: "community", key, contentType: format.mime })
    if (!url.startsWith("https://") && !url.startsWith("/uploads/community/"))
      return NextResponse.json({ error: "Kho lưu trữ chưa có URL hợp lệ" }, { status: 503 })
    const attachment = await ForumAttachment.create({ ownerId: user._id, url, storageKey: key, mime: format.mime, size: bytes.length, status: "STAGED" })
    return NextResponse.json({ id: String(attachment._id), url })
  }
  catch {
    return NextResponse.json({ error: "Tải ảnh thất bại; cần ClamAV và storage đúng cấu hình" }, { status: 503 })
  }
}
