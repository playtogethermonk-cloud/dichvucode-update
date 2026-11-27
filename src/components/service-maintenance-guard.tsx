"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { IconAlertWarning, IconDashboard } from "@/components/icons"
import { Button } from "@/components/ui/button"

const SERVICE_ROUTE_MATCHERS: Record<string, (pathname: string) => boolean> = {
  source_code: (path) =>
    path.startsWith("/source-code") ||
    path.startsWith("/customer/history/code") ||
    path.startsWith("/customer/history/source-code"),
  domain: (path) =>
    path.startsWith("/domain") ||
    path.startsWith("/customer/history/domain"),
  cronjob: (path) =>
    path.startsWith("/cronjob") ||
    path.startsWith("/customer/history/cronjob"),
  create_logo: (path) =>
    path.startsWith("/create-logo") ||
    path.startsWith("/customer/history/logo"),
  create_website: (path) =>
    path.startsWith("/create-website") ||
    path.startsWith("/customer/history/web") ||
    path.startsWith("/customer/history/website"),
  hosting: (path) =>
    path.startsWith("/hosting") ||
    path.startsWith("/customer/history/hosting"),
  vps: (path) =>
    path.startsWith("/vps") ||
    path.startsWith("/cloudvps") ||
    path.startsWith("/cloud-vps") ||
    path.startsWith("/customer/history/vps"),
  proxy: (path) => path.startsWith("/proxy") || path.startsWith("/customer/history/proxy"),
}

export function ServiceMaintenanceGuard({
  children,
  serviceId,
}: {
  children: React.ReactNode
  serviceId?: string
}) {
  const pathname = usePathname()
  const trpc = useTRPC()
  const { data: servicesMaintenance } = useQuery(trpc.public.servicesMaintenance.queryOptions())

  // Check if current service is in maintenance
  const matchedService = React.useMemo(() => {
    if (!servicesMaintenance || servicesMaintenance.length === 0) {
      return null
    }

    // Direct serviceId match
    if (serviceId) {
      const target = servicesMaintenance.find((s) => s.id === serviceId)
      if (target?.isMaintenance) {
        return target
      }
    }

    // Route matching
    if (pathname) {
      for (const item of servicesMaintenance) {
        if (!item.isMaintenance) continue
        const matcher = SERVICE_ROUTE_MATCHERS[item.id]
        if (matcher && matcher(pathname)) {
          return item
        }
      }
    }

    return null
  }, [servicesMaintenance, pathname, serviceId])

  if (matchedService) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center p-6 text-center">
        <div className="mx-auto max-w-lg space-y-5 rounded-2xl border border-amber-500/20 bg-card p-8 shadow-xl">
          <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500">
            <IconAlertWarning size={32} />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
              Dịch vụ đang bảo trì
            </div>
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              {matchedService.name} tạm ngưng phục vụ
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {matchedService.message || "Dịch vụ đang tạm thời bảo trì để nâng cấp hệ thống. Quý khách vui lòng quay lại sau ít phút!"}
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button asChild variant="outline" className="w-full sm:w-auto gap-2">
              <Link href="/customer/dashboard">
                <IconDashboard size={16} />
                Về Bảng điều khiển
              </Link>
            </Button>
            <Button asChild className="w-full sm:w-auto">
              <Link href="/contact">Liên hệ hỗ trợ</Link>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
