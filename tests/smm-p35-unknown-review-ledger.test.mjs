import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  smmUnknownHeldLedgerIntact,
  smmUnknownApprovedLedgerIntact,
} from '../src/lib/smm/unknown-review-ledger-fence.ts'

const orderId = 'a'.repeat(24)
const userId = 'b'.repeat(24)
const row = (kind = 'RESERVE', amountVnd = 3200) => ({
  orderId, userId, kind, amountVnd, status: 'APPLIED',
  businessKey: `smm:${orderId}:${kind === 'REFUND' ? 'REFUND:terminal' : kind}`,
})
const base = {
  orderId, userId, reservedVnd: 3200, chargedVnd: 0, refundedVnd: 0,
  walletReservationMatches: true, walletMoney: 15000, walletReservedMoney: 3200,
  ledgerRows: [row()],
}
const accepted = {
  ...base, decision: 'ACCEPTED', orderStatus: 'PROCESSING', chargedVnd: 3200,
  walletReservedMoney: 0, ledgerRows: [row(),row('CAPTURE')],
}
const rejected = {
  ...base, decision: 'REJECTED', orderStatus: 'REJECTED',
  walletReservedMoney: 0, ledgerRows: [row(),row('RELEASE')],
}
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('P35 allows a single fully owned held RESERVE and no terminal money movement', () => {
  assert.equal(smmUnknownHeldLedgerIntact(base), true)
})
test('P35 refuses duplicate, absent and foreign RESERVE, even when findOne would succeed', () => {
  for (const ledgerRows of [[],[row(),row()],[{...row(),userId:'c'.repeat(24)}],
    [{...row(),orderId:'d'.repeat(24)}],[{...row(),businessKey:'foreign'}],
    [{...row(),amountVnd:1}],[{...row(),status:'FAILED'}]]) {
    assert.equal(smmUnknownHeldLedgerIntact({...base,ledgerRows}),false)
  }
})
test('P35 refuses any unexpected terminal or invalid row before review settlement', () => {
  for(const kind of ['CAPTURE','RELEASE','REFUND','UNKNOWN']) {
    assert.equal(smmUnknownHeldLedgerIntact({...base,ledgerRows:[row(),row(kind)]}),false)
  }
  assert.equal(smmUnknownHeldLedgerIntact({...base,ledgerRows:[row(),row(),row(),row()]}),false)
})
test('P35 refuses invalid wallet state/amounts and already charged or refunded order', () => {
  for (const change of [{walletReservationMatches:false},{walletReservedMoney:0},
    {walletMoney:3000},{walletMoney:1.2},{walletReservedMoney:-1},
    {reservedVnd:0},{chargedVnd:3200},{refundedVnd:1},
    {orderId:'invalid'},{walletMoney:Number.MAX_SAFE_INTEGER+1}]) {
    assert.equal(smmUnknownHeldLedgerIntact({...base,...change}),false)
  }
})
test('P35 approved ACCEPTED replay requires one CAPTURE and original RESERVE', () => {
  assert.equal(smmUnknownApprovedLedgerIntact(accepted),true)
  for(const change of [
    {ledgerRows:[row('CAPTURE')]},{ledgerRows:[row(),row('CAPTURE'),row('CAPTURE')]},
    {ledgerRows:[row(),row('RELEASE')]},{ledgerRows:[row(),{...row('CAPTURE'),userId:'c'.repeat(24)}]},
    {ledgerRows:[row(),{...row('CAPTURE'),amountVnd:1}]},
    {chargedVnd:1},{walletReservationMatches:false},
    {walletMoney:-1}, {orderStatus:'UNKNOWN_UPSTREAM'},
  ]) assert.equal(smmUnknownApprovedLedgerIntact({...accepted,...change}),false)
})
test('P35 approved REJECTED replay requires exactly one RELEASE with zero charge', () => {
  assert.equal(smmUnknownApprovedLedgerIntact(rejected),true)
  for(const change of [{ledgerRows:[row(),row('CAPTURE')]},
    {ledgerRows:[row(),row('RELEASE'),row('REFUND')]},
    {chargedVnd:3200},{refundedVnd:1},{orderStatus:'CANCELED'}]) {
    assert.equal(smmUnknownApprovedLedgerIntact({...rejected,...change}),false)
  }
})
test('P35 legitimate PARTIAL and CANCELED refunds remain valid on idempotent replay', () => {
  const partial = {...accepted,orderStatus:'PARTIAL',refundedVnd:1500,
    ledgerRows:[row(),row('CAPTURE'),row('REFUND',1500)]}
  const canceled = {...accepted,orderStatus:'CANCELED',refundedVnd:3200,
    ledgerRows:[row(),row('CAPTURE'),row('REFUND',3200)]}
  assert.equal(smmUnknownApprovedLedgerIntact(partial),true)
  assert.equal(smmUnknownApprovedLedgerIntact(canceled),true)
  assert.equal(smmUnknownApprovedLedgerIntact({...partial,refundedVnd:1400}),false)
  assert.equal(smmUnknownApprovedLedgerIntact({...canceled,ledgerRows:[row(),row('CAPTURE')]}),false)
  assert.equal(smmUnknownApprovedLedgerIntact({...partial,orderStatus:'COMPLETED'}),false)
  assert.equal(smmUnknownApprovedLedgerIntact({...partial,ledgerRows:[row(),row('CAPTURE'),row('REFUND',1500),row('REFUND',1500)]}),false)
})
test('P35 rejects foreign wallet entries or non-applied refund on replay', () => {
  const partial={...accepted,orderStatus:'PARTIAL',refundedVnd:1500,
    ledgerRows:[row(),row('CAPTURE'),row('REFUND',1500)]}
  for (const last of [{...row('REFUND',1500),userId:'c'.repeat(24)},
    {...row('REFUND',1500),businessKey:'foreign'},
    {...row('REFUND',1500),status:'PENDING'}]) {
    assert.equal(smmUnknownApprovedLedgerIntact({...partial,ledgerRows:[row(),row('CAPTURE'),last]}),false)
  }
})
test('P35 review service validates full journal and wallet inside both transaction branches', () => {
  const s = read('src/services/smm/unknown-review-qa.service.ts')
  assert.match(s,/smmUnknownHeldLedgerIntact\(\{/)
  assert.match(s,/smmUnknownApprovedLedgerIntact\(\{/)
  assert.match(s,/SmmWalletOperation\.find\(\{ orderId \}\)\.session\(session\)\.limit\(4\)\.lean\(\)/)
  assert.match(s,/review\.attemptToken !== attempt\.attemptToken/)
  assert.match(s,/\[`\$\{walletPath\}\.status`\]: expectedReservationState/)
  assert.match(s,/session\.withTransaction\(/)
  assert.doesNotMatch(s,/callSmmProvider\(|fetch\(|axios\./)
})
test('P35 only staging admin review uses the fence; no production route or checkout enabled', () => {
  assert.match(read('.env.example'),/SMM_UNKNOWN_REVIEW_QA_ENABLED=false/)
  assert.match(read('.env.example'),/SMM_CHECKOUT_ENABLED=false/)
  for(const path of ['src/trpc/routers/smm.router.ts', 'src/trpc/routers/admin-smm.router.ts',
    'src/app/api/v2/route.ts', 'src/services/smm/status-scheduler.service.ts']) {
    assert.doesNotMatch(read(path),/smmUnknownHeldLedgerIntact|smmUnknownApprovedLedgerIntact/)
  }
})
