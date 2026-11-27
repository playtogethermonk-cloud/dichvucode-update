import type { NextRequest } from "next/server"
import { TRPCError } from "@trpc/server"
import { isValidObjectId } from "@/lib/encryption"
import { connectDB } from "@/lib/db"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { ApiOperation } from "@/models/api-operation.model"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withApiAuth(async (req: NextRequest, ctx) => {
  await connectDB()
  const id = decodeURIComponent(new URL(req.url).pathname.split("/").filter(Boolean).at(-1) || "")
  if (!isValidObjectId(id)) throw new TRPCError({ code: "BAD_REQUEST", message: "Operation ID không hợp lệ" })
  const operation = await ApiOperation.findOne({ _id: id, credentialId: ctx.credentialId, userId: ctx.userId }).select("resourceType resourceId action status result errorMessage createdAt updatedAt").lean() as any
  if (!operation) throw new TRPCError({ code: "NOT_FOUND", message: "Không tìm thấy operation" })
  const requiredScope = `${operation.resourceType}:read`
  const writeScope = `${operation.resourceType}:write`
  if (!ctx.scopes.includes("*") && !ctx.scopes.includes(requiredScope) && !ctx.scopes.includes(writeScope)) {
    throw new TRPCError({ code: "FORBIDDEN", message: `Thiếu scope: ${requiredScope} hoặc ${writeScope}` })
  }
  return apiSuccess({ id: String(operation._id), resourceType: operation.resourceType, resourceId: operation.resourceId, action: operation.action, status: operation.status, result: operation.result, errorMessage: operation.errorMessage, createdAt: operation.createdAt, updatedAt: operation.updatedAt }, { requestId: ctx.requestId })
})
