import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { SMM_LOCALES, smmMessages, smmT, isSmmLocale } from "../src/lib/smm/i18n.ts"
const source = p => readFileSync(new URL(`../${p}`,import.meta.url),"utf8")

test("X03 dictionary has exactly the same keys for Vietnamese and English", () => {
  assert.deepEqual(SMM_LOCALES, ["vi","en"])
  assert.deepEqual(Object.keys(smmMessages.vi).sort(), Object.keys(smmMessages.en).sort())
  for (const locale of SMM_LOCALES) for (const key of Object.keys(smmMessages.vi)) {
    assert.ok(smmT(locale,key).trim().length>0,`${locale}:${key}`)
  }
  assert.equal(smmT("en","catalog.title"),"SMM services")
  assert.equal(smmT("vi","catalog.title"),"Dịch vụ SMM")
})

test("X03 locale values are allowlisted and choice is hydrated on the client only", () => {
  assert.equal(isSmmLocale("vi"),true)
  assert.equal(isSmmLocale("en"),true)
  for (const bad of [undefined,"vi-VN","en-US","<script>",null,""]) assert.equal(isSmmLocale(bad),false)
  const provider = source("src/components/smm/SmmLocaleProvider.tsx")
  assert.match(provider,/useState<SmmLocale>\("vi"\)/)
  assert.match(provider,/window\.localStorage/)
  assert.match(provider,/useEffect/)
  const layout = source("src/app/smm/layout.tsx")
  assert.match(layout,/<SmmLocaleProvider>/)
  assert.match(layout,/<SmmLanguageSwitcher/)
})

test("X03 bilingual scope covers core catalog, batch preview and AI while leaving financial API untouched", () => {
  for (const path of ["src/app/smm/page.tsx","src/app/smm/plan/page.tsx","src/app/smm/assistant/page.tsx"]) {
    assert.match(source(path),/useSmmLocale\(/,path)
  }
  assert.doesNotMatch(source("src/lib/smm/i18n.ts"),/\b(?:deductBalanceAtomic|sendOrder|User\.updateOne)\b/)
})
