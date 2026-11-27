/** Build one valid cPanel username candidate from a domain and a positive sequence. */
export function buildDomainHostingUsername(domain: string, sequence: number): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError("Username sequence must be a positive safe integer")
  }

  let base = String(domain ?? "").trim().toLowerCase().split(".")[0].replace(/[^a-z0-9]/g, "")
  if (!base) base = "hosting"
  if (!/^[a-z]/.test(base)) base = `h${base}`
  if (base.length < 2) base = `${base}h`

  const suffix = String(sequence)
  const maxBaseLength = 16 - suffix.length
  if (maxBaseLength < 2) {
    throw new RangeError("Username sequence is too long")
  }

  return `${base.slice(0, maxBaseLength)}${suffix}`
}
