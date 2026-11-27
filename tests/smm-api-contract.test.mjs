import test from "node:test"
import assert from "node:assert/strict"
import { smmReadOnlyApiEnabled, parseSmmAction, parseSmmOrderIds, externalSmmOrderStatus, safeSmmV2Balance } from "../src/lib/smm/api-contract.ts"
test("separate read-only flag defaults to disabled", () => {
  for (const flag of [undefined,"false",true,"TRUE"]) assert.equal(smmReadOnlyApiEnabled("live",flag),false)
  assert.equal(smmReadOnlyApiEnabled("disabled","true"),false)
  assert.equal(smmReadOnlyApiEnabled("mock","true"),true)
  assert.equal(smmReadOnlyApiEnabled("live","true"),true)
})
test("only read actions accepted; writes remain unsupported", () => {
  for (const action of ["services","balance","status"]) assert.equal(parseSmmAction(action),action)
  for (const action of ["add","cancel","refill","refill_status",null,"STATUS"]) assert.throws(()=>parseSmmAction(action))
})
test("single or bulk order IDs capped at 50, unique and owned by API caller at DB layer", () => {
  const a="0123456789abcdef01234567", b="0123456789abcdef01234568"
  assert.deepEqual(parseSmmOrderIds(a,null),[a])
  assert.deepEqual(parseSmmOrderIds(null,`${a}, ${b}`),[a,b])
  assert.throws(()=>parseSmmOrderIds(a,b))
  assert.throws(()=>parseSmmOrderIds(null,null))
  assert.throws(()=>parseSmmOrderIds(null,`${a},${a}`))
  assert.throws(()=>parseSmmOrderIds(null,Array.from({length:51},(_,i)=>String(i).padStart(24,"0")).join(",")))
  assert.throws(()=>parseSmmOrderIds("0",null))
})
test("status mapping does not pretend pending or unknown is complete", () => {
  assert.equal(externalSmmOrderStatus("COMPLETED"),"Completed")
  assert.equal(externalSmmOrderStatus("UNKNOWN_UPSTREAM"),"Pending")
  assert.equal(externalSmmOrderStatus("PARTIAL"),"Partial")
  assert.equal(externalSmmOrderStatus("REJECTED"),"Canceled")
})
test("balance is spendable VND only, after reservations", () => {
  assert.equal(safeSmmV2Balance(1000,300),"700")
  assert.equal(safeSmmV2Balance(100,150),"0")
  assert.throws(()=>safeSmmV2Balance("NaN",0))
})
