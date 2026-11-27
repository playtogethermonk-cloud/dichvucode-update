#!/usr/bin/env node
/** Offline, strict CSV/JSON legacy SMMPanel2 order converter.
 * No DB, wallet, supplier or network access. Unsafe/ambiguous monetary units
 * are rejected; mapping MUST identify which source column contains VND.
 * Usage: node scripts/smm-p46-convert-legacy-orders.mjs input.csv mapping.json output.json
 */
import { readFileSync, writeFileSync } from "node:fs"
import { createHash } from "node:crypto"
function readLimited(path) {
  const bytes = readFileSync(path)
  if (bytes.byteLength > 4_000_000) throw Error("FILE_LIMIT_EXCEEDED")
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
}
function assertKeys(row, fields) {
  if (!row || typeof row !== "object" || Array.isArray(row) || Object.keys(row).some(k => !fields.includes(k))) throw Error("UNEXPECTED_MAPPING_FIELD")
}
function parseCsv(raw) {
  const records = []
  let row = [], field = "", quoted = false, justClosed = false
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quoted) {
      if (c === '"' && raw[i+1] === '"') { field += '"'; i++ }
      else if (c === '"') { quoted = false; justClosed = true }
      else field += c
    } else if (c === '"' && field === "" && !justClosed) { quoted = true }
    else if (c === ',' || c === '\n' || c === '\r') {
      row.push(field); field = ""; justClosed = false
      if (c === ',') continue
      if (c === '\r' && raw[i+1] === '\n') i++
      if (row.length !== 1 || row[0] !== "") records.push(row)
      row = []
    } else if (justClosed || c === '"') throw Error("INVALID_CSV_QUOTE")
    else field += c
  }
  if (quoted) throw Error("UNTERMINATED_CSV_QUOTE")
  if (field || row.length) { row.push(field); records.push(row) }
  const headers = records.shift() ?? []
  if (!headers.length || new Set(headers).size !== headers.length || headers.some(h => !/^[A-Za-z0-9_-]{1,80}$/.test(h))) throw Error("INVALID_CSV_HEADERS")
  return records.map(cols => {
    if (cols.length !== headers.length) throw Error("CSV_COLUMN_MISMATCH")
    return Object.fromEntries(headers.map((h,i) => [h,cols[i]]))
  })
}
const canonical = ["legacyOrderId", "userId", "serviceExternalId", "link", "quantity", "amountVnd", "status", "placedAt"]
function convert(input, mapping) {
  assertKeys(mapping, ["sourceId", "columnMap", "userIdMap", "statusMap"])
  if (typeof mapping.sourceId !== "string" || !/^[A-Za-z0-9_-]{3,48}$/.test(mapping.sourceId)) throw Error("INVALID_SOURCE_ID")
  assertKeys(mapping.columnMap, canonical)
  if (canonical.some(field => typeof mapping.columnMap[field] !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(mapping.columnMap[field]))) throw Error("INCOMPLETE_COLUMN_MAPPING")
  assertKeys(mapping.userIdMap ?? {}, Object.keys(mapping.userIdMap ?? {}))
  assertKeys(mapping.statusMap ?? {}, Object.keys(mapping.statusMap ?? {}))
  if (!Array.isArray(input) || !input.length || input.length > 10000) throw Error("INVALID_ORDER_COUNT")
  const seen = new Set()
  const statuses = new Set(["PENDING", "PROCESSING", "COMPLETED", "PARTIAL", "CANCELED", "FAILED", "UNKNOWN"])
  const rows = input.map(raw => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw Error("INVALID_ORDER_ROW")
    const field = key => raw[mapping.columnMap[key]]
    const id = String(field("legacyOrderId") ?? "")
    const userSource = String(field("userId") ?? "")
    const userId = mapping.userIdMap?.[userSource] ?? userSource
    const service = String(field("serviceExternalId") ?? "")
    const link = String(field("link") ?? "").trim()
    const quantityRaw = field("quantity")
    const amountRaw = field("amountVnd")
    const count = Number(quantityRaw)
    const amount = Number(amountRaw)
    const statusRaw = String(field("status") ?? "").trim()
    const status = mapping.statusMap?.[statusRaw] ?? statusRaw.toUpperCase()
    const placedAt = String(field("placedAt") ?? "")
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || seen.has(id) ||
        typeof userId !== "string" || !/^[a-f0-9]{24}$/i.test(userId) ||
        !/^[A-Za-z0-9_-]{1,80}$/.test(service) ||
        !/^\d{1,10}$/.test(String(quantityRaw)) || !Number.isSafeInteger(count) || count < 1 || count > 1e9 ||
        !/^\d{1,13}$/.test(String(amountRaw)) || !Number.isSafeInteger(amount) || amount > 1e12 ||
        !statuses.has(status) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(placedAt) ||
        !Number.isFinite(Date.parse(placedAt)) || new Date(placedAt).toISOString() !== placedAt) throw Error(`INVALID_LEGACY_ROW_${id}`)
    seen.add(id)
    let url
    try { url = new URL(link) } catch { throw Error("INVALID_LEGACY_URL") }
    const host = url.hostname.toLowerCase().replace(/\.$/, "")
    const numericIp = host.split(".").every(p => /^\d+$/.test(p))
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
        !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || numericIp) throw Error("INVALID_LEGACY_URL")
    url.hash = ""
    return { legacyOrderId: id, userId: userId.toLowerCase(), serviceExternalId: service, link: url.toString(),
      quantity: count, amountVnd: amount, status, placedAt }
  })
  return { format: "vnhost-smm-historical-orders-v1", sourceId: mapping.sourceId,
    sourceSha256: createHash("sha256").update(JSON.stringify(rows)).digest("hex"), orders: rows }
}
function main() {
  const [inputPath, mapPath, outputPath] = process.argv.slice(2)
  if (!inputPath || !mapPath || !outputPath || [inputPath,mapPath].includes(outputPath)) throw Error("Usage: converter input.csv|json mapping.json output.json")
  const raw = readLimited(inputPath)
  const mapping = JSON.parse(readLimited(mapPath))
  const data = inputPath.toLowerCase().endsWith(".csv") ? parseCsv(raw) : JSON.parse(raw)
  const result = convert(Array.isArray(data) ? data : data.orders, mapping)
  writeFileSync(outputPath, JSON.stringify(result, null, 2)+"\n", { flag: "wx", mode: 0o600 })
  console.log(JSON.stringify({ converted: result.orders.length, sourceId: result.sourceId, sha256: result.sourceSha256,
    historicalOnly: true, providerWrites: 0, walletWrites: 0 }))
}
try { main() } catch (e) { console.error(e instanceof Error ? e.message : "CONVERSION_FAILED"); process.exitCode = 1 }
