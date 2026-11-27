/**
 * P38: comprehensive, deterministic cross-script audit for the disposable
 * SMM MongoDB replica-set CI job. This module is PURE: no Mongoose, I/O,
 * provider calls, balance writes or implicit database setup.
 */
import { auditSmmQaLedger, type QaAuditReservation } from "./staging-ledger-audit"

export const SMM_EPHEMERAL_CI_INITIAL_MONEY = 1_000_000_000

export type P38Order = {
  id: string; userId: string; providerId: string; serviceId: string
  qaSandbox: boolean; status: string; reservedVnd: number
  chargedVnd: number; refundedVnd: number
}
export type P38Op = {
  orderId: string; userId: string; businessKey: string
  kind: string; status: string; amountVnd: number
}
export type P38Attempt = {
  orderId: string; userId: string; providerId: string
  attemptToken: string; phase: string; supplierRequestSent: boolean
  workerState?: "PENDING" | "CLAIMED" | "DONE" | "REVIEW_REQUIRED"
  workerClaimToken?: string | null; workerClaimedAt?: Date | null
}
export type P38Review = {
  orderId: string; attemptToken: string; state: string; decision: string
  proposedBy?: string; approvedBy?: string | null
}
export type P38CiSnapshot = {
  expectedUserId: string; expectedProviderId: string; expectedServiceId: string
  initialMoney: number
  wallet: { money: number; reservedMoney: number;
    balanceReservations: Record<string, { amount: number; status: string }> }
  orders: readonly P38Order[]
  operations: readonly P38Op[]
  attempts: readonly P38Attempt[]
  reviews: readonly P38Review[]
}
export type P38CiAuditReport = {
  auditedOrders: number; auditedOperations: number; expectedMoney: number
  expectedReservedMoney: number; errors: string[]
}

/** Fail closed on *all* QA rows, not just an aggregate hold balance. */
export function auditSmmP38CiSnapshot(input: P38CiSnapshot): P38CiAuditReport {
  const errors = new Set<string>()
  const issue = (code: string) => { errors.add(code) }
  const bad = (value: number) => !Number.isSafeInteger(value) || value < 0
  const normalized = (id: string) => id.toLowerCase()
  const userId = normalized(input.expectedUserId)
  const providerId = normalized(input.expectedProviderId)
  const serviceId = normalized(input.expectedServiceId)
  if (![userId, providerId, serviceId].every(x => /^[a-f\d]{24}$/.test(x))) issue("FIXTURE_ID_INVALID")
  if (bad(input.initialMoney) || bad(input.wallet.money) || bad(input.wallet.reservedMoney) ||
    input.wallet.money < input.wallet.reservedMoney) issue("WALLET_AMOUNT_INVALID")
  if (input.orders.length < 10 || input.orders.length > 500 ||
      input.operations.length > 2_500 || input.attempts.length > 500 || input.reviews.length > 500) {
    issue("CI_FIXTURE_SIZE_INVALID")
  }
  const orders = new Map<string, P38Order>()
  for (const row of input.orders) {
    const id = normalized(row.id)
    if (orders.has(id)) issue("ORDER_DUPLICATE")
    if (!/^[a-f\d]{24}$/.test(id) || !row.qaSandbox ||
        normalized(row.userId) !== userId || normalized(row.providerId) !== providerId ||
        normalized(row.serviceId) !== serviceId) issue("ORDER_FIXTURE_BOUNDARY")
    orders.set(id, row)
  }
  const operations = new Map<string, P38Op[]>()
  const businessKeys = new Set<string>()
  for (const op of input.operations) {
    const id = normalized(op.orderId)
    if (!orders.has(id)) issue("ORPHAN_WALLET_OPERATION")
    if (businessKeys.has(op.businessKey)) issue("DUPLICATE_BUSINESS_KEY")
    businessKeys.add(op.businessKey)
    const rows = operations.get(id) ?? []
    rows.push(op)
    operations.set(id, rows)
  }
  const attempts = new Map<string, P38Attempt>()
  for (const row of input.attempts) {
    const id = normalized(row.orderId)
    if (!orders.has(id)) issue("ORPHAN_DISPATCH_ATTEMPT")
    if (attempts.has(id)) issue("DUPLICATE_DISPATCH_ATTEMPT")
    if (row.supplierRequestSent !== false) issue("SUPPLIER_SIDE_EFFECT")
    attempts.set(id, row)
  }
  const reviews = new Map<string, P38Review>()
  for (const row of input.reviews) {
    const id = normalized(row.orderId)
    if (!orders.has(id)) issue("ORPHAN_DISPATCH_REVIEW")
    if (reviews.has(id)) issue("DUPLICATE_DISPATCH_REVIEW")
    if (!attempts.has(id)) issue("REVIEW_WITHOUT_DISPATCH")
    reviews.set(id, row)
  }
  const reservationKeys = Object.keys(input.wallet.balanceReservations ?? {})
  for (const key of reservationKeys) {
    if (!orders.has(normalized(key))) issue("ORPHAN_WALLET_RESERVATION")
  }
  let expectedMoney = input.initialMoney
  let expectedReservedMoney = 0
  for (const [id, order] of orders) {
    const reserve: QaAuditReservation = input.wallet.balanceReservations?.[id] ?? null
    // Disposable CI never prunes reservations; a missing terminal record is
    // also a regression even though normal long-lived VNHOST may prune it.
    if (!reserve) issue("MISSING_CI_RESERVATION")
    if (bad(order.reservedVnd) || bad(order.chargedVnd) || bad(order.refundedVnd)) {
      issue("ORDER_AMOUNT_INVALID")
    }
    expectedMoney -= order.chargedVnd - order.refundedVnd
    if (["RESERVED", "SUBMITTING", "UNKNOWN_UPSTREAM"].includes(order.status)) {
      expectedReservedMoney += order.reservedVnd
    }
    const attempt = attempts.get(id)
    const review = reviews.get(id)
    const rowIssues = auditSmmQaLedger(order, operations.get(id) ?? [], reserve,
      attempt ?? null, review ?? null, { orderId: id, userId, providerId })
    for (const code of rowIssues) issue(`ORDER_${code}`)
    if (operations.get(id)?.length && (operations.get(id)?.length ?? 0) > 4) {
      issue("EXCESS_JOURNAL_ROWS")
    }
  }
  if (!Number.isSafeInteger(expectedMoney) || !Number.isSafeInteger(expectedReservedMoney) ||
      expectedMoney < 0 || expectedReservedMoney < 0) issue("EXPECTED_BALANCE_INVALID")
  if (input.wallet.money !== expectedMoney) issue("WALLET_MONEY_MISMATCH")
  if (input.wallet.reservedMoney !== expectedReservedMoney) issue("WALLET_HOLD_MISMATCH")
  return { auditedOrders: orders.size, auditedOperations: input.operations.length,
    expectedMoney, expectedReservedMoney, errors: [...errors].sort() }
}
