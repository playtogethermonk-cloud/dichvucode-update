import { createHash } from "node:crypto"
import { TRPCError } from "@trpc/server"
import { Types } from "mongoose"
import { ApiOperation } from "@/models/api-operation.model"

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`
  }
  return JSON.stringify(value) ?? "null"
}

export function validateIdempotencyKey(value: string | null): string {
  const key = (value || "").trim()
  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Bắt buộc header Idempotency-Key (8–128 ký tự: chữ, số, ., _, :, -)" })
  }
  return key
}

export async function executeIdempotentServiceOperation<T extends Record<string, unknown>>(input: {
  credentialId: Types.ObjectId | string
  userId: Types.ObjectId | string
  idempotencyKey: string
  resourceType: "hosting" | "vps"
  resourceId: string
  action: "renew" | "cancel"
  request: Record<string, unknown>
  execute: () => Promise<T>
}): Promise<{ result: T; idempotent: boolean; operationId: string }> {
  const requestHash = createHash("sha256").update(stable({ resourceType: input.resourceType, resourceId: input.resourceId, action: input.action, request: input.request })).digest("hex")
  let operation: any
  try {
    operation = await ApiOperation.create({
      credentialId: input.credentialId,
      userId: input.userId,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      action: input.action,
      status: "processing",
    })
  } catch (error: any) {
    if (error?.code !== 11000) throw error
    operation = await ApiOperation.findOne({ credentialId: input.credentialId, idempotencyKey: input.idempotencyKey }).lean()
    if (!operation) throw new TRPCError({ code: "CONFLICT", message: "Idempotency key đã được sử dụng" })
    if (operation.requestHash !== requestHash) throw new TRPCError({ code: "CONFLICT", message: "Idempotency-Key đã được dùng với payload khác" })
    if (operation.status === "completed" && operation.result) {
      return { result: operation.result as T, idempotent: true, operationId: String(operation._id) }
    }
    if (operation.status === "failed") {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: operation.errorMessage || "Yêu cầu trước đó đã thất bại; hãy tạo Idempotency-Key mới sau khi xử lý lỗi" })
    }
    throw new TRPCError({ code: "CONFLICT", message: `Yêu cầu đang được xử lý hoặc cần đối soát (operationId: ${String(operation._id)})` })
  }

  try {
    const result = await input.execute()
    await ApiOperation.updateOne({ _id: operation._id, status: "processing" }, { $set: { status: "completed", result } })
    return { result, idempotent: false, operationId: String(operation._id) }
  } catch (error) {
    const knownNoSideEffectCodes = ["BAD_REQUEST", "UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "CONFLICT", "PRECONDITION_FAILED", "TOO_MANY_REQUESTS"]
    const explicitlyKnown = error instanceof TRPCError && (error.cause as any)?.outcomeKnown === true
    const definitelyNoSideEffect = explicitlyKnown || (error instanceof TRPCError && knownNoSideEffectCodes.includes(error.code))
    const status = definitelyNoSideEffect ? "failed" : "reconciliation_required"
    const message = (error instanceof Error ? error.message : "Operation failed").slice(0, 1000)
    await ApiOperation.updateOne({ _id: operation._id, status: "processing" }, { $set: { status, errorMessage: message } })
    if (definitelyNoSideEffect) throw error
    const code = error instanceof TRPCError ? error.code : "INTERNAL_SERVER_ERROR"
    throw new TRPCError({ code: code as any, message: `${message} (operationId: ${String(operation._id)}; cần kiểm tra trạng thái trước khi retry)` })
  }
}
