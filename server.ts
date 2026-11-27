/**
 * Custom Next.js server — Next.js + Socket.IO chung 1 process, 1 port.
 *
 * Production: `npm start` (tsx server.ts, NODE_ENV=production).
 * Dev có socket: `npm run dev:socket`. Dev UI thuần (Turbopack): `npm run dev`.
 *
 * ⚠ QUAN TRỌNG — thứ tự nạp env:
 *   tsx không tự load .env. Nạp env trước các dynamic import; JWT_SECRET được
 *   kiểm tra bắt buộc ngay khi custom server bắt đầu chạy và khi ký/xác minh JWT.
 *   Next.js chỉ import module khi build, không cần chứa khóa bí mật production.
 *
 *   Giải pháp:
 *     1. Static import DUY NHẤT @next/env (không phụ thuộc .env của ta).
 *     2. Gọi loadEnvConfig() ngay — nạp .env vào process.env.
 *     3. Dynamic import phần còn lại (next, socket, db) SAU khi env đã sẵn sàng.
 *
 * server.ts + src/socket/io.ts chỉ dùng RELATIVE import + npm package (không @/)
 * để tsx resolve được khi chạy ngoài bundler Next.
 */
import { createRequire } from "node:module"

const dev = process.env.NODE_ENV !== "production"

// @next/env là CommonJS — Node ESM không detect được named export qua static import.
// Dùng createRequire để load chắc chắn.
const require = createRequire(import.meta.url)
const { loadEnvConfig } = require("@next/env") as typeof import("@next/env")

// Nạp biến môi trường từ .env vào process.env NGAY, trước mọi import khác.
loadEnvConfig(process.cwd(), dev)

async function main() {
  // Environment has already been loaded. Fail closed BEFORE preparing Next.js.
  const { requireJwtSecret } = await import("./src/lib/jwt-secret")
  requireJwtSecret()
  const { createServer } = await import("node:http")
  const { default: next } = await import("next")
  const { initSocketIO } = await import("./src/socket/io")
  const { connectDB } = await import("./src/lib/db")

  const hostname = process.env.HOSTNAME || "0.0.0.0"
  const port = parseInt(process.env.PORT || "3667", 10)

  const app = next({ dev, hostname, port })
  const handle = app.getRequestHandler()

  await app.prepare()

  // Background workers are Node-only and must remain outside Next's Edge bundle.
  // Import them only after .env is loaded and Next has completed preparation.
  const { startCronEngine } = await import("./src/lib/cron-engine")
  const { startWebCreateWorker } = await import("./src/lib/web-create-worker")
  const { startHostingProvisionWorker } = await import("./src/lib/hosting-provision-worker")
  const { startVpsProvisionWorker } = await import("./src/lib/vps-provision-worker")
  const { startVpsActionWorker } = await import("./src/lib/vps-action-worker")
  const { startCampaignWorker } = await import("./src/services/campaign.service")
  // Only the designated worker node runs legacy singleton background tasks.
  // This prevents duplicate timers on each frontend. Failover still requires orchestrator.
  if (process.env.VNHOST_MULTI_NODE !== "true" || process.env.VNHOST_WORKER_NODE === "true") {
    await startCronEngine()
    await startWebCreateWorker()
    await startHostingProvisionWorker()
    await startVpsProvisionWorker()
    await startVpsActionWorker()
    startCampaignWorker()
    const { startMarketplaceRankingWorker } = await import("./src/features/marketplace/ranking-worker")
    startMarketplaceRankingWorker()
  } else {
    console.log("[workers] frontend-only node; background workers disabled")
  }

  const server = createServer((req, res) => {
    try {
      // Next.js RequestHandler's parsedUrl is optional. Let Next parse the
      // original req.url itself; constructing a partial URL object no longer
      // satisfies Next 16.4's full NextUrlWithParsedQuery contract and also
      // silently discards duplicate query parameters.
      Promise.resolve(handle(req, res)).catch((err) => {
        console.error("[server] unhandled Next request handler rejection", err)
        if (!res.headersSent) {
          res.statusCode = 500
          res.setHeader("Content-Type", "application/json; charset=utf-8")
          res.setHeader("Cache-Control", "no-store")
          res.end(JSON.stringify({ error: { message: "Lỗi xử lý request tại máy chủ VNHost" } }))
        } else if (!res.writableEnded) {
          res.end()
        }
      })
    } catch (err) {
      console.error("[server] request error", err)
      res.statusCode = 500
      res.setHeader("Content-Type", "application/json; charset=utf-8")
      res.setHeader("Cache-Control", "no-store")
      res.end(JSON.stringify({ error: { message: "Lỗi xử lý request tại máy chủ VNHost" } }))
    }
  })

  // Gắn Socket.IO vào cùng HTTP server (cùng port với Next).
  await initSocketIO(server)

  // Kết nối MongoDB sớm để socket verify được quyền sở hữu ticket (join_ticket).
  // Fail-soft: DB chưa lên → join_ticket từ chối (an toàn) cho tới khi reconnect.
  connectDB().catch((err) => {
    console.error("[server] initial DB connect failed (socket ticket-auth degraded)", err)
  })

  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port} (dev=${dev}) — socket attached`)
    // Uses the existing authenticated internal API. All external supplier
    // purchases remain idempotency-guarded by the MongoDB attempt lock.
    if (process.env.MARKETPLACE_WORKER_AUTO_START === "true" && (process.env.VNHOST_MULTI_NODE !== "true" || process.env.VNHOST_WORKER_NODE === "true")) {
      const token = process.env.MARKETPLACE_WORKER_TOKEN || ""
      if (token.length < 32) {
        console.error("[marketplace] Worker not started: MARKETPLACE_WORKER_TOKEN is missing")
        return
      }
      let inFlight = false
      async function tickMarketplace() {
        if (inFlight) return
        inFlight = true
        try {
          const res = await fetch(`http://127.0.0.1:${port}/api/internal/marketplace/process`, {
            method: "POST", headers: { Authorization: `Bearer ${token}` },
            cache: "no-store", signal: AbortSignal.timeout(180000),
          })
          if (!res.ok) console.error(`[marketplace] Worker returned HTTP ${res.status}`)
        } catch (error) {
          console.error("[marketplace] Worker request failed", error instanceof Error ? error.message : "unknown")
        } finally { inFlight = false }
      }
      const interval = setInterval(tickMarketplace, 30000)
      interval.unref()
      const first = setTimeout(tickMarketplace, 3000)
      first.unref()
      console.log("[marketplace] Automatic order, settlement and API worker enabled (30s)")
    }
  })
}

main().catch((err) => {
  console.error("[server] fatal startup error", err)
  process.exit(1)
})
