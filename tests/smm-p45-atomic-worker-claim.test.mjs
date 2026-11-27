import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const source = readFileSync(new URL("../src/services/smm/live-checkout.service.ts", import.meta.url), "utf8")
const ci = readFileSync(new URL("../scripts/smm-p45-wallet-interop-ci.ts", import.meta.url), "utf8")
const start = source.indexOf("export async function claimOneLiveSmmDispatch()")
const end = source.indexOf("/** Worker processes ONE existing outbox item", start)
const claim = source.slice(start, end)
const run = source.slice(end)

test("P45.8 claim and RESERVED -> SUBMITTING are inside the SAME MongoDB transaction", () => {
  assert.ok(start >= 0 && end > start, "P45.8 worker claim helper must exist")
  assert.match(claim, /await session\.withTransaction\(async \(\) => \{/)
  assert.match(claim, /SmmLiveDispatch\.findOneAndUpdate\(\{ state: "PENDING",/)
  assert.match(claim, /notBefore: \{ \$lte: new Date\(\) \}/)
  assert.match(claim, /SmmOrder\.findOneAndUpdate\(\{ _id: eligible\._id, qaSandbox: false/)
  assert.match(claim, /state: "CLAIMED"/)
  assert.match(claim, /status: "SUBMITTING"/)
  assert.match(claim, /sort: \{ notBefore: 1, createdAt: 1[^}]*\}, session/)
  assert.match(claim, /\{ new: true, session \}/)
  assert.match(claim, /throw new Error\("Đơn RESERVED vừa thay đổi; rollback claim/)
  assert.match(claim, /readConcern: \{ level: "snapshot" \}, writeConcern: \{ w: "majority" \}/)
  assert.doesNotMatch(claim, /sendLiveProviderWrite\(/, "Supplier HTTP must never execute inside a transaction")
})

test("P45.8 live dispatcher cannot claim the outbox with a separate uncommitted order write", () => {
  assert.match(run, /const claimed = await claimOneLiveSmmDispatch\(\)/)
  assert.match(run, /const \{ dispatch, order, claimToken \} = claimed/)
  assert.doesNotMatch(run, /SmmLiveDispatch\.findOneAndUpdate\(\{ state: "PENDING"/)
  assert.doesNotMatch(run, /SmmOrder\.findOneAndUpdate\(\{ _id: dispatch\.orderId/)
  assert.match(run, /await sendLiveProviderWrite\(/)
  assert.match(run, /state: "UPSTREAM_ACCEPTED"/)
})

test("P45.8 disposable MongoDB CI verifies atomic rollback and synthetic CAPTURE/LogBalance", () => {
  assert.match(ci, /claimOneLiveSmmDispatch\(\)/)
  assert.match(ci, /orphan-quarantined-before-network/)
  assert.match(ci, /quarantineReason, "INVALID_ORDER"/)
  assert.match(ci, /runOneLiveSmmDispatch\(\)/)
  assert.match(ci, /synthetic-accepted-capture-and-logbalance/)
  assert.match(ci, /captureLogs\.length, 1/)
  assert.match(ci, /simulatedSupplierCalls: 0, actualSupplierCalls: 0, realCustomerFunds: false/)
  assert.match(claim, /dispatch\.state = "QUARANTINED"/)
})
