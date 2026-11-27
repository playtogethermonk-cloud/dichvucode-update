/**
 * P40: independent, order-agnostic balance-history continuity audit.
 *
 * P39 checks each VNHOST LogBalance row and its total against SMM financial
 * operations, but self-consistent, mislinked moneyBefore/moneyAfter pairs can
 * still hide a discontinuity. A genuine sequence of balance mutations must
 * form a directed Euler trail from the CI wallet's initial money to its final
 * money, using EVERY log exactly once.
 *
 * We check the Euler degree conditions and weak connectivity instead of
 * sorting createdAt. Concurrent MongoDB transactions may have equal/overlap-
 * ping timestamps even when their wallet writes are correctly serialized.
 * No I/O, side effects, balance modification, or NCC calls.
 */
export type P40BalanceEdge = {
  moneyBefore: number
  moneyChange: number
  moneyAfter: number
}
export type P40BalanceTrailAudit = {
  checkedLogs: number
  checkedBalances: number
  netChange: number
  errors: string[]
}

export function auditSmmP40CiBalanceTrail(
  initialMoney: number,
  finalMoney: number,
  logs: readonly P40BalanceEdge[],
): P40BalanceTrailAudit {
  const errors = new Set<string>()
  const issue = (code: string) => { errors.add(code) }
  if (!Number.isSafeInteger(initialMoney) || initialMoney < 0 ||
      !Number.isSafeInteger(finalMoney) || finalMoney < 0 ||
      logs.length > 1_500) issue("CI_BALANCE_TRAIL_INPUT_INVALID")

  const incoming = new Map<number, number>()
  const outgoing = new Map<number, number>()
  const connected = new Map<number, Set<number>>()
  let netChange = 0
  let acceptedEdges = 0
  for (const row of logs) {
    if (![row.moneyBefore, row.moneyChange, row.moneyAfter].every(Number.isSafeInteger) ||
        row.moneyBefore < 0 || row.moneyAfter < 0 || row.moneyChange === 0 ||
        row.moneyBefore + row.moneyChange !== row.moneyAfter) {
      issue("CI_BALANCE_TRAIL_EDGE_INVALID")
      continue
    }
    netChange += row.moneyChange
    acceptedEdges += 1
    outgoing.set(row.moneyBefore, (outgoing.get(row.moneyBefore) ?? 0) + 1)
    incoming.set(row.moneyAfter, (incoming.get(row.moneyAfter) ?? 0) + 1)
    if (!connected.has(row.moneyBefore)) connected.set(row.moneyBefore, new Set())
    if (!connected.has(row.moneyAfter)) connected.set(row.moneyAfter, new Set())
    connected.get(row.moneyBefore)!.add(row.moneyAfter)
    connected.get(row.moneyAfter)!.add(row.moneyBefore)
  }
  if (!Number.isSafeInteger(netChange) || initialMoney + netChange !== finalMoney) {
    issue("CI_BALANCE_TRAIL_NET_CHANGE")
  }
  if (acceptedEdges !== logs.length) issue("CI_BALANCE_TRAIL_INCOMPLETE")
  // An empty history is valid only when the wallet has not changed.
  if (acceptedEdges > 0) {
    const reachable = new Set<number>([initialMoney])
    const todo = [initialMoney]
    while (todo.length > 0) {
      const node = todo.pop()!
      for (const neighbor of connected.get(node) ?? []) {
        if (!reachable.has(neighbor)) { reachable.add(neighbor); todo.push(neighbor) }
      }
    }
    if (reachable.size !== connected.size) issue("CI_BALANCE_TRAIL_DISCONNECTED")
    for (const balance of connected.keys()) {
      const actual = (outgoing.get(balance) ?? 0) - (incoming.get(balance) ?? 0)
      const expected = initialMoney === finalMoney ? 0 :
        balance === initialMoney ? 1 : balance === finalMoney ? -1 : 0
      if (actual !== expected) issue("CI_BALANCE_TRAIL_BROKEN_LINK")
    }
    if (!connected.has(initialMoney) || !connected.has(finalMoney)) {
      issue("CI_BALANCE_TRAIL_ENDPOINT_MISSING")
    }
  }
  return {
    checkedLogs: logs.length,
    checkedBalances: connected.size,
    netChange,
    errors: [...errors].sort(),
  }
}
