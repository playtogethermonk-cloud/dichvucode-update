/**
 * P41: pure, fail-closed verifier for the disposable MongoDB CI receipt.
 *
 * A receipt is NOT a production attestation. The verifier only establishes
 * that the expected GitHub run/attempt uploaded a well-formed synthetic QA
 * result and that ALL three read-only auditor negative controls succeeded.
 * The workflow gate also depends on the separate application build job.
 */
export const SMM_P41_CI_RECEIPT_SCHEMA = "smm-p41-ephemeral-ci-receipt-v2"

export type P41CiRun = {
  commitSha: string
  runId: string
  runAttempt: string
}

export type P41CiReceiptAudit = {
  errors: string[]
  auditedOrders: number
  auditedFinancialLogs: number
}

const expectedKeys = new Set([
  "schema", "commitSha", "runId", "runAttempt", "mongoReplicaSet", "syntheticDb",
  "qaOrdersAudited", "journalRowsAudited", "vnhostBalanceLogsAudited",
  "continuousBalanceHistoryAudited", "negativeLedgerControlDetected",
  "negativeBalanceLogControlDetected", "negativeContinuityControlDetected",
  "supplierCallsMade", "expectedMoney", "expectedReservedMoney", "outcome", "productionValidated",
])

function positiveDecimal(input: string): boolean {
  return /^[1-9]\d*$/.test(input) && Number.isSafeInteger(Number(input))
}

/** Validate an untrusted downloaded artifact without coercion or side effects. */
export function auditSmmP41CiReceipt(receipt: unknown, expected: P41CiRun): P41CiReceiptAudit {
  const errors = new Set<string>()
  const fail = (code: string) => { errors.add(code) }
  const record = receipt !== null && typeof receipt === "object" &&
    !Array.isArray(receipt) ? receipt as Record<string, unknown> : null
  const int = (value: unknown, min: number, max: number) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max

  // Refuse any extra fields (especially accidental PII/secrets) and missing
  // fields. A downstream verifier must not silently accept a legacy schema.
  if (!record || Object.keys(record).length !== expectedKeys.size ||
    Object.keys(record).some(key => !expectedKeys.has(key))) fail("P41_RECEIPT_SHAPE_INVALID")
  const data = record ?? {}
  if (data.schema !== SMM_P41_CI_RECEIPT_SCHEMA || data.outcome !== "PASS" ||
      data.mongoReplicaSet !== "rs0" || data.syntheticDb !== "vnhost_smm_ci_staging" ||
      data.productionValidated !== false || data.supplierCallsMade !== 0) {
    fail("P41_RECEIPT_BOUNDARY_INVALID")
  }
  // The attempt ID matters when GitHub Actions reruns an existing run ID.
  // Only the exact commit/run/attempt currently executing can pass the gate.
  if (!/^[a-f\d]{40}$/i.test(expected.commitSha) ||
      !positiveDecimal(expected.runId) || !positiveDecimal(expected.runAttempt) ||
      data.commitSha !== expected.commitSha ||
      data.runId !== expected.runId || data.runAttempt !== expected.runAttempt) {
    fail("P41_RECEIPT_PROVENANCE_INVALID")
  }
  if (!int(data.qaOrdersAudited, 10, 500) ||
      !int(data.journalRowsAudited, Number(data.qaOrdersAudited) || 0, 2_500) ||
      !int(data.vnhostBalanceLogsAudited, 1, 1_500) ||
      data.continuousBalanceHistoryAudited !== data.vnhostBalanceLogsAudited ||
      !int(data.expectedMoney, 0, Number.MAX_SAFE_INTEGER) ||
      !int(data.expectedReservedMoney, 0, Number.MAX_SAFE_INTEGER) ||
      Number(data.expectedReservedMoney) > Number(data.expectedMoney)) {
    fail("P41_RECEIPT_COUNTS_INVALID")
  }
  for (const key of ["negativeLedgerControlDetected", "negativeBalanceLogControlDetected",
    "negativeContinuityControlDetected"]) {
    if (data[key] !== true) fail("P41_RECEIPT_NEGATIVE_CONTROLS_INCOMPLETE")
  }
  return {
    errors: [...errors].sort(),
    auditedOrders: int(data.qaOrdersAudited, 0, 500) ? data.qaOrdersAudited as number : 0,
    auditedFinancialLogs: int(data.vnhostBalanceLogsAudited, 0, 1_500) ? data.vnhostBalanceLogsAudited as number : 0,
  }
}
