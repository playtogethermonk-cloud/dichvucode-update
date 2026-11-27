/** X07 marketing ONLY: no IP, user id, cookie, target links or payment records. */
export const UTM_RETENTION_DAYS = 90
const slug = /^[a-z0-9][a-z0-9._-]{0,59}$/
export function normalizedUtm(value: string | undefined): string {
  const normalized = (value ?? "").trim().toLowerCase()
  if (!normalized || !slug.test(normalized)) throw new Error("INVALID_UTM_VALUE")
  return normalized
}
export function utmDay(now: Date): string { return now.toISOString().slice(0, 10) }
export function utmExpiry(now: Date): Date {
  const midnight = new Date(`${utmDay(now)}T00:00:00.000Z`)
  return new Date(midnight.getTime() + UTM_RETENTION_DAYS * 86400_000)
}
export function utmConsentAllowed(consent: unknown, enabled: unknown): boolean { return consent === true && enabled === "true" }
