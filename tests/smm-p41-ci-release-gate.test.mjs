import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, symlinkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  auditSmmP41CiReceipt, SMM_P41_CI_RECEIPT_SCHEMA,
} from '../src/lib/smm/ephemeral-ci-receipt.ts'

const expected = { commitSha: 'a'.repeat(40), runId: '12345', runAttempt: '1' }
const valid = () => ({
  schema: SMM_P41_CI_RECEIPT_SCHEMA, commitSha: expected.commitSha,
  runId: expected.runId, runAttempt: expected.runAttempt,
  mongoReplicaSet: 'rs0', syntheticDb: 'vnhost_smm_ci_staging',
  qaOrdersAudited: 14, journalRowsAudited: 30,
  vnhostBalanceLogsAudited: 11, continuousBalanceHistoryAudited: 11,
  negativeLedgerControlDetected: true, negativeBalanceLogControlDetected: true,
  negativeContinuityControlDetected: true, supplierCallsMade: 0,
  expectedMoney: 999000, expectedReservedMoney: 400,
  outcome: 'PASS', productionValidated: false,
})
const errors = (value, run = expected) => auditSmmP41CiReceipt(value, run).errors
const rejects = (value, code, run = expected) =>
  assert.ok(errors(value, run).includes(code), `expected ${code}, got ${errors(value, run)}`)
const mutate = (key, value) => ({ ...valid(), [key]: value })
const read = relative => readFileSync(new URL(`../${relative}`, import.meta.url), 'utf8')

test('P41 accepts complete synthetic receipt bound to exact workflow run and attempt', () => {
  assert.deepEqual(errors(valid()), [])
  assert.equal(auditSmmP41CiReceipt(valid(), expected).auditedOrders, 14)
})
test('P41 rejects non-records, missing fields, extra fields and leaked secrets', () => {
  for (const value of [null, 'PASS', [], {}, { ...valid(), secret: 'must reject' },
    (() => { const result = valid(); delete result.runAttempt; return result })()]) {
    rejects(value, 'P41_RECEIPT_SHAPE_INVALID')
  }
})
test('P41 rejects wrong commit, run, rerun attempt and malformed CI provenance', () => {
  for (const changed of [
    mutate('commitSha', 'b'.repeat(40)), mutate('runId', '12346'), mutate('runAttempt', '2'),
  ]) rejects(changed, 'P41_RECEIPT_PROVENANCE_INVALID')
  for (const run of [{...expected,commitSha:'invalid'}, {...expected,runId:'0'},
    {...expected,runAttempt:'01'}, {...expected,runAttempt:'1x'}]) {
    rejects(valid(), 'P41_RECEIPT_PROVENANCE_INVALID', run)
  }
})
test('P41 fails closed for fake outcome, production marker, NCC calls, replica set and DB', () => {
  for (const [key, value] of [
    ['schema', 'smm-p40-ephemeral-ci-receipt-v1'], ['outcome', 'FAIL'],
    ['productionValidated', true], ['supplierCallsMade', 1],
    ['mongoReplicaSet', 'production'], ['syntheticDb', 'vnhost_live'],
  ]) rejects(mutate(key, value), 'P41_RECEIPT_BOUNDARY_INVALID')
})
test('P41 refuses zero, fractional, oversized, inconsistent or spoofed QA totals', () => {
  for (const [key, value] of [
    ['qaOrdersAudited', 0], ['qaOrdersAudited', 501],
    ['journalRowsAudited', 9], ['journalRowsAudited', '30'],
    ['vnhostBalanceLogsAudited', 0], ['vnhostBalanceLogsAudited', 1501],
    ['continuousBalanceHistoryAudited', 10], ['continuousBalanceHistoryAudited', 11.5],
    ['expectedMoney', -1], ['expectedMoney', 1.5],
    ['expectedReservedMoney', Number.MAX_SAFE_INTEGER],
  ]) rejects(mutate(key, value), 'P41_RECEIPT_COUNTS_INVALID')
})
test('P41 requires each of the three independent audit negative controls', () => {
  for (const key of [ 'negativeLedgerControlDetected', 'negativeBalanceLogControlDetected',
    'negativeContinuityControlDetected']) {
    rejects(mutate(key, false), 'P41_RECEIPT_NEGATIVE_CONTROLS_INCOMPLETE')
    rejects(mutate(key, 'true'), 'P41_RECEIPT_NEGATIVE_CONTROLS_INCOMPLETE')
  }
})
test('P41 downstream CLI verifier passes valid JSON and rejects forged rerun, secrets and symlinks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'smm-p41-gate-'))
  try {
    const path = join(dir, 'receipt.json')
    const env = { ...process.env, CI: 'true', GITHUB_ACTIONS: 'true',
      GITHUB_SHA: expected.commitSha, GITHUB_RUN_ID: expected.runId,
      GITHUB_RUN_ATTEMPT: expected.runAttempt }
    const run = (file = path, patch = {}) => spawnSync(process.execPath,
      ['--experimental-strip-types', 'scripts/smm-p41-verify-ci-receipt.mjs', file],
      { encoding: 'utf8', cwd: process.cwd(), env: { ...env, ...patch }, timeout: 30_000 })
    writeFileSync(path, JSON.stringify(valid()))
    const ok = run()
    assert.equal(ok.status, 0, ok.stderr)
    assert.match(ok.stdout, /Production NOT validated/)
    assert.notEqual(run(path, { GITHUB_RUN_ATTEMPT: '2' }).status, 0)
    assert.notEqual(run(path, { GITHUB_ACTIONS: 'false' }).status, 0)
    writeFileSync(path, JSON.stringify({ ...valid(), credentials: 'should reject' }))
    assert.notEqual(run().status, 0)
    writeFileSync(path, JSON.stringify(valid()))
    const link = join(dir, 'symlink.json')
    symlinkSync(path, link)
    assert.notEqual(run(link).status, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
test('P41 runner only writes receipt after P38/P39/P40 audits and three negative controls', () => {
  const source = read('scripts/smm-p37-ephemeral-ci-integration.ts')
  const checkpoints = [
    'check(report.errors.length === 0', 'P41 negative wallet-ledger control was not detected',
    'check(balanceLogReport.errors.length === 0',
    'P41 negative VNHOST LogBalance control was not detected',
    'check(trailReport.errors.length === 0',
    'P40 negative continuity control was not detected',
    'await writeFile(', 'outcome: "PASS"',
  ]
  const points = checkpoints.map(s => source.indexOf(s))
  assert.ok(points.every(n => n >= 0), points.toString())
  // `outcome: "PASS"` occurs before the actual receipt write but remains inside
  // the receipt object created only after every check. Validate order explicitly.
  assert.ok(points.slice(0, 6).every((n,i) => i===0 || n>points[i-1]))
  assert.ok(points[5] < source.indexOf('const receipt = {') &&
    source.indexOf('const receipt = {') < points[6])
  assert.match(source, /GITHUB_RUN_ATTEMPT/)
  assert.match(source, /negativeLedgerControlDetected: true, negativeBalanceLogControlDetected: true/)
  assert.doesNotMatch(source, /updateOne\(|deleteOne\(|dropDatabase\(|fetch\(/)
})
test('P41 GitHub workflow includes dev dependencies and blocks pass until both jobs succeed', () => {
  const yaml = read('.github/workflows/smm-p37-ephemeral-replica-set.yml')
  assert.match(yaml, /name: SMM P41/)
  assert.equal((yaml.match(/run: npm ci --include=dev/g) ?? []).length, 2)
  assert.match(yaml, /NODE_ENV: production/)
  assert.match(yaml, /needs: \[synthetic-mongo-transactions, application-typecheck-build\]/)
  assert.match(yaml, /uses: actions\/download-artifact@v4/)
  assert.match(yaml, /smm-p41-verify-ci-receipt\.mjs/)
  assert.match(yaml, /run: npm run typecheck/)
  assert.match(yaml, /run: npm run build/)
  assert.doesNotMatch(yaml, /\$\{\{\s*secrets\./)
})
