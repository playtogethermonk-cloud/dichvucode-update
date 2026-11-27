/** A11: a domain-ownership gated child-panel registration, NOT an active DNS/SSL provisioner. */
export const SMM_TENANT_ACCENTS = ["neutral", "indigo", "teal"] as const
export type SmmTenantAccent = typeof SMM_TENANT_ACCENTS[number]
const blockedTlds = new Set(["local", "localhost", "internal", "test", "invalid", "example", "lan", "home", "onion"])
const labelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
export function childPanelEnabled(value: string | undefined) { return value === "true" }
export function normalizeChildSlug(value: string): string {
  const slug = value.trim().toLowerCase()
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/.test(slug) || slug.length < 3 || /--/.test(slug)) throw new Error("INVALID_TENANT_SLUG")
  return slug
}
/** For preview-only: must use a subdomain of a public-looking DNS domain. This is NOT a registrable-domain check. */
export function normalizeChildDomain(value: string): string {
  const domain = value.trim().toLowerCase().replace(/\.$/, "")
  if (domain.length > 253 || domain.length < 8 || domain.includes(":") || domain.includes("/") || domain.includes("@")) throw new Error("INVALID_TENANT_DOMAIN")
  const parts = domain.split(".")
  if (parts.length < 3 || parts.some(x => !labelPattern.test(x)) || !/^[a-z]{2,63}$/.test(parts.at(-1)!)) throw new Error("INVALID_TENANT_DOMAIN")
  if (blockedTlds.has(parts.at(-1)!) || domain.endsWith(".localhost") || domain.endsWith(".internal") || domain.startsWith("www.")) throw new Error("INVALID_TENANT_DOMAIN")
  return domain
}
export function dnsProofName(domain: string) { return `_vnhost-smm.${normalizeChildDomain(domain)}` }
export function dnsProofMatches(records: string[][], token: string): boolean {
  return records.some(parts => parts.join("").trim() === `vnhost-smm=${token}`)
}
export function childAccent(value: string): SmmTenantAccent {
  if (!SMM_TENANT_ACCENTS.includes(value as SmmTenantAccent)) throw new Error("INVALID_TENANT_ACCENT")
  return value as SmmTenantAccent
}
export function childBrand(value: string): string {
  if (/[<>\u0000-\u001f]/.test(value)) throw new Error("INVALID_TENANT_BRAND")
  const name = value.trim().replace(/\s+/g, " ")
  if (name.length < 2 || name.length > 80 || /[<>\u0000-\u001f]/.test(name)) throw new Error("INVALID_TENANT_BRAND")
  return name
}
