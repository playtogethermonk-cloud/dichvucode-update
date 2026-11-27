/**
 * POST /api/agency/get-token
 *
 * Đổi `api-username` + `api-app` + `api-secret` thành JWT 8h (`auth-token`).
 *
 * Idempotent: trong cùng 1 cửa sổ TTL, gọi nhiều lần trả lại cùng token.
 *
 * Response:
 *   { error: 0, "auth-token": "<JWT>", "expires-in": 28800 }
 */
import type { NextRequest } from "next/server"
import { TRPCError } from "@trpc/server"
import { withApiPublic, getClientIp } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { consumeApiTokenLimit } from "@/lib/api-rate-limit"
import { getOrIssueCredentialToken } from "@/services/api-credential.service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = withApiPublic(async (req: NextRequest, requestId) => {
  const ip = getClientIp(req)
  await consumeApiTokenLimit(ip)

  const apiUsername = (req.headers.get("api-username") || "").trim()
  const apiApp = (req.headers.get("api-app") || "").trim()
  const apiSecret = (req.headers.get("api-secret") || "").trim()
  if (!apiUsername || !apiApp || !apiSecret) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Yêu cầu đủ api-username, api-app và api-secret" })
  }
  const result = await getOrIssueCredentialToken({ apiUsername, apiApp, apiSecret, ip })
  return apiSuccess(
    {
      "auth-token": result.token,
      "expires-in": result.expiresIn,
      "expires-at": result.expiresAt.toISOString(),
      "api-username": result.apiUsername,
      "api-app": result.apiApp,
    },
    { requestId }
  )
})
