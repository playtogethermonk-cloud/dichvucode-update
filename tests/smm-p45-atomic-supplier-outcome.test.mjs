import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const service = readFileSync(new URL("../src/services/smm/live-checkout.service.ts", import.meta.url), "utf8")
const ci = readFileSync(new URL("../scripts/smm-p45-wallet-interop-ci.ts", import.meta.url), "utf8")
const begin = service.indexOf("export async function persistLiveSmmSupplierOutcome(")
const end = service.indexOf("/** Worker processes ONE existing outbox item", begin)
const workerBegin = service.indexOf("export async function runOneLiveSmmDispatch()", end)
const helper = service.slice(begin, end)
const worker = service.slice(workerBegin)

test("P45.9 persists provider reply and canonical order inside SAME MongoDB transaction", () => {
  assert.ok(begin > 0 && end > begin)
  assert.match(helper, /const session = await mongoose\.startSession\(\)/)
  assert.match(helper, /await session\.withTransaction\(async \(\) => \{/)
  assert.match(helper, /SmmLiveDispatch\.findOne\(\{/)
  assert.match(helper, /state: "CLAIMED", claimToken: input\.claimToken/)
  assert.match(helper, /SmmOrder\.findOne\(\{/)
  assert.match(helper, /status: "SUBMITTING"/)
  assert.match(helper, /qaSandbox: false/)
  assert.match(helper, /upstreamOrderId: \{ \$exists: false \}/)
  assert.match(helper, /await order\.save\(\{ session \}\)/)
  assert.match(helper, /await dispatch\.save\(\{ session \}\)/)
  assert.match(helper, /readConcern: \{ level: "snapshot" \}, writeConcern: \{ w: "majority" \}/)
  assert.doesNotMatch(helper, /sendLiveProviderWrite\(/)
})

test("P45.9 UNKNOWN and ACCEPTED cannot partially persist, retry add or overwrite admin decision", () => {
  assert.match(helper, /dispatch\.state = "UNKNOWN"/)
  assert.match(helper, /order\.status = "UNKNOWN_UPSTREAM"/)
  assert.match(helper, /order\.pollPausedForReview = true/)
  assert.match(helper, /dispatch\.state = "UPSTREAM_ACCEPTED"/)
  assert.match(helper, /dispatch\.upstreamOrderId = input\.result\.orderId/)
  assert.match(helper, /order\.upstreamOrderId = input\.result\.orderId/)
  assert.match(helper, /Phiếu NCC đã được đối soát hoặc thay đổi/)
  assert.match(worker, /await persistLiveSmmSupplierOutcome\(\{/)
  assert.doesNotMatch(worker, /SmmLiveDispatch\.updateOne\(/)
  assert.doesNotMatch(worker, /SmmOrder\.updateOne\(/)
  assert.doesNotMatch(worker, /retry.*sendLiveProviderWrite/)
})

test("P45.9 MongoDB CI exercises ACCEPTED, UNKNOWN, duplicate supplier IDs and no money mutation", () => {
  assert.match(ci, /persistLiveSmmSupplierOutcome/)
  assert.match(ci, /atomic-synthetic-unknown-no-wallet-change/)
  assert.match(ci, /late-accepted-cannot-overwrite-unknown/)
  assert.match(ci, /duplicate-upstream-id-rolls-back-both-writes/)
  assert.match(ci, /collisionWallet\?\.money, 5000/)
  assert.match(ci, /unknownWallet\?\.reservedMoney, amount/)
  assert.match(ci, /actualSupplierCalls: 0, realCustomerFunds: false/)
})
