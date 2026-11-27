import { createHash } from 'node:crypto'
/** Only PNG/JPEG/WebP image attachments are allowed (no video).
 * No PDF/SVG/HTML/executables; never expose files via unprotected static URLs.
 */
export function validateMarketAttachment(base64, declaredMime) {
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length > 3_000_000)
    throw new RangeError('INVALID_ATTACHMENT_BASE64')
  const bytes = Buffer.from(base64, 'base64')
  if (!bytes.length || bytes.toString('base64') !== base64) throw new RangeError('INVALID_ATTACHMENT_BASE64')
  const h = bytes.subarray(0, 16).toString('hex')
  let detected = ''
  if (h.startsWith('89504e470d0a1a0a')) detected = 'image/png'
  else if (h.startsWith('ffd8ff') && bytes.subarray(-2).toString('hex') === 'ffd9') detected = 'image/jpeg'
  else if (bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') detected = 'image/webp'
  if (!detected || detected !== declaredMime) throw new RangeError('UNSUPPORTED_ATTACHMENT_TYPE')
  if (bytes.length > 512 * 1024)
    throw new RangeError('ATTACHMENT_TOO_LARGE')
  return { mimeType: detected, bytes: bytes.length, hash: createHash('sha256').update(bytes).digest('hex') }
}
