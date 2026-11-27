import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  smmP37EphemeralCiAllowed, SMM_P37_EPHEMERAL_DB, SMM_P37_EPHEMERAL_ACK,
} from '../src/lib/smm/ephemeral-ci-gate.ts'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const good = {
  CI:'true', GITHUB_ACTIONS:'true', NODE_ENV:'development', SMM_MODE:'mock',
  SMM_CHECKOUT_ENABLED:'false', SMM_FINANCE_QA_ENABLED:'STAGING_ONLY_I_ACCEPT',
  SMM_DISPATCH_QA_ENABLED:'STAGING_ONLY_I_ACCEPT',
  SMM_UNKNOWN_REVIEW_QA_ENABLED:'STAGING_ONLY_I_ACCEPT',
  SMM_FINANCE_STAGING_DB_NAME:SMM_P37_EPHEMERAL_DB,
  SMM_P37_CI_ACK:SMM_P37_EPHEMERAL_ACK,
  MONGODB_URI:`mongodb://127.0.0.1:27017/${SMM_P37_EPHEMERAL_DB}?replicaSet=rs0&directConnection=true`,
}
test('P37: explicit disposable CI MongoDB credentials-free URI passes', () => {
  assert.equal(smmP37EphemeralCiAllowed(good,true),true)
  assert.equal(smmP37EphemeralCiAllowed(good,false),false)
})
test('P37: every mandatory acknowledgement and mock-mode flag fails closed', () => {
  for (const field of Object.keys(good).filter(k=>k !== 'MONGODB_URI')) {
    assert.equal(smmP37EphemeralCiAllowed({...good,[field]:undefined},true),false,field)
  }
  assert.equal(smmP37EphemeralCiAllowed({...good,NODE_ENV:'production'},true),false)
  assert.equal(smmP37EphemeralCiAllowed({...good,SMM_CHECKOUT_ENABLED:'true'},true),false)
})
test('P37: rejects remote/SRV/authenticated and wrong-database URIs', () => {
  const invalid = [
    'mongodb://mongo.internal:27017/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true',
    'mongodb+srv://127.0.0.1/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true',
    'mongodb://admin:pass@127.0.0.1:27017/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true',
    'mongodb://127.0.0.1:27017/vnhost_production?replicaSet=rs0&directConnection=true',
    'mongodb://localhost:27017/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true',
    'mongodb://127.0.0.1:27017/vnhost_smm_ci_staging?replicaSet=rs1&directConnection=true',
    'mongodb://127.0.0.1:27017/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=false',
    'mongodb://127.0.0.1:27017/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true&tls=true',
    'mongodb://127.0.0.1:27018/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true',
    '',
  ]
  for (const MONGODB_URI of invalid) {
    assert.equal(smmP37EphemeralCiAllowed({...good,MONGODB_URI},true),false,MONGODB_URI)
  }
})
test('P37: fixture CI script refuses unsafe env before any database connection', () => {
  const script=read('scripts/smm-p37-ephemeral-ci-integration.ts')
  assert.ok(script.indexOf('smmP37EphemeralCiAllowed(')<script.indexOf('await connectDB()'))
  assert.ok(script.indexOf('db.listCollections(')<script.indexOf('model.createIndexes()'))
  assert.match(script,/existing\.length === 0/)
  assert.match(script,/assertDispatchQaGate\(\)/)
  assert.match(script,/await mongoose\.disconnect\(\)/)
  assert.doesNotMatch(script, /fetch\(|callSmmProvider|axios\.|https\.request/)
})
test('P37: CI actually invokes transaction, rollback, unknown-review and checks cross-script journal',()=>{
  const script=read('scripts/smm-p37-ephemeral-ci-integration.ts')
  for (const source of [
    'scripts/smm-p24-staging-smoke.ts',
    'scripts/smm-p26-concurrency-rollback-smoke.ts',
    'scripts/smm-p36-unknown-review-race-rollback-smoke.ts',
  ]) assert.ok(script.includes(source),source)
  assert.match(script,/spawnSync\(/)
  assert.match(script,/child\.status !== 0/)
  assert.match(script,/SmmWalletOperation\.find\(\{\}\)/)
  assert.match(script,/supplierRequestSent: row\.supplierRequestSent/)
  assert.match(script,/auditSmmP38CiSnapshot\(/)
})
test('P37: dedicated workflow provisions only local replica set and tears it down',()=>{
  const workflow=read('.github/workflows/smm-p37-ephemeral-replica-set.yml')
  assert.match(workflow, /mongo:7 --replSet rs0 --bind_ip_all/)
  assert.match(workflow, /127\.0\.0\.1:27017:27017/)
  assert.match(workflow, /rs\.initiate\(/)
  assert.match(workflow, /npm run smm:ci:staging/)
  assert.match(workflow, /docker rm -f smm-p37-ephemeral/)
  assert.doesNotMatch(workflow, /\$\{\{\s*secrets\./)
  assert.equal(JSON.parse(read('package.json')).scripts['smm:ci:staging'],
    'tsx scripts/smm-p37-ephemeral-ci-integration.ts --execute')
})
