"use client"

import * as React from "react"
import { useTRPC } from "@/trpc/client"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  IconCheck,
  IconLoader,
  IconBracketsCurly,
  IconLink,
  IconClock,
  IconBrush,
  IconMonitor,
  IconServer,
  IconCloud,
  IconAlertWarning,
  IconQuestionCircle,
} from "@/components/icons"
import { cn } from "@/lib/utils"
import type { ServiceMaintenanceItem } from "@/services/services-maintenance.service"

const SERVICE_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  source_code: IconBracketsCurly,
  domain: IconLink,
  cronjob: IconClock,
  create_logo: IconBrush,
  create_website: IconMonitor,
  hosting: IconServer,
  vps: IconCloud,
  proxy: IconCloud,
}

function Toggle({
  id,
  checked,
  onChange,
  label,
  hint,
}: {
  id: string
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 flex-1 space-y-0.5">
        <Label htmlFor={id} className="cursor-pointer text-sm font-medium">
          {label}
        </Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
          checked ? "bg-amber-500" : "bg-input"
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full bg-background shadow-sm ring-0 transition-transform",
            checked ? "translate-x-[22px]" : "translate-x-0.5"
          )}
        />
      </button>
    </div>
  )
}

export function ServicesMaintenanceTab() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery(trpc.admin.getServicesMaintenance.queryOptions())
  const [localItems, setLocalItems] = React.useState<ServiceMaintenanceItem[] | null>(null)

  const items = localItems ?? data ?? []
  const dirty = localItems !== null

  const saveMutation = useMutation(
    trpc.admin.saveServicesMaintenance.mutationOptions({
      onSuccess: () => {
        toast.success("Lưu trạng thái bảo trì dịch vụ thành công")
        setLocalItems(null)
        queryClient.invalidateQueries(trpc.admin.getServicesMaintenance.queryFilter())
        queryClient.invalidateQueries(trpc.public.servicesMaintenance.queryFilter())
      },
      onError: (err: { message?: string }) => {
        toast.error(err.message || "Lưu thất bại")
      },
    })
  )

  const handleToggle = (id: string, isMaintenance: boolean) => {
    setLocalItems((prev) => {
      const base = prev ?? data ?? []
      return base.map((item) => (item.id === id ? { ...item, isMaintenance } : item))
    })
  }

  const handleMessageChange = (id: string, message: string) => {
    setLocalItems((prev) => {
      const base = prev ?? data ?? []
      return base.map((item) => (item.id === id ? { ...item, message } : item))
    })
  }

  const handleSetAll = (maintenanceState: boolean) => {
    setLocalItems((prev) => {
      const base = prev ?? data ?? []
      return base.map((item) => ({ ...item, isMaintenance: maintenanceState }))
    })
  }

  const handleSave = () => {
    saveMutation.mutate({ items })
  }

  if (isLoading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }

  const maintenanceCount = items.filter((i) => i.isMaintenance).length

  return (
    <div className="space-y-6">
      {/* Header & Notice */}
      <div className="flex flex-col gap-3 rounded-lg border border-amber-500/20 bg-amber-500/10 p-4 text-amber-900 dark:text-amber-200">
        <div className="flex items-start gap-3">
          <IconAlertWarning className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1 text-sm">
            <p className="font-semibold">Quản lý bảo trì {items.length} Dịch vụ (SERVICES)</p>
            <p className="text-muted-foreground dark:text-amber-300/80">
              Khi bật bảo trì một dịch vụ, hệ thống sẽ tự động ẩn menu truy cập và mục lịch sử của dịch vụ đó
              trên thanh điều hướng người dùng (Sidebar) để hạn chế lỗi truy cập trong quá trình bảo trì hệ thống.
            </p>
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm">
          <span className="font-medium text-foreground">Trạng thái hiện tại:</span>
          {maintenanceCount > 0 ? (
            <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
              {maintenanceCount}/{items.length} dịch vụ đang bảo trì
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Tất cả {items.length} dịch vụ đang hoạt động bình thường
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSetAll(false)}
            disabled={saveMutation.isPending || maintenanceCount === 0}
          >
            Mở tất cả
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSetAll(true)}
            disabled={saveMutation.isPending || maintenanceCount === items.length}
          >
            Bảo trì tất cả
          </Button>
        </div>
      </div>

      {/* Services List */}
      <div className="space-y-4">
        {items.map((item) => {
          const IconComp = SERVICE_ICONS[item.id] || IconQuestionCircle
          return (
            <div
              key={item.id}
              className={cn(
                "rounded-lg border p-4 transition-all duration-200",
                item.isMaintenance
                  ? "border-amber-500/30 bg-amber-500/5 dark:bg-amber-950/10"
                  : "border-border bg-card shadow-sm"
              )}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                {/* Left: Icon + Name + Routes */}
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-lg border",
                      item.isMaintenance
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        : "border-border bg-muted/50 text-foreground"
                    )}
                  >
                    <IconComp size={20} />
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-foreground">{item.name}</span>
                      {item.isMaintenance ? (
                        <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                          Đang bảo trì
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          Đang hoạt động
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Menu: <code className="rounded bg-muted px-1 py-0.5">{item.href}</code></span>
                      <span>Lịch sử: <code className="rounded bg-muted px-1 py-0.5">{item.historyHref}</code></span>
                    </div>
                  </div>
                </div>

                {/* Right: Toggle Switch */}
                <div className="shrink-0 self-end sm:self-center">
                  <Toggle
                    id={`toggle-${item.id}`}
                    checked={item.isMaintenance}
                    onChange={(checked) => handleToggle(item.id, checked)}
                    label={item.isMaintenance ? "Đang bật bảo trì" : "Bật bảo trì"}
                    hint={item.isMaintenance ? "Sẽ ẩn khỏi sidebar người dùng" : "Hiển thị bình thường"}
                  />
                </div>
              </div>

              {/* Maintenance custom message input */}
              {item.isMaintenance && (
                <div className="mt-4 pt-4 border-t border-border/50 space-y-1.5">
                  <Label htmlFor={`msg-${item.id}`} className="text-xs font-medium text-muted-foreground">
                    Thông báo bảo trì tùy chỉnh (hiển thị khi người dùng truy cập trang):
                  </Label>
                  <Input
                    id={`msg-${item.id}`}
                    value={item.message}
                    onChange={(e) => handleMessageChange(item.id, e.target.value)}
                    placeholder="Nhập thông điệp bảo trì cho dịch vụ này..."
                    className="text-sm"
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Save Button */}
      <div className="sticky bottom-4 z-10 flex items-center justify-between gap-4 rounded-lg border border-border bg-card/95 p-4 shadow-lg backdrop-blur">
        <div className="text-xs text-muted-foreground">
          {dirty ? "Có thay đổi chưa được lưu" : "Dữ liệu đã đồng bộ"}
        </div>
        <Button
          type="button"
          onClick={handleSave}
          disabled={saveMutation.isPending || (!dirty && !saveMutation.isError)}
          className="gap-2"
        >
          {saveMutation.isPending ? (
            <>
              <IconLoader className="size-4 animate-spin" />
              Đang lưu...
            </>
          ) : (
            <>
              <IconCheck className="size-4" />
              Lưu cài đặt bảo trì
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
