import { randomBytes } from "node:crypto"
import { mkdir, open, rename, unlink } from "node:fs/promises"
import path from "node:path"
import { NextResponse } from "next/server"
import { verifyBrowserToken } from "@/services/auth.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

function detectImage(buffer: Buffer): { ext: string; mime: string } | null {
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return { ext: "png", mime: "image/png" }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  )
    return { ext: "jpg", mime: "image/jpeg" }
  if (
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString("ascii") === "GIF87a" ||
      buffer.subarray(0, 6).toString("ascii") === "GIF89a")
  )
    return { ext: "gif", mime: "image/gif" }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return { ext: "webp", mime: "image/webp" }
  return null
}

async function assertAdmin(req: Request): Promise<NextResponse | null> {
  const cookie = req.headers.get("cookie") || ""
  const match = /(?:^|;\s*)token=([^;]+)/.exec(cookie)
  if (!match) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const claims = await verifyBrowserToken(decodeURIComponent(match[1]))
  if (!claims?.sub) return NextResponse.json({ error: "Invalid token" }, { status: 401 })
  if (claims.admin !== 1) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return null
}

export async function POST(request: Request) {
  const authError = await assertAdmin(request)
  if (authError) return authError

  let temporaryPath = ""
  try {
    const formData = await request.formData()
    const file = formData.get("image")
    if (!(file instanceof Blob)) {
      return NextResponse.json(
        { error: "Vui lòng chọn tệp ảnh để tải lên" },
        { status: 400 }
      )
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Dung lượng ảnh tối đa là 5MB" },
        { status: 400 }
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const detected = detectImage(buffer)
    if (!detected) {
      return NextResponse.json(
        { error: "Định dạng ảnh không được hỗ trợ (chỉ nhận PNG, JPG, GIF, WEBP)" },
        { status: 400 }
      )
    }

    const uploadDir = path.join(process.cwd(), "public", "os", "os_images")
    await mkdir(uploadDir, { recursive: true })

    const token = randomBytes(16).toString("hex")
    const filename = `${Date.now()}-${token}.${detected.ext}`
    temporaryPath = path.join(uploadDir, `.${filename}.tmp`)
    const targetPath = path.join(uploadDir, filename)

    const handle = await open(temporaryPath, "w")
    try {
      await handle.writeFile(buffer)
      await handle.sync()
    } finally {
      await handle.close()
    }

    await rename(temporaryPath, targetPath)
    temporaryPath = ""

    return NextResponse.json({
      success: true,
      url: `/os/os_images/${filename}`,
      msg: "Tải ảnh thành công",
    })
  } catch (error) {
    if (temporaryPath) await unlink(temporaryPath).catch(() => {})
    const msg = error instanceof Error ? error.message : "Không thể tải ảnh OS"
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
