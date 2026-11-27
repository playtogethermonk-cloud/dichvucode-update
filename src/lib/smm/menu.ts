/** X06: no client-controlled URLs, JSX or executable theme configuration. */
export const SMM_MENU_ITEMS = [
  { key: "catalog", label: "Danh mục", href: "/smm" },
  { key: "plan", label: "Đặt lịch / Dripfeed", href: "/smm/plan" },
  { key: "api", label: "API đại lý", href: "/smm/api" },
  { key: "aftercare", label: "Hủy / Refill", href: "/smm/aftercare" },
  { key: "notifications", label: "Thông báo", href: "/smm/notifications" },
  { key: "assistant", label: "AI SMM", href: "/smm/assistant" },
  { key: "sessions", label: "Phiên đăng nhập", href: "/smm/sessions" },
  { key: "child", label: "Child Panel", href: "/smm/child" },
  { key: "support", label: "Hỗ trợ có ủy quyền", href: "/smm/support" },
] as const
export const SMM_MENU_KEYS = ["catalog", "plan", "api", "aftercare", "notifications", "assistant", "sessions", "child", "support"] as const
export const SMM_ACCENTS = ["neutral", "indigo", "teal"] as const
export type SmmAccent = typeof SMM_ACCENTS[number]
export type SmmMenuKey = typeof SMM_MENU_ITEMS[number]["key"]
export interface SmmMenuPreferences { entries: { key: SmmMenuKey; enabled: boolean }[]; accent: SmmAccent }
export function defaultSmmMenu(): SmmMenuPreferences {
  return { entries: SMM_MENU_ITEMS.map(item => ({ key: item.key, enabled: !["child", "support"].includes(item.key) })), accent: "neutral" }
}
export function validateSmmMenu(input: SmmMenuPreferences): SmmMenuPreferences {
  if (!input || !Array.isArray(input.entries) || input.entries.length !== SMM_MENU_ITEMS.length) throw new Error("INVALID_MENU")
  const seen = new Set<string>()
  for (const item of input.entries) {
    if (!SMM_MENU_KEYS.includes(item.key) || typeof item.enabled !== "boolean" || seen.has(item.key)) throw new Error("INVALID_MENU")
    seen.add(item.key)
  }
  if (!SMM_ACCENTS.includes(input.accent) || input.entries.find(x => x.key === "catalog")?.enabled !== true) throw new Error("INVALID_MENU")
  return { accent: input.accent, entries: input.entries.map(e => ({ key: e.key, enabled: e.enabled })) }
}
export function visibleSmmMenu(config: SmmMenuPreferences) {
  const valid = validateSmmMenu(config)
  return valid.entries.filter(e => e.enabled).map(e => SMM_MENU_ITEMS.find(item => item.key === e.key)!)
}

/** P21 migration: preserve P20 custom menu order/visibility when two new routes are introduced. */
export function upgradeLegacySmmMenu(input: SmmMenuPreferences): SmmMenuPreferences {
  if (!input || !Array.isArray(input.entries) || !SMM_ACCENTS.includes(input.accent)) throw new Error("INVALID_MENU")
  const seen = new Set<string>()
  for (const entry of input.entries) {
    if (!SMM_MENU_KEYS.includes(entry.key) || seen.has(entry.key) || typeof entry.enabled !== "boolean") throw new Error("INVALID_MENU")
    seen.add(entry.key)
  }
  // Older menus may omit ONLY the two newly introduced P21 features.
  for (const key of SMM_MENU_KEYS) if (!seen.has(key) && key !== "child" && key !== "support") throw new Error("INVALID_MENU")
  return validateSmmMenu({ accent: input.accent, entries: [ ...input.entries,
    ...(["child", "support"] as const).filter(key => !seen.has(key)).map(key => ({ key, enabled: false })) ] })
}
