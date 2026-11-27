/** Browser-safe parser for seller-managed CSV / TSV product imports.
 * Supports RFC-style quoted fields and escaped double quotes. No node dependencies.
 */
export function parseMarketDelimited(text, delimiter = ',') {
  if (delimiter !== ',' && delimiter !== '\t') throw new Error('UNSUPPORTED_DELIMITER')
  if (typeof text !== 'string' || text.length > 250000) throw new Error('FILE_TOO_LARGE')
  const rows = []; let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++ }
      else quoted = !quoted
    } else if (!quoted && ch === delimiter) { row.push(cell); cell = '' }
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && text[i+1] === '\n') i++
      row.push(cell); if (row.some(c => c.trim() !== '')) rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (quoted) throw new Error('UNCLOSED_QUOTE')
  row.push(cell); if (row.some(c => c.trim() !== '')) rows.push(row)
  return rows
}
export function decodeMarketProductImport(text, delimiter = ',') {
  const rows = parseMarketDelimited(text, delimiter)
  if (!rows.length) return []
  const keys = ['name','category','price','deliveryMode','description','warrantyHours','variationGroup','variationLabel']
  let source = rows
  if (rows[0][0]?.trim().toLowerCase() === 'name') source = rows.slice(1)
  if (source.length < 1 || source.length > 30) throw new Error('LIMIT_30_PRODUCTS')
  return source.map((row,i) => {
    if (row.length < 5 || row.length > 8) throw new Error(`ROW_${i+1}_COLUMNS`)
    const [name, category, priceRaw, deliveryMode, description, hoursRaw, variationGroup, variationLabel] = row.map(v => v.trim())
    const price = Number(priceRaw), warrantyHours = hoursRaw ? Number(hoursRaw) : 48
    if (!name || !category || !description || !Number.isSafeInteger(price) || price < 1000 ||
        !['INSTANT_STOCK','MANUAL'].includes(deliveryMode) || !Number.isInteger(warrantyHours) || warrantyHours < 0 || warrantyHours > 2160)
      throw new Error(`ROW_${i+1}_INVALID`)
    return { name, category, price, deliveryMode, description, warrantyHours,
      manualHours: 24, variationGroup: variationGroup || '', variationLabel: variationLabel || '' }
  })
}
