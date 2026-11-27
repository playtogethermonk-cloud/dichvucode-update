"use client"
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { isSmmLocale, smmT, type SmmLocale, type SmmMessageKey } from "@/lib/smm/i18n"

interface LocaleContext { locale: SmmLocale; changeLocale: (locale: SmmLocale) => void; t: (key: SmmMessageKey) => string }
const Context = createContext<LocaleContext | null>(null)
const STORAGE_KEY = "vnhost:smm:locale"
export function SmmLocaleProvider({ children }: { children: ReactNode }) {
  // Static Vietnamese first render matches server HTML; restore optional preference after hydration.
  const [locale, setLocale] = useState<SmmLocale>("vi")
  useEffect(() => {
    try { const stored = window.localStorage.getItem(STORAGE_KEY); if (isSmmLocale(stored)) setLocale(stored) }
    catch { /* localStorage may be blocked */ }
  }, [])
  const changeLocale = (value: SmmLocale) => {
    setLocale(value)
    try { window.localStorage.setItem(STORAGE_KEY, value) } catch { /* ignore */ }
  }
  const context = useMemo<LocaleContext>(() => ({ locale, changeLocale, t: (key) => smmT(locale, key) }), [locale])
  return <Context.Provider value={context}>{children}</Context.Provider>
}
export function useSmmLocale(): LocaleContext {
  const context = useContext(Context)
  if (!context) throw new Error("useSmmLocale must be used inside SmmLocaleProvider")
  return context
}
export function SmmLanguageSwitcher() {
  const { locale, changeLocale, t } = useSmmLocale()
  return <div className="mx-auto flex max-w-5xl justify-end px-4 pt-3">
    <label className="text-sm">{t("language.label")}
      <select aria-label={t("language.label")} value={locale} onChange={e=>changeLocale(e.target.value as SmmLocale)}
        className="ml-2 rounded border bg-background px-3 py-1.5">
        <option value="vi">Tiếng Việt</option><option value="en">English</option>
      </select>
    </label>
  </div>
}
