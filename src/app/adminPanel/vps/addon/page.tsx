"use client"

import { useState, useMemo } from "react"
import Link from "next/link"
import { useQuery, useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { money, dateTime } from "@/lib/format"
import {
  Search,
  RefreshCw,
  Server,
  Pencil,
  Trash2,
  Layers,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  Cpu,
  Globe,
  ShieldCheck,
  Tag,
  Loader2,
  Calendar,
} from "lucide-react"

type VpsSite = "VNCLOUD" | "CLOUDNEST" | "H2CLOUD"

export default function AdminVpsAddonPage() {
  const trpc = useTRPC()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [search, setSearch] = useState("")
  const [siteFilter, setSiteFilter] = useState<string>("ALL")
  const [timeFilter, setTimeFilter] = useState<string>("ALL")

  // Sync modal state
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false)
  const [syncSite, setSyncSite] = useState<VpsSite>("CLOUDNEST")
  const [syncMarkupPercent, setSyncMarkupPercent] = useState<string>("")
  const [syncMarkupFixed, setSyncMarkupFixed] = useState<string>("")
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // Fetch addons query
  const query = useQuery(
    trpc.adminServiceCatalog.listVpsAddons.queryOptions({
      page,
      limit,
      keyword: search.trim() || undefined,
      site: siteFilter !== "ALL" ? siteFilter : undefined,
    })
  ) as any

  const isLoading = query.isLoading
  const refetch = () => query.refetch()
  const data = query.data

  // Sync Mutation
  const syncMutation = useMutation(
    trpc.adminServiceCatalog.syncProviderVpsAddons.mutationOptions({
      onSuccess: (res: any) => {
        toast.success(`Đã đồng bộ ${res.processed} addon từ ${syncSite}`)
        setIsSyncModalOpen(false)
        refetch()
      },
      onError: (err: any) => {
        toast.error(`Đồng bộ thất bại: ${err.message}`)
      },
    })
  )

  // Delete Mutation
  const deleteMutation = useMutation(
    trpc.adminServiceCatalog.deleteVpsAddon.mutationOptions({
      onSuccess: () => {
        toast.success("Đã xóa addon thành công!")
        setDeletingId(null)
        refetch()
      },
      onError: (err: any) => {
        toast.error(`Không thể xóa addon: ${err.message}`)
        setDeletingId(null)
      },
    })
  )

  // Delete Batch Mutation
  const deleteBatchMutation = useMutation(
    trpc.adminServiceCatalog.deleteVpsAddonsBatch.mutationOptions({
      onSuccess: (res: any) => {
        toast.success(`Đã xóa ${res?.deletedCount ?? selectedIds.size} addon thành công!`)
        setSelectedIds(new Set())
        refetch()
      },
      onError: (err: any) => {
        toast.error(`Không thể xóa hàng loạt addon: ${err.message}`)
      },
    })
  )

  const handleDelete = (id: string, name: string) => {
    if (confirm(`Bạn có chắc chắn muốn xóa addon "${name}"? Thao tác này không thể hoàn tác.`)) {
      setDeletingId(id)
      deleteMutation.mutate(
        { id },
        {
          onSuccess: () => {
            setSelectedIds((prev) => {
              const next = new Set(prev)
              next.delete(id)
              return next
            })
          },
        }
      )
    }
  }

  const handleBulkDelete = () => {
    if (selectedIds.size === 0) return
    if (
      confirm(
        `Bạn có chắc chắn muốn xóa ${selectedIds.size} addon đã chọn? Thao tác này không thể hoàn tác.`
      )
    ) {
      deleteBatchMutation.mutate({ ids: Array.from(selectedIds) })
    }
  }

  const handleSyncSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    syncMutation.mutate({
      site: syncSite,
      markupPercent: syncMarkupPercent ? Number(syncMarkupPercent) : undefined,
      markupFixed: syncMarkupFixed ? Number(syncMarkupFixed) : undefined,
    })
  }

  const rawItems = data?.items || []
  const total = data?.total || 0
  const totalPages = data?.totalPages || Math.ceil(total / limit) || 1

  // Client-side time filtering if desired
  const items = useMemo(() => {
    if (timeFilter === "ALL") return rawItems
    const now = new Date()
    return rawItems.filter((item: any) => {
      const itemDate = new Date(item.createdAt || item.created_at || item.updatedAt || item.updated_at)
      if (isNaN(itemDate.getTime())) return true
      if (timeFilter === "TODAY") {
        return (
          itemDate.getDate() === now.getDate() &&
          itemDate.getMonth() === now.getMonth() &&
          itemDate.getFullYear() === now.getFullYear()
        )
      }
      if (timeFilter === "WEEK") {
        const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
        return itemDate >= oneWeekAgo
      }
      if (timeFilter === "MONTH") {
        const oneMonthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
        return itemDate >= oneMonthAgo
      }
      return true
    })
  }, [rawItems, timeFilter])

  const getSiteBadge = (site: string) => {
    const s = String(site || "").toUpperCase()
    if (s === "CLOUDNEST") {
      return (
<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
          CLOUDNEST
        </span>
      )
    }
    if (s === "VNCLOUD") {
      return (
<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
          VNCLOUD
        </span>
      )
    }
    if (s === "H2CLOUD") {
      return (
<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
          H2CLOUD
        </span>
      )
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-muted text-muted-foreground border">
        {site || "N/A"}
      </span>
    )
  }

  const getTypeIcon = (type: string) => {
    const t = String(type || "").toLowerCase()
    if (t.includes("disk")) return <HardDrive className="h-3 w-3 text-amber-500 mr-1" />
    if (t.includes("ram")) return <Layers className="h-3 w-3 text-blue-500 mr-1" />
    if (t.includes("cpu")) return <Cpu className="h-3 w-3 text-emerald-500 mr-1" />
    if (t.includes("ip")) return <Globe className="h-3 w-3 text-purple-500 mr-1" />
    if (t.includes("backup")) return <ShieldCheck className="h-3 w-3 text-sky-500 mr-1" />
    return <Tag className="h-3 w-3 text-muted-foreground mr-1" />
  }

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Page Header Breadcrumb - Style vnhost.vn */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" />
            Addon VPS
          </h1>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
            <Link href="/adminPanel" className="hover:text-foreground">
              Admin
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium">Addon VPS</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={refetch}
            disabled={isLoading}
            className="text-xs h-9"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Làm mới
          </Button>
          <Button
            size="sm"
            onClick={() => setIsSyncModalOpen(true)}
            className="text-xs h-9 bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Server className="h-3.5 w-3.5 mr-1.5" />
            Đồng Bộ Addon
          </Button>
        </div>
      </div>

      {/* Main Card: DANH SÁCH ADDON */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        {/* Card Header */}
        <div className="p-4 sm:p-5 border-b flex flex-col md:flex-row md:items-center justify-between gap-4 bg-muted/20">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
              DANH SÁCH ADDON
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Quản lý gói nâng cấp tài nguyên VPS từ các nhà cung cấp
            </p>
          </div>
        </div>

        {/* Filters bar: Hiển thị, Thời gian, Nhà cung cấp, Tìm kiếm */}
        <div className="p-4 border-b bg-muted/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Hiển thị số lượng */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground shrink-0 font-medium">
              Hiển thị:
            </span>
            <select
              className="h-9 w-full text-xs rounded-md border border-input bg-background px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-ring"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value))
                setPage(1)
              }}
            >
              <option value="10">10 dòng</option>
              <option value="20">20 dòng</option>
              <option value="50">50 dòng</option>
              <option value="100">100 dòng</option>
              <option value="200">200 dòng</option>
            </select>
          </div>

          {/* Thời gian */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground shrink-0 font-medium">
              Thời gian:
            </span>
            <select
              className="h-9 w-full text-xs rounded-md border border-input bg-background px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-ring"
              value={timeFilter}
              onChange={(e) => setTimeFilter(e.target.value)}
            >
              <option value="ALL">Tất cả</option>
              <option value="TODAY">Hôm nay</option>
              <option value="WEEK">Tuần này</option>
              <option value="MONTH">Tháng này</option>
            </select>
          </div>

          {/* Nhà cung cấp */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground shrink-0 font-medium">
              Nhà cung cấp:
            </span>
            <select
              className="h-9 w-full text-xs rounded-md border border-input bg-background px-2.5 py-1 focus:outline-none focus:ring-1 focus:ring-ring"
              value={siteFilter}
              onChange={(e) => {
                setSiteFilter(e.target.value)
                setPage(1)
              }}
            >
              <option value="ALL">Tất cả nhà cung cấp</option>
              <option value="CLOUDNEST">CLOUDNEST</option>
              <option value="VNCLOUD">VNCLOUD</option>
              <option value="H2CLOUD">H2CLOUD</option>
            </select>
          </div>

          {/* Tìm kiếm */}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Tìm theo tên addon, mã..."
              className="pl-8 text-xs h-9 w-full"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
            />
          </div>
        </div>

        {/* Bulk Action Bar */}
        {selectedIds.size > 0 && (
<div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 mx-4 mb-3 bg-rose-500/10 border border-rose-500/20 rounded-lg text-sm animate-in fade-in slide-in-from-top-1">
            <div className="flex items-center gap-2">
              <Badge variant="destructive" className="font-semibold text-xs">
                Đã chọn {selectedIds.size} addon
              </Badge>
              <span className="text-xs text-muted-foreground hidden sm:inline">
                Thao tác xóa hàng loạt các addon đã chọn
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds(new Set())}
                disabled={deleteBatchMutation.isPending}
                className="h-8 text-xs text-muted-foreground hover:text-foreground"
              >
                Bỏ chọn
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleBulkDelete}
                disabled={deleteBatchMutation.isPending}
                className="h-8 text-xs font-semibold gap-1.5 shadow-xs"
              >
                {deleteBatchMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Xóa {selectedIds.size} addon đã chọn
              </Button>
            </div>
          </div>
        )}

        {/* Data Table */}
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="w-[46px] text-center">
                  <Checkbox
                    checked={
                      items.length > 0 && items.every((it: any) => selectedIds.has(it.id || it._id))
                        ? true
                        : items.some((it: any) => selectedIds.has(it.id || it._id))
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={() => {
                      const allOnPage = items.length > 0 && items.every((it: any) => selectedIds.has(it.id || it._id))
                      setSelectedIds((prev) => {
                        const next = new Set(prev)
                        if (allOnPage) {
                          items.forEach((it: any) => next.delete(it.id || it._id))
                        } else {
                          items.forEach((it: any) => next.add(it.id || it._id))
                        }
                        return next
                      })
                    }}
                    aria-label="Chọn tất cả addon trên trang"
                  />
                </TableHead>
                <TableHead className="w-16 text-center font-bold">#</TableHead>
                <TableHead className="min-w-[220px] font-bold">Tên addon</TableHead>
                <TableHead className="min-w-[120px] font-bold">Nhà cung cấp</TableHead>
                <TableHead className="min-w-[130px] font-bold">Giá gốc</TableHead>
                <TableHead className="min-w-[130px] font-bold">Giá bán</TableHead>
                <TableHead className="min-w-[160px] font-bold">Thời gian tạo</TableHead>
                <TableHead className="w-28 text-center font-bold">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-44 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                      <span className="text-xs">Đang tải danh sách Addon...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-32 text-center text-sm text-muted-foreground">
                    Không có dữ liệu addon nào phù hợp.
                  </TableCell>
                </TableRow>
              ) : (
                items.map((row: any, idx: number) => {
                  const originalPrice = row.sourcePrice ?? row.price ?? 0
                  const salePrice = row.price ?? originalPrice
                  const rowId = row.id || row._id || String(idx + 1)
                  const displayId = row.productId || row.legacyId || rowId
                  const isSelected = selectedIds.has(rowId)

                  return (
                    <TableRow
                      key={rowId}
                      className={`hover:bg-muted/40 transition-colors ${isSelected ? "bg-muted/30 dark:bg-muted/20" : ""
                        }`}
                    >
                      <TableCell className="text-center">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => {
                            setSelectedIds((prev) => {
                              const next = new Set(prev)
                              if (next.has(rowId)) next.delete(rowId)
                              else next.add(rowId)
                              return next
                            })
                          }}
                          aria-label={`Chọn ${row.name}`}
                        />
                      </TableCell>
                      {/* # (Mã sản phẩm / ID) */}
                      <TableCell className="text-center font-mono text-xs text-muted-foreground">
                        {displayId}
                      </TableCell>

                      {/* Tên addon */}
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-sm text-foreground flex items-center">
                            {getTypeIcon(row.typeAddon)}
                            {row.name}
                          </span>
                          {row.typeAddon && (
                            <span className="text-[11px] text-muted-foreground capitalize">
                              Loại: {row.typeAddon}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Nhà cung cấp */}
                      <TableCell>
                        {getSiteBadge(row.site)}
                      </TableCell>

                      {/* Giá gốc (Badge đỏ chuẩn vnhost.vn) */}
                      <TableCell>
<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300 border border-red-200 dark:border-red-800">
                          {money(originalPrice)}
                        </span>
                      </TableCell>

                      {/* Giá bán (Badge tối/đậm chuẩn vnhost.vn) */}
                      <TableCell>
<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-slate-800 text-slate-100 dark:bg-slate-200 dark:text-slate-900">
                          {money(salePrice)}
                        </span>
                      </TableCell>

                      {/* Thời gian tạo */}
                      <TableCell className="text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                          <span>{dateTime(row.createdAt || row.created_at || row.updatedAt || row.updated_at)}</span>
                        </div>
                      </TableCell>

                      {/* Thao tác (Chỉnh sửa link sang trang riêng + Xóa) */}
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 text-sky-600 hover:text-sky-700 hover:bg-sky-50 dark:hover:bg-sky-950 border-sky-200 dark:border-sky-800"
                            title="Chỉnh sửa Addon"
                            asChild
                          >
                            <Link href={`/adminPanel/vps/addon/edit/${rowId}`}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Link>
                          </Button>

                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950 border-red-200 dark:border-red-800"
                            title="Xóa Addon"
                            disabled={deletingId === rowId}
                            onClick={() => handleDelete(rowId, row.name)}
                          >
                            {deletingId === rowId ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Card Footer: Hiển thị kết quả & Phân trang chuẩn vnhost.vn */}
        <div className="p-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/10 text-xs text-muted-foreground">
          <div>
            Hiển thị <strong className="text-foreground">{items.length}</strong> /{" "}
            <strong className="text-foreground">{total}</strong> kết quả
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-1" />
              Trước
            </Button>
            <span className="px-2 text-xs font-medium">
              Trang {page} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((p) => p + 1)}
              className="h-8 px-2.5 text-xs"
            >
              Sau
              <ChevronRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          </div>
        </div>
      </div>

      {/* Sync Provider Modal - Chuẩn UX vnhost.vn */}
      <Dialog open={isSyncModalOpen} onOpenChange={setIsSyncModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Server className="h-5 w-5 text-primary" />
              Đồng Bộ Addon VPS
            </DialogTitle>
            <DialogDescription>
              Đồng bộ tự động danh sách addon (RAM, CPU, Ổ cứng, IPv4) từ nhà cung cấp đã cấu hình API.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSyncSubmit} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Nhà cung cấp:</Label>
              <select
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                value={syncSite}
                onChange={(e) => setSyncSite(e.target.value as VpsSite)}
              >
                <option value="CLOUDNEST">CLOUDNEST</option>
                <option value="VNCLOUD">VNCLOUD</option>
                <option value="H2CLOUD">H2CLOUD</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Lãi Addon (%):</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="VD: 20"
                  value={syncMarkupPercent}
                  onChange={(e) => setSyncMarkupPercent(e.target.value)}
                  className="text-sm h-9"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Lãi Addon cố định (VNĐ):</Label>
                <Input
                  type="number"
                  min="0"
                  step="1000"
                  placeholder="VD: 5000"
                  value={syncMarkupFixed}
                  onChange={(e) => setSyncMarkupFixed(e.target.value)}
                  className="text-sm h-9"
                />
              </div>
            </div>

            <div className="rounded-md bg-muted/60 p-2.5 text-xs text-muted-foreground leading-relaxed">
              Nếu nhập lãi cố định lớn hơn 0, hệ thống ưu tiên số tiền cố định. Để trống để dùng cấu hình đã lưu tại{" "}
              <Link href="/adminPanel/vps/config" className="text-primary underline">
                Cấu hình VPS
              </Link>
              .
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsSyncModalOpen(false)}
              >
                Đóng
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={syncMutation.isPending}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {syncMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    Đang đồng bộ...
                  </>
                ) : (
                  <>
                    <Server className="h-4 w-4 mr-1.5" />
                    Bắt Đầu Đồng Bộ
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
