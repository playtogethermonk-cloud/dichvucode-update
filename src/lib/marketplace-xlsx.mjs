/** Strict single-worksheet XLSX reader for Seller imports (no external packages).
 * Decodes only the first worksheet + shared strings, rejects formulas, oversized archives,
 * encrypted/ZIP64 archives and unsupported compression. Never evaluates XML content.
 */
import { inflateRawSync } from 'node:zlib'
import { decodeMarketProductImport } from './marketplace-import.mjs'
const LIMIT = 512 * 1024, MAX_XML = 1024 * 1024
const fail = (code) => { throw new Error(code) }
const entity = (text) => String(text).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
  if (e === 'amp') return '&'; if (e === 'lt') return '<'; if (e === 'gt') return '>'
  if (e === 'quot') return '"'; if (e === 'apos') return "'"
  const n = e.startsWith('#x') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
})
function unzipSheet(input) {
  const b = Buffer.isBuffer(input) ? input : Buffer.from(input)
  if (b.length > LIMIT || b.length < 22) fail('XLSX_SIZE_INVALID')
  let eocd = -1
  for (let i = b.length - 22; i >= Math.max(0,b.length-65557); i--) if (b.readUInt32LE(i) === 0x06054b50) {eocd=i;break}
  if (eocd < 0) fail('INVALID_XLSX_ZIP')
  const count=b.readUInt16LE(eocd+10), centralSize=b.readUInt32LE(eocd+12), centralOffset=b.readUInt32LE(eocd+16)
  if (count > 256 || centralSize > LIMIT || centralOffset+centralSize > b.length) fail('XLSX_ZIP_LIMIT')
  const files = new Map();let pos=centralOffset
  for (let n=0;n<count;n++) {
    if (pos+46>b.length || b.readUInt32LE(pos)!==0x02014b50) fail('INVALID_XLSX_ENTRY')
    const method=b.readUInt16LE(pos+10), comp=b.readUInt32LE(pos+20), uncomp=b.readUInt32LE(pos+24)
    const nameLen=b.readUInt16LE(pos+28), extra=b.readUInt16LE(pos+30), comment=b.readUInt16LE(pos+32)
    const offset=b.readUInt32LE(pos+42)
    if (pos+46+nameLen+extra+comment>b.length) fail('INVALID_XLSX_ENTRY')
    const name=b.subarray(pos+46,pos+46+nameLen).toString('utf8')
    if (name==='xl/sharedStrings.xml' || name==='xl/worksheets/sheet1.xml') {
      if (comp>LIMIT || uncomp>MAX_XML || ![0,8].includes(method) || offset+30>b.length) fail('XLSX_XML_LIMIT')
      if (b.readUInt32LE(offset)!==0x04034b50) fail('INVALID_XLSX_LOCAL_HEADER')
      const dataAt=offset+30+b.readUInt16LE(offset+26)+b.readUInt16LE(offset+28)
      if (dataAt+comp>b.length) fail('INVALID_XLSX_ENTRY')
      const compressed=b.subarray(dataAt,dataAt+comp)
      const data=method===0 ? compressed : inflateRawSync(compressed,{maxOutputLength:MAX_XML})
      if (data.length!==uncomp) fail('XLSX_XML_LENGTH_MISMATCH')
      files.set(name,data.toString('utf8'))
    }
    pos+=46+nameLen+extra+comment
  }
  if (!files.has('xl/worksheets/sheet1.xml')) fail('XLSX_FIRST_SHEET_REQUIRED')
  return files
}
export function readXlsxProductImport(buffer) {
  const files = unzipSheet(buffer)
  const strings = []
  const shared=files.get('xl/sharedStrings.xml')||''
  for (const si of shared.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)) {
    const contents=[...si[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(t=>entity(t[1])).join('')
    strings.push(contents)
  }
  const xml=files.get('xl/worksheets/sheet1.xml')
  const rows=[]
  for (const row of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const cells=Array(8).fill('')
    for (const cell of row[1].matchAll(/<c\s+([^>]*?)(?:\/\s*>|>([\s\S]*?)<\/c>)/g)) {
      const address=cell[1].match(/\br="([A-Z]+)\d+"/i)?.[1]?.toUpperCase()
      if (!address) continue
      let col=0;for(const l of address)col=col*26+l.charCodeAt(0)-64
      if (col<1 || col>8) continue
      const body=cell[2]||''
      if (/<(?:\w+:)?f(?:\s|>)/.test(body)) fail('XLSX_FORMULAS_NOT_SUPPORTED')
      const kind=cell[1].match(/\bt="([^"]+)"/)?.[1]
      const raw=body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1]
      const inline=body.match(/<is(?:\s[^>]*)?>([\s\S]*?)<\/is>/)?.[1]
      if (kind==='s') {
        const index=Number(raw)
        if (!Number.isInteger(index) || index<0 || index>=strings.length) fail('XLSX_SHARED_STRING_INVALID')
        cells[col-1]=strings[index]
      } else if (kind==='inlineStr') cells[col-1]=[...(inline||'').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x=>entity(x[1])).join('')
      else cells[col-1]=entity(raw||'')
    }
    if (cells.some(v=>v.trim())) rows.push(cells)
    if (rows.length>31) fail('LIMIT_30_PRODUCTS')
  }
  if (!rows.length) return []
  const csv=rows.map(r=>r.map(s=>'"'+s.replaceAll('"','""')+'"').join(',')).join('\n')
  return decodeMarketProductImport(csv)
}
