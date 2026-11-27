"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { defaultSmmMenu, visibleSmmMenu, type SmmAccent } from "@/lib/smm/menu"
const accents: Record<SmmAccent, string> = {
  neutral: "border-border bg-background", indigo: "border-indigo-300 bg-indigo-50 text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950 dark:text-indigo-100",
  teal: "border-teal-300 bg-teal-50 text-teal-950 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-100",
}
export function SmmNavigation() {
  const trpc = useTRPC()
  const { data } = useQuery(trpc.smm.menu.queryOptions())
  const config = data ?? defaultSmmMenu()
  return <nav aria-label="Dịch vụ SMM" className={`mx-auto my-2 flex max-w-6xl flex-wrap gap-2 rounded-lg border p-2 ${accents[config.accent]}`}>
    {visibleSmmMenu(config).map(item => <Link key={item.key} href={item.href}
      className="rounded-md border border-current/20 px-3 py-2 text-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">{item.label}</Link>)}
  </nav>
}
