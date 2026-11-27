import { connectDB } from "@/lib/db"
import { SmmUtmDaily } from "@/models/smm-utm-daily.model"
import { normalizedUtm, utmConsentAllowed, utmDay, utmExpiry, UTM_RETENTION_DAYS } from "@/lib/smm/utm"
/** Explicit consent on each submission. No identifiers persisted; counters are approximate. */
export async function recordConsentUtm(input: { consent: true; source: string; medium?: string; campaign?: string }) {
  if (!utmConsentAllowed(input.consent, process.env.SMM_UTM_ENABLED)) throw new Error("UTM_DISABLED_OR_NO_CONSENT")
  const source = normalizedUtm(input.source)
  const medium = normalizedUtm(input.medium || "none")
  const campaign = normalizedUtm(input.campaign || "none")
  const now = new Date()
  await connectDB()
  await SmmUtmDaily.updateOne({ day: utmDay(now), source, medium, campaign },
    { $inc: { visits: 1 }, $setOnInsert: { expiresAt: utmExpiry(now) } }, { upsert: true, setDefaultsOnInsert: false })
  return { recorded: true }
}
export async function listSmmUtmSummary() {
  if (process.env.SMM_UTM_ENABLED !== "true") return { enabled: false, retentionDays: UTM_RETENTION_DAYS, rows: [] }
  await connectDB()
  const rows = await SmmUtmDaily.find({ expiresAt: { $gt: new Date() } })
    .select("day source medium campaign visits -_id").sort({ day: -1, visits: -1 }).limit(100).lean()
  return { enabled: true, retentionDays: UTM_RETENTION_DAYS,
    rows: rows.map(r => ({ day: r.day, source: r.source, medium: r.medium, campaign: r.campaign, visits: r.visits })) }
}
