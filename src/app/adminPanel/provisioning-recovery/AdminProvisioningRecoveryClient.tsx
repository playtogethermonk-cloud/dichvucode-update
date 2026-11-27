"use client"

import { useState } from "react"
import { useTRPC } from "@/trpc/client"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileCode,
  RefreshCw,
  Search,
  Server,
  Cloud,
  Layers,
  RotateCcw,
  Check,
} from "lucide-react"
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "react-hot-toast"

const kindLabels: Record<string, { label: string; color: string }> = {
  hosting: { label: "Tạo Hosting", color: "bg-blue-500/10 text-blue-600 border-blue-500/20" },
  vps: { label: "Tạo VPS", color: "bg-purple-500/10 text-purple-600 border-purple-500/20" },
  hosting_action: { label: "Thao tác Hosting", color: "bg-cyan-500/10 text-cyan-600 border-cyan-500/20" },
  vps_action: { label: "Thao tác VPS", color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20" },
}

const statusBadges: Record<string, { label: string; className: string }> = {
  provider_created_db_pending: {
    label: "Chờ đồng bộ DB",
    className: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  },
  provider_applied_db_pending: {
    label: "Chờ đồng bộ thao tác",
    className: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  },
  processing: {
    label: "Đang đồng bộ...",
    className: "bg-sky-500/10 text-sky-600 border-sky-500/20 animate-pulse",
  },
  retry_failed: {
    label: "Đồng bộ thất bại",
    className: "bg-rose-500/10 text-rose-600 border-rose-500/20",
  },
  resolved: {
    label: "Đã đồng bộ tự động",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  },
  manual_resolved: {
    label: "Đã xử lý thủ công",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  },
  completed_verified: {
    label: "Đã hoàn tất",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  },
  failed: {
    label: "Thất bại",
    className: "bg-rose-500/10 text-rose-600 border-rose-500/20",
  },
}

function formatDate(dateString?: string | Date | null) {
  if (!dateString) return "—"
  try {
    const d = new Date(dateString)
    return d.toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
  } catch {
    return String(dateString)
  }
}

export function AdminProvisioningRecoveryClient() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  const [page, setPage] = useState(1)
  const [limit] = useState(20)
  const [status, setStatus] = useState("pending")
  const [kind, setKind] = useState("all")
  const [search, setSearch] = useState("")

  const [detailItem, setDetailItem] = useState<any | null>(null)
  const [resolveItem, setResolveItem] = useState<any | null>(null)
  const [resolveNote, setResolveNote] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)

  // Query recovery list
  const { data, isLoading, refetch, isFetching } = useQuery(
    trpc.adminServiceOrders.listRecovery.queryOptions({
      page,
      limit,
      status: status === "all" ? undefined : status,
      kind: kind === "all" ? undefined : kind,
      search: search.trim() || undefined,
    })
  )

  // Query summary
  const summaryQuery = useQuery(trpc.adminServiceOrders.summary.queryOptions())

  // Retry mutation
  const retryMutation = useMutation(
    trpc.adminServiceOrders.retryRecovery.mutationOptions({
      onSuccess: () => {
        toast.success("Đồng bộ dữ liệu thành công!")
        queryClient.invalidateQueries({ queryKey: [["adminServiceOrders"]] })
        refetch()
        summaryQuery.refetch()
      },
      onError: (err: any) => {
        toast.error(err.message || "Đồng bộ thất bại")
      },
      onSettled: () => {
        setBusyId(null)
      },
    })
  )

  // Resolve mutation
  const resolveMutation = useMutation(
    trpc.adminServiceOrders.resolveRecovery.mutationOptions({
      onSuccess: () => {
        toast.success("Đã đánh dấu xử lý thủ công!")
        setResolveItem(null)
        setResolveNote("")
        queryClient.invalidateQueries({ queryKey: [["adminServiceOrders"]] })
        refetch()
        summaryQuery.refetch()
      },
      onError: (err: any) => {
        toast.error(err.message || "Đánh dấu thất bại")
      },
      onSettled: () => {
        setBusyId(null)
      },
    })
  )

  const handleRetry = async (id: string) => {
    if (busyId) return
    setBusyId(id)
    await retryMutation.mutateAsync({ id })
  }

  const handleResolveConfirm = async () => {
    if (!resolveItem || busyId) return
    setBusyId(resolveItem.id)
    await resolveMutation.mutateAsync({
      id: resolveItem.id,
      note: resolveNote.trim() || undefined,
    })
  }

  const isTerminal = (itemStatus: string) => {
    return ["resolved", "manual_resolved", "completed_verified"].includes(itemStatus)
  }

  const total = data?.total || 0
  const pendingCount = data?.pendingCount ?? summaryQuery.data?.recoveryRequired ?? 0
  const totalPages = data?.pages || 1

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Đồng bộ lỗi dịch vụ (Provisioning Recovery)</h1>
          <p className="text-sm text-muted-foreground">
            Khắc phục các sự cố nhà cung cấp (WHM, VNCLOUD, CLOUDNEST, H2CLOUD) đã tạo thành công nhưng cơ sở dữ liệu nội bộ chưa đồng bộ kịp.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              refetch()
              summaryQuery.refetch()
            }}
            disabled={isFetching}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Làm mới
          </Button>
        </div>
      </div>

      {/* Metrics overview */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Cần xử lý ngay</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-amber-600">
              {pendingCount}
            </span>
            <span className="text-xs text-muted-foreground">yêu cầu chờ xử lý</span>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Đã khôi phục hoàn tất</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-emerald-600">
              {Math.max(0, total - pendingCount)}
            </span>
            <span className="text-xs text-muted-foreground">đã đồng bộ</span>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Tổng số sự cố ghi nhận</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight">{total}</span>
            <span className="text-xs text-muted-foreground">bản ghi toàn hệ thống</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {/* Status filter */}
          <div className="flex items-center gap-1 rounded-lg border bg-background p-1 text-xs">
            <button
              onClick={() => {
                setStatus("pending")
                setPage(1)
              }}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                status === "pending"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Cần xử lý
            </button>
            <button
              onClick={() => {
                setStatus("resolved")
                setPage(1)
              }}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                status === "resolved"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Đã xử lý
            </button>
            <button
              onClick={() => {
                setStatus("all")
                setPage(1)
              }}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                status === "all"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              Tất cả
            </button>
          </div>

          {/* Kind filter */}
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value)
              setPage(1)
            }}
            className="h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="all">Tất cả dịch vụ</option>
            <option value="hosting">Tạo Hosting</option>
            <option value="vps">Tạo VPS</option>
            <option value="hosting_action">Thao tác Hosting</option>
            <option value="vps_action">Thao tác VPS</option>
          </select>
        </div>

        {/* Search input */}
        <div className="relative w-full md:w-80">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Tìm Remote ID, Provider, Lỗi..."
            className="pl-9 h-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
        </div>
      </div>

      {/* Main Table */}
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="w-[120px]">ID / Loại</TableHead>
              <TableHead>Khách hàng</TableHead>
              <TableHead>Nhà cung cấp</TableHead>
              <TableHead>Remote ID</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Thời gian</TableHead>
              <TableHead className="text-center">Chi tiết</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="h-40 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Đang tải dữ liệu...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : data?.items?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-40 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500/80" />
                    <span className="text-base font-medium">Không có sự cố nào cần xử lý</span>
                    <span className="text-xs text-muted-foreground">
                      Tất cả các lệnh khởi tạo hoặc thao tác nhà cung cấp đều đã được đồng bộ với cơ sở dữ liệu.
                    </span>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              data?.items?.map((item: any) => {
                const terminal = isTerminal(item.status)
                const kindMeta = kindLabels[item.kind] || { label: item.kind, color: "bg-muted" }
                const statusMeta = statusBadges[item.status] || {
                  label: item.status,
                  className: "bg-muted",
                }

                return (
                  <TableRow key={item.id} className="hover:bg-muted/40 transition-colors">
                    {/* ID & Kind */}
                    <TableCell>
                      <div className="font-mono text-xs font-semibold text-muted-foreground">
                        #{item.id.slice(-6)}
                      </div>
                      <Badge variant="outline" className={`mt-1 text-[11px] font-normal ${kindMeta.color}`}>
                        {kindMeta.label}
                      </Badge>
                    </TableCell>

                    {/* Customer */}
                    <TableCell>
                      <div className="font-medium text-sm">
                        {item.customerUsername || "Khách vãng lai"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.customerEmail || item.userId || "—"}
                      </div>
                    </TableCell>

                    {/* Provider */}
                    <TableCell>
                      <div className="flex items-center gap-1.5 font-medium text-sm">
                        {item.provider === "WHM" ? (
                          <Server className="h-4 w-4 text-orange-500" />
                        ) : (
                          <Cloud className="h-4 w-4 text-blue-500" />
                        )}
                        <span>{item.provider}</span>
                      </div>
                    </TableCell>

                    {/* Remote ID */}
                    <TableCell>
                      <span className="font-mono text-xs font-medium bg-muted px-2 py-1 rounded">
                        {item.remoteId || "—"}
                      </span>
                    </TableCell>

                    {/* Status */}
                    <TableCell>
                      <Badge variant="outline" className={`text-xs ${statusMeta.className}`}>
                        {statusMeta.label}
                      </Badge>
                      {item.attempts > 1 && (
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          Đã thử: {item.attempts} lần
                        </div>
                      )}
                    </TableCell>

                    {/* Time */}
                    <TableCell className="text-xs text-muted-foreground">
                      <div>{formatDate(item.updatedAt)}</div>
                      <div className="text-[10px] text-muted-foreground/70">
                        Tạo: {formatDate(item.createdAt)}
                      </div>
                    </TableCell>

                    {/* Detail button */}
                    <TableCell className="text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                        onClick={() => setDetailItem(item)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Xem lỗi/Payload
                      </Button>
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="text-right">
                      {!terminal ? (
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            className="h-8 gap-1.5 text-xs bg-primary hover:bg-primary/90"
                            disabled={busyId === item.id}
                            onClick={() => handleRetry(item.id)}
                          >
                            <RotateCcw
                              className={`h-3.5 w-3.5 ${busyId === item.id ? "animate-spin" : ""}`}
                            />
                            {busyId === item.id ? "Đang đồng bộ..." : "Đồng bộ lại"}
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5 text-xs"
                            disabled={busyId === item.id}
                            onClick={() => {
                              setResolveItem(item)
                              setResolveNote("")
                            }}
                          >
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                            Đã xử lý
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Hoàn tất</span>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t p-4">
            <span className="text-xs text-muted-foreground">
              Hiển thị trang {page} / {totalPages} (Tổng {total} bản ghi)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Trước
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Sau
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Dialog View Details & Payload */}
      <Dialog open={Boolean(detailItem)} onOpenChange={(open) => !open && setDetailItem(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCode className="h-5 w-5 text-primary" />
              Chi tiết lỗi đồng bộ #{detailItem?.id?.slice(-6)}
            </DialogTitle>
            <DialogDescription>
              Thông tin phản hồi từ nhà cung cấp {detailItem?.provider} và lỗi đồng bộ nội bộ.
            </DialogDescription>
          </DialogHeader>

          {detailItem && (
            <div className="space-y-4 py-2">
              {/* Basic metadata grid */}
              <div className="grid grid-cols-2 gap-3 text-sm rounded-lg border bg-muted/40 p-3">
                <div>
                  <span className="text-muted-foreground text-xs">Dịch vụ:</span>
                  <p className="font-semibold">{kindLabels[detailItem.kind]?.label || detailItem.kind}</p>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs">Nhà cung cấp:</span>
                  <p className="font-semibold">{detailItem.provider}</p>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs">Mã Remote ID:</span>
                  <p className="font-mono text-xs font-semibold">{detailItem.remoteId}</p>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs">Khách hàng:</span>
                  <p className="font-semibold">{detailItem.customerUsername || "—"}</p>
                </div>
              </div>

              {/* Last error notice */}
              {detailItem.lastError ? (
                <div>
                  <span className="text-xs font-semibold text-rose-500 uppercase tracking-wider">
                    Lỗi gần nhất ghi nhận
                  </span>
                  <div className="mt-1 rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 font-mono text-xs text-rose-600 dark:text-rose-400 break-words whitespace-pre-wrap">
                    {detailItem.lastError}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-emerald-600 bg-emerald-500/10 p-2.5 rounded border border-emerald-500/20">
                  Không ghi nhận lỗi ngoại lệ (chờ đồng bộ bản ghi vào DB).
                </div>
              )}

              {/* JSON Payload preview */}
              <div>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Dữ liệu khôi phục (Payload JSON)
                </span>
                <pre className="mt-1 max-h-60 overflow-y-auto rounded-lg border bg-background p-3 font-mono text-xs break-all whitespace-pre-wrap">
                  {JSON.stringify(detailItem.payload, null, 2) || "Không có dữ liệu payload kèm theo"}
                </pre>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            {detailItem && !isTerminal(detailItem.status) && (
              <Button
                className="gap-1.5"
                disabled={busyId === detailItem.id}
                onClick={async () => {
                  await handleRetry(detailItem.id)
                  setDetailItem(null)
                }}
              >
                <RotateCcw className="h-4 w-4" />
                Đồng bộ lại ngay
              </Button>
            )}
            <Button variant="outline" onClick={() => setDetailItem(null)}>
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Resolve Confirmation */}
      <Dialog open={Boolean(resolveItem)} onOpenChange={(open) => !open && setResolveItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Check className="h-5 w-5 text-emerald-500" />
              Đánh dấu đã xử lý thủ công
            </DialogTitle>
            <DialogDescription>
              Thao tác này xác nhận bạn đã cập nhật bản ghi hosting/vps vào cơ sở dữ liệu hoặc xử lý trực tiếp trên nhà cung cấp thành công.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="text-sm">
              Mã yêu cầu: <span className="font-mono font-semibold">#{resolveItem?.id?.slice(-6)}</span>
              <br />
              Remote ID: <span className="font-mono font-semibold">{resolveItem?.remoteId}</span>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Ghi chú xử lý (tùy chọn)
              </label>
              <Input
                placeholder="VD: Đã add tay vào cPanel / Đã update IP thủ công..."
                className="mt-1"
                value={resolveNote}
                onChange={(e) => setResolveNote(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setResolveItem(null)}>
              Hủy
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              disabled={busyId === resolveItem?.id}
              onClick={handleResolveConfirm}
            >
              {busyId === resolveItem?.id ? "Đang lưu..." : "Xác nhận đã xử lý"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
