/**
 * P36: fail-closed check of ACTUAL MongoDB indexes required for concurrent
 * staging UNKNOWN reviews. Mongoose schema declarations are not evidence that
 * a unique index exists on the connected database. Pure helper; no I/O.
 */
export type SmmQaMongoIndex = {
  key?: Record<string, number>
  unique?: boolean
  sparse?: boolean
  partialFilterExpression?: unknown
}

export type SmmQaReviewIndexSnapshot = {
  reviews: readonly SmmQaMongoIndex[]
  attempts: readonly SmmQaMongoIndex[]
  walletOperations: readonly SmmQaMongoIndex[]
}

export function smmQaHasFullUniqueIndex(
  indexes: readonly SmmQaMongoIndex[],
  requiredKeys: readonly string[],
): boolean {
  return indexes.some(index => {
    const key = index.key
    return index.unique === true && index.sparse !== true &&
      index.partialFilterExpression == null && key != null &&
      Object.keys(key).length === requiredKeys.length &&
      requiredKeys.every((field, pos) =>
        Object.keys(key)[pos] === field && key[field] === 1)
  })
}

/** The first absent index is reported; NEVER create indexes during review. */
export function smmQaUnknownReviewMissingIndex(snapshot: SmmQaReviewIndexSnapshot): string | null {
  const required: Array<[keyof SmmQaReviewIndexSnapshot, string[]]> = [
    ["reviews", ["orderId"]],
    ["attempts", ["orderId"]],
    ["attempts", ["attemptToken"]],
    ["walletOperations", ["businessKey"]],
  ]
  for (const [collection, keys] of required) {
    if (!smmQaHasFullUniqueIndex(snapshot[collection], keys)) {
      return `${collection}.${keys.join("+")}`
    }
  }
  return null
}
