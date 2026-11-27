import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { canOpenWarranty, validReplacement, effectiveMarketPrice, needsSecondWithdrawalApproval } from "../src/features/marketplace/extension-policies.mjs"

describe("Marketplace 3.0 — warranty and immutable sales terms", () => {
  const deliveredAt = new Date("2026-11-10T12:00:00.000Z")
  it("allows paid delivered orders inside their snapshotted warranty period", () => {
    assert.equal(canOpenWarranty({ status: "DELIVERED", paymentStatus: "CHARGED", deliveredAt, warrantyHours: 48, now: deliveredAt.getTime() + 1000 }), true)
    assert.equal(canOpenWarranty({ status: "COMPLETED", paymentStatus: "CHARGED", deliveredAt, warrantyHours: 48, now: deliveredAt.getTime() + 48*3600000 }), true)
  })
  it("rejects unpaid, not delivered, zero-warranty and expired orders", () => {
    for (const bad of [
      { status: "CANCELLED" }, { paymentStatus: "RESERVED" }, { warrantyHours: 0 },
      { now: deliveredAt.getTime() + 49*3600000 },
    ]) assert.equal(canOpenWarranty({ status: "DELIVERED", paymentStatus: "CHARGED", deliveredAt, warrantyHours: 48, now: deliveredAt.getTime(), ...bad }), false)
  })
  it("replacement goods must be complete, unique and nonempty", () => {
    assert.equal(validReplacement(2, ["accountA", "accountB"]), true)
    assert.equal(validReplacement(2, ["accountA"]), false)
    assert.equal(validReplacement(2, ["same", "same"]), false)
    assert.equal(validReplacement(2, ["", "accountB"]), false)
  })
})
describe("Marketplace 3.0 — scheduled offers and payouts", () => {
  const p={price:100000, salePrice:89000, saleStartsAt:"2026-11-01T00:00:00Z",saleEndsAt:"2026-12-01T00:00:00Z"}
  it("honors sale prices only in the configured time window", () => {
    assert.equal(effectiveMarketPrice(p,new Date("2026-11-17").getTime()),89000)
    assert.equal(effectiveMarketPrice(p,new Date("2026-12-01").getTime()),100000)
    assert.equal(effectiveMarketPrice(p,new Date("2026-10-31").getTime()),100000)
  })
  it("rejects invalid discount amounts",()=>{
    assert.equal(effectiveMarketPrice({...p,salePrice:120000},new Date("2026-11-17").getTime()),100000)
    assert.equal(effectiveMarketPrice({...p,salePrice:0},new Date("2026-11-17").getTime()),100000)
  })
  it("requires another admin to approve a large payout",()=>{
    assert.equal(needsSecondWithdrawalApproval(20000000,10000000,"a","a"),true)
    assert.equal(needsSecondWithdrawalApproval(20000000,10000000,"a","b"),false)
    assert.equal(needsSecondWithdrawalApproval(5000000,10000000,"a","a"),false)
  })
})
