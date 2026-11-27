export type HostingResourceReading = {
  usedBytes: number | null
  limitBytes: number | null
  limitKnown: boolean
  unlimited: boolean
}

type DefaultUnit = "bytes" | "mb"

/** Convert WHM/cPanel human-readable or numeric resource values to bytes. */
export function parseResourceBytes(value: unknown, defaultUnit: DefaultUnit = "bytes"): number | null {
  if (value === null || value === undefined || value === "") return null
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0) return null
    return defaultUnit === "mb" ? value * 1024 * 1024 : value
  }

  const text = String(value).trim().toLowerCase().replace(/,/g, "")
  if (!text || /^(?:unlimited|unmetered|none|n\/a|no limit)$/i.test(text)) return null
  const match = text.match(/^(-?\d+(?:\.\d+)?)\s*(bytes?|b|k|kb|kib|m|mb|mib|g|gb|gib|t|tb|tib)?$/i)
  if (!match) return null

  const amount = Number(match[1])
  if (!Number.isFinite(amount) || amount < 0) return null
  const unit = (match[2] || defaultUnit).toLowerCase()
  const multiplier = unit.startsWith("t")
    ? 1024 ** 4
    : unit.startsWith("g")
      ? 1024 ** 3
      : unit.startsWith("m")
        ? 1024 ** 2
        : unit.startsWith("k")
          ? 1024
          : unit === "b" || unit.startsWith("byte")
            ? 1
            : defaultUnit === "mb"
              ? 1024 ** 2
              : 1
  return amount * multiplier
}

function firstPresent(values: unknown[], defaultUnit: DefaultUnit = "bytes"): number | null {
  for (const value of values) {
    const parsed = parseResourceBytes(value, defaultUnit)
    if (parsed !== null) return parsed
  }
  return null
}

function readLimit(value: unknown, unit: DefaultUnit = "bytes", zeroMeansUnlimited = false) {
  if (value === null || value === undefined || value === "") {
    return { known: false, bytes: null as number | null, unlimited: false }
  }
  const text = String(value).trim().toLowerCase()
  if (/^(?:unlimited|unmetered|none|no limit)$/i.test(text)) {
    return { known: true, bytes: null as number | null, unlimited: true }
  }
  const parsed = parseResourceBytes(value, unit)
  if (parsed === null) {
    return { known: false, bytes: null as number | null, unlimited: false }
  }
  if (zeroMeansUnlimited && parsed === 0) {
    return { known: true, bytes: null as number | null, unlimited: true }
  }
  return { known: true, bytes: parsed, unlimited: false }
}

function unwrapQuota(response: any): any {
  const queue: any[] = [response]
  const visited = new Set<any>()
  const quotaFields = [
    "bytes_used",
    "byte_used",
    "megabytes_used",
    "used",
    "diskused",
    "bytes_limit",
    "byte_limit",
    "megabyte_limit",
    "limit",
    "disklimit",
  ]

  while (queue.length) {
    const candidate = queue.shift()
    if (!candidate || typeof candidate !== "object" || visited.has(candidate)) continue
    visited.add(candidate)

    if (Array.isArray(candidate)) {
      queue.push(...candidate)
      continue
    }

    if (quotaFields.some((field) => field in candidate)) return candidate

    // WHM's /json-api/cpanel wrapper may nest UAPI data under
    // cpanelresult.data[0].result.data, while direct UAPI uses result.data.
    for (const key of ["result", "data", "cpanelresult"]) {
      if (candidate[key] && typeof candidate[key] === "object") queue.push(candidate[key])
    }
  }

  return null
}

export function readCpanelDiskQuota(response: any): HostingResourceReading {
  const quota = unwrapQuota(response)
  if (!quota) return { usedBytes: null, limitBytes: null, limitKnown: false, unlimited: false }
  const usedBytes = parseResourceBytes(quota.bytes_used ?? quota.byte_used, "bytes")
    ?? parseResourceBytes(quota.megabytes_used, "mb")
    ?? parseResourceBytes(quota.used, "bytes")
    ?? parseResourceBytes(quota.diskused, "mb")
  let limit: ReturnType<typeof readLimit>
  if (quota.bytes_limit !== undefined && quota.bytes_limit !== null) {
    limit = readLimit(quota.bytes_limit, "bytes", true)
  } else if (quota.byte_limit !== undefined && quota.byte_limit !== null) {
    limit = readLimit(quota.byte_limit, "bytes", true)
  } else if (quota.megabyte_limit !== undefined && quota.megabyte_limit !== null) {
    limit = readLimit(quota.megabyte_limit, "mb", true)
  } else if (quota.limit !== undefined && quota.limit !== null) {
    limit = readLimit(quota.limit, "bytes", true)
  } else {
    limit = readLimit(quota.disklimit, "mb", true)
  }
  return { usedBytes, limitBytes: limit.bytes, limitKnown: limit.known, unlimited: limit.unlimited }
}

export function readWhmAccountDisk(response: any, username: string): HostingResourceReading {
  const accounts = response?.data?.acct ?? response?.data?.accounts ?? response?.acct
  const rows = Array.isArray(accounts) ? accounts : accounts && typeof accounts === "object" ? [accounts] : []
  const account = rows.find((item: any) =>
    String(item?.user ?? item?.username ?? "").trim().toLowerCase() === username.trim().toLowerCase()
  )
  if (!account) return { usedBytes: null, limitBytes: null, limitKnown: false, unlimited: false }
  const limit = readLimit(account.disklimit, "mb", true)
  return {
    usedBytes: parseResourceBytes(account.diskused, "mb"),
    limitBytes: limit.bytes,
    limitKnown: limit.known,
    unlimited: limit.unlimited,
  }
}

export function readWhmBandwidth(response: any, username: string): HostingResourceReading {
  const payload = response?.data ?? response
  const rowsCandidate = payload?.acct ?? payload?.bandwidth ?? payload?.accounts ?? payload?.data?.acct ?? payload?.data?.bandwidth
  const rows = Array.isArray(rowsCandidate)
    ? rowsCandidate
    : rowsCandidate && typeof rowsCandidate === "object"
      ? [rowsCandidate]
      : payload && (payload.user || payload.username || payload.account)
        ? [payload]
        : []
  const account = rows.find((item: any) =>
    String(item?.user ?? item?.username ?? item?.account ?? "").trim().toLowerCase() === username.trim().toLowerCase()
  )
  if (!account) return { usedBytes: null, limitBytes: null, limitKnown: false, unlimited: false }

  const rawLimit = account.limit ?? account.bandwidth_limit ?? account.bytes_limit
  let limit = readLimit(rawLimit, "bytes", true)
  if (limit.bytes !== null && limit.bytes >= 100_000_000_000_000) {
    limit = { known: true, bytes: null, unlimited: true }
  }
  return {
    usedBytes: firstPresent([account.totalbytes, account.bytes_used, account.bandwidth_used], "bytes"),
    limitBytes: limit.bytes,
    limitKnown: limit.known,
    unlimited: limit.unlimited,
  }
}
