/**
 * P39: independent, pure verification of the existing VNHOST LogBalance book
 * after an ephemeral MongoDB CI transaction run. The SMM journal and the
 * wallet balance can agree even if VNHOST's ordinary balance history is wrong.
 * Never repairs money, writes a document, or calls a supplier.
 */
import type { P38CiSnapshot, P38Op } from "./ephemeral-ci-audit"

export type P39BalanceLog = {
  userId: string
  content: string
  moneyBefore: number
  moneyChange: number
  moneyAfter: number
}

export type P39BalanceLogAudit = {
  checkedLogs: number
  expectedLogCount: number
  totalLoggedChange: number
  errors: string[]
}

export function auditSmmP39CiBalanceLogs(
  snapshot: P38CiSnapshot,
  logs: readonly P39BalanceLog[],
): P39BalanceLogAudit {
  const errors = new Set<string>()
  const issue = (code: string) => { errors.add(code) }
  const orders = new Map(snapshot.orders.map(order => [order.id.toLowerCase(), order]))
  const entriesByOrder = new Map<string, P39BalanceLog[]>()
  const userId = snapshot.expectedUserId.toLowerCase()
  let totalLoggedChange = 0
  let expectedLogCount = 0

  if (logs.length > 1_500 || snapshot.orders.length > 500) issue("LOG_FIXTURE_SIZE_INVALID")
  for (const row of logs) {
    const match = /^SMM QA (CAPTURE|DUAL-REVIEW CAPTURE|REFUND) ([a-f\d]{24})$/i.exec(row.content)
    if (!match) { issue("UNEXPECTED_CI_BALANCE_LOG"); continue }
    const orderId = match[2].toLowerCase()
    if (!orders.has(orderId)) issue("ORPHAN_CI_BALANCE_LOG")
    if (row.userId.toLowerCase() !== userId) issue("CI_BALANCE_LOG_OWNER_MISMATCH")
    if (![row.moneyBefore, row.moneyChange, row.moneyAfter].every(Number.isSafeInteger) ||
        row.moneyBefore < 0 || row.moneyAfter < 0 ||
        row.moneyBefore + row.moneyChange !== row.moneyAfter) issue("CI_BALANCE_LOG_ARITHMETIC")
    totalLoggedChange += row.moneyChange
    const previous = entriesByOrder.get(orderId) ?? []
    previous.push(row)
    entriesByOrder.set(orderId, previous)
  }

  for (const [orderId, order] of orders) {
    const operations = snapshot.operations.filter(op => op.orderId.toLowerCase() === orderId)
    const applied = (kind: P38Op["kind"]) => operations.filter(op => op.kind === kind && op.status === "APPLIED")
    const capture = applied("CAPTURE")
    const refund = applied("REFUND")
    const byKind = entriesByOrder.get(orderId) ?? []
    const captureLogs = byKind.filter(log => /^SMM QA (CAPTURE|DUAL-REVIEW CAPTURE) /i.test(log.content))
    const refundLogs = byKind.filter(log => /^SMM QA REFUND /i.test(log.content))
    const captureExpected = order.chargedVnd > 0 ? 1 : 0
    const refundExpected = order.refundedVnd > 0 ? 1 : 0
    expectedLogCount += captureExpected + refundExpected
    if (captureLogs.length !== captureExpected || capture.length !== captureExpected) issue("CI_CAPTURE_LOG_COUNT")
    if (refundLogs.length !== refundExpected || refund.length !== refundExpected) issue("CI_REFUND_LOG_COUNT")
    if (captureLogs.some(log => log.moneyChange !== -order.chargedVnd) ||
        capture.some(op => op.amountVnd !== order.chargedVnd)) issue("CI_CAPTURE_LOG_AMOUNT")
    if (refundLogs.some(log => log.moneyChange !== order.refundedVnd) ||
        refund.some(op => op.amountVnd !== order.refundedVnd)) issue("CI_REFUND_LOG_AMOUNT")
  }
  if (logs.length !== expectedLogCount) issue("CI_BALANCE_LOG_TOTAL_COUNT")
  if (!Number.isSafeInteger(totalLoggedChange) ||
      !Number.isSafeInteger(snapshot.wallet.money) ||
      !Number.isSafeInteger(snapshot.initialMoney) ||
      snapshot.initialMoney + totalLoggedChange !== snapshot.wallet.money) {
    issue("CI_BALANCE_LOG_NET_CHANGE")
  }
  return {
    checkedLogs: logs.length,
    expectedLogCount,
    totalLoggedChange,
    errors: [...errors].sort(),
  }
}
