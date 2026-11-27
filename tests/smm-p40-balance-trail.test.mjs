import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { auditSmmP40CiBalanceTrail } from '../src/lib/smm/ephemeral-ci-balance-trail.ts'
import { auditSmmP39CiBalanceLogs } from '../src/lib/smm/ephemeral-ci-balance-log-audit.ts'

const from = 1_000
const edges = () => [
  {moneyBefore:1000,moneyChange:-100,moneyAfter:900},
  {moneyBefore:900,moneyChange:-100,moneyAfter:800},
  {moneyBefore:800,moneyChange:40,moneyAfter:840},
  {moneyBefore:840,moneyChange:100,moneyAfter:940},
]
const check = (rows,initial=from,final=940) => auditSmmP40CiBalanceTrail(initial,final,rows)
const contains = (rows, code, initial=from, final=940) =>
  assert.ok(check(rows,initial,final).errors.includes(code),`${code}: ${check(rows,initial,final).errors}`)

test('P40 accepts a continuous debit/refund history across multiple orders', () => {
  assert.deepEqual(check(edges()).errors,[])
  assert.equal(check(edges()).checkedLogs,4)
  assert.equal(check(edges()).netChange,-60)
})
test('P40 accepts rows in arbitrary query order, including tied MongoDB timestamps', () => {
  const rows=edges()
  assert.deepEqual(check([rows[3],rows[1],rows[0],rows[2]]).errors,[])
})
test('P40 rejects a self-consistent but detached row without changing net money', () => {
  const rows=edges()
  rows[0]={...rows[0],moneyBefore:5000,moneyAfter:4900}
  contains(rows,'CI_BALANCE_TRAIL_DISCONNECTED')
  contains(rows,'CI_BALANCE_TRAIL_BROKEN_LINK')
  assert.equal(rows.reduce((sum,row)=>sum+row.moneyChange,0),-60)
})
test('P40 rejects a detached negative/positive cycle even though wallet total is right', () => {
  const rows=edges()
  rows[1]={...rows[1],moneyBefore:6000,moneyAfter:5900}
  rows[3]={...rows[3],moneyBefore:5900,moneyAfter:6000}
  contains(rows,'CI_BALANCE_TRAIL_DISCONNECTED')
})
test('P40 catches impossible branching with valid row arithmetic and exact net total', () => {
  const rows=edges()
  rows[1]={...rows[1],moneyBefore:1000,moneyAfter:900}
  contains(rows,'CI_BALANCE_TRAIL_BROKEN_LINK')
})
test('P40 detects wrong final wallet money', () => contains(edges(),'CI_BALANCE_TRAIL_NET_CHANGE',1000,941))
test('P40 rejects negative balances, non-integers and zero movements', () => {
  const samples=[
    {moneyBefore:-1,moneyChange:-100,moneyAfter:-101},
    {moneyBefore:900,moneyChange:-0.5,moneyAfter:899.5},
    {moneyBefore:900,moneyChange:0,moneyAfter:900},
  ]
  for(const row of samples) contains([...edges(),row],'CI_BALANCE_TRAIL_EDGE_INVALID')
})
test('P40 detects a missing edge even if all remaining rows individually balance', () => {
  const rows=edges();rows.splice(2,1)
  contains(rows,'CI_BALANCE_TRAIL_NET_CHANGE')
})
test('P40 empty history is allowed only for an unchanged wallet', () => {
  assert.deepEqual(check([],1000,1000).errors,[])
  contains([],'CI_BALANCE_TRAIL_NET_CHANGE',1000,999)
})
test('P40 supports a fully refunded history with the same initial/final money', () => {
  const rows=[{moneyBefore:1000,moneyChange:-100,moneyAfter:900},
    {moneyBefore:900,moneyChange:100,moneyAfter:1000}]
  assert.deepEqual(check(rows,1000,1000).errors,[])
})
test('P40 rejects oversized or unsafe financial histories', () => {
  contains(Array.from({length:1501},()=>edges()[0]),'CI_BALANCE_TRAIL_INPUT_INVALID')
  contains(edges(),'CI_BALANCE_TRAIL_INPUT_INVALID',Number.MAX_SAFE_INTEGER+1,940)
})
test('P40 closes a real P39 false-negative: correct journal, amounts and net, broken balance path', () => {
  const oid=i=>i.toString(16).padStart(24,'0')
  const orderA=oid(1), orderB=oid(2), userId=oid(3)
  const snapshot={expectedUserId:userId, initialMoney:1000,wallet:{money:900},
    orders:[{id:orderA,chargedVnd:100,refundedVnd:0},
            {id:orderB,chargedVnd:100,refundedVnd:100}],
    operations:[
      {orderId:orderA,kind:'CAPTURE',status:'APPLIED',amountVnd:100},
      {orderId:orderB,kind:'CAPTURE',status:'APPLIED',amountVnd:100},
      {orderId:orderB,kind:'REFUND',status:'APPLIED',amountVnd:100},
    ]}
  const logs=[
    {userId,content:`SMM QA CAPTURE ${orderA}`,moneyBefore:1000,moneyChange:-100,moneyAfter:900},
    {userId,content:`SMM QA CAPTURE ${orderB}`,moneyBefore:900,moneyChange:-100,moneyAfter:800},
    {userId,content:`SMM QA REFUND ${orderB}`,moneyBefore:800,moneyChange:100,moneyAfter:900},
  ]
  assert.deepEqual(auditSmmP39CiBalanceLogs(snapshot,logs).errors,[])
  const corrupt=structuredClone(logs)
  corrupt[0].moneyBefore+=10000
  corrupt[0].moneyAfter+=10000
  assert.deepEqual(auditSmmP39CiBalanceLogs(snapshot,corrupt).errors,[])
  contains(corrupt,'CI_BALANCE_TRAIL_DISCONNECTED',1000,900)
})
test('P40 final CI runner verifies continuity and memory-only negative control before PASS', () => {
  const source=readFileSync(new URL('../scripts/smm-p37-ephemeral-ci-integration.ts',import.meta.url),'utf8')
  assert.ok(source.indexOf('auditSmmP40CiBalanceTrail(')<source.indexOf('outcome: "PASS"'))
  assert.ok(source.indexOf('negative continuity control was not detected')<source.indexOf('outcome: "PASS"'))
  assert.match(source,/negativeContinuityControlDetected: true/)
  assert.doesNotMatch(source,/updateOne\(|deleteOne\(|dropDatabase\(|fetch\(/)
})
test('P40 CI receipt is written only after all three ledger/history audits and negative control', () => {
  const source=readFileSync(new URL('../scripts/smm-p37-ephemeral-ci-integration.ts',import.meta.url),'utf8')
  const markers=[
    'check(report.errors.length === 0',
    'check(balanceLogReport.errors.length === 0',
    'check(trailReport.errors.length === 0',
    'P40 negative continuity control was not detected',
    'await writeFile(',
    'console.log(JSON.stringify(receipt, null, 2))',
  ]
  const positions=markers.map(marker=>source.indexOf(marker))
  assert.ok(positions.every(n=>n>=0),`missing markers: ${positions}`)
  assert.ok(positions.every((n,i)=>i===0||n>positions[i-1]),'Receipt must be written after all checks')
  assert.match(source,/smm-p40-mongo-ci-receipt\.json/)
  assert.match(source,/flag: "wx", mode: 0o600/)
  assert.match(source,/productionValidated: false/)
})
test('P40 GitHub Actions uploads receipt and separately checks TypeScript and Next.js build', () => {
  const yaml=readFileSync(new URL('../.github/workflows/smm-p37-ephemeral-replica-set.yml',import.meta.url),'utf8')
  assert.match(yaml,/actions\/upload-artifact@v4/)
  assert.match(yaml,/if-no-files-found: error/)
  assert.match(yaml,/smm-p40-mongo-ci-receipt\.json/)
  assert.match(yaml,/application-typecheck-build:/)
  assert.match(yaml,/run: npm run typecheck/)
  assert.match(yaml,/run: npm run build/)
  assert.doesNotMatch(yaml,/\$\{\{\s*secrets\./)
})
