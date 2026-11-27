import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { canRequestSmmAftercare, smmAftercareWriteEnabled } from "../src/lib/smm/aftercare.ts"
const read = p => readFileSync(new URL(`../${p}`, import.meta.url), "utf8")
const eligible = { orderStatus: "PROCESSING", hasUpstreamId: true, qaSandbox: false, serviceCanCancel: true, serviceCanRefill: true }

test("cancel only for processing orders with upstream ID and supplier capability", () => {
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "CANCEL" }), true)
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "CANCEL", serviceCanCancel: false }), false)
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "CANCEL", orderStatus: "COMPLETED" }), false)
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "CANCEL", hasUpstreamId: false }), false)
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "CANCEL", qaSandbox: true }), false)
})
test("refill only for completed or partial real orders with upstream ID", () => {
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "REFILL", orderStatus: "COMPLETED" }), true)
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "REFILL", orderStatus: "PARTIAL" }), true)
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "REFILL", orderStatus: "PROCESSING" }), false)
  assert.equal(canRequestSmmAftercare({ ...eligible, kind: "REFILL", orderStatus: "COMPLETED", serviceCanRefill: false }), false)
})
test("aftercare writes require explicit flag and live mode", () => {
  assert.equal(smmAftercareWriteEnabled("live", "true"), true)
  assert.equal(smmAftercareWriteEnabled("mock", "true"), false)
  assert.equal(smmAftercareWriteEnabled("live", "false"), false)
  assert.equal(smmAftercareWriteEnabled(undefined, undefined), false)
})
test("server persists approval and outbound outbox atomically, without direct supplier HTTP or money mutations", () => {
  const service = read("src/services/smm/aftercare.service.ts")
  const model = read("src/models/smm-aftercare-request.model.ts")
  const router = read("src/trpc/routers/smm.router.ts")
  assert.match(model, /partialFilterExpression: \{ status: "PENDING" \}/)
  assert.match(service, /SmmAftercareRequest\.create/)
  assert.match(service, /SmmAftercareRequest\.findOne\(\{ _id: requestId, status: "PENDING" \}/)
  assert.match(service, /SmmLiveAftercareDispatch\.create\(/)
  assert.doesNotMatch(service, /callSmmProvider|SmmWalletOperation|LogBalance|reserveBalance|refundBalance/)
  assert.match(router, /requestAftercare: protectedProcedure/)
  assert.match(read(".env.example"), /SMM_AFTERCARE_REQUESTS_ENABLED=false/)
})
