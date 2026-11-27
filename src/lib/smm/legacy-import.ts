/** Pure schema and gate validation for a sanitized, allowlist-only SMMPANEL2 export. */
import { decimalUnits, normalServiceType } from "./core"
export function canSmmLegacyStage(config: { nodeEnv?: string; mode?: string; enabled?: string;
  checkout?: string; expectedDb?: string; connectedDb?: string }) {
  return config.nodeEnv === "development" && config.mode === "mock" &&
    config.enabled === "STAGING_ONLY_I_ACCEPT" && config.checkout === "false" &&
    typeof config.expectedDb === "string" &&
    /(?:^|[_-])(staging|sandbox|test|qa)(?:$|[_-])/i.test(config.expectedDb) &&
    config.expectedDb === config.connectedDb
}
export interface SmmLegacyStagedInput {
  sourceSha256: string; supplierLegacyId: number
  rows: Array<{ kind: "category" | "service"; legacyId: number;
    categoryLegacyId?: number; name: string; type?: string; ratePerThousand?: string;
    min?: number; max?: number; status: "REVIEW" }>
}
export function validateSmmLegacyCatalog(raw: unknown): SmmLegacyStagedInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Định dạng dữ liệu không hợp lệ")
  const obj = raw as Record<string, unknown>
  const exportKeys = new Set(["format", "supplierLegacyId", "categories", "services", "statistics", "safety", "sourceSha256"])
  if (Object.keys(obj).some(key => !exportKeys.has(key))) throw new Error("Dữ liệu export chứa trường không cho phép")
  if (obj.format !== "vnhost-smm-catalog-v1" || typeof obj.sourceSha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(obj.sourceSha256) || !Number.isSafeInteger(obj.supplierLegacyId) ||
    (obj.supplierLegacyId as number) < 0 || !Array.isArray(obj.categories) || !Array.isArray(obj.services) ||
    obj.categories.length > 1000 || obj.services.length > 2000) throw new Error("Export SMM không hợp lệ")
  const supplierLegacyId = obj.supplierLegacyId as number
  const rows: SmmLegacyStagedInput["rows"] = []
  const categoryIds = new Set<number>()
  const serviceIds = new Set<number>()
  const validId = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= 999999999
  const safeName = (v: unknown, max: number) => typeof v === "string" && v.length >= 1 && v.length <= max &&
    v.trim() === v && !/[<>\x00-\x1f]/.test(v)
  for (const item of obj.categories) {
    if (!item || typeof item !== "object") throw new Error("Danh mục không hợp lệ")
    const c = item as Record<string, unknown>
    if (Object.keys(c).some(key => !["legacyId", "name"].includes(key))) throw new Error("Danh mục có trường lạ")
    if (!validId(c.legacyId) || categoryIds.has(c.legacyId as number) || !safeName(c.name, 120)) throw new Error("Danh mục trùng hoặc không hợp lệ")
    categoryIds.add(c.legacyId as number)
    rows.push({ kind: "category", legacyId: c.legacyId as number, name: c.name as string, status: "REVIEW" })
  }
  for (const item of obj.services) {
    if (!item || typeof item !== "object") throw new Error("Dịch vụ không hợp lệ")
    const s = item as Record<string, unknown>
    if (Object.keys(s).some(key => !["legacyId", "categoryLegacyId", "name", "type", "ratePerThousand", "min", "max", "requiresPriceReview"].includes(key))) throw new Error("Dịch vụ có trường lạ")
    if (s.requiresPriceReview !== true) throw new Error("Giá chưa đánh dấu cần kiểm duyệt")
    if (!validId(s.legacyId) || serviceIds.has(s.legacyId as number) ||
      !categoryIds.has(s.categoryLegacyId as number) || !safeName(s.name, 250) ||
      typeof s.type !== "string" || s.type.length > 48 ||
      typeof s.ratePerThousand !== "string" ||
      !/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$/.test(s.ratePerThousand) ||
      !Number.isSafeInteger(s.min) || !Number.isSafeInteger(s.max) || (s.min as number) < 1 || (s.max as number) > 1_000_000_000 || (s.min as number) > (s.max as number)) throw new Error("Dịch vụ không hợp lệ")
    if (decimalUnits(s.ratePerThousand) === 0n) throw new Error("Giá không hợp lệ")
    serviceIds.add(s.legacyId as number)
    rows.push({ kind: "service", legacyId: s.legacyId as number, categoryLegacyId: s.categoryLegacyId as number,
      name: s.name as string, type: normalServiceType(s.type), ratePerThousand: s.ratePerThousand,
      min: s.min as number, max: s.max as number, status: "REVIEW" })
  }
  return { sourceSha256: obj.sourceSha256, supplierLegacyId, rows }
}
