/**
 * P37 CI-only real MongoDB replica-set integration harness.
 * Seeds exclusively a DISPOSABLE local database, then runs existing P24, P26
 * and P36 QA scripts as child processes. Never sends HTTP/NCC requests.
 * CI, localhost, exact database name, mock mode and explicit ACK are mandatory
 * BEFORE connecting or creating collections. CI tears down MongoDB afterward.
 *
 * CI=true GITHUB_ACTIONS=true NODE_ENV=development SMM_MODE=mock \
 * SMM_CHECKOUT_ENABLED=false SMM_FINANCE_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_DISPATCH_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_UNKNOWN_REVIEW_QA_ENABLED=STAGING_ONLY_I_ACCEPT \
 * SMM_FINANCE_STAGING_DB_NAME=vnhost_smm_ci_staging \
 * MONGODB_URI='mongodb://127.0.0.1:27017/vnhost_smm_ci_staging?replicaSet=rs0&directConnection=true' \
 * SMM_P37_CI_ACK=EPHEMERAL_P37_MONGO_WRITES_ARE_OK \
 * npm run smm:ci:staging
 */
import { randomUUID } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { spawnSync } from "node:child_process"
import mongoose from "mongoose"
import { connectDB } from "../src/lib/db"
import { smmP37EphemeralCiAllowed } from "../src/lib/smm/ephemeral-ci-gate"
import { SmmOrder } from "../src/models/smm-order.model"
import { SmmProvider } from "../src/models/smm-provider.model"
import { SmmCategory } from "../src/models/smm-category.model"
import { SmmService } from "../src/models/smm-service.model"
import { SmmWalletOperation } from "../src/models/smm-wallet-operation.model"
import { SmmDispatchAttempt } from "../src/models/smm-dispatch-attempt.model"
import { SmmDispatchReview } from "../src/models/smm-dispatch-review.model"
import { User } from "../src/models/user.model"
import { LogBalance } from "../src/models/log.model"
import { assertDispatchQaGate } from "../src/services/smm/dispatch-qa.service"
import { auditSmmP38CiSnapshot, SMM_EPHEMERAL_CI_INITIAL_MONEY } from "../src/lib/smm/ephemeral-ci-audit"
import { auditSmmP39CiBalanceLogs } from "../src/lib/smm/ephemeral-ci-balance-log-audit"
import { auditSmmP40CiBalanceTrail } from "../src/lib/smm/ephemeral-ci-balance-trail"
import { SMM_P41_CI_RECEIPT_SCHEMA } from "../src/lib/smm/ephemeral-ci-receipt"

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}

function smoke(name: string, file: string, args: string[], acknowledgements: Record<string, string>) {
  console.log(`[P37] ${name}: launching synthetic MongoDB smoke (NO NCC IO)`)
  const child = spawnSync(process.execPath, ["--import", "tsx", file, "--execute", ...args], {
    cwd: process.cwd(), stdio: "inherit",
    env: { ...process.env, ...acknowledgements }, timeout: 120_000,
  })
  if (child.error || child.status !== 0 || child.signal) {
    throw new Error(`[P37] ${name} failed (exit=${child.status ?? "none"}, signal=${child.signal ?? "none"})`)
  }
  console.log(`[P37] ${name}: passed`)
}

async function main() {
  // Use a positive --execute argument so an accidental CLI invocation never
  // creates the disposable fixtures even if a developer copied CI flags.
  check(smmP37EphemeralCiAllowed(process.env, process.argv.length === 3 && process.argv[2] === "--execute"),
    "P37 refuses non-CI, non-loopback or non-ephemeral database settings")
  // These model imports must not silently auto-create collections before the
  // empty-database check. CI itself creates each required index explicitly.
  mongoose.set("autoIndex", false)
  mongoose.set("autoCreate", false)
  await connectDB()
  const db = mongoose.connection.db
  check(db && db.databaseName === "vnhost_smm_ci_staging", "P37 wrong database")
  check((await db.admin().command({ hello: 1 })).setName === "rs0", "P37 requires local rs0 replica set")
  // Never reuse an existing QA or production database. Fixture setup is only
  // allowed in a fresh ephemeral runner, before creating even a single index.
  const existing = await db.listCollections({}, { nameOnly: true }).toArray()
  check(existing.length === 0, "P37 refuses non-empty DB; start a fresh MongoDB container")

  // The application itself MUST run against actual unique indexes. Creating
  // them is part of disposable CI fixture provisioning, not the QA services.
  for (const model of [User, SmmProvider, SmmCategory, SmmService, SmmOrder,
    SmmWalletOperation, SmmDispatchAttempt, SmmDispatchReview, LogBalance]) await model.createIndexes()
  await assertDispatchQaGate()

  const nonce = randomUUID().replaceAll("-", "").slice(0, 12)
  const users = await User.create([
    { username: `p37_customer_${nonce}`, email: `p37_customer_${nonce}@example.invalid`,
      password: "CI_DISABLED_AUTH_NOT_A_PASSWORD", money: SMM_EPHEMERAL_CI_INITIAL_MONEY, reservedMoney: 0,
      banned: 0, admin: 0 },
    ...["a", "b", "c"].map(label => ({
      username: `p37_admin_${label}_${nonce}`, email: `p37_admin_${label}_${nonce}@example.invalid`,
      password: "CI_DISABLED_AUTH_NOT_A_PASSWORD", money: 0, reservedMoney: 0,
      banned: 0, admin: 1,
    })),
  ])
  const provider = await SmmProvider.create({ name: `P37 local synthetic NCC ${nonce}`,
    endpoint: "https://example.invalid/never-contact", encryptedApiKey: "CI_NO_PROVIDER_SECRET",
    enabled: true, currency: "VND", fxVndPerCurrency: "1", markupBps: 2000 })
  const category = await SmmCategory.create({ providerId: provider._id,
    externalName: "P37 synthetic", title: "P37 synthetic", active: true })
  const service = await SmmService.create({ providerId: provider._id,
    categoryId: category._id, externalId: "P37-CI-1", name: "Synthetic QA only",
    ratePerThousand: "10000", min: 1, max: 10000, type: "Default",
    canRefill: false, canCancel: false, canDripfeed: false, visible: true, available: true })
  const [customer, adminA, adminB, adminC] = users.map(user => String(user._id))
  const serviceId = String(service._id)
  // Discard the parent DB connection while the independent CLI processes run.
  // They each connect, transact and close their own sessions.
  await mongoose.disconnect()

  for (const mode of ["accepted", "accepted-partial", "rejected", "timeout"]) {
    smoke(`P24 ${mode}`, "scripts/smm-p24-staging-smoke.ts",
      [customer, serviceId, "https://example.com/p37-qa-only", "100", mode],
      { SMM_P24_E2E_ACK: "STAGING_MUTATIONS_ARE_OK" })
  }
  smoke("P26 concurrent reserves and rollback", "scripts/smm-p26-concurrency-rollback-smoke.ts",
    [customer, serviceId, adminA, adminB], {
      SMM_P26_RACE_ACK: "STAGING_P26_WRITES_ARE_OK",
      SMM_P26_ROLLBACK_PROBE_ACK: "STAGING_P26_ROLLBACK_IS_OK",
    })
  smoke("P36 distinct approvers and settlement rollback", "scripts/smm-p36-unknown-review-race-rollback-smoke.ts",
    [customer, serviceId, adminA, adminB, adminC], {
      SMM_P36_RACE_ACK: "STAGING_P36_RACE_WRITES_ARE_OK",
      SMM_P36_SETTLEMENT_ROLLBACK_ACK: "STAGING_P36_SETTLEMENT_ROLLBACK_IS_OK",
    })

  // Independent postcondition across ALL smoke processes (not just their logs).
  // connectDB uses a long-lived application cache; after deliberately closing
  // this CI parent connection, reconnect the underlying client explicitly.
  await mongoose.connect(process.env.MONGODB_URI!)
  // P38: audit EVERY synthetic order, journal entry, send-intent and review.
  // Comparing heldMoney alone could hide incorrect captures/refunds, foreign
  // journal owners or orphan records while still printing a false PASS.
  const [allOrders, operations, attempts, reviews, wallet, balanceLogs] = await Promise.all([
    SmmOrder.find({}).lean(),
    SmmWalletOperation.find({}).lean(),
    SmmDispatchAttempt.find({}).lean(),
    SmmDispatchReview.find({}).lean(),
    User.findById(customer).select("money reservedMoney balanceReservations").lean(),
    LogBalance.find({}).limit(1_501).lean(),
  ])
  check(wallet, "P38 final fixture wallet missing")
  const snapshot = {
    expectedUserId: customer, expectedProviderId: String(provider._id),
    expectedServiceId: serviceId, initialMoney: SMM_EPHEMERAL_CI_INITIAL_MONEY,
    wallet: { money: wallet.money, reservedMoney: wallet.reservedMoney,
      balanceReservations: wallet.balanceReservations ?? {} },
    orders: allOrders.map(row => ({ id: String(row._id), userId: String(row.userId),
      providerId: String(row.providerId), serviceId: String(row.serviceId),
      qaSandbox: row.qaSandbox, status: row.status, reservedVnd: row.reservedVnd,
      chargedVnd: row.chargedVnd, refundedVnd: row.refundedVnd })),
    operations: operations.map(row => ({ orderId: String(row.orderId), userId: String(row.userId),
      businessKey: row.businessKey, kind: row.kind, status: row.status, amountVnd: row.amountVnd })),
    attempts: attempts.map(row => ({ orderId: String(row.orderId), userId: String(row.userId),
      providerId: String(row.providerId), attemptToken: row.attemptToken,
      phase: row.phase, supplierRequestSent: row.supplierRequestSent,
      workerState: row.workerState, workerClaimToken: row.workerClaimToken,
      workerClaimedAt: row.workerClaimedAt })),
    reviews: reviews.map(row => ({ orderId: String(row.orderId), attemptToken: row.attemptToken,
      state: row.state, decision: row.decision,
      proposedBy: String(row.proposedBy),
      approvedBy: row.approvedBy ? String(row.approvedBy) : null })),
  }
  const report = auditSmmP38CiSnapshot(snapshot)
  check(report.errors.length === 0, `P38 full CI ledger audit failed: ${report.errors.join(",")}`)
  // P41: verify that the ledger auditor rejects an independently forged
  // wallet total. Mutation is confined to an in-memory object copy.
  const forgedLedgerReport = auditSmmP38CiSnapshot({ ...snapshot,
    wallet: { ...snapshot.wallet, money: snapshot.wallet.money + 1 } })
  check(forgedLedgerReport.errors.includes("WALLET_MONEY_MISMATCH"),
    "P41 negative wallet-ledger control was not detected")
  const balanceLogRows = balanceLogs.map(row => ({
    userId: String(row.userId), content: row.content, moneyBefore: row.moneyBefore,
    moneyChange: row.moneyChange, moneyAfter: row.moneyAfter,
  }))
  const balanceLogReport = auditSmmP39CiBalanceLogs(snapshot, balanceLogRows)
  check(balanceLogReport.errors.length === 0,
    `P39 VNHOST LogBalance audit failed: ${balanceLogReport.errors.join(",")}`)
  // P41: removing exactly one legitimate financial log must be detected by
  // the independent VNHOST LogBalance auditor, without writing to MongoDB.
  const missingLogIndex = balanceLogRows.findIndex(row =>
    /^SMM QA (CAPTURE|DUAL-REVIEW CAPTURE) /i.test(row.content))
  check(missingLogIndex >= 0, "P41 requires at least one synthetic capture log")
  const forgedBalanceLogReport = auditSmmP39CiBalanceLogs(snapshot,
    balanceLogRows.filter((_, index) => index !== missingLogIndex))
  check(forgedBalanceLogReport.errors.includes("CI_CAPTURE_LOG_COUNT") &&
    forgedBalanceLogReport.errors.includes("CI_BALANCE_LOG_TOTAL_COUNT"),
    "P41 negative VNHOST LogBalance control was not detected")
  // P40: per-log arithmetic and the net sum do NOT establish a continuous
  // balance history. Audit that all rows can form one path from the starting
  // wallet balance to the final wallet balance, independent of timestamp ties.
  const moneyEdges = balanceLogs.map(row => ({ moneyBefore: row.moneyBefore,
    moneyChange: row.moneyChange, moneyAfter: row.moneyAfter }))
  const trailReport = auditSmmP40CiBalanceTrail(snapshot.initialMoney,
    snapshot.wallet.money, moneyEdges)
  check(trailReport.errors.length === 0,
    `P40 VNHOST balance-history continuity failed: ${trailReport.errors.join(",")}`)
  // Negative control: a corrupted but arithmetically valid log can pass P39.
  // Make a memory-only copy (NEVER a database write) and verify P40 detects it.
  check(moneyEdges.length > 0, "P40 requires captured QA balance history")
  const forgedEdges = moneyEdges.map((row, index) => index === 0 ? {
    ...row, moneyBefore: row.moneyBefore + 100_000_000,
    moneyAfter: row.moneyAfter + 100_000_000,
  } : row)
  const forgedReport = auditSmmP40CiBalanceTrail(snapshot.initialMoney,
    snapshot.wallet.money, forgedEdges)
  check(forgedReport.errors.includes("CI_BALANCE_TRAIL_DISCONNECTED") ||
    forgedReport.errors.includes("CI_BALANCE_TRAIL_BROKEN_LINK") ||
    forgedReport.errors.includes("CI_BALANCE_TRAIL_ENDPOINT_MISSING"),
    "P40 negative continuity control was not detected")
  // Persist an auditable GitHub Actions receipt ONLY after every check passed.
  // A PASS in stdout without an artifact cannot independently establish that
  // MongoDB CI executed. Never include credentials, customer data or URLs.
  const runnerTemp = process.env.RUNNER_TEMP
  const commitSha = process.env.GITHUB_SHA
  const runId = process.env.GITHUB_RUN_ID
  const runAttempt = process.env.GITHUB_RUN_ATTEMPT
  check(Boolean(runnerTemp && /^[a-f\d]{40}$/i.test(commitSha ?? "") &&
    /^[1-9]\d*$/.test(runId ?? "") && /^[1-9]\d*$/.test(runAttempt ?? "")),
    "P41 requires GitHub Actions run and attempt context")
  const receipt = { schema: SMM_P41_CI_RECEIPT_SCHEMA, commitSha,
    runId, runAttempt, mongoReplicaSet: "rs0", syntheticDb: "vnhost_smm_ci_staging",
    qaOrdersAudited: report.auditedOrders, journalRowsAudited: report.auditedOperations,
    vnhostBalanceLogsAudited: balanceLogReport.checkedLogs,
    continuousBalanceHistoryAudited: trailReport.checkedLogs,
    negativeLedgerControlDetected: true, negativeBalanceLogControlDetected: true,
    negativeContinuityControlDetected: true, supplierCallsMade: 0,
    expectedMoney: report.expectedMoney,
    expectedReservedMoney: report.expectedReservedMoney,
    outcome: "PASS", productionValidated: false }
  await writeFile(join(runnerTemp!, "smm-p40-mongo-ci-receipt.json"),
    JSON.stringify(receipt, null, 2) + "\n", { flag: "wx", mode: 0o600 })
  console.log(JSON.stringify(receipt, null, 2))
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : "P37 ephemeral integration failure")
  process.exitCode = 1
}).finally(async () => { await mongoose.disconnect() })
