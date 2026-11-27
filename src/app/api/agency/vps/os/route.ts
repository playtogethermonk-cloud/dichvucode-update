/** GET /api/agency/vps/os — danh sách OS được công bố trong catalogue VNHost. */
import type { NextRequest } from "next/server"
import { withApiAuth } from "@/lib/api-handler"
import { apiSuccess } from "@/lib/api-response"
import { VPS_OS_LIST } from "@/lib/vps-catalog"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const GET = withApiAuth(async (_req: NextRequest, ctx) => {
  return apiSuccess({ items: VPS_OS_LIST }, { requestId: ctx.requestId })
}, { scope: "vps:read" })
