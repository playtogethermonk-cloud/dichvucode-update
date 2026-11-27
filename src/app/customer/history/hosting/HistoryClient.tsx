"use client"

import Link from "next/link"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { CustomerShell } from "@/components/customer/customer-shell"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Server,
  ChevronLeft,
  ChevronRight,
  Boxes,
  CheckCircle2,
  Clock,
  Search,
  AlertCircle,
} from "lucide-react"

const statusConfig: Record<string, { label: string; badgeClass: string }> = {
  active: {
    label: "Đang hoạt động",
    badgeClass: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400",
  },
  pending: {
    label: "Đang chờ duyệt",
    badgeClass: "bg-amber-500/10 text-amber-600 border-amber-500/20 dark:text-amber-400",
  },
  queued: {
    label: "Đang khởi tạo",
    badgeClass: "bg-blue-500/10 text-blue-600 border-blue-500/20 dark:text-blue-400",
  },
  failed: {
    label: "Thất bại",
    badgeClass: "bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-400",
  },
  cancelled: {
    label: "Đã hủy",
    badgeClass: "bg-slate-500/10 text-slate-600 border-slate-500/20",
  },
  deleted: {
    label: "Đã xóa",
    badgeClass: "bg-zinc-500/10 text-zinc-600 border-zinc-500/20",
  },
  suspended: {
    label: "Tạm ngưng",
    badgeClass: "bg-red-500/10 text-red-600 border-red-500/20",
  },
  blocked: {
    label: "Bị khóa",
    badgeClass: "bg-destructive/10 text-destructive border-destructive/20",
  },
  provider_created_db_pending: {
    label: "Đang hoàn tất DB",
    badgeClass: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  },
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value || 0)
}

function formatDate(val: unknown) {
  if (!val) return "—"
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(String(val)))
  } catch {
    return String(val)
  }
}

export function HostingHistoryClient() {
  const trpc = useTRPC()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")

  const orders = useQuery(
    trpc.hosting.orders.queryOptions({
      type: "hosting",
      page,
      limit: 10,
      q: search || undefined,
      status: status || undefined,
    })
  )
  const total = orders.data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / 10))
  const summary = orders.data?.summary

  return (
    <CustomerShell>
      <div className="space-y-6 pb-12">
        {/* Navigation Breadcrumbs */}
        <nav className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link href="/dashboard" className="hover:text-foreground">
            Bảng điều khiển
          </Link>
          <span>/</span>
          <span className="font-medium text-foreground">Dịch vụ Hosting</span>
        </nav>

        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Dịch vụ Hosting của bạn</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Theo dõi tình trạng hoạt động, gia hạn và quản lý toàn bộ các gói dịch vụ Hosting.
            </p>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Card className="border shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <Boxes className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-bold">{summary?.total ?? (orders.isLoading ? "—" : 0)}</div>
                <div className="text-xs text-muted-foreground font-medium">Tổng dịch vụ</div>
              </div>
            </CardContent>
          </Card>

          <Card className="border shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-bold">{summary?.active ?? (orders.isLoading ? "—" : 0)}</div>
                <div className="text-xs text-muted-foreground font-medium">Đang hoạt động</div>
              </div>
            </CardContent>
          </Card>

          <Card className="border shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-bold">{summary?.pending ?? (orders.isLoading ? "—" : 0)}</div>
                <div className="text-xs text-muted-foreground font-medium">Đang chờ duyệt</div>
              </div>
            </CardContent>
          </Card>

          <Card className="border shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <div className="text-2xl font-bold">{summary?.expired ?? (orders.isLoading ? "—" : 0)}</div>
                <div className="text-xs text-muted-foreground font-medium">Hết hạn / đã hủy</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Content Table */}
        <Card className="border bg-card shadow-sm overflow-hidden">
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between border-b bg-muted/20">
            <div>
              <h2 className="text-base font-semibold">Danh sách Hosting</h2>
              <p className="text-xs text-muted-foreground">
                {orders.isLoading ? "Đang tải dữ liệu..." : `${total} kết quả phù hợp`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Tên miền, mã gói..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(1)
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-3 text-xs shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                />
              </div>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  setPage(1)
                }}
                className="h-9 rounded-md border border-input bg-background px-3 text-xs shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="active">Đang hoạt động</option>
                <option value="pending">Đang chờ duyệt</option>
                <option value="expired">Hết hạn / đã hủy</option>
              </select>
              {(search || status) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-xs"
                  onClick={() => {
                    setSearch("")
                    setStatus("")
                    setPage(1)
                  }}
                >
                  Xóa lọc
                </Button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-5 py-3.5">Gói dịch vụ</th>
                  <th className="px-5 py-3.5">Tên miền chính</th>
                  <th className="px-5 py-3.5">Trạng thái</th>
                  <th className="px-5 py-3.5">Tổng thanh toán</th>
                  <th className="px-5 py-3.5">Ngày khởi tạo</th>
                  <th className="px-5 py-3.5 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orders.isLoading ? (
                  [1, 2, 3, 4, 5].map((i) => (
                    <tr key={i} className="border-b">
                      <td className="px-5 py-4">
                        <div className="space-y-1.5">
                          <Skeleton className="h-4 w-28" />
                          <Skeleton className="h-3 w-16" />
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-4 w-32" />
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-5 w-24 rounded-full" />
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-4 w-20" />
                      </td>
                      <td className="px-5 py-4">
                        <Skeleton className="h-4 w-24" />
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Skeleton className="h-8 w-16 ml-auto rounded-md" />
                      </td>
                    </tr>
                  ))
                ) : orders.isError ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-destructive">
                      Không thể tải danh sách dịch vụ. Vui lòng tải lại trang.
                    </td>
                  </tr>
                ) : orders.data?.items.length ? (
                  orders.data.items.map((item) => {
                    const status = statusConfig[item.provisioningState || item.status] || {
                      label: item.status,
                      badgeClass: "bg-slate-500/10 text-slate-600 border-slate-500/20",
                    }

                    return (
                      <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-4 font-semibold text-foreground">
                          <div>
                            <p>{item.packageName}</p>
                            <span className="text-[11px] font-mono text-muted-foreground">#{item.id}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          {item.domain ? (
                            <span className="font-mono text-sm font-medium text-foreground">
                              {item.domain}
                            </span>
                          ) : (
                            <span className="text-muted-foreground italic">Chưa cấu hình</span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <Badge variant="outline" className={`font-semibold text-xs ${status.badgeClass}`}>
                            {status.label}
                          </Badge>
                        </td>
                        <td className="px-5 py-4 font-semibold text-foreground">
                          {money(item.total)}
                        </td>
                        <td className="px-5 py-4 text-xs text-muted-foreground">
                          {formatDate(item.createdAt)}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end">
                            <Button asChild size="sm" variant="default" className="h-8 text-xs font-semibold px-3">
                              <Link href={`/customer/history/hosting/dashboard/${item.id}`}>
                                Quản lý
                              </Link>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="p-10 text-center">
                      <div className="flex flex-col items-center justify-center space-y-3">
                        <Server className="h-10 w-10 text-muted-foreground/40" />
                        <p className="text-sm font-medium text-muted-foreground">Bạn chưa có gói Hosting nào.</p>
                        <Button asChild size="sm">
                          <Link href="/hosting">Khám phá các gói Hosting ngay</Link>
                        </Button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {total > 10 && (
            <div className="flex items-center justify-between px-5 py-3 border-t bg-muted/10 text-xs text-muted-foreground">
              <span>
                Hiển thị trang <strong>{page}</strong> trên <strong>{totalPages}</strong> ({total} dịch vụ)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((v) => Math.max(1, v - 1))}
                  className="h-8 text-xs gap-1"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Trước
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((v) => Math.min(totalPages, v + 1))}
                  className="h-8 text-xs gap-1"
                >
                  Sau
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </CustomerShell>
  )
}
