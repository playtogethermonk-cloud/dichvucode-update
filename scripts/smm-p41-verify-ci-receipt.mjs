/** P41: read-only CI gate; never connects to MongoDB, wallets or NCC. */
import { lstat, readFile } from 'node:fs/promises'
import { auditSmmP41CiReceipt } from '../src/lib/smm/ephemeral-ci-receipt.ts'

async function main() {
  if (process.argv.length !== 3 || process.env.CI !== 'true' ||
      process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('P41 receipt gate requires GitHub Actions and a single artifact path')
  }
  const path = process.argv[2]
  const file = await lstat(path)
  if (!file.isFile() || file.isSymbolicLink() || file.size < 20 || file.size > 16_384) {
    throw new Error('P41 refuses missing, symlinked or oversized receipt')
  }
  const contents = await readFile(path, 'utf8')
  const receipt = JSON.parse(contents)
  const report = auditSmmP41CiReceipt(receipt, {
    commitSha: process.env.GITHUB_SHA ?? '', runId: process.env.GITHUB_RUN_ID ?? '',
    runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? '',
  })
  if (report.errors.length) throw new Error(`P41 receipt gate FAIL: ${report.errors.join(', ')}`)
  console.log(`P41 synthetic receipt verified: orders=${report.auditedOrders}, balanceLogs=${report.auditedFinancialLogs}`)
  console.log('PASS: provenance + three negative controls. Production NOT validated.')
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : 'P41 receipt gate failed')
  process.exitCode = 1
})
