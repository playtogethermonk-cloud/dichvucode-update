import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  auditSmmP38CiSnapshot, SMM_EPHEMERAL_CI_INITIAL_MONEY,
} from '../src/lib/smm/ephemeral-ci-audit.ts'

const user = '111111111111111111111111'
const provider = '222222222222222222222222'
const service = '333333333333333333333333'
const proposer = '444444444444444444444444'
const fixture = () => {
  const orders = [], operations = [], attempts = [], reviews = []
  const balanceReservations = {}
  let money = SMM_EPHEMERAL_CI_INITIAL_MONEY
  let reservedMoney = 0
  for (let i=1; i<=10; i++) {
    const id = i.toString(16).padStart(24, '0')
    const amount = 100 + i
    const status = i <= 4 ? 'COMPLETED' : i <= 7 ? 'REJECTED' : 'UNKNOWN_UPSTREAM'
    const chargedVnd = status === 'COMPLETED' ? amount : 0
    money -= chargedVnd
    if (status === 'UNKNOWN_UPSTREAM') reservedMoney += amount
    balanceReservations[id] = { amount, status:
      status === 'COMPLETED' ? 'consumed' : status === 'REJECTED' ? 'released' : 'reserved' }
    orders.push({ id, userId:user, providerId:provider, serviceId:service,
      qaSandbox:true, status, reservedVnd:amount, chargedVnd, refundedVnd:0 })
    operations.push({ orderId:id,userId:user,businessKey:`smm:${id}:RESERVE`,
      kind:'RESERVE',status:'APPLIED',amountVnd:amount })
    if (status !== 'UNKNOWN_UPSTREAM') operations.push({ orderId:id,userId:user,
      businessKey:`smm:${id}:${status === 'COMPLETED' ? 'CAPTURE':'RELEASE'}`,
      kind:status === 'COMPLETED' ? 'CAPTURE':'RELEASE',status:'APPLIED',amountVnd:amount })
    const phase = status === 'COMPLETED' ? 'ACCEPTED' : status === 'REJECTED' ? 'REJECTED':'UNKNOWN'
    const attemptToken = `p38-attempt-${i}`
    attempts.push({ orderId:id,userId:user,providerId:provider,attemptToken,
      phase,workerState:status === 'UNKNOWN_UPSTREAM'?'REVIEW_REQUIRED':'DONE',
      supplierRequestSent:false })
    if (status === 'UNKNOWN_UPSTREAM') reviews.push({orderId:id,attemptToken,
      state:'PENDING',decision:'ACCEPTED',proposedBy:proposer,approvedBy:null})
  }
  return { expectedUserId:user,expectedProviderId:provider,expectedServiceId:service,
    initialMoney:SMM_EPHEMERAL_CI_INITIAL_MONEY,
    wallet:{money,reservedMoney,balanceReservations},orders,operations,attempts,reviews }
}
const issues = state => auditSmmP38CiSnapshot(state).errors
const rejects = (state, code) => assert.ok(issues(state).some(issue=>issue.includes(code)),
  `${code} absent from ${issues(state).join(',')}`)

test('P38: full synthetic CI dataset passes per-order and aggregate audit',()=>{
  const report=auditSmmP38CiSnapshot(fixture())
  assert.deepEqual(report.errors,[])
  assert.equal(report.auditedOrders,10)
  assert.equal(report.auditedOperations,17)
  assert.equal(report.expectedMoney,SMM_EPHEMERAL_CI_INITIAL_MONEY - (101+102+103+104))
  assert.equal(report.expectedReservedMoney,108+109+110)
})
test('P38: wrong debit can no longer hide behind correct aggregate holds',()=>{
  const data=fixture();data.wallet.money += 7; rejects(data,'WALLET_MONEY_MISMATCH')
})
test('P38: wrong hold still fails cross-script wallet audit',()=>{
  const data=fixture();data.wallet.reservedMoney -= 10; rejects(data,'WALLET_HOLD_MISMATCH')
})
test('P38: journal row belonging to a different user is rejected',()=>{
  const data=fixture();data.operations[1].userId = proposer
  rejects(data,'JOURNAL_USER_OWNER_MISMATCH')
})
test('P38: wrong and duplicate business keys fail closed',()=>{
  const data=fixture();data.operations[1].businessKey=data.operations[0].businessKey
  rejects(data,'DUPLICATE_BUSINESS_KEY')
  rejects(data,'JOURNAL_BUSINESS_KEY_MISMATCH')
})
test('P38: orphan finance rows are detected even when aggregate holds match',()=>{
  const data=fixture();data.operations.push({...data.operations[0],orderId:'aaaaaaaaaaaaaaaaaaaaaaaa',
    businessKey:'smm:aaaaaaaaaaaaaaaaaaaaaaaa:RESERVE'})
  rejects(data,'ORPHAN_WALLET_OPERATION')
})
test('P38: unauthorized provider/owner order is rejected',()=>{
  const data=fixture();data.orders[0].providerId='bbbbbbbbbbbbbbbbbbbbbbbb'
  rejects(data,'ORDER_FIXTURE_BOUNDARY')
})
test('P38: orphan dispatch and review records are detected',()=>{
  const data=fixture();data.attempts[0].orderId='aaaaaaaaaaaaaaaaaaaaaaaa'
  rejects(data,'ORPHAN_DISPATCH_ATTEMPT')
  const data2=fixture();data2.reviews[0].orderId='aaaaaaaaaaaaaaaaaaaaaaaa'
  rejects(data2,'ORPHAN_DISPATCH_REVIEW')
})
test('P38: never accept a recorded supplier call in local CI',()=>{
  const data=fixture();data.attempts[0].supplierRequestSent=true
  rejects(data,'SUPPLIER_SIDE_EFFECT')
})
test('P38: unknown review must match immutable attempt token',()=>{
  const data=fixture();data.reviews[0].attemptToken='different-token'
  rejects(data,'REVIEW_ATTEMPT_TOKEN_MISMATCH')
})
test('P38: missing terminal reservation and foreign wallet reservation are detected',()=>{
  const data=fixture();delete data.wallet.balanceReservations[data.orders[0].id]
  rejects(data,'MISSING_CI_RESERVATION')
  const data2=fixture();data2.wallet.balanceReservations['aaaaaaaaaaaaaaaaaaaaaaaa']={amount:1,status:'reserved'}
  rejects(data2,'ORPHAN_WALLET_RESERVATION')
})
test('P38: unsupported terminal journal data cannot be counted as a passing order',()=>{
  const data=fixture(); data.operations[1].amountVnd=1
  rejects(data,'JOURNAL_CAPTURE')
})
test('P38: CI runner uses full audit and fails before PASS on errors',()=>{
  const source=readFileSync(new URL('../scripts/smm-p37-ephemeral-ci-integration.ts',import.meta.url),'utf8')
  assert.match(source,/const report = auditSmmP38CiSnapshot\(/)
  assert.match(source,/check\(report\.errors\.length === 0/)
  assert.ok(source.indexOf('check(report.errors.length === 0') < source.indexOf('outcome: "PASS"'))
  assert.match(source,/SmmDispatchReview\.find\(\{\}\)/)
  assert.match(source,/SmmWalletOperation\.find\(\{\}\)/)
})

test('P38: legitimate PARTIAL and CANCELED refunds reconcile with actual wallet debits',()=>{
  const data=fixture()
  for(const [index, refund] of [[0,40],[1,102]]) {
    const row=data.orders[index]
    row.status = index === 0 ? 'PARTIAL' : 'CANCELED'
    row.refundedVnd=refund
    data.wallet.money+=refund
    data.operations.push({orderId:row.id,userId:user,
      businessKey:`smm:${row.id}:REFUND:terminal`,kind:'REFUND',status:'APPLIED',amountVnd:refund})
  }
  assert.deepEqual(issues(data),[])
})
test('P38: approved two-person review and settled order are compatible with full audit',()=>{
  const data=fixture()
  const row=data.orders[9]
  const attempt=data.attempts[9]
  const review=data.reviews.find(r=>r.orderId===row.id)
  row.status='PROCESSING'; row.chargedVnd=row.reservedVnd
  data.wallet.reservedMoney-=row.reservedVnd
  data.wallet.money-=row.reservedVnd
  data.wallet.balanceReservations[row.id].status='consumed'
  data.operations.push({orderId:row.id,userId:user,businessKey:`smm:${row.id}:CAPTURE`,
    kind:'CAPTURE',status:'APPLIED',amountVnd:row.reservedVnd})
  attempt.phase='ACCEPTED'; attempt.workerState='DONE'
  review.state='APPROVED'; review.approvedBy='555555555555555555555555'
  assert.deepEqual(issues(data),[])
})
