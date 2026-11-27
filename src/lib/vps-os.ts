export type VpsOsItem = {
  id: string
  name: string
  image: string
}

export type VpsOsImageMap = Record<string, string>

function osImage(name: string): string {
  const normalized = name.toLowerCase()
  if (normalized.includes("ubuntu")) return "/assets/images/ubuntu.png"
  if (normalized.includes("centos")) return "/assets/images/centos.png"
  if (normalized.includes("alma")) return "/assets/images/almalinux.png"
  if (normalized.includes("debian")) return "/assets/images/debian.png"
  if (normalized.includes("windows")) return "/assets/images/windows.png"
  return "/assets/images/windows.png"
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value
  try {
    return JSON.parse(value)
  } catch {
    return []
  }
}

function collectCandidates(value: unknown, output: unknown[]): void {
  const parsed = parseJson(value)
  if (Array.isArray(parsed)) {
    for (const item of parsed) collectCandidates(item, output)
    return
  }
  if (!parsed || typeof parsed !== "object") return
  const record = parsed as Record<string, unknown>
  const id =
    record["os-id"] ??
    record.os_id ??
    record.id ??
    record.value ??
    record.template_id
  const name =
    record["os-name"] ??
    record.os_name ??
    record.name ??
    record.title ??
    record.label ??
    record.template_name
  if (id != null && name != null) output.push(record)
  for (const key of [
    "os-vps",
    "children",
    "items",
    "data",
    "result",
    "os",
    "templates",
  ]) {
    if (record[key] != null) collectCandidates(record[key], output)
  }
}

export function normalizeVpsOs(payload: unknown): VpsOsItem[] {
  const candidates: unknown[] = []
  collectCandidates(payload, candidates)
  const unique = new Map<string, VpsOsItem>()
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue
    const record = candidate as Record<string, unknown>
    const id = String(
      record["os-id"] ??
        record.os_id ??
        record.id ??
        record.value ??
        record.template_id ??
        ""
    ).trim()
    const name = String(
      record["os-name"] ??
        record.os_name ??
        record.name ??
        record.title ??
        record.label ??
        record.template_name ??
        ""
    ).trim()
    if (!id || !name || unique.has(id)) continue
    unique.set(id, {
      id,
      name,
      image: String(record.image || record.icon || osImage(name)),
    })
  }
  return [...unique.values()]
}

export function serializeVpsOs(items: VpsOsItem[]): string {
  const normalized = normalizeVpsOs(items)
  return JSON.stringify({
    "os-vps": normalized.map((item) => ({
      "os-id": item.id,
      "os-name": item.name,
    })),
  })
}

export function osOptionKey(site: unknown): string {
  const normalized = String(site || "").toUpperCase()
  if (normalized === "CLOUDNEST") return "os_vps_cloudnest"
  if (normalized === "H2CLOUD") return "os_vps_h2cloud"
  return "os_vps"
}

export function normalizeVpsOsImageMap(payload: unknown): VpsOsImageMap {
  const parsed = parseJson(payload)
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}

  const result: VpsOsImageMap = {}
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const image = String(value ?? "").trim()
    if (key.trim() && image) result[key.trim()] = image
  }
  return result
}

export function applyVpsOsImageMap(
  items: VpsOsItem[],
  imageMap: VpsOsImageMap
): VpsOsItem[] {
  return items.map((item) => ({
    ...item,
    image: imageMap[item.name] || imageMap[item.id] || item.image,
  }))
}
