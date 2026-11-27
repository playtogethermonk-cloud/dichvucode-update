import type { NextRequest } from "next/server"
import { timingSafeEqual } from "node:crypto"
import { connectDB } from "@/lib/db"
import { getCronSecretRaw } from "@/services/security-settings.service"
import { runApiWebhookDeliveryBatch } from "@/services/api-webhook.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function secretMatches(expected: string, provided: string) {
  const a = Buffer.from(expected)
  const b = Buffer.from(provided)
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b)
}

export async function POST(req: NextRequest) {
  await connectDB()
  const expected = await getCronSecretRaw()
  const provided = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || ""
  if (!expected || !secretMatches(expected, provided)) return Response.json({ error: 401, message: "Unauthorized" }, { status: 401 })
  const limit = Math.max(1, Math.min(100, Number(req.nextUrl.searchParams.get("limit") || 50)))
  const result = await runApiWebhookDeliveryBatch(limit)
  return Response.json({ error: 0, data: result })
}
