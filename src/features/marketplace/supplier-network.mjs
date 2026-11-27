/**
 * Fail-closed defence against obvious private/local supplier egress targets.
 * DNS rebind protection must ALSO be enforced by the host's outbound firewall.
 */
import { BlockList, isIP } from 'node:net'
import { lookup } from 'node:dns/promises'
const deny = new BlockList()
for (const [network, bits] of [
  ['0.0.0.0',8], ['10.0.0.0',8], ['100.64.0.0',10],
  ['127.0.0.0',8], ['169.254.0.0',16], ['172.16.0.0',12],
  ['192.0.0.0',24], ['192.0.2.0',24], ['192.168.0.0',16],
  ['198.18.0.0',15], ['198.51.100.0',24], ['203.0.113.0',24],
  ['224.0.0.0',4], ['240.0.0.0',4],
]) deny.addSubnet(network,bits,'ipv4')
for (const [network,bits] of [
  ['::',128],['::1',128],['fc00::',7],
  ['fe80::',10],['ff00::',8],['2001:db8::',32],
]) deny.addSubnet(network,bits,'ipv6')

/** @param {string} address */
export function isPublicSupplierAddress(address) {
  const family = isIP(address)
  if (!family) return false
  // Net.BlockList normalizes plain IPv4 into mapped IPv6 internally; denying
  // the entire ::ffff/96 subnet would accidentally reject EVERY IPv4 address.
  if (family === 6 && address.toLowerCase().startsWith('::ffff:')) return false
  return !deny.check(address, family === 4 ? 'ipv4' : 'ipv6')
}

/** @param {string} origin */
export async function assertPublicSupplierHost(origin) {
  const host = new URL(origin).hostname.replace(/^\[|\]$/g,'')
  if (isIP(host)) {
    if (!isPublicSupplierAddress(host)) throw new Error('PRIVATE_SUPPLIER_ADDRESS_BLOCKED')
    return
  }
  // Reject local aliases and domains often deliberately mapped to private hosts.
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local'))
    throw new Error('LOCAL_SUPPLIER_HOST_BLOCKED')
  const addresses = await lookup(host, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(x => !isPublicSupplierAddress(x.address)))
    throw new Error('NON_PUBLIC_SUPPLIER_DNS_BLOCKED')
}


/**
 * HTTPS JSON request with a pinned, validated DNS lookup AT CONNECT TIME.
 * Node fetch() does a second unvalidated lookup after a preflight check;
 * https.request with this lookup removes that DNS rebinding gap.
 * Redirects are not followed and response sizes are bounded.
 *
 * @param {string} target
 * @param {{method?:'GET'|'POST', body?:string, timeoutMs?:number, maxBytes?:number}} opts
 * @returns {Promise<{status:number,data:any}>}
 */
export async function requestSupplierJson(target, opts = {}) {
  const { request } = await import('node:https')
  const u = new URL(target)
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash)
    throw new Error('INVALID_SUPPLIER_URL')
  // Literal IP hosts bypass Node's lookup callback. Check before opening socket.
  // The socket's custom DNS lookup also checks hostnames at connection time.
  await assertPublicSupplierHost(u.origin)
  const body = opts.body || ''
  const method = opts.method || 'GET'
  const limit = opts.maxBytes || 2_000_000
  const timeoutMs = opts.timeoutMs || 12000
  if (!['GET', 'POST'].includes(method)) throw new Error('INVALID_SUPPLIER_METHOD')
  return await new Promise((resolve, reject) => {
    const req = request(u, {
      method, timeout: timeoutMs, maxRedirects: 0,
      headers: {
        'Accept': 'application/json', 'User-Agent': 'VNHost-Marketplace/2.0',
        ...(method === 'POST' ? {'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body)} : {}),
      },
      lookup(host, opts2, callback) {
        lookup(host, { all: true, verbatim: true }).then(addresses => {
          if (!addresses.length || addresses.some(x => !isPublicSupplierAddress(x.address)))
            throw new Error('NON_PUBLIC_SUPPLIER_DNS_BLOCKED')
          if (opts2?.all) callback(null, addresses)
          else callback(null, addresses[0].address, addresses[0].family)
        }).catch(callback)
      },
    }, res => {
      if ((res.statusCode || 0) >= 300 && (res.statusCode || 0) < 400) {
        res.resume(); reject(new Error('SUPPLIER_REDIRECT_NOT_ALLOWED')); return
      }
      let total = 0
      const chunks = []
      res.on('data', chunk => {
        total += chunk.length
        if (total > limit) { req.destroy(new Error('SUPPLIER_RESPONSE_TOO_LARGE')); return }
        chunks.push(chunk)
      })
      res.on('error', reject)
      res.on('end', () => {
        try { resolve({ status: res.statusCode || 0, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) }) }
        catch { reject(new Error('SUPPLIER_JSON_INVALID')) }
      })
    })
    req.on('timeout', () => req.destroy(new Error('SUPPLIER_TIMEOUT')))
    req.on('error', reject)
    req.end(method === 'POST' ? body : undefined)
  })
}
