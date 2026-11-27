"use client"
import { type ReactNode } from "react"
import { AppSidebar } from "@/components/app-sidebar"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { useSidebar } from "@/components/sidebar-context"
export function MarketAppFrame({ children }: { children: ReactNode }) {
  const { collapsed } = useSidebar()
  return <div className="flex min-h-screen min-w-0 bg-background">
    <AppSidebar />
    <div className={`flex min-w-0 flex-1 flex-col transition-all duration-300 ${collapsed ? "lg:ml-[72px]" : "lg:ml-[260px]"}`}>
      <DashboardHeader />
      <main className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-3 py-5 sm:px-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  </div>
}
export function MarketHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <div className="mb-6"><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
    {subtitle && <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{subtitle}</p>}</div>
}
