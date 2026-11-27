/**
 * Pure fail-closed snapshot guard for SMM provider catalog sync.
 * A provider may return a syntactically valid but truncated services array.
 * Never let that silently retire a large portion of previously available items.
 */
export const SMM_MAX_CATALOG_DROP_BPS = 1000 // 10% of currently available supplier IDs
export const SMM_CATALOG_SAMPLE_LIMIT = 12

export type SmmCatalogSyncPreview = {
  incoming: number
  existing: number
  newServices: number
  unchanged: number
  missing: number
  missingBps: number
  missingSample: string[]
  blocked: boolean
  reason: string | null
}

/** Inputs are externally validated, unique upstream IDs; never accept duplicate snapshots. */
export function planSmmCatalogSnapshot(
  existingIds: readonly string[], incomingIds: readonly string[],
  maxDropBps: number = SMM_MAX_CATALOG_DROP_BPS
): SmmCatalogSyncPreview {
  if (!Number.isSafeInteger(maxDropBps) || maxDropBps < 0 || maxDropBps > 10000) {
    throw new Error("Giới hạn giảm danh mục không hợp lệ")
  }
  if (incomingIds.length < 1 || incomingIds.length > 20000 || existingIds.length > 20000) {
    throw new Error("Danh mục NCC rỗng hoặc quá giới hạn 20.000 dịch vụ")
  }
  const validId = (value: unknown): value is string =>
    typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value)
  if (![...existingIds, ...incomingIds].every(validId)) {
    throw new Error("Mã dịch vụ NCC không hợp lệ")
  }
  const existing = new Set(existingIds)
  const incoming = new Set(incomingIds)
  if (existing.size !== existingIds.length || incoming.size !== incomingIds.length) {
    throw new Error("Danh mục chứa mã dịch vụ trùng")
  }
  let unchanged = 0
  for (const id of incoming) if (existing.has(id)) unchanged++
  const missingIds = [...existing].filter(id => !incoming.has(id)).sort()
  const missing = missingIds.length
  const missingBps = existing.size ? Math.ceil(missing * 10000 / existing.size) : 0
  const blocked = existing.size > 0 && missingBps > maxDropBps
  return {
    incoming: incoming.size, existing: existing.size,
    newServices: incoming.size - unchanged, unchanged, missing, missingBps,
    missingSample: missingIds.slice(0, SMM_CATALOG_SAMPLE_LIMIT), blocked,
    reason: blocked ? `Danh mục NCC thiếu ${missing}/${existing.size} dịch vụ (${(missingBps / 100).toFixed(2)}%), vượt ngưỡng ${(maxDropBps / 100).toFixed(2)}%. Không thay đổi dữ liệu; kiểm tra nguồn NCC trước.` : null,
  }
}

/** A rollback-injection probe may never run on a live catalog or database. */
export function smmCatalogQaRollbackProbeAllowed(config: {
  nodeEnv?: string; smmMode?: string; checkoutFlag?: string; qaAck?: string
  stagingDbName?: string; connectedDbName?: string
}): boolean {
  return config.nodeEnv === "development" && config.smmMode === "mock" &&
    config.checkoutFlag === "false" && config.qaAck === "STAGING_P30_ROLLBACK_IS_OK" &&
    typeof config.stagingDbName === "string" &&
    /(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(config.stagingDbName) &&
    config.stagingDbName === config.connectedDbName
}
