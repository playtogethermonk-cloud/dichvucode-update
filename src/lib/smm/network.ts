import net from "node:net"

/** A conservative public-address policy for provider egress. No localhost/metadata/RFC1918/test addresses. */
export function publicProviderIp(ip: string): boolean {
  const family = net.isIP(ip)
  if (family === 4) {
    const [a, b, c] = ip.split(".").map(Number)
    if (a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 ||
      a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127 ||
      a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) || a === 203 && b === 0 && c === 113 ||
      a === 192 && b === 0 && (c === 0 || c === 2) || a === 192 && b === 88 && c === 99) return false
    return true
  }
  if (family === 6) {
    const n = ip.toLowerCase()
    // Only 2000::/3 global unicast; exclude documentation, transition and mapped address ranges.
    if (!/^[23][0-9a-f]/.test(n) || n.startsWith("2001:db8") || n.startsWith("2001:0:") ||
      n.startsWith("2002:") || n.includes(".")) return false
    return true
  }
  return false
}
