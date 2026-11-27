import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { convertVndToMinorUnits, formatDisplayConversion } from "../src/lib/smm/currency.ts"
const read = path => readFileSync(new URL(`../${path}`,import.meta.url),"utf8")
test("VND display conversion uses BigInt and rounds to two foreign minor units", () => {
  assert.equal(convertVndToMinorUnits(25_000, "25000"), 100n)
  assert.equal(convertVndToMinorUnits(12_500, "25000"), 50n)
  assert.equal(convertVndToMinorUnits(1, "25000"), 0n)
  assert.equal(convertVndToMinorUnits(125, "25000"), 1n) // nearest cent, half rounds up
  assert.equal(convertVndToMinorUnits(99_999, "25000"), 400n)
  assert.match(formatDisplayConversion(25_000, "USD", "25000"),/1,00 USD/)
})
test("invalid currency input cannot alter displayed amount", () => {
  assert.equal(convertVndToMinorUnits(0,"25000"),0n)
  for (const value of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(()=>convertVndToMinorUnits(value,"25000"))
  for (const rate of ["0", "-2", "NaN", "", "1e3"]) assert.throws(()=>convertVndToMinorUnits(10000, rate))
})
test("display rates have a separate collection; never mutate wallet", () => {
  assert.match(read("src/models/smm-display-rate.model.ts"),/collection: "smm_display_rates"/)
  assert.match(read("src/models/smm-display-rate.model.ts"),/currency: 1.*unique: true/)
  const svc=read("src/services/smm/currency.service.ts")
  assert.doesNotMatch(svc,/User\.update|deductBalanceAtomic|reserveBalanceAtomic/)
  assert.match(svc,/\{ enabled: true \}/)
  assert.match(read("src/app/smm/page.tsx"),/t\("catalog.currency"\)/)
  assert.match(read("src/lib/smm/i18n.ts"),/Tiền tệ hiển thị/)
})
