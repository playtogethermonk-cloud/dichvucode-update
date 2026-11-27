/** Display conversion ONLY, not a payment or ledger conversion. */
export const SMM_DISPLAY_CURRENCIES = ["USD", "EUR", "CNY", "THB"] as const
export type SmmDisplayCurrency = typeof SMM_DISPLAY_CURRENCIES[number]
/** Same strict rate decimal syntax as SMM core, isolated for browser-safe display math. */
function parseDisplayRate(raw: string): bigint {
  const s = String(raw).trim()
  if (!/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,12})?$/.test(s)) throw new Error("Tỷ giá không hợp lệ")
  const [whole, fraction = ""] = s.split(".")
  return BigInt(whole) * 1_000_000_000_000n + BigInt(fraction.padEnd(12, "0"))
}
export function convertVndToMinorUnits(vnd: number, fxVndPerCurrency: string): bigint {
  if (!Number.isSafeInteger(vnd) || vnd < 0) throw new Error("Giá VND không hợp lệ")
  const scaledRate = parseDisplayRate(fxVndPerCurrency)
  if (scaledRate <= 0n) throw new Error("Tỷ giá phải lớn hơn 0")
  // Rounded to nearest 0.01 foreign unit using BigInt; no JS binary floating-point math.
  const numerator = BigInt(vnd) * 100n * 1_000_000_000_000n
  return (numerator + scaledRate / 2n) / scaledRate
}
export function formatDisplayConversion(vnd: number, currency: SmmDisplayCurrency, fx: string): string {
  const cents = convertVndToMinorUnits(vnd, fx)
  return `${(cents / 100n).toLocaleString("vi-VN")},${(cents % 100n).toString().padStart(2, "0")} ${currency}`
}
