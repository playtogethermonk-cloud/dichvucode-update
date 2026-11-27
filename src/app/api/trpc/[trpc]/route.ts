import { fetchRequestHandler } from "@trpc/server/adapters/fetch"
import { randomUUID } from "node:crypto"
import { createTRPCContext } from "@/trpc/init"
import { appRouter } from "@/trpc/routers/_app"
import { logger } from "@/lib/logger"
import { readLimiter, consumeRateLimit, composeKey } from "@/lib/rate-limit"

/**
 * Mark route as Node.js runtime — cần cho Mongoose, bcryptjs, jsonwebtoken.
 * (Edge runtime không hỗ trợ.)
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const handler = async (req: Request) => {
  const requestId = req.headers.get("x-vnhost-request-id") || randomUUID()
  const startedAt = Date.now()
  // Outer-layer rate limit theo IP — chống flood ngay từ HTTP edge
  const ip =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "anonymous"

  try {
    await consumeRateLimit(readLimiter, composeKey("trpc:edge", ip), "trpc-edge")
  } catch {
    return new Response(
      JSON.stringify({ error: { message: "Quá nhiều yêu cầu. Thử lại sau." } }),
      { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60" } }
    )
  }

  try {
    return await fetchRequestHandler({
      endpoint: "/api/trpc",
      req,
      router: appRouter,
      createContext: () => createTRPCContext({ headers: req.headers }),
      onError({ error, path, type }) {
        if (error.code === "INTERNAL_SERVER_ERROR" || path === "hosting.action") {
          logger.error("tRPC procedure error", error, {
            module: "trpc",
            path,
            type,
            requestId,
            durationMs: Date.now() - startedAt,
          })
        } else if (error.code !== "UNAUTHORIZED" && error.code !== "FORBIDDEN" && error.code !== "BAD_REQUEST" && error.code !== "NOT_FOUND") {
          logger.warn("tRPC error", { module: "trpc", path, type, code: error.code, message: error.message })
        }
      },
      responseMeta() {
        return {
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "X-VNHost-Request-Id": requestId,
          },
        }
      },
    })
  } catch (err: any) {
    logger.error("tRPC unhandled fetch request handler error", err, {
      module: "trpc",
      requestId,
      durationMs: Date.now() - startedAt,
    })
    return new Response(
      JSON.stringify([{ error: { json: { message: err?.message || "Đã xảy ra lỗi hệ thống", code: -32603 } } }]),
      { status: 500, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-VNHost-Request-Id": requestId } }
    )
  }
}

export { handler as GET, handler as POST }
