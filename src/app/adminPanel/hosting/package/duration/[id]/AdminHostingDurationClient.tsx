"use client"

import { useState, useMemo, type FormEvent } from "react"
import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { ConfirmDialog } from "@/components/confirm-dialog"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  CalendarDays,
  Plus,
  ArrowLeft,
  Pencil,
  Trash2,
  ChevronUp,
  Loader2,
  Tag,
  Check,
} from "lucide-react"

type DurationItem = {
  id: string
  legacyId?: number
  packageId?: number | string
  package_id?: number | string
  packageRef?: string
  months: number
  price: number
  discountPercent?: number
  discount_percent?: number
  finalPrice?: number
  monthlyPrice?: number
  description?: string | null
  status: number
  createdAt?: string
  updatedAt?: string
  packageName?: string
  packageTitle?: string
}

function parseDiscount(value: unknown): number {
  if (value === undefined || value === null) return 0
  const normalized = String(value).trim().replace("%", "").replace(",", ".")
  const num = Number(normalized)
  return Number.isFinite(num) ? Math.min(100, Math.max(0, num)) : 0
}

function parseMoneyInput(val: unknown): number {
  if (val === null || val === undefined) return 0
  let s = String(val).trim()
  if (!s) return 0
  s = s.replace(/vnđ|vnd|đ/gi, "").trim()
  if (/^\d+(\.\d+)?k$/i.test(s)) {
    return Math.round(parseFloat(s) * 1000)
  }
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) {
    s = s.replace(/[.,]/g, "")
    return Number(s) || 0
  }
  s = s.replace(/,/g, "")
  const n = Number(s)
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

function calcFinalPrice(price: number, discountPercent?: number | null): number {
  const p = Math.max(0, Number(price) || 0)
  const d = Math.min(100, Math.max(0, Number(discountPercent ?? 0)))
  return Math.max(0, Math.round(p * (1 - d / 100)))
}

function formatMoney(amount: number): string {
  const n = Number(amount)
  if (!Number.isFinite(n) || n <= 0) return "0 VNĐ"
  return Math.max(0, Math.round(n)).toLocaleString("vi-VN") + " VNĐ"
}

export function AdminHostingDurationClient({ packageId }: { packageId: string }) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  // Top toggle create form
  const [showCreate, setShowCreate] = useState(false)
  const [createMonths, setCreateMonths] = useState("12")
  const [createPrice, setCreatePrice] = useState("240000")
  const [createDiscount, setCreateDiscount] = useState("0")
  const [createDescription, setCreateDescription] = useState("")
  const [createStatus, setCreateStatus] = useState<number>(1)

  // Edit modal state
  const [editingItem, setEditingItem] = useState<DurationItem | null>(null)
  const [editMonths, setEditMonths] = useState("")
  const [editPrice, setEditPrice] = useState("")
  const [editDiscount, setEditDiscount] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editStatus, setEditStatus] = useState<number>(1)

  // Delete confirm state
  const [deletingItem, setDeletingItem] = useState<DurationItem | null>(null)

  // Fetch package details
  const pkgQuery = useQuery({
    ...trpc.adminServiceCatalog.getHostingPackage.queryOptions({ id: packageId }),
    refetchOnWindowFocus: false,
  })

  // Fetch duration list
  const listQuery = useQuery({
    ...trpc.adminServiceCatalog.listHostingDurations.queryOptions({
      packageId,
    }),
    refetchOnWindowFocus: false,
  })

  const durations = ((listQuery.data as any)?.items as DurationItem[] | undefined) ?? []

  // Create mutation
  const createMutation = useMutation(
    trpc.adminServiceCatalog.createHostingDuration.mutationOptions({
      onSuccess: () => {
        toast.success("Thêm thời hạn thành công!")
        setShowCreate(false)
        setCreateMonths("12")
        setCreatePrice("240000")
        setCreateDiscount("0")
        setCreateDescription("")
        setCreateStatus(1)
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingDurations.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Thêm thời hạn thất bại")
      },
    })
  )

  // Update mutation
  const updateMutation = useMutation(
    trpc.adminServiceCatalog.updateHostingDuration.mutationOptions({
      onSuccess: () => {
        toast.success("Cập nhật thời hạn thành công!")
        setEditingItem(null)
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingDurations.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật thời hạn thất bại")
      },
    })
  )

  // Toggle status mutation
  const toggleMutation = useMutation(
    trpc.adminServiceCatalog.toggleHostingDurationStatus.mutationOptions({
      onSuccess: () => {
        toast.success("Cập nhật trạng thái thành công!")
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingDurations.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật trạng thái thất bại")
      },
    })
  )

  // Delete mutation
  const deleteMutation = useMutation(
    trpc.adminServiceCatalog.deleteHostingDuration.mutationOptions({
      onSuccess: () => {
        toast.success("Đã xóa thời hạn thành công!")
        setDeletingItem(null)
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingDurations.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Xóa thời hạn thất bại")
      },
    })
  )

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault()
    const monthsNum = Number(createMonths)
    const priceNum = parseMoneyInput(createPrice)
    const discountNum = parseDiscount(createDiscount)

    if (!monthsNum || monthsNum <= 0) {
      toast.error("Số tháng phải lớn hơn 0")
      return
    }
    if (priceNum < 0 || isNaN(priceNum)) {
      toast.error("Giá gốc không hợp lệ")
      return
    }

    createMutation.mutate({
      packageId,
      months: monthsNum,
      price: priceNum,
      discountPercent: discountNum,
      description: createDescription.trim() || undefined,
      status: createStatus,
    })
  }

  const openEditModal = (item: DurationItem) => {
    const discountVal = item.discountPercent ?? item.discount_percent ?? 0
    setEditingItem(item)
    setEditMonths(String(item.months))
    setEditPrice(String(item.price))
    setEditDiscount(String(discountVal))
    setEditDescription(item.description || "")
    setEditStatus(item.status ?? 1)
  }

  const handleEditSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!editingItem) return

    const monthsNum = Number(editMonths)
    const priceNum = parseMoneyInput(editPrice)
    const discountNum = parseDiscount(editDiscount)

    if (!monthsNum || monthsNum <= 0) {
      toast.error("Số tháng phải lớn hơn 0")
      return
    }

    updateMutation.mutate({
      id: editingItem.id,
      data: {
        months: monthsNum,
        price: priceNum,
        discountPercent: discountNum,
        description: editDescription.trim() || undefined,
        status: editStatus,
      },
    })
  }

  // Live calculation for create form
  const createPreview = useMemo(() => {
    const p = parseMoneyInput(createPrice)
    const m = Math.max(1, Number(createMonths) || 1)
    const d = parseDiscount(createDiscount)
    const final = calcFinalPrice(p, d)
    const perMonth = Math.round(final / m)
    return { final, perMonth, months: m, rawPrice: p }
  }, [createPrice, createMonths, createDiscount])

  // Live calculation for edit form
  const editPreview = useMemo(() => {
    const p = parseMoneyInput(editPrice)
    const m = Math.max(1, Number(editMonths) || 1)
    const d = parseDiscount(editDiscount)
    const final = calcFinalPrice(p, d)
    const perMonth = Math.round(final / m)
    return { final, perMonth, months: m, rawPrice: p }
  }, [editPrice, editMonths, editDiscount])

  if (pkgQuery.isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Đang tải thông tin gói Hosting...</span>
        </div>
      </div>
    )
  }

  const pkg = pkgQuery.data
  const pkgName = pkg?.name || `Gói #${packageId}`
  const targetId = pkg?.legacyId || pkg?.id || packageId

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/adminPanel" className="hover:text-foreground">
              Admin
            </Link>
            <span>/</span>
            <Link href="/adminPanel/hosting/package" className="hover:text-foreground">
              Hosting
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium">Thời hạn gói</span>
          </div>
          <h1 className="mt-1 flex items-center gap-2 text-xl sm:text-2xl font-bold tracking-tight">
            <CalendarDays className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" />
            <span className="truncate">Thời hạn gói: {pkgName}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            onClick={() => setShowCreate((v) => !v)}
            className="gap-1.5"
          >
            {showCreate ? (
              <>
                <ChevronUp className="h-4 w-4" />
                Đóng form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Thêm thời hạn
              </>
            )}
          </Button>

          <Link href={`/adminPanel/hosting/package/edit/${targetId}`}>
            <Button size="sm" variant="outline" className="gap-1.5 border-amber-500/30 text-amber-600 hover:bg-amber-50 dark:text-amber-400">
              <Pencil className="h-4 w-4" />
              Sửa gói
            </Button>
          </Link>

          <Link href="/adminPanel/hosting/package">
            <Button size="sm" variant="outline" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Quay lại
            </Button>
          </Link>
        </div>
      </div>

      {/* Create Form Card */}
      {showCreate && (
        <div className="rounded-lg border bg-card p-5 text-card-foreground shadow-sm">
          <div className="mb-4 border-b pb-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Plus className="h-5 w-5 text-primary" />
              Thêm thời hạn thanh toán mới cho gói {pkgName}
            </h2>
          </div>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Gói dịch vụ
                </label>
                <Input
                  className="mt-1 bg-muted/50"
                  disabled
                  value={`${pkgName} (#${targetId})`}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Số tháng <span className="text-destructive">*</span>
                </label>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  step={1}
                  required
                  className="mt-1"
                  placeholder="Ví dụ: 1, 3, 6, 12, 24..."
                  value={createMonths}
                  onChange={(e) => setCreateMonths(e.target.value)}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Giá gốc trọn kỳ (VNĐ) <span className="text-destructive">*</span>
                </label>
                <Input
                  type="text"
                  inputMode="numeric"
                  required
                  className="mt-1 font-mono"
                  placeholder="Ví dụ: 240000 hoặc 240.000"
                  value={createPrice}
                  onChange={(e) => setCreatePrice(e.target.value)}
                />
                {createPreview.rawPrice > 0 && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    = {formatMoney(createPreview.rawPrice)}
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Giảm giá (%)
                </label>
                <Input
                  type="text"
                  inputMode="decimal"
                  className="mt-1"
                  placeholder="0 hoặc 10, 20%..."
                  value={createDiscount}
                  onChange={(e) => setCreateDiscount(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Mô tả / Nhãn hiển thị
                </label>
                <Input
                  maxLength={255}
                  className="mt-1"
                  placeholder="Ví dụ: Mua 1 Năm giảm 10%, Mua 2 Năm tặng 1 tháng..."
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Trạng thái
                </label>
                <select
                  className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={createStatus}
                  onChange={(e) => setCreateStatus(Number(e.target.value))}
                >
                  <option value={1}>Hiển thị khi khách đặt Hosting</option>
                  <option value={0}>Tạm ngưng / Ẩn</option>
                </select>
              </div>
            </div>

            {/* Live preview alert */}
            <div className="rounded-md border bg-muted/40 p-3 text-xs">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-primary" />
                <span>
                  Khách thanh toán:{" "}
                  <strong className="text-destructive font-semibold">
                    {formatMoney(createPreview.final)}
                  </strong>{" "}
                  cho {createPreview.months} tháng (tương đương{" "}
                  <strong className="text-foreground">
                    {formatMoney(createPreview.perMonth)}
                  </strong>
                  /tháng).
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreate(false)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Đang thêm..." : "Thêm thời hạn"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Durations Table Card */}
      <div className="rounded-lg border bg-card text-card-foreground shadow-sm overflow-hidden w-full max-w-full min-w-0">
        <div className="p-4 border-b flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-base font-semibold">
            DANH SÁCH THỜI HẠN THANH TOÁN ({durations.length})
          </h2>
        </div>

        <div className="w-full overflow-x-auto">
          <Table className="min-w-[650px]">
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="w-[120px]">Số tháng</TableHead>
                <TableHead>Giá gốc trọn kỳ</TableHead>
                <TableHead>Giảm giá</TableHead>
                <TableHead>Khách thanh toán</TableHead>
                <TableHead>Mô tả</TableHead>
                <TableHead className="text-center">Trạng thái</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listQuery.isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                    Đang tải danh sách thời hạn...
                  </TableCell>
                </TableRow>
              ) : durations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                    Chưa có thời hạn thanh toán nào cho gói này. Bấm &quot;Thêm thời hạn&quot; để thiết lập.
                  </TableCell>
                </TableRow>
              ) : (
                durations.map((d) => {
                  const isActive = d.status === 1
                  const discountVal = d.discountPercent ?? d.discount_percent ?? 0
                  const payable = d.finalPrice ?? calcFinalPrice(d.price, discountVal)
                  const monthlyVal = d.monthlyPrice ?? Math.round(payable / Math.max(1, d.months))

                  return (
                    <TableRow key={d.id}>
                      <TableCell className="font-semibold">
                        <span className="inline-flex items-center rounded-md bg-secondary/80 px-2 py-0.5 text-xs font-mono font-medium text-secondary-foreground">
                          {d.months} tháng
                        </span>
                      </TableCell>

                      <TableCell>
                        <span className="text-sm font-medium">
                          {formatMoney(d.price)}
                        </span>
                      </TableCell>

                      <TableCell>
                        {discountVal > 0 ? (
                          <span className="inline-flex items-center rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            -{discountVal}%
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">0%</span>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-semibold text-destructive text-sm">
                            {formatMoney(payable)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ~{formatMoney(monthlyVal)}/tháng
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                        {d.description || "—"}
                      </TableCell>

                      <TableCell className="text-center">
                        <div className="flex items-center justify-center">
                          <Switch
                            checked={isActive}
                            disabled={toggleMutation.isPending}
                            onCheckedChange={(checked) =>
                              toggleMutation.mutate({
                                id: d.id,
                                status: checked ? 1 : 0,
                              })
                            }
                          />
                        </div>
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-amber-500/30 text-amber-600 hover:bg-amber-50 dark:text-amber-400"
                            onClick={() => openEditModal(d)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Sửa
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-destructive/30 text-destructive hover:bg-destructive/10"
                            onClick={() => setDeletingItem(d)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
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
      </div>

      {/* Edit Duration Modal Dialog */}
      <Dialog open={!!editingItem} onOpenChange={(open) => !open && setEditingItem(null)}>
        <DialogContent className="w-[95vw] max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Chỉnh sửa thời hạn gói Hosting</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Gói dịch vụ
                </label>
                <Input
                  className="mt-1 bg-muted/50"
                  disabled
                  value={`${pkgName} (#${targetId})`}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Số tháng <span className="text-destructive">*</span>
                </label>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  step={1}
                  required
                  className="mt-1"
                  value={editMonths}
                  onChange={(e) => setEditMonths(e.target.value)}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Giá gốc trọn kỳ (VNĐ) <span className="text-destructive">*</span>
                </label>
                <Input
                  type="text"
                  inputMode="numeric"
                  required
                  className="mt-1 font-mono"
                  placeholder="Ví dụ: 240000 hoặc 240.000"
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                />
                {editPreview.rawPrice > 0 && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    = {formatMoney(editPreview.rawPrice)}
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase">
                  Giảm giá (%)
                </label>
                <Input
                  type="text"
                  inputMode="decimal"
                  className="mt-1"
                  value={editDiscount}
                  onChange={(e) => setEditDiscount(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase">
                Mô tả
              </label>
              <Input
                maxLength={255}
                className="mt-1"
                placeholder="Ví dụ: Mua 2 Năm giảm 10%"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>

            {/* Live preview alert */}
            <div className="rounded-md border bg-muted/40 p-3 text-xs">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-primary" />
                <span>
                  Khách thanh toán:{" "}
                  <strong className="text-destructive font-semibold">
                    {formatMoney(editPreview.final)}
                  </strong>{" "}
                  cho {editPreview.months} tháng (~{formatMoney(editPreview.perMonth)}/tháng).
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="edit-status-check"
                type="checkbox"
                className="h-4 w-4 rounded border-gray-300"
                checked={editStatus === 1}
                onChange={(e) => setEditStatus(e.target.checked ? 1 : 0)}
              />
              <label htmlFor="edit-status-check" className="text-sm cursor-pointer select-none">
                Hiển thị thời hạn này khi khách đặt Hosting
              </label>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingItem(null)}
              >
                Đóng
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? "Đang lưu..." : "Lưu thay đổi"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        open={!!deletingItem}
        onOpenChange={(open) => !open && setDeletingItem(null)}
        title="Xác nhận xóa thời hạn"
        description={`Bạn có chắc chắn muốn xóa thời hạn "${deletingItem?.months} tháng" (Giá: ${formatMoney(deletingItem?.price || 0)})?`}
        confirmText="Xác nhận xóa"
        variant="destructive"
        onConfirm={() => {
          if (deletingItem) {
            deleteMutation.mutate({ id: deletingItem.id })
          }
        }}
      />
    </div>
  )
}
