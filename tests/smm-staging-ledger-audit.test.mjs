import test from "node:test"
import assert from "node:assert/strict"
import { auditSmmQaLedger } from "../src/lib/smm/staging-ledger-audit.ts"

const base = { status: "RESERVED", reservedVnd: 100, chargedVnd: 0, refundedVnd: 0, qaSandbox: true }
const reserve = { kind: "RESERVE", amountVnd: 100, status: "APPLIED" }
const capture = { kind: "CAPTURE", amountVnd: 100, status: "APPLIED" }
const release = { kind: "RELEASE", amountVnd: 100, status: "APPLIED" }
const refund = amountVnd => ({ kind: "REFUND", amountVnd, status: "APPLIED" })

test("QA ledger invariants cover every valid state transition", () => {
  const cases = [
    [base, [reserve], { status: "reserved", amount: 100 }],
    [{ ...base, status: "PROCESSING", chargedVnd: 100 }, [reserve,capture], { status: "consumed", amount: 100 }],
    [{ ...base, status: "COMPLETED", chargedVnd: 100 }, [reserve,capture], { status: "consumed", amount: 100 }],
    [{ ...base, status: "CANCELED" }, [reserve,release], { status: "released", amount: 100 }],
    [{ ...base, status: "CANCELED", chargedVnd: 100, refundedVnd: 100 }, [reserve,capture,refund(100)], { status: "consumed", amount: 100 }],
    [{ ...base, status: "PARTIAL", chargedVnd: 100, refundedVnd: 40 }, [reserve,capture,refund(40)], { status: "consumed", amount: 100 }],
  ]
  for (const [order, ops, reservation] of cases) assert.deepEqual(auditSmmQaLedger(order,ops,reservation),[],order.status)
})

test("QA ledger finds duplicate capture, missing journal, wrong refunds and state drift", () => {
  const examples = [
    [base, [], { amount: 100, status: "reserved" }],
    [base, [reserve,reserve], { amount: 100, status: "reserved" }],
    [{ ...base, status:"PROCESSING", chargedVnd: 100 }, [reserve,capture,capture], {amount:100,status:"consumed"}],
    [{ ...base, status:"PARTIAL", chargedVnd: 100, refundedVnd: 40 }, [reserve,capture,refund(70)], {amount:100,status:"consumed"}],
    [{ ...base, status:"CANCELED", chargedVnd: 100, refundedVnd: 0 }, [reserve,capture], {amount:100,status:"consumed"}],
    [base, [reserve], {amount:100,status:"consumed"}],
    [{...base, qaSandbox:false}, [reserve], {amount:100,status:"reserved"}],
    [{...base, status:"UNKNOWN_UPSTREAM"}, [reserve], {amount:100,status:"reserved"}],
  ]
  for (const [order, ops, reservation] of examples) assert.ok(auditSmmQaLedger(order,ops,reservation).length > 0)
})

test("terminal entries may have pruned embedded reservation, active holds may not", () => {
  const captured = { ...base, status: "COMPLETED", chargedVnd: 100 }
  assert.deepEqual(auditSmmQaLedger(captured,[reserve,capture],null),[])
  assert.ok(auditSmmQaLedger(base,[reserve],null).includes("MISSING_ACTIVE_RESERVATION"))
})
