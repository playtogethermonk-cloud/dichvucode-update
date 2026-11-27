/**
 * P35: Complete, deny-by-default QA journal fence for two-admin UNKNOWN review.
 * Called inside the SAME MongoDB transaction as order/intent/wallet reads.
 * No network access, database writes, or permission to resolve real orders.
 */
export type SmmUnknownJournalRow = {
  orderId: string
  userId: string
  businessKey: string
  kind: string
  status: string
  amountVnd: number
}
export type SmmUnknownJournalEvidence = {
  orderId: string
  userId: string
  reservedVnd: number
  chargedVnd: number
  refundedVnd: number
  walletReservationMatches: boolean
  walletMoney: number
  walletReservedMoney: number
  ledgerRows: readonly SmmUnknownJournalRow[]
}
export type SmmUnknownApprovedEvidence = SmmUnknownJournalEvidence & {
  decision: "ACCEPTED" | "REJECTED"
  orderStatus: string
}

function walletAndRowsValid(i: SmmUnknownJournalEvidence): boolean {
  if (!/^[0-9a-f]{24}$/i.test(i.orderId) || !/^[0-9a-f]{24}$/i.test(i.userId) ||
      !Number.isSafeInteger(i.reservedVnd) || i.reservedVnd <= 0 ||
      !Number.isSafeInteger(i.chargedVnd) || !Number.isSafeInteger(i.refundedVnd) ||
      i.chargedVnd < 0 || i.refundedVnd < 0 || i.refundedVnd > i.chargedVnd ||
      !i.walletReservationMatches ||
      !Number.isSafeInteger(i.walletMoney) || !Number.isSafeInteger(i.walletReservedMoney) ||
      i.walletMoney < 0 || i.walletReservedMoney < 0 || i.walletReservedMoney > i.walletMoney ||
      i.ledgerRows.length < 1 || i.ledgerRows.length > 3) return false
  return i.ledgerRows.every(row =>
    row.orderId === i.orderId && row.userId === i.userId &&
    ["RESERVE", "CAPTURE", "RELEASE", "REFUND"].includes(row.kind) &&
    row.businessKey === `smm:${i.orderId}:${row.kind === "REFUND" ? "REFUND:terminal" : row.kind}` &&
    row.status === "APPLIED" && Number.isSafeInteger(row.amountVnd) && row.amountVnd > 0
  ) && i.ledgerRows.filter(row => row.kind === "RESERVE" && row.amountVnd === i.reservedVnd).length === 1 &&
    i.ledgerRows.filter(row => row.kind === "RESERVE").length === 1
}

/** Pre-settlement: exactly one RESERVE; no foreign/duplicate/terminal/unknown row. */
export function smmUnknownHeldLedgerIntact(i: SmmUnknownJournalEvidence): boolean {
  return walletAndRowsValid(i) && i.ledgerRows.length === 1 &&
    i.chargedVnd === 0 && i.refundedVnd === 0 &&
    i.walletReservedMoney >= i.reservedVnd
}

/** Replay approval is READ-ONLY and must prove the entire subsequent ledger. */
export function smmUnknownApprovedLedgerIntact(i: SmmUnknownApprovedEvidence): boolean {
  if (!walletAndRowsValid(i)) return false
  const debits = i.ledgerRows.filter(r => r.kind === "CAPTURE")
  const releases = i.ledgerRows.filter(r => r.kind === "RELEASE")
  const refunds = i.ledgerRows.filter(r => r.kind === "REFUND")
  if (i.decision === "REJECTED") {
    return i.orderStatus === "REJECTED" && i.chargedVnd === 0 &&
      i.refundedVnd === 0 && i.ledgerRows.length === 2 && debits.length === 0 &&
      releases.length === 1 && releases[0].amountVnd === i.reservedVnd && refunds.length === 0
  }
  if (i.decision !== "ACCEPTED" || i.chargedVnd !== i.reservedVnd ||
      debits.length !== 1 || debits[0].amountVnd !== i.reservedVnd || releases.length !== 0 ||
      refunds.length > 1 || i.ledgerRows.length !== 2 + refunds.length) return false
  if (["PROCESSING", "COMPLETED"].includes(i.orderStatus)) {
    return i.refundedVnd === 0 && refunds.length === 0
  }
  if (i.orderStatus === "PARTIAL") {
    return i.refundedVnd > 0 && i.refundedVnd < i.chargedVnd && refunds.length === 1 &&
      refunds[0].amountVnd === i.refundedVnd
  }
  return i.orderStatus === "CANCELED" && i.refundedVnd === i.chargedVnd &&
    refunds.length === 1 && refunds[0].amountVnd === i.refundedVnd
}
