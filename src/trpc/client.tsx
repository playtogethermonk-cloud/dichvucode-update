"use client"

import type { QueryClient } from "@tanstack/react-query"
import { QueryClientProvider } from "@tanstack/react-query"
import { createTRPCClient, httpBatchLink } from "@trpc/client"
import { createTRPCContext } from "@trpc/tanstack-react-query"
import { useState } from "react"
import superjson from "superjson"
import { makeQueryClient } from "./query-client"
import type { AppRouter } from "./routers/_app"
import { AiChatWidget } from "@/components/ai/AiChatWidget"
import { SocketProvider } from "@/components/realtime/SocketProvider"
import { RealtimeBridge } from "@/components/realtime/RealtimeBridge"

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>()

let browserQueryClient: QueryClient
function getQueryClient() {
  if (typeof window === "undefined") {
    return makeQueryClient()
  }
  if (!browserQueryClient) browserQueryClient = makeQueryClient()
  return browserQueryClient
}

function getUrl() {
  const base = (() => {
    if (typeof window !== "undefined") return ""
    if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
    return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3667"
  })()
  return `${base}/api/trpc`
}

export function TRPCReactProvider(props: { children: React.ReactNode }) {
  const queryClient = getQueryClient()

  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [
        httpBatchLink({
          url: getUrl(),
          transformer: superjson,
          async fetch(url, options) {
            const requestId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2)}`
            const requestHeaders = new Headers(options?.headers)
            requestHeaders.set("x-vnhost-request-id", requestId)
            const response = await fetch(url, { ...options, headers: requestHeaders, credentials: "include" })
            const contentType = response.headers.get("content-type") || ""
            // Only inspect non-JSON responses (or failed responses mislabeled by
            // a reverse proxy) to avoid copying ordinary tRPC payloads.
            if (contentType.toLowerCase().includes("application/json") && response.ok) return response

            // A reverse proxy, auth redirect, or Next.js error page can return
            // HTML to a tRPC request. Convert it to a structured tRPC error so
            // the UI shows a useful diagnostic instead of `Unexpected token '<'`.
            const sample = (await response.clone().text().catch(() => "")).trimStart().slice(0, 160).toLowerCase()
            const isHtml = contentType.toLowerCase().includes("text/html") ||
              sample.startsWith("<!doctype html") || sample.startsWith("<html") ||
              sample.startsWith("<head") || sample.startsWith("<body")
            if (!isHtml) return response

            const requestPath = String(url).split("?")[0].slice(0, 120)
            const message = `Máy chủ API trả về trang HTML thay vì JSON (HTTP ${response.status}, ${requestPath}, mã ${requestId}). Thao tác chưa được xác nhận thành công; dùng mã này để tra log máy chủ.`
            const lastSegment = requestPath.split("/").pop() || ""
            const batchCount = Math.max(1, lastSegment.split(",").length)
            const errorPayload = Array.from({ length: batchCount }, () => ({
              error: {
                json: {
                  message,
                  code: -32603,
                  data: {
                    code: "INTERNAL_SERVER_ERROR",
                    httpStatus: 502,
                    path: requestPath,
                  },
                },
              },
            }))
            return new Response(JSON.stringify(errorPayload), {
              status: 502,
              headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
            })
          },
        }),
      ],
    }),
  )

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <SocketProvider>
          <RealtimeBridge />
          {props.children}
          <AiChatWidget />
        </SocketProvider>
      </TRPCProvider>
    </QueryClientProvider>
  )
}
