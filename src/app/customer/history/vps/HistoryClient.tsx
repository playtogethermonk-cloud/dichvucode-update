"use client"

import Link from "next/link"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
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
  Power,
  Clock,
  Search,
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
  off: {
    label: "Đang tắt",
    badgeClass: "bg-amber-500/10 text-amber-600 border-amber-500/20 dark:text-amber-400",
  },
  suspended: {
    label: "Tạm ngưng",
    badgeClass: "bg-red-500/10 text-red-600 border-red-500/20",
  },
  cancelled: {
    label: "Đã hủy",
    badgeClass: "bg-slate-500/10 text-slate-600 border-slate-500/20",
  },
  cancel: {
    label: "Đã hủy",
    badgeClass: "bg-slate-500/10 text-slate-600 border-slate-500/20",
  },
  expired: {
    label: "Hết hạn",
    badgeClass: "bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-400",
  },
  failed: {
    label: "Thất bại",
    badgeClass: "bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-400",
  },
  provider_created_db_pending: {
    label: "Đang hoàn tất DB",
    badgeClass: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  },
}

function billingCycleLabel(cycle: unknown) {
  const c = String(cycle || "").toLowerCase()
  if (c === "1" || c === "monthly" || c === "1_month" || c === "1month") return "1 tháng"
  if (c === "3" || c === "quarterly" || c === "3_months" || c === "3months") return "3 tháng"
  if (c === "6" || c === "semiannually" || c === "6_months" || c === "6months") return "6 tháng"
  if (c === "12" || c === "annually" || c === "12_months" || c === "12months") return "12 tháng"
  if (c === "24" || c === "biennially" || c === "24_months" || c === "24months") return "24 tháng"
  if (c === "36" || c === "triennially" || c === "36_months" || c === "36months") return "36 tháng"
  return cycle ? `${cycle}` : "1 tháng"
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

const siteMeta: Record<string, { title: string; subtitle: string; orderUrl: string }> = {
  VNCLOUD: {
    title: "Cloud VPS Gold",
    subtitle: "Theo dõi trạng thái máy chủ Cloud VPS Gold, chu kỳ và mở nhanh bảng điều khiển.",
    orderUrl: "/vps",
  },
  CLOUDNEST: {
    title: "Lịch sử Cloud VPS",
    subtitle: "Theo dõi trạng thái máy chủ Cloud VPS, chu kỳ và mở nhanh bảng điều khiển.",
    orderUrl: "/vps",
  },
  H2CLOUD: {
    title: "Cloud VPS V2",
    subtitle: "Theo dõi trạng thái máy chủ Cloud VPS V2, chu kỳ và mở nhanh bảng điều khiển.",
    orderUrl: "/vps",
  },
}

export function VpsHistoryClient({ site }: { site?: "VNCLOUD" | "CLOUDNEST" | "H2CLOUD" }) {
  const trpc = useTRPC()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")

  const meta = (site && siteMeta[site]) || {
    title: "Cloud VPS",
    subtitle: "Theo dõi trạng thái máy chủ VPS, chu kỳ và mở nhanh bảng điều khiển.",
    orderUrl: "/vps",
  }

  const orders = useQuery(
    trpc.hosting.orders.queryOptions({
      type: "vps",
      provider: site,
      page,
      limit: 10,
      q: search || undefined,
      status: status || undefined,
    })
  )

  const items = orders.data?.items || []
  const total = orders.data?.total || 0
  const totalPages = Math.max(1, Math.ceil(total / 10))
  const summary = orders.data?.summary

  return (
    <div className="space-y-6 pb-12">
      {/* Navigation Breadcrumbs */}
      <nav className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/dashboard" className="hover:text-foreground">
          Bảng điều khiển
        </Link>
        <span>/</span>
        <span className="font-medium text-foreground">Lịch sử {meta.title}</span>
      </nav>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Lịch sử {meta.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{meta.subtitle}</p>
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
              <Power className="h-5 w-5" />
            </div>
            <div>
              <div className="text-2xl font-bold">{summary?.stopped ?? (orders.isLoading ? "—" : 0)}</div>
              <div className="text-xs text-muted-foreground font-medium">Đang tắt / tạm dừng</div>
            </div>
          </CardContent>
        </Card>

        <Card className="border shadow-sm">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-2xl font-bold">{summary?.expired ?? (orders.isLoading ? "—" : 0)}</div>
              <div className="text-xs text-muted-foreground font-medium">Hết hạn / đã hủy</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Content Table with Filters */}
      <Card className="border bg-card shadow-sm overflow-hidden">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between border-b bg-muted/20">
          <div>
            <h2 className="text-base font-semibold">Danh sách VPS</h2>
            <p className="text-xs text-muted-foreground">
              {orders.isLoading ? "Đang tải dữ liệu..." : `${total} kết quả phù hợp`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="ID VPS, IP, tên gói..."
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
              <option value="off">Đang tắt / tạm dừng</option>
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
                <th className="px-5 py-3.5">Máy chủ</th>
                <th className="px-5 py-3.5">Trạng thái</th>
                <th className="px-5 py-3.5">Chu kỳ</th>
                <th className="px-5 py-3.5">Giá gia hạn</th>
                <th className="px-5 py-3.5">Ngày tạo</th>
                <th className="px-5 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {orders.isLoading ? (
                [1, 2, 3, 4, 5].map((i) => (
                  <tr key={i} className="border-b">
                    <td className="px-5 py-4">
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <Skeleton className="h-5 w-24 rounded-full" />
                    </td>
                    <td className="px-5 py-4">
                      <Skeleton className="h-4 w-16" />
                    </td>
                    <td className="px-5 py-4">
                      <Skeleton className="h-4 w-20" />
                    </td>
                    <td className="px-5 py-4">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Skeleton className="ml-auto h-8 w-20 rounded" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                        <Server className="h-6 w-6 text-muted-foreground" />
                      </div>
                      <div className="space-y-1">
                        <p className="font-semibold text-foreground">Không có VPS phù hợp</p>
                        <p className="text-xs text-muted-foreground">
                          {search || status
                            ? "Thay đổi bộ lọc tìm kiếm để xem kết quả khác."
                            : "Bạn chưa đăng ký máy chủ Cloud VPS nào."}
                        </p>
                      </div>
                      <Button asChild size="sm" className="mt-2">
                        <Link href={meta.orderUrl}>Đăng ký VPS mới</Link>
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const st = statusConfig[item.status] || {
                    label: item.status,
                    badgeClass: "bg-muted text-muted-foreground",
                  }
                  const itemSite = String((item as any).provider || (item as any).site || site || "").toUpperCase()
                  const itemDashboardUrl =
                    itemSite === "CLOUDNEST"
                      ? `/customer/history/vps/platinum/dashboard/${item.id}`
                      : itemSite === "H2CLOUD"
                      ? `/customer/history/vps/vip/dashboard/${item.id}`
                      : `/customer/history/vps/dashboard/${item.id}`

                  return (
                    <tr key={item.id} className="transition-colors hover:bg-muted/30">
                      <td className="px-5 py-4">
                        <div className="space-y-0.5">
                          <Link
                            href={itemDashboardUrl}
                            className="font-semibold text-foreground hover:text-primary transition-colors inline-block"
                          >
                            {item.packageName}
                          </Link>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                            <span>{item.ip || "Đang đồng bộ IP"}</span>
                            <span>·</span>
                            <span>ID #{item.vpsId || item.id.slice(-6)}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <Badge variant="outline" className={`font-normal ${st.badgeClass}`}>
                          {st.label}
                        </Badge>
                      </td>
                      <td className="px-5 py-4 text-xs font-medium">
                        {billingCycleLabel(item.billingCycle)}
                      </td>
                      <td className="px-5 py-4 text-xs font-semibold text-primary">
                        {money((item as any).price ?? item.total)}
                      </td>
                      <td className="px-5 py-4 text-xs text-muted-foreground">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Button asChild size="sm" variant="outline" className="h-8 gap-1 text-xs">
                          <Link href={itemDashboardUrl}>
                            Quản lý
                            <ChevronRight className="h-3 w-3" />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t px-5 py-3.5 bg-muted/10">
            <p className="text-xs text-muted-foreground">
              Trang <span className="font-semibold text-foreground">{page}</span> / {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="h-8 gap-1 text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Trước
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="h-8 gap-1 text-xs"
              >
                Sau
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
