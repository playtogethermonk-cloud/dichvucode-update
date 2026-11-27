"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Checkbox } from "@/components/ui/checkbox"
import { toast } from "@/components/ui/toast"
import {
  Plus,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  ChevronRight,
  Server,
  Cpu,
  HardDrive,
  Layers,
  ArrowUpDown,
  Filter,
  Download,
  Loader2,
} from "lucide-react"

interface FormState {
  legacyId: string
  name: string
  cpuCores: string
  ramMb: string
  storageGb: string
  bandwidthGb: string
  price: string
  sourcePrice: string
  billingCycle: string
  status: "active" | "suspended" | "pending" | "cancelled" | "unknown"
  providerSite: string
  providerProductId: string
  visible: boolean
}

const blank: FormState = {
  legacyId: "",
  name: "",
  cpuCores: "",
  ramMb: "",
  storageGb: "",
  bandwidthGb: "",
  price: "0",
  sourcePrice: "0",
  billingCycle: "monthly",
  status: "active",
  providerSite: "",
  providerProductId: "",
  visible: true,
}

export function AdminVpsPlanClient() {
  const trpc = useTRPC()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState("")
  const [providerFilter, setProviderFilter] = useState("ALL")
  const [statusFilter, setStatusFilter] = useState("ALL")

  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [deleting, setDeleting] = useState<any>(null)
  const [form, setForm] = useState<FormState>(blank)

  // Provider sync modal state
  const [syncOpen, setSyncOpen] = useState(false)
  const [selectedSite, setSelectedSite] = useState<"VNCLOUD" | "CLOUDNEST" | "H2CLOUD">("VNCLOUD")
  const [markupPercent, setMarkupPercent] = useState("10")
  const [markupFixed, setMarkupFixed] = useState("0")
  const [providerProducts, setProviderProducts] = useState<any[]>([])
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const query = useQuery(
    trpc.adminServiceCatalog.listVpsPlans.queryOptions({
      page,
      limit,
      keyword: keyword.trim() || undefined,
      providerSite: providerFilter !== "ALL" ? providerFilter : undefined,
      status: statusFilter !== "ALL" ? statusFilter : undefined,
    })
  ) as any

  const refresh = () => query.refetch()

  const set = (key: keyof FormState, value: any) => setForm((old) => ({ ...old, [key]: value }))

  const payload = () => ({
    legacyId: form.legacyId,
    name: form.name,
    cpuCores: form.cpuCores ? Number(form.cpuCores) : null,
    ramMb: form.ramMb ? Number(form.ramMb) : null,
    storageGb: form.storageGb ? Number(form.storageGb) : null,
    bandwidthGb: form.bandwidthGb ? Number(form.bandwidthGb) : null,
    price: Number(form.price),
    sourcePrice: form.sourcePrice ? Number(form.sourcePrice) : null,
    billingCycle: form.billingCycle,
    status: form.status,
    providerSite: form.providerSite || undefined,
    providerProductId: form.providerProductId || undefined,
    visible: form.visible,
    metadata: {},
  })

  const save = useMutation({
    ...trpc.adminServiceCatalog.createVpsPlan.mutationOptions(),
    onSuccess: () => {
      toast.success("Đã tạo gói Cloud VPS thành công")
      setOpen(false)
      refresh()
    },
    onError: (e: any) => toast.error(e.message),
  })

  const update = useMutation({
    ...trpc.adminServiceCatalog.updateVpsPlan.mutationOptions(),
    onSuccess: () => {
      toast.success("Đã cập nhật gói Cloud VPS thành công")
      setOpen(false)
      refresh()
    },
    onError: (e: any) => toast.error(e.message),
  })

  const remove = useMutation({
    ...trpc.adminServiceCatalog.deleteVpsPlan.mutationOptions(),
    onSuccess: () => {
      toast.success("Đã xóa gói VPS")
      setDeleting(null)
      refresh()
    },
    onError: (e: any) => toast.error(e.message),
  })

  const batchRemove = useMutation({
    ...trpc.adminServiceCatalog.deleteVpsPlansBatch.mutationOptions(),
    onSuccess: (res: any) => {
      toast.success(`Đã xóa ${res?.deletedCount ?? selectedIds.size} gói VPS thành công`)
      setSelectedIds(new Set())
      refresh()
    },
    onError: (e: any) => toast.error(e.message || "Lỗi xóa hàng loạt gói VPS"),
  })

  const handleDeletePlan = async (item: any) => {
    if (
      !confirm(
        `Bạn có chắc chắn muốn xóa gói VPS "${item.name}" khỏi hệ thống? Thao tác này không thể hoàn tác.`
      )
    ) {
      return
    }
    setDeletingId(item.id)
    try {
      await remove.mutateAsync({ id: item.id })
      setSelectedIds((prev) => {
        const next = new Set(prev)
        next.delete(item.id)
        return next
      })
    } catch {
      // Handled by onError in mutation
    } finally {
      setDeletingId(null)
    }
  }

  const handleBulkDelete = () => {
    if (selectedIds.size === 0) return
    if (
      !confirm(
        `Bạn có chắc chắn muốn xóa ${selectedIds.size} gói VPS đã chọn khỏi hệ thống? Thao tác này không thể hoàn tác.`
      )
    ) {
      return
    }
    batchRemove.mutate({ ids: Array.from(selectedIds) })
  }

  const toggleStatus = useMutation({
    ...trpc.adminServiceCatalog.toggleVpsPlanStatus.mutationOptions(),
    onSuccess: (res: any) => {
      toast.success(res.status === "active" ? "Đã bật gói VPS hoạt động" : "Đã tạm dừng gói VPS")
      refresh()
    },
    onError: (e: any) => toast.error(e.message),
  })

  const fetchCatalog = useMutation({
    ...trpc.adminServiceCatalog.fetchProviderCatalog.mutationOptions(),
    onSuccess: (data: any[]) => {
      setProviderProducts(data || [])
      toast.success(`Đã lấy ${data?.length || 0} sản phẩm từ ${selectedSite}`)
    },
    onError: (e: any) => toast.error(e.message),
  })

  const addFromProvider = useMutation({
    ...trpc.adminServiceCatalog.addProviderVpsPlan.mutationOptions(),
    onSuccess: (res: any) => {
      toast.success(res.action === "created" ? "Đã thêm gói từ nhà cung cấp" : "Đã cập nhật gói từ nhà cung cấp")
      refresh()
    },
    onError: (e: any) => toast.error(e.message),
  })

  const syncAll = useMutation({
    ...trpc.adminServiceCatalog.syncProviderVpsPlans.mutationOptions(),
    onSuccess: (res: any) => {
      toast.success(`Đã đồng bộ ${res.processed}/${res.total} sản phẩm từ ${selectedSite}`)
      setSyncOpen(false)
      refresh()
    },
    onError: (e: any) => toast.error(e.message),
  })

  const edit = (item: any) => {
    setEditing(item)
    setForm({
      legacyId: item.legacyId ?? "",
      name: item.name ?? "",
      cpuCores: String(item.cpuCores ?? ""),
      ramMb: String(item.ramMb ?? ""),
      storageGb: String(item.storageGb ?? ""),
      bandwidthGb: String(item.bandwidthGb ?? ""),
      price: String(item.price ?? 0),
      sourcePrice: String(item.sourcePrice ?? 0),
      billingCycle: item.billingCycle ?? "monthly",
      status: item.status ?? "active",
      providerSite: item.providerSite ?? "",
      providerProductId: item.providerProductId ?? "",
      visible: item.visible ?? true,
    })
    setOpen(true)
  }

  const formatMoney = (val: number | null | undefined) => {
    if (val === null || val === undefined || isNaN(val)) return "0 đ"
    return new Intl.NumberFormat("vi-VN").format(val) + " đ"
  }

  const formatDateTime = (dateStr: string | null | undefined) => {
    if (!dateStr) return "-"
    const d = new Date(dateStr)
    if (isNaN(d.getTime())) return "-"
    return d.toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
  }

  const getProviderBadge = (provider: string | undefined | null) => {
    if (!provider) {
      return (
        <Badge variant="outline" className="border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          Thủ công
        </Badge>
      )
    }
    const p = provider.toUpperCase()
    if (p.includes("VNCLOUD")) {
      return (
        <Badge className="bg-sky-500/15 text-sky-700 border-sky-300 dark:text-sky-300 hover:bg-sky-500/20">
          VNCLOUD
        </Badge>
      )
    }
    if (p.includes("CLOUDNEST")) {
      return (
        <Badge className="bg-purple-500/15 text-purple-700 border-purple-300 dark:text-purple-300 hover:bg-purple-500/20">
          CLOUDNEST
        </Badge>
      )
    }
    if (p.includes("H2CLOUD")) {
      return (
        <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-300 dark:text-emerald-300 hover:bg-emerald-500/20">
          H2CLOUD
        </Badge>
      )
    }
    if (p.includes("DICHVUDARK")) {
      return (
        <Badge className="bg-amber-500/15 text-amber-700 border-amber-300 dark:text-amber-300 hover:bg-amber-500/20">
          DICHVUDARK
        </Badge>
      )
    }
    if (p.includes("VPSVN1S")) {
      return (
        <Badge className="bg-indigo-500/15 text-indigo-700 border-indigo-300 dark:text-indigo-300 hover:bg-indigo-500/20">
          VPSVN1S
        </Badge>
      )
    }
    return (
      <Badge variant="outline" className="font-semibold">
        {provider}
      </Badge>
    )
  }

  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0
  const totalPages = query.data?.totalPages ?? 1

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Breadcrumb matching vnhost.vn */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
        <Link href="/adminPanel" className="hover:text-foreground transition-colors">
          Trang chủ
        </Link>
        <ChevronRight className="h-4 w-4" />
        <span>VPS</span>
        <ChevronRight className="h-4 w-4" />
        <span className="font-medium text-foreground">Gói VPS</span>
      </div>

      {/* Header bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Gói VPS</h1>
          <p className="text-sm text-muted-foreground">
            Quản lý danh sách cấu hình, giá bán và trạng thái các gói Cloud VPS trên hệ thống.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            className="gap-2 flex-1 sm:flex-initial"
            onClick={() => {
              setProviderProducts([])
              setSyncOpen(true)
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Đồng bộ gói
          </Button>
          <Button
            className="gap-2 flex-1 sm:flex-initial"
            onClick={() => {
              setEditing(null)
              setForm(blank)
              setOpen(true)
            }}
          >
            <Plus className="h-4 w-4" />
            Thêm gói VPS
          </Button>
        </div>
      </div>

      {/* Filters & Control bar */}
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:p-4 shadow-xs w-full max-w-full min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
            {/* Search */}
            <div className="relative flex-1 min-w-[160px] w-full sm:w-auto sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value)
                  setPage(1)
                }}
                placeholder="Tìm tên gói, mã gói, nhà cung cấp..."
                className="pl-9 h-9 w-full"
              />
            </div>

            {/* Provider Filter */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <span className="text-xs text-muted-foreground shrink-0">Nhà cung cấp:</span>
              <select
                className="h-9 px-2.5 py-1 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring flex-1 sm:flex-initial"
                value={providerFilter}
                onChange={(e) => {
                  setProviderFilter(e.target.value)
                  setPage(1)
                }}
              >
                <option value="ALL">Tất cả</option>
                <option value="VNCLOUD">VNCLOUD</option>
                <option value="CLOUDNEST">CLOUDNEST</option>
                <option value="H2CLOUD">H2CLOUD</option>
                <option value="DICHVUDARK">DICHVUDARK</option>
                <option value="VPSVN1S">VPSVN1S</option>
              </select>
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <span className="text-xs text-muted-foreground shrink-0">Trạng thái:</span>
              <select
                className="h-9 px-2.5 py-1 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring flex-1 sm:flex-initial"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value)
                  setPage(1)
                }}
              >
                <option value="ALL">Tất cả</option>
                <option value="active">Đang hoạt động</option>
                <option value="suspended">Tạm dừng</option>
              </select>
            </div>
          </div>

          {/* Rows limit */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground shrink-0 justify-between sm:justify-end w-full sm:w-auto pt-1 sm:pt-0 border-t sm:border-0 border-border/50">
            <span>Hiển thị</span>
            <select
              className="h-8 px-2 border rounded-md bg-background text-foreground text-xs"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value))
                setPage(1)
              }}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span>dòng</span>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-rose-500/10 border border-rose-500/20 rounded-lg text-sm animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2">
            <Badge variant="destructive" className="font-semibold text-xs">
              Đã chọn {selectedIds.size} gói VPS
            </Badge>
            <span className="text-xs text-muted-foreground hidden sm:inline">
              Thao tác xóa hàng loạt các gói VPS đã chọn
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds(new Set())}
              disabled={batchRemove.isPending}
              className="h-8 text-xs text-muted-foreground hover:text-foreground"
            >
              Bỏ chọn
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleBulkDelete}
              disabled={batchRemove.isPending}
              className="h-8 text-xs font-semibold gap-1.5 shadow-xs"
            >
              {batchRemove.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Xóa {selectedIds.size} gói đã chọn
            </Button>
          </div>
        </div>
      )}

      {/* Main Table matching vnhost.vn */}
      <div className="rounded-lg border bg-card shadow-xs overflow-hidden w-full max-w-full min-w-0">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-[46px] text-center">
                <Checkbox
                  checked={
                    items.length > 0 && items.every((it: any) => selectedIds.has(it.id))
                      ? true
                      : items.some((it: any) => selectedIds.has(it.id))
                      ? "indeterminate"
                      : false
                  }
                  onCheckedChange={() => {
                    const allOnPage = items.length > 0 && items.every((it: any) => selectedIds.has(it.id))
                    setSelectedIds((prev) => {
                      const next = new Set(prev)
                      if (allOnPage) {
                        items.forEach((it: any) => next.delete(it.id))
                      } else {
                        items.forEach((it: any) => next.add(it.id))
                      }
                      return next
                    })
                  }}
                  aria-label="Chọn tất cả gói VPS trên trang"
                />
              </TableHead>
              <TableHead className="w-[80px]">#</TableHead>
              <TableHead className="min-w-[180px]">Tên gói</TableHead>
              <TableHead className="min-w-[120px]">Nhà cung cấp</TableHead>
              <TableHead className="min-w-[110px]">Giá gốc</TableHead>
              <TableHead className="min-w-[120px]">Giá bán</TableHead>
              <TableHead className="w-[110px] text-center">Trạng thái</TableHead>
              <TableHead className="min-w-[140px]">Thời gian tạo</TableHead>
              <TableHead className="w-[100px] text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.isLoading ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                  <div className="flex items-center justify-center gap-2">
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Đang tải danh sách gói VPS...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                  <Server className="h-10 w-10 mx-auto mb-2 opacity-30" />
                  <p>Không tìm thấy gói VPS nào phù hợp.</p>
                </TableCell>
              </TableRow>
            ) : (
              items.map((item: any) => {
                const isActive = item.status === "active"
                const ramDisplay = item.ramMb ? (item.ramMb >= 1024 ? `${Math.round(item.ramMb / 1024)} GB` : `${item.ramMb} MB`) : null
                const isSelected = selectedIds.has(item.id)

                return (
                  <TableRow
                    key={item.id}
                    className={`hover:bg-muted/40 transition-colors ${
                      isSelected ? "bg-muted/30 dark:bg-muted/20" : ""
                    }`}
                  >
                    <TableCell className="text-center">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev)
                            if (next.has(item.id)) next.delete(item.id)
                            else next.add(item.id)
                            return next
                          })
                        }}
                        aria-label={`Chọn ${item.name}`}
                      />
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground font-semibold">
                      #{item.legacyId || item.id?.slice(-4) || "-"}
                    </TableCell>

                    <TableCell>
                      <div className="font-semibold text-foreground">{item.name}</div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                        {item.cpuCores ? <span>{item.cpuCores} Core</span> : null}
                        {item.cpuCores && ramDisplay ? <span>•</span> : null}
                        {ramDisplay ? <span>{ramDisplay} RAM</span> : null}
                        {(item.cpuCores || ramDisplay) && item.storageGb ? <span>•</span> : null}
                        {item.storageGb ? <span>{item.storageGb} GB SSD</span> : null}
                      </div>
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {getProviderBadge(item.providerSite)}
                        {item.providerProductId && (
                          <span className="text-[11px] font-mono text-muted-foreground">#{item.providerProductId}</span>
                        )}
                      </div>
                    </TableCell>

                    <TableCell>
                      {item.sourcePrice ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-rose-500/10 text-rose-700 dark:text-rose-400">
                          {formatMoney(item.sourcePrice)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="font-semibold text-foreground">{formatMoney(item.price)}</div>
                      <div className="text-[11px] text-muted-foreground">{item.billingCycle || "tháng"}</div>
                    </TableCell>

                    <TableCell className="text-center">
                      <div className="flex items-center justify-center">
                        <Switch
                          checked={isActive}
                          disabled={toggleStatus.isPending}
                          onCheckedChange={(checked) => {
                            toggleStatus.mutate({
                              id: item.id,
                              status: checked ? "active" : "suspended",
                            })
                          }}
                        />
                      </div>
                    </TableCell>

                    <TableCell className="text-xs text-muted-foreground">
                      {formatDateTime(item.createdAt)}
                    </TableCell>

                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10"
                          title="Chỉnh sửa gói VPS"
                          asChild
                        >
                          <Link href={`/adminPanel/vps/plan/edit/${item.legacyId || item.id}`}>
                            <Pencil className="h-4 w-4" />
                          </Link>
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive hover:bg-destructive/10"
                          title="Xóa gói"
                          disabled={deletingId === item.id}
                          onClick={() => handleDeletePlan(item)}
                        >
                          {deletingId === item.id ? (
                            <Loader2 className="h-4 w-4 animate-spin text-destructive" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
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

      {/* Pagination Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-muted-foreground">
        <div>
          Hiển thị <span className="font-medium text-foreground">{items.length}</span> /{" "}
          <span className="font-medium text-foreground">{total}</span> kết quả
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Trang trước
          </Button>
          <span className="text-xs px-2">
            Trang {page} / {totalPages || 1}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
          >
            Trang sau
          </Button>
        </div>
      </div>

      {/* Modal Thêm / Chỉnh sửa Gói VPS */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              {editing ? `Chỉnh sửa Gói VPS - #${editing.legacyId || editing.id?.slice(-4)}` : "Thêm Gói Cloud VPS mới"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Section 1: Thông tin cơ bản */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                1. Thông tin cơ bản
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field
                  label="Mã gói (Legacy ID)"
                  value={form.legacyId}
                  placeholder="Ví dụ: 101, vps-basic-1"
                  onChange={(v) => set("legacyId", v)}
                />
                <Field
                  label="Tên gói VPS *"
                  value={form.name}
                  placeholder="Ví dụ: Cloud VPS Starter 1"
                  onChange={(v) => set("name", v)}
                />
                <div>
                  <Label className="text-xs font-medium mb-1 block">Nhà cung cấp (Provider)</Label>
                  <select
                    className="w-full h-9 px-3 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.providerSite}
                    onChange={(e) => set("providerSite", e.target.value)}
                  >
                    <option value="">Thủ công (Không liên kết provider)</option>
                    <option value="VNCLOUD">VNCLOUD</option>
                    <option value="CLOUDNEST">CLOUDNEST</option>
                    <option value="H2CLOUD">H2CLOUD</option>
                    <option value="DICHVUDARK">DICHVUDARK</option>
                    <option value="VPSVN1S">VPSVN1S</option>
                  </select>
                </div>
                <Field
                  label="Mã SP nhà cung cấp (Product ID)"
                  value={form.providerProductId}
                  placeholder="ID trên hệ thống provider"
                  onChange={(v) => set("providerProductId", v)}
                />
              </div>
            </div>

            {/* Section 2: Cấu hình phần cứng */}
            <div className="pt-2 border-t">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                2. Thông số cấu hình
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field
                  label="CPU Cores"
                  type="number"
                  value={form.cpuCores}
                  placeholder="2"
                  onChange={(v) => set("cpuCores", v)}
                />
                <Field
                  label="RAM (MB)"
                  type="number"
                  value={form.ramMb}
                  placeholder="2048"
                  onChange={(v) => set("ramMb", v)}
                />
                <Field
                  label="Ổ cứng (GB)"
                  type="number"
                  value={form.storageGb}
                  placeholder="40"
                  onChange={(v) => set("storageGb", v)}
                />
                <Field
                  label="Băng thông (GB)"
                  type="number"
                  value={form.bandwidthGb}
                  placeholder="1000"
                  onChange={(v) => set("bandwidthGb", v)}
                />
              </div>
            </div>

            {/* Section 3: Bảng giá & Trạng thái */}
            <div className="pt-2 border-t">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                3. Bảng giá & Chu kỳ thanh toán
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field
                  label="Giá gốc (VNĐ)"
                  type="number"
                  value={form.sourcePrice}
                  placeholder="Giá nhập từ nhà cung cấp"
                  onChange={(v) => set("sourcePrice", v)}
                />
                <Field
                  label="Giá bán (VNĐ) *"
                  type="number"
                  value={form.price}
                  placeholder="Giá bán tới khách hàng"
                  onChange={(v) => set("price", v)}
                />
                <div>
                  <Label className="text-xs font-medium mb-1 block">Chu kỳ mặc định</Label>
                  <select
                    className="w-full h-9 px-3 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.billingCycle}
                    onChange={(e) => set("billingCycle", e.target.value)}
                  >
                    <option value="monthly">1 Tháng</option>
                    <option value="quarterly">3 Tháng</option>
                    <option value="semiannually">6 Tháng</option>
                    <option value="annually">12 Tháng</option>
                  </select>
                </div>
                <div>
                  <Label className="text-xs font-medium mb-1 block">Trạng thái kích hoạt</Label>
                  <select
                    className="w-full h-9 px-3 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                    value={form.status}
                    onChange={(e: any) => set("status", e.target.value)}
                  >
                    <option value="active">Hoạt động (Cho phép đặt hàng)</option>
                    <option value="suspended">Tạm dừng (Ẩn khỏi bảng giá)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Hủy
            </Button>
            <Button
              disabled={save.isPending || update.isPending || !form.name.trim()}
              onClick={() => {
                if (!form.name.trim()) {
                  toast.error("Vui lòng nhập tên gói VPS")
                  return
                }
                // Do not mutate React state: compute the legacy ID in the submission payload.
                const data = { ...payload(), legacyId: form.legacyId.trim() || `vps-${Date.now().toString().slice(-6)}` }
                if (editing) {
                  update.mutate({ id: editing.id, data })
                } else {
                  save.mutate(data)
                }
              }}
            >
              {save.isPending || update.isPending ? "Đang lưu..." : editing ? "Cập nhật" : "Lưu gói VPS"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Đồng bộ Catalog Nhà Cung Cấp */}
      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="w-[95vw] sm:max-w-3xl max-h-[85vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-primary" />
              Đồng bộ Danh mục Gói từ Nhà cung cấp
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-medium mb-1 block">Chọn Nhà cung cấp</Label>
                <select
                  className="w-full h-9 px-3 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                  value={selectedSite}
                  onChange={(e: any) => {
                    setSelectedSite(e.target.value)
                    setProviderProducts([])
                  }}
                >
                  <option value="VNCLOUD">VNCLOUD</option>
                  <option value="CLOUDNEST">CLOUDNEST</option>
                  <option value="H2CLOUD">H2CLOUD</option>
                  <option value="DICHVUDARK">DICHVUDARK</option>
                  <option value="VPSVN1S">VPSVN1S</option>
                </select>
              </div>

              <div>
                <Label className="text-xs font-medium mb-1 block">Tăng giá theo % (markup %)</Label>
                <Input
                  type="number"
                  placeholder="Ví dụ: 10 (tăng 10%)"
                  value={markupPercent}
                  onChange={(e) => setMarkupPercent(e.target.value)}
                />
              </div>

              <div>
                <Label className="text-xs font-medium mb-1 block">Tăng tiền cố định (VNĐ)</Label>
                <Input
                  type="number"
                  placeholder="Ví dụ: 20000"
                  value={markupFixed}
                  onChange={(e) => setMarkupFixed(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button
                variant="outline"
                disabled={fetchCatalog.isPending}
                onClick={() => fetchCatalog.mutate({ site: selectedSite })}
                className="gap-2 flex-1 sm:flex-initial"
              >
                <RefreshCw className={`h-4 w-4 ${fetchCatalog.isPending ? "animate-spin" : ""}`} />
                {fetchCatalog.isPending ? "Đang lấy danh sách..." : "1. Tải danh sách gói từ Provider"}
              </Button>

              <Button
                disabled={syncAll.isPending}
                onClick={() =>
                  syncAll.mutate({
                    site: selectedSite,
                    markupPercent: markupPercent ? Number(markupPercent) : 0,
                    markupFixed: markupFixed ? Number(markupFixed) : 0,
                  })
                }
                className="gap-2 flex-1 sm:flex-initial"
              >
                <Download className="h-4 w-4" />
                {syncAll.isPending ? "Đang đồng bộ..." : "2. Đồng bộ toàn bộ vào Gói VPS"}
              </Button>
            </div>

            {/* Provider live products preview */}
            {providerProducts.length > 0 && (
              <div className="rounded-lg border overflow-hidden mt-3 w-full max-w-full min-w-0">
                <div className="bg-muted/50 px-3 py-2 text-xs font-semibold text-muted-foreground flex items-center justify-between">
                  <span>DANH SÁCH GÓI TỪ {selectedSite} ({providerProducts.length} GÓI)</span>
                  <span className="font-normal text-[11px]">Bấm &quot;Thêm gói này&quot; để import lẻ</span>
                </div>
                <div className="max-h-[320px] overflow-y-auto overflow-x-auto w-full max-w-full">
                  <Table>
                    <TableHeader>
                      <TableRow className="text-xs">
                        <TableHead className="w-[80px]">Mã SP</TableHead>
                        <TableHead>Tên gói</TableHead>
                        <TableHead>Cấu hình</TableHead>
                        <TableHead className="w-[120px]">Giá gốc</TableHead>
                        <TableHead className="w-[110px] text-right">Thao tác</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {providerProducts.map((p: any) => {
                        const pid = String(p.product_id ?? p.productId ?? p.id)
                        const rawPrice = Number(p.pricing?.monthly?.amount ?? p.price ?? p.monthly_price ?? 0)
                        const ramLabel = p.ram ? (Number(p.ram) < 64 ? `${p.ram}GB` : `${p.ram}MB`) : ""
                        return (
                          <TableRow key={pid} className="text-xs hover:bg-muted/30">
                            <TableCell className="font-mono text-muted-foreground font-semibold">#{pid}</TableCell>
                            <TableCell className="font-medium text-foreground">{p.name}</TableCell>
                            <TableCell className="text-muted-foreground">
                              {p.cpu ? `${p.cpu} Core` : ""} {ramLabel ? `• ${ramLabel} RAM` : ""} {p.disk ? `• ${p.disk}GB SSD` : ""}
                            </TableCell>
                            <TableCell className="font-semibold text-rose-600 dark:text-rose-400">
                              {formatMoney(rawPrice)}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                disabled={addFromProvider.isPending}
                                onClick={() =>
                                  addFromProvider.mutate({
                                    site: selectedSite,
                                    productId: pid,
                                    markupPercent: markupPercent ? Number(markupPercent) : 0,
                                    markupFixed: markupFixed ? Number(markupFixed) : 0,
                                  })
                                }
                              >
                                + Thêm
                              </Button>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="pt-2 border-t">
            <Button variant="outline" onClick={() => setSyncOpen(false)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog for Delete */}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title="Xác nhận xóa Gói VPS?"
        description={`Bạn có chắc chắn muốn xóa gói VPS "${deleting?.name || ""}" (#${deleting?.legacyId || deleting?.id})? Thao tác này không thể hoàn tác.`}
        confirmText="Xóa gói"
        variant="destructive"
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
      />
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder = "",
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
}) {
  return (
    <div>
      <Label className="text-xs font-medium mb-1 block">{label}</Label>
      <Input
        type={type}
        className="h-9 text-sm"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
