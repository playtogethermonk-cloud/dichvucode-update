import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { auditSmmP39CiBalanceLogs } from '../src/lib/smm/ephemeral-ci-balance-log-audit.ts'
import { auditSmmP38CiSnapshot, SMM_EPHEMERAL_CI_INITIAL_MONEY } from '../src/lib/smm/ephemeral-ci-audit.ts'

const user = '111111111111111111111111'
const provider = '222222222222222222222222'
const service = '333333333333333333333333'
const id = i => i.toString(16).padStart(24, '0')
function fixture() {
  const orders = [], operations = [], attempts = [], reviews = [], logs = []
  const balanceReservations = {}
  let money = SMM_EPHEMERAL_CI_INITIAL_MONEY
  let reservedMoney = 0
  for(let i=1; i<=10; i++) {
    const orderId=id(i), amount=100+i
    const status=i <= 3 ? 'COMPLETED' : i <= 5 ? 'PARTIAL' : i === 6 ? 'CANCELED' :
      i <= 8 ? 'REJECTED' : 'UNKNOWN_UPSTREAM'
    const charge=['COMPLETED','PARTIAL','CANCELED'].includes(status) ? amount : 0
    const refund=status==='CANCELED' ? amount : status==='PARTIAL' ? 40 : 0
    const action = (label, change) => {
      const before = money
      money += change
      logs.push({userId:user, content:`SMM QA ${label} ${orderId}`,
        moneyBefore:before, moneyChange:change, moneyAfter:money})
    }
    if(charge) action(i===3?'DUAL-REVIEW CAPTURE':'CAPTURE', -charge)
    if(refund) action('REFUND',refund)
    if(status==='UNKNOWN_UPSTREAM') reservedMoney+=amount
    balanceReservations[orderId]={amount,status:status==='UNKNOWN_UPSTREAM'?'reserved':
      status==='REJECTED'?'released':'consumed'}
    orders.push({id:orderId,userId:user,providerId:provider,serviceId:service,
      qaSandbox:true,status,reservedVnd:amount,chargedVnd:charge,refundedVnd:refund})
    operations.push({orderId,userId:user,businessKey:`smm:${orderId}:RESERVE`,
      kind:'RESERVE',status:'APPLIED',amountVnd:amount})
    if(charge) operations.push({orderId,userId:user,businessKey:`smm:${orderId}:CAPTURE`,
      kind:'CAPTURE',status:'APPLIED',amountVnd:amount})
    if(status==='REJECTED')operations.push({orderId,userId:user,businessKey:`smm:${orderId}:RELEASE`,
      kind:'RELEASE',status:'APPLIED',amountVnd:amount})
    if(refund) operations.push({orderId,userId:user,businessKey:`smm:${orderId}:REFUND:terminal`,
      kind:'REFUND',status:'APPLIED',amountVnd:refund})
    const phase=charge?'ACCEPTED':status==='REJECTED'?'REJECTED':'UNKNOWN'
    const attemptToken=`p39-attempt-${i}`
    attempts.push({orderId,userId:user,providerId:provider,attemptToken,phase,
      workerState:status==='UNKNOWN_UPSTREAM'?'REVIEW_REQUIRED':'DONE',supplierRequestSent:false})
    if(status==='UNKNOWN_UPSTREAM') reviews.push({orderId,attemptToken,
      state:'PENDING',decision:'ACCEPTED',proposedBy:'444444444444444444444444',approvedBy:null})
  }
  return {snapshot:{expectedUserId:user,expectedProviderId:provider,expectedServiceId:service,
    initialMoney:SMM_EPHEMERAL_CI_INITIAL_MONEY,wallet:{money,reservedMoney,balanceReservations},
    orders,operations,attempts,reviews},logs}
}
const errors = data => auditSmmP39CiBalanceLogs(data.snapshot,data.logs).errors
const rejects=(data,code)=>assert.ok(errors(data).includes(code),`${code} absent: ${errors(data)}`)

test('P39 full legitimate fixture: VNHOST LogBalance and SMM journals match',()=>{
  const data=fixture()
  assert.deepEqual(auditSmmP38CiSnapshot(data.snapshot).errors,[])
  const result=auditSmmP39CiBalanceLogs(data.snapshot,data.logs)
  assert.deepEqual(result.errors,[])
  assert.equal(result.checkedLogs,9)
  assert.equal(result.expectedLogCount,9)
  assert.equal(result.totalLoggedChange,data.snapshot.wallet.money-data.snapshot.initialMoney)
})
test('P39 detects omitted capture log even if SMM journal and wallet still agree',()=>{
  const d=fixture();d.logs.splice(0,1)
  assert.deepEqual(auditSmmP38CiSnapshot(d.snapshot).errors,[])
  rejects(d,'CI_CAPTURE_LOG_COUNT')
})
test('P39 detects duplicate capture log',()=>{
  const d=fixture();d.logs.push({...d.logs[0]})
  rejects(d,'CI_CAPTURE_LOG_COUNT')
  rejects(d,'CI_BALANCE_LOG_TOTAL_COUNT')
})
test('P39 detects refund receipt missing from existing VNHOST LogBalance',()=>{
  const d=fixture();d.logs=d.logs.filter(row=>!row.content.includes('REFUND'))
  rejects(d,'CI_REFUND_LOG_COUNT')
})
test('P39 refuses a balance log belonging to a different user',()=>{
  const d=fixture();d.logs[0].userId='aaaaaaaaaaaaaaaaaaaaaaaa'
  rejects(d,'CI_BALANCE_LOG_OWNER_MISMATCH')
})
test('P39 refuses orphan LogBalance from unknown order even with valid amount',()=>{
  const d=fixture();d.logs.push({...d.logs[0],content:`SMM QA CAPTURE ${id(99)}`})
  rejects(d,'ORPHAN_CI_BALANCE_LOG')
})
test('P39 refuses non-SMM financial log in isolated fixture',()=>{
  const d=fixture();d.logs.push({...d.logs[0],content:'VNHOST transfer (not SMM)'})
  rejects(d,'UNEXPECTED_CI_BALANCE_LOG')
})
test('P39 checks each before + change = after, even if net sum is correct',()=>{
  const d=fixture();d.logs[0].moneyBefore+=1
  rejects(d,'CI_BALANCE_LOG_ARITHMETIC')
})
test('P39 detects wrong capture amount and net movement',()=>{
  const d=fixture();d.logs[0].moneyChange=-12
  d.logs[0].moneyAfter=d.logs[0].moneyBefore-12
  rejects(d,'CI_CAPTURE_LOG_AMOUNT')
  rejects(d,'CI_BALANCE_LOG_NET_CHANGE')
})
test('P39 refuses forged refund amount',()=>{
  const d=fixture();const row=d.logs.find(x=>x.content.includes('REFUND'))
  row.moneyChange=5;row.moneyAfter=row.moneyBefore+5
  rejects(d,'CI_REFUND_LOG_AMOUNT')
})
test('P39 requires a corresponding APPLIED SMM journal for each money log',()=>{
  const d=fixture();d.snapshot.operations.find(x=>x.kind==='CAPTURE').status='FAILED'
  rejects(d,'CI_CAPTURE_LOG_COUNT')
})
test('P39 validates CI runner fetches all VNHOST balance history and fails before PASS',()=>{
  const src=readFileSync(new URL('../scripts/smm-p37-ephemeral-ci-integration.ts',import.meta.url),'utf8')
  assert.match(src,/LogBalance\.find\(\{\}\)/)
  assert.match(src,/LogBalance\]\) await model\.createIndexes\(\)/)
  assert.ok(src.indexOf('auditSmmP39CiBalanceLogs(') < src.indexOf('outcome: "PASS"'))
  assert.ok(src.indexOf('check(balanceLogReport.errors.length === 0') < src.indexOf('outcome: "PASS"'))
})
