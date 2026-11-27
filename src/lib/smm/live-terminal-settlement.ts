/**
 * P45.4: deterministic production terminal state and captured-wallet audit.
 * This file has no database access and performs NO automatic provider settlement.
 * A supplier's STATUS alone never authorizes a refund.
 */
import { createHash } from "node:crypto"
import type { SmmUpstreamStatus } from "./provider-status"

export type LiveTerminalStatus = "COMPLETED" | "PARTIAL" | "CANCELED" | "REJECTED"
export type LiveTerminalObservation = Extract<SmmUpstreamStatus, "COMPLETED" | "PARTIAL" | "CANCELED" | "FAILED">

export function canonicalLiveTerminalStatus(upstreamStatus: string): LiveTerminalStatus {
  switch (upstreamStatus) {
    case "COMPLETED": return "COMPLETED"
    case "PARTIAL": return "PARTIAL"
    case "CANCELED": return "CANCELED"
    case "FAILED": return "REJECTED"
    default: throw new Error("NCC chưa có trạng thái cuối cùng đủ điều kiện quyết toán")
  }
}

export function validateLiveTerminalDecision(input: {
  upstreamStatus: string; chargedVnd: number; refundVnd: number; evidenceRef: string
}): { upstreamStatus: LiveTerminalObservation; terminalStatus: LiveTerminalStatus;
  chargedVnd: number; refundVnd: number; evidenceRef: string } {
  const terminalStatus = canonicalLiveTerminalStatus(input.upstreamStatus)
  if (!Number.isSafeInteger(input.chargedVnd) || input.chargedVnd <= 0 ||
      !Number.isSafeInteger(input.refundVnd) || input.refundVnd < 0 ||
      input.refundVnd > input.chargedVnd) {
    throw new Error("Số tiền đã CAPTURE và tiền hoàn phải là số nguyên VND hợp lệ")
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{11,159}$/.test(input.evidenceRef)) {
    throw new Error("Cần mã hồ sơ NCC độc lập dài 12–160 ký tự, không chứa bí mật")
  }
  if (terminalStatus === "COMPLETED" && input.refundVnd !== 0) {
    throw new Error("Đơn hoàn thành không được hoàn tiền qua quy trình terminal này")
  }
  if (terminalStatus === "PARTIAL" &&
      (input.refundVnd <= 0 || input.refundVnd >= input.chargedVnd)) {
    throw new Error("Đơn PARTIAL cần số hoàn thực tế lớn hơn 0 và nhỏ hơn số đã trừ")
  }
  if ((terminalStatus === "CANCELED" || terminalStatus === "REJECTED") &&
      input.refundVnd !== input.chargedVnd) {
    throw new Error("Đơn CANCELED/FAILED phải hoàn đủ số tiền đã trừ")
  }
  return { upstreamStatus: input.upstreamStatus as LiveTerminalObservation,
    terminalStatus, chargedVnd: input.chargedVnd, refundVnd: input.refundVnd,
    evidenceRef: input.evidenceRef }
}

export function liveCapturedJournalIntact(input: {
  orderId: string; userId: string; amount: number
  rows: readonly { businessKey: string; orderId: string; userId: string;
    kind: string; status: string; amountVnd: number }[]
}): boolean {
  if (!/^[a-f0-9]{24}$/i.test(input.orderId) || !/^[a-f0-9]{24}$/i.test(input.userId) ||
      !Number.isSafeInteger(input.amount) || input.amount <= 0 || input.rows.length !== 2) return false
  return (["RESERVE", "CAPTURE"] as const).every(kind => input.rows.filter(row =>
    row.businessKey === `smm:${input.orderId}:${kind}` &&
    row.orderId.toLowerCase() === input.orderId.toLowerCase() &&
    row.userId.toLowerCase() === input.userId.toLowerCase() &&
    row.kind === kind && row.status === "APPLIED" && row.amountVnd === input.amount,
  ).length === 1)
}

export function liveCaptureBalanceLogIntact(input: {
  orderId: string; userId: string; chargedVnd: number
  rows: readonly { userId: string; content: string; moneyBefore: number;
    moneyAfter: number; moneyChange: number }[]
}): boolean {
  return input.rows.length === 1 && Number.isSafeInteger(input.chargedVnd) && input.chargedVnd > 0 &&
    input.rows.every(row => row.userId.toLowerCase() === input.userId.toLowerCase() &&
      row.content === `SMM LIVE CAPTURE ${input.orderId}` &&
      [row.moneyBefore, row.moneyAfter, row.moneyChange].every(Number.isSafeInteger) &&
      row.moneyBefore >= 0 && row.moneyAfter >= 0 &&
      row.moneyChange === -input.chargedVnd &&
      row.moneyBefore + row.moneyChange === row.moneyAfter)
}

export function liveTerminalEvidenceHash(input: {
  orderId: string; userId: string; providerId: string; observationId: string;
  observationHash: string; upstreamOrderId: string; upstreamStatus: string;
  chargedVnd: number; refundVnd: number; evidenceRef: string
}): string {
  return createHash("sha256").update(JSON.stringify([
    input.orderId.toLowerCase(), input.userId.toLowerCase(), input.providerId.toLowerCase(),
    input.observationId.toLowerCase(), input.observationHash, input.upstreamOrderId,
    input.upstreamStatus, input.chargedVnd, input.refundVnd, input.evidenceRef,
  ])).digest("hex")
}
