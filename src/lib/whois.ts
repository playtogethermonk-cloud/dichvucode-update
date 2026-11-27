import { logger } from "./logger"

export type WhoisStatus = "available" | "registered" | "error" | "invalid"

export interface WhoisResult {
  domain: string
  status: WhoisStatus
  source: "inet.vn" | "rdap" | "fallback"
  registrar?: string | null
  registrantName?: string | null
  createdAt?: string | null // ISO string
  expiredAt?: string | null
  nameservers?: string[]
  domainStatus?: string[] // EPP statuses
  rawError?: string
}

interface DohResponse {
  Status: number
  TC?: boolean
  RD?: boolean
  RA?: boolean
  AD?: boolean
  CD?: boolean
  Question?: Array<{ name: string; type: number }>
  Answer?: Array<{ name: string; type: number; TTL: number; data: string }>
  Authority?: Array<{ name: string; type: number; TTL: number; data: string }>
}

/**
 * Query DNS-over-HTTPS via Cloudflare DoH with Google DNS fallback
 */
async function queryDoh(domain: string, type: "NS" | "SOA" = "NS", timeoutMs = 4000): Promise<DohResponse | null> {
  const encDomain = encodeURIComponent(domain)
  const cfUrl = `https://cloudflare-dns.com/dns-query?name=${encDomain}&type=${type}`
  const ggUrl = `https://dns.google/resolve?name=${encDomain}&type=${type}`

  // 1. Try Cloudflare DoH
  try {
    const res = await fetch(cfUrl, {
      headers: { Accept: "application/dns-json" },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.ok) {
      return (await res.json()) as DohResponse
    }
  } catch {
    // Continue to Google fallback
  }

  // 2. Try Google DoH
  try {
    const res = await fetch(ggUrl, {
      headers: { Accept: "application/dns-json" },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.ok) {
      return (await res.json()) as DohResponse
    }
  } catch (err: any) {
    logger.warn("DoH query failed", { module: "whois.doh", domain, error: err?.message })
  }

  return null
}

/**
 * Lookup 1 domain — uses RDAP for international domains and DoH for .VN / fallback
 */
export async function lookupWhois(domain: string): Promise<WhoisResult> {
  const lower = domain.toLowerCase().trim()
  if (!lower || lower.length > 253 || !lower.includes(".")) {
    return { domain: lower, status: "invalid", source: "fallback" }
  }

  const isVn = lower.endsWith(".vn")

  // For .VN domains: Managed by VNNIC, check DNS delegation / NXDOMAIN
  if (isVn) {
    try {
      const doh = await queryDoh(lower, "NS")
      if (!doh) {
        return {
          domain: lower,
          status: "error",
          source: "fallback",
          rawError: "DNS lookup timed out",
        }
      }

      // Status 3 = NXDOMAIN -> Domain does not exist (available)
      if (doh.Status === 3) {
        return { domain: lower, status: "available", source: "fallback" }
      }

      // Status 0 with Answer = Domain is registered and has NS delegation
      if (doh.Status === 0 && doh.Answer && doh.Answer.length > 0) {
        const nsList = doh.Answer
          .filter((a) => a.type === 2)
          .map((a) => a.data.replace(/\.$/, "").toLowerCase())

        return {
          domain: lower,
          status: "registered",
          source: "fallback",
          registrar: "Nhà đăng ký .VN (VNNIC)",
          nameservers: nsList,
        }
      }

      // If Status 0 but no Answer NS, check SOA
      const soaDoh = await queryDoh(lower, "SOA")
      if (soaDoh?.Status === 3) {
        return { domain: lower, status: "available", source: "fallback" }
      }
      if (soaDoh?.Status === 0 && soaDoh.Answer && soaDoh.Answer.length > 0) {
        return {
          domain: lower,
          status: "registered",
          source: "fallback",
          registrar: "Nhà đăng ký .VN (VNNIC)",
        }
      }

      return { domain: lower, status: "available", source: "fallback" }
    } catch (err: any) {
      return {
        domain: lower,
        status: "error",
        source: "fallback",
        rawError: err?.message || String(err),
      }
    }
  }

  // For International domains: Try RDAP first (ICANN official standard)
  try {
    const rdapRes = await fetch(`https://rdap.org/domain/${encodeURIComponent(lower)}`, {
      headers: {
        Accept: "application/rdap+json",
        "User-Agent": "Mozilla/5.0 (compatible; vanchungdevDomainChecker/1.0)",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
    })

    if (rdapRes.status === 200) {
      const data: any = await rdapRes.json().catch(() => null)
      if (data && typeof data === "object") {
        const regEntity = Array.isArray(data.entities)
          ? data.entities.find((e: any) => Array.isArray(e.roles) && e.roles.includes("registrar"))
          : null

        const registrarName =
          regEntity?.vcardArray?.[1]?.find((v: any) => v[0] === "fn")?.[3] ||
          regEntity?.handle ||
          null

        const regEvent = Array.isArray(data.events)
          ? data.events.find((e: any) => e.eventAction === "registration")
          : null
        const expEvent = Array.isArray(data.events)
          ? data.events.find((e: any) => e.eventAction === "expiration")
          : null

        const nsList = Array.isArray(data.nameservers)
          ? data.nameservers
              .map((n: any) => (n.ldhName || n.handle || "").toLowerCase())
              .filter(Boolean)
          : []

        return {
          domain: lower,
          status: "registered",
          source: "rdap",
          registrar: registrarName,
          createdAt: regEvent?.eventDate || null,
          expiredAt: expEvent?.eventDate || null,
          nameservers: nsList,
          domainStatus: Array.isArray(data.status) ? data.status : [],
        }
      }
    } else if (rdapRes.status === 404) {
      // RDAP 404 means either domain is not registered OR ccTLD is not indexed in rdap.org
      // Verify with DoH to prevent false positives for niche ccTLDs
      const doh = await queryDoh(lower, "NS")
      if (doh?.Status === 0 && doh.Answer && doh.Answer.length > 0) {
        const nsList = doh.Answer
          .filter((a) => a.type === 2)
          .map((a) => a.data.replace(/\.$/, "").toLowerCase())
        return {
          domain: lower,
          status: "registered",
          source: "fallback",
          nameservers: nsList,
        }
      }
      return { domain: lower, status: "available", source: "rdap" }
    }
  } catch {
    // If RDAP failed/timed out, proceed to DoH fallback below
  }

  // DoH fallback for international domains
  try {
    const doh = await queryDoh(lower, "NS")
    if (doh) {
      if (doh.Status === 3) {
        return { domain: lower, status: "available", source: "fallback" }
      }
      if (doh.Status === 0 && doh.Answer && doh.Answer.length > 0) {
        const nsList = doh.Answer
          .filter((a) => a.type === 2)
          .map((a) => a.data.replace(/\.$/, "").toLowerCase())
        return {
          domain: lower,
          status: "registered",
          source: "fallback",
          nameservers: nsList,
        }
      }
    }
    return { domain: lower, status: "available", source: "fallback" }
  } catch (err: any) {
    logger.warn("whois lookup failed", { module: "whois", domain: lower, error: err?.message })
    return {
      domain: lower,
      status: "error",
      source: "fallback",
      rawError: err?.message ?? String(err),
    }
  }
}

/**
 * Lookup multiple domains in parallel with concurrency limit
 */
export async function lookupWhoisBatch(
  domains: string[],
  concurrency = 6
): Promise<Record<string, WhoisResult>> {
  const unique = Array.from(new Set(domains.map((d) => d.toLowerCase().trim()).filter(Boolean)))
  const result: Record<string, WhoisResult> = {}

  for (let i = 0; i < unique.length; i += concurrency) {
    const batch = unique.slice(i, i + concurrency)
    const settled = await Promise.allSettled(batch.map((d) => lookupWhois(d)))
    settled.forEach((p, idx) => {
      const domain = batch[idx]
      if (p.status === "fulfilled") {
        result[domain] = p.value
      } else {
        result[domain] = {
          domain,
          status: "error",
          source: "fallback",
          rawError: p.reason?.message ?? String(p.reason),
        }
      }
    })
  }

  return result
}
