import { connect } from 'node:net'

/** Scan private order-image bytes with an independently deployed ClamAV clamd.
 * Fail closed: NO unscanned image is ever stored when chat attachments are on.
 * This is a malware gate, not image-content moderation or a guarantee of safety.
 * Configure MARKETPLACE_CLAMAV_HOST / MARKETPLACE_CLAMAV_PORT on the server.
 */
export async function scanMarketOrderImage(bytes, options = {}) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 8 || bytes.length > 512 * 1024)
    throw new RangeError('INVALID_IMAGE_SIZE')
  const host = options.host ?? process.env.MARKETPLACE_CLAMAV_HOST ?? '127.0.0.1'
  const port = Number(options.port ?? process.env.MARKETPLACE_CLAMAV_PORT ?? 3310)
  const timeoutMs = Number(options.timeoutMs ?? 4000)
  if (typeof host !== 'string' || !host || host.length > 253 || !/^[\w.:-]+$/.test(host) ||
      !Number.isInteger(port) || port < 1 || port > 65535 ||
      !Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 15000)
    throw new TypeError('INVALID_CLAMAV_CONFIGURATION')
  return new Promise((resolve, reject) => {
    const socket = connect({host, port})
    let done = false, response = ''
    const fail = error => {
      if (done) return
      done = true
      socket.destroy()
      reject(error)
    }
    socket.setTimeout(timeoutMs, () => fail(new Error('CLAMAV_TIMEOUT')))
    socket.on('error', () => fail(new Error('CLAMAV_UNAVAILABLE')))
    socket.on('connect', () => {
      // clamd INSTREAM protocol, 4-byte big-endian length followed by bytes.
      const length = Buffer.alloc(4); length.writeUInt32BE(bytes.length)
      const end = Buffer.alloc(4)
      socket.write(Buffer.concat([Buffer.from('zINSTREAM\0'), length, bytes, end]))
    })
    socket.on('data', chunk => {
      if (done) return
      response += chunk.toString('utf8')
      if (response.length > 1024) return fail(new Error('CLAMAV_INVALID_RESPONSE'))
      if (!response.includes('\0') && !response.includes('\n')) return
      const message = response.split(/[\0\r\n]/)[0].trim()
      if (done) return
      done = true
      socket.end()
      if (message === 'stream: OK') return resolve({clean: true})
      if (message.endsWith(' FOUND')) return reject(new Error('IMAGE_MALWARE_DETECTED'))
      reject(new Error('CLAMAV_INVALID_RESPONSE'))
    })
    socket.on('end', () => { if (!done) fail(new Error('CLAMAV_INCOMPLETE_RESPONSE')) })
  })
}
