"use client"

import type { ReactNode } from "react"
import { AppSidebar } from "@/components/app-sidebar"
import { useSidebar } from "@/components/sidebar-context"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"
import { ServiceMaintenanceGuard } from "@/components/service-maintenance-guard"

export function CustomerShell({
  children,
  className = "",
}: {
  children: ReactNode
  className?: string
}) {
  const { collapsed } = useSidebar()

  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar />
      <div
        className={`flex min-w-0 flex-1 flex-col transition-all duration-300 ease-in-out ${
          collapsed ? "lg:ml-[72px]" : "lg:ml-[260px]"
        }`}
      >
        <DashboardHeader />
        <main className={`flex-1 space-y-6 p-4 sm:p-6 ${className}`}>
          <ServiceMaintenanceGuard>{children}</ServiceMaintenanceGuard>
        </main>
      </div>
    </div>
  )
}
