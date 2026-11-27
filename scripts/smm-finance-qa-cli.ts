/** Manual staging-only QA. NEVER a Cron, route, server action or production worker. */
import mongoose from "mongoose"
import { qaReserveSmmOrder, qaResolveSmmReservation, qaFinishSmmOrder } from "../src/services/smm/staging-finance.service"

async function main() {
  const [action, ...params] = process.argv.slice(2)
  if (!action || action === "help") {
    console.log(`SMM MongoDB staging QA (will mutate isolated staging wallet):
 reserve USER_ID SERVICE_ID HTTPS_LINK QUANTITY IDEMPOTENCY_KEY
 capture USER_ID ORDER_ID
 release USER_ID ORDER_ID
 complete USER_ID ORDER_ID
 cancel USER_ID ORDER_ID REFUND_VND
 partial USER_ID ORDER_ID REFUND_VND
Requires NODE_ENV=development, SMM_MODE=mock, SMM_CHECKOUT_ENABLED=false,
SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT,
SMM_FINANCE_STAGING_DB_NAME=<exact isolated staging database name>,
MONGODB_URI=<isolated replica set connection>.
No provider writes are possible. NEVER use with real users or money.`)
    return
  }
  if (process.env.NODE_ENV === "production" || process.env.SMM_MODE !== "mock" ||
      process.env.SMM_FINANCE_QA_ENABLED !== "STAGING_ONLY_I_ACCEPT") {
    throw new Error("CLI chỉ được phép thao tác khi QA staging được xác nhận")
  }
  let result: unknown
  if (action === "reserve" && params.length === 5) {
    const quantity = Number(params[3])
    result = await qaReserveSmmOrder({ userId: params[0], serviceId: params[1],
      targetLink: params[2], quantity, clientIdempotencyKey: params[4] })
  } else if (action === "capture" && params.length === 2) {
    result = await qaResolveSmmReservation(params[0], params[1], "CAPTURE")
  } else if (action === "release" && params.length === 2) {
    result = await qaResolveSmmReservation(params[0], params[1], "RELEASE")
  } else if (action === "complete" && params.length === 2) {
    result = await qaFinishSmmOrder(params[0], params[1], "COMPLETED", 0)
  } else if (action === "cancel" && params.length === 3) {
    result = await qaFinishSmmOrder(params[0], params[1], "CANCELED", Number(params[2]))
  } else if (action === "partial" && params.length === 3) {
    result = await qaFinishSmmOrder(params[0], params[1], "PARTIAL", Number(params[2]))
  } else throw new Error("Tham số CLI không hợp lệ; chạy lệnh help để xem hướng dẫn")
  console.log(JSON.stringify(result, null, 2))
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "Lỗi QA")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
