"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { useTRPC } from "@/trpc/client"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import {
  Search,
  Filter,
  RefreshCw,
  Key,
  Server,
  Layers,
  Trash2,
  Edit,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
  Check,
  Eye,
  EyeOff,
  MoreHorizontal,
  Plus,
  Play,
  Pause,
  RotateCcw,
  Send,
  DownloadCloud,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  CreditCard,
  DollarSign,
  ShieldAlert,
  User,
  UserCheck,
  X,
  Loader2,
} from "lucide-react"

interface AdminVpsHistoryClientProps {
  initialSite?: "VNCLOUD" | "CLOUDNEST" | "H2CLOUD" | "all"
  title?: string
  description?: string
  lockSite?: boolean
}

export default function AdminVpsHistoryClient({
  initialSite = "all",
  title = "Quản lý Đơn hàng Cloud VPS",
  description = "Theo dõi doanh thu, chi phí, đồng bộ máy chủ và điều khiển VPS trực tiếp từ nhà cung cấp",
  lockSite = false,
}: AdminVpsHistoryClientProps) {
  const api = useTRPC()
  const queryClient = useQueryClient()

  // State bộ lọc
  const [siteFilter, setSiteFilter] = useState<string>(initialSite)
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [shortByDate, setShortByDate] = useState<string>("all")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)

  // Copy & Password UI
  const [showPassword, setShowPassword] = useState<Record<string, boolean>>({})
  const [copiedField, setCopiedField] = useState<string | null>(null)

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 400)
    return () => clearTimeout(timer)
  }, [search])

  // Dialog states
  const [dialogSyncAllOpen, setDialogSyncAllOpen] = useState(false)
  const [syncTargetSite, setSyncTargetSite] = useState<string>(initialSite !== "all" ? initialSite : "VNCLOUD")
  const [syncSummary, setSyncSummary] = useState<any | null>(null)

  const [dialogCreateOpen, setDialogCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    userId: "",
    email: "",
    remoteId: "",
    site: (initialSite !== "all" ? initialSite : "CLOUDNEST") as "VNCLOUD" | "CLOUDNEST" | "H2CLOUD",
    billingCycle: "monthly",
    price: "",
    cost: "",
  })
  const [userSearchText, setUserSearchText] = useState("")
  const [debouncedUserSearch, setDebouncedUserSearch] = useState("")
  const [selectedUser, setSelectedUser] = useState<any | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedUserSearch(userSearchText)
    }, 300)
    return () => clearTimeout(timer)
  }, [userSearchText])

  const userSearchQuery = useQuery({
    ...api.adminUser.searchLite.queryOptions(
      { keyword: debouncedUserSearch.trim(), limit: 10 },
      { enabled: dialogCreateOpen && debouncedUserSearch.trim().length >= 1 && !selectedUser }
    ),
  })

  const resetCreateForm = () => {
    setCreateForm({
      userId: "",
      email: "",
      remoteId: "",
      site: (initialSite !== "all" ? initialSite : "CLOUDNEST") as "VNCLOUD" | "CLOUDNEST" | "H2CLOUD",
      billingCycle: "monthly",
      price: "",
      cost: "",
    })
    setSelectedUser(null)
    setUserSearchText("")
    setDebouncedUserSearch("")
  }

  const handleSelectUser = (u: any) => {
    setSelectedUser(u)
    setCreateForm((prev) => ({
      ...prev,
      userId: String(u._id),
      email: u.email || "",
    }))
    setUserSearchText("")
  }

  const handleClearSelectedUser = () => {
    setSelectedUser(null)
    setCreateForm((prev) => ({
      ...prev,
      userId: "",
      email: "",
    }))
    setUserSearchText("")
  }

  const [actionVpsItem, setActionVpsItem] = useState<any | null>(null)
  const [rebuildOsModalOpen, setRebuildOsModalOpen] = useState(false)
  const [selectedOsId, setSelectedOsId] = useState("")
  const [transferModalOpen, setTransferModalOpen] = useState(false)
  const [targetTransferEmail, setTargetTransferEmail] = useState("")
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  // Query danh sách VPS
  const { data, isLoading, isFetching, refetch } = useQuery(
    api.adminVps.list.queryOptions(
      {
        page,
        limit,
        site: siteFilter !== "all" ? siteFilter : undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
        shortByDate: shortByDate !== "all" ? shortByDate : undefined,
        search: debouncedSearch.trim() || undefined,
      },
      {
        placeholderData: (prev) => prev,
      }
    )
  )

  // Các power action bị đánh dấu unknown không được tự gửi lại.
  // Admin cần kiểm tra trực tiếp trên portal provider và xác nhận kết quả.
  const { data: unresolvedPowerActions = [], refetch: refetchUnresolvedPowerActions } = useQuery({
    ...api.adminVps.unresolvedPowerActions.queryOptions({ limit: 30 }),
    refetchInterval: 10_000,
  })

  const resolvePowerActionMutation = useMutation(
    api.adminVps.resolvePowerAction.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Đã đối soát thao tác VPS")
        refetchUnresolvedPowerActions()
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
      },
      onError: (err: any) => toast.error(err.message || "Không thể đối soát thao tác VPS"),
    })
  )

  const resolveUnknownPowerAction = (job: any, outcome: "applied" | "not_applied") => {
    const actionLabel = job.action === "on" ? "Start" : job.action === "off" ? "Stop" : "Restart"
    const outcomeLabel = outcome === "applied" ? "đã được nhà cung cấp thực hiện" : "chưa được nhà cung cấp thực hiện"
    const promptText = window.prompt(
      `Trước khi xác nhận, hãy kiểm tra VPS ${job.remoteId} trực tiếp trên portal ${job.provider}. Nhập bằng chứng xác minh cụ thể (${outcomeLabel}):`,
      ""
    )
    if (!promptText?.trim()) return
    if (!window.confirm(`Xác nhận lệnh ${actionLabel} ${outcomeLabel}? Hệ thống sẽ mở khóa thao tác tiếp theo và KHÔNG gửi lại lệnh.`)) return
    resolvePowerActionMutation.mutate({ jobId: job.id, outcome, note: promptText.trim() })
  }

  // Query OS list khi mở Rebuild modal
  const { data: vpsDetailData, isLoading: isLoadingVpsDetail } = useQuery({
    ...api.adminVps.getDetail.queryOptions({ id: actionVpsItem?.id || "" }),
    enabled: Boolean(actionVpsItem?.id && rebuildOsModalOpen),
  })

  // Mutations
  const actionMutation = useMutation(
    api.adminVps.action.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Thực hiện thao tác thành công!")
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
        setRebuildOsModalOpen(false)
        setTransferModalOpen(false)
        setActionVpsItem(null)
      },
      onError: (err: any) => {
        toast.error(err.message || "Thao tác thất bại!")
      },
    })
  )

  const syncAllMutation = useMutation(
    api.adminVps.syncAll.mutationOptions({
      onSuccess: (res) => {
        toast.success(`Đã đồng bộ ${res.succeeded}/${res.total} máy chủ!`)
        setSyncSummary(res)
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
      },
      onError: (err: any) => {
        toast.error(err.message || "Đồng bộ thất bại!")
      },
    })
  )

  const createMutation = useMutation(
    api.adminVps.create.mutationOptions({
      onSuccess: () => {
        toast.success("Thêm và đồng bộ VPS thành công!")
        setDialogCreateOpen(false)
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
        resetCreateForm()
      },
      onError: (err: any) => {
        toast.error(err.message || "Thêm VPS thất bại!")
      },
    })
  )

  const deleteMutation = useMutation(
    api.adminVps.delete.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Đã xóa đơn hàng VPS!")
        setDeleteConfirmOpen(false)
        setActionVpsItem(null)
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
      },
      onError: (err: any) => {
        toast.error(err.message || "Xóa đơn hàng thất bại!")
      },
    })
  )

  // Copy helper
  const handleCopy = (text: string, fieldId: string) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedField(fieldId)
    toast.success("Đã sao chép vào bộ nhớ tạm")
    setTimeout(() => setCopiedField(null), 2000)
  }

  // Format currency
  const formatVnd = (num: number) => {
    return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(num || 0)
  }

  // Badge màu site
  const renderSiteBadge = (site: string) => {
    const s = String(site || "VNCLOUD").toUpperCase()
    if (s === "CLOUDNEST") {
      return <Badge className="bg-purple-500/15 text-purple-600 border-purple-500/30">CLOUDNEST</Badge>
    }
    if (s === "H2CLOUD") {
      return <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">H2CLOUD</Badge>
    }
    return <Badge className="bg-blue-500/15 text-blue-600 border-blue-500/30">VNCLOUD</Badge>
  }

  // Badge trạng thái
  const renderStatusBadge = (item: any) => {
    const st = String(item.rawStatus || item.status || "").toLowerCase()
    if (st === "on" || st === "active") {
      return <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">Đang bật</Badge>
    }
    if (st === "off") {
      return <Badge variant="secondary" className="bg-slate-500/15 text-slate-600 border-slate-500/30">Đã tắt</Badge>
    }
    if (st === "progressing" || st === "waiting") {
      return <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">Đang tạo</Badge>
    }
    if (st === "rebuild") {
      return <Badge className="bg-sky-500/15 text-sky-600 border-sky-500/30">Đang cài lại OS</Badge>
    }
    if (st === "expire" || st === "expired") {
      return <Badge className="bg-rose-500/15 text-rose-600 border-rose-500/30">Hết hạn</Badge>
    }
    if (st === "suspend" || st === "suspended") {
      return <Badge className="bg-rose-500/15 text-rose-600 border-rose-500/30">Đã khóa</Badge>
    }
    if (st === "delete_vps" || st === "cancelled" || st === "deleted" || st === "cancel") {
      return <Badge variant="destructive" className="bg-rose-500/15 text-rose-600 border-rose-500/30">Đã xóa</Badge>
    }
    return <Badge variant="outline">{item.statusLabel || "Đang xử lý"}</Badge>
  }

  const stats = data?.stats || {
    orders: 0,
    active: 0,
    expire: 0,
    price: 0,
    cost: 0,
    profit: 0,
    margin: 0,
  }

  return (
    <div className="space-y-6">
      {/* Tiêu đề & Nút thao tác nhanh */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Server className="w-6 h-6 text-primary" />
            {title}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSyncSummary(null)
              setDialogSyncAllOpen(true)
            }}
            className="flex items-center gap-1.5"
          >
            <DownloadCloud className="w-4 h-4 text-primary" />
            <span>Đồng bộ từ Provider</span>
          </Button>

          <Button
            size="sm"
            onClick={() => setDialogCreateOpen(true)}
            className="flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm VPS mới</span>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => refetch()}
            disabled={isFetching}
            title="Làm mới"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin text-primary" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Thẻ thống kê tài chính và máy chủ */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-xl border bg-card/60 backdrop-blur-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-blue-500" /> Tổng đơn
          </span>
          <div className="text-xl font-bold text-foreground">{stats.orders.toLocaleString()}</div>
        </div>

        <div className="p-3.5 rounded-xl border bg-card/60 backdrop-blur-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Hoạt động
          </span>
          <div className="text-xl font-bold text-emerald-600">{stats.active.toLocaleString()}</div>
        </div>

        <div className="p-3.5 rounded-xl border bg-card/60 backdrop-blur-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-rose-500" /> Hết hạn
          </span>
          <div className="text-xl font-bold text-rose-600">{stats.expire.toLocaleString()}</div>
        </div>

        <div className="p-3.5 rounded-xl border bg-card/60 backdrop-blur-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-primary" /> Doanh thu
          </span>
          <div className="text-lg font-bold text-primary truncate" title={formatVnd(stats.price)}>
            {formatVnd(stats.price)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border bg-card/60 backdrop-blur-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
            <CreditCard className="w-3.5 h-3.5 text-amber-500" /> Chi phí vốn
          </span>
          <div className="text-lg font-bold text-amber-600 truncate" title={formatVnd(stats.cost)}>
            {formatVnd(stats.cost)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border bg-card/60 backdrop-blur-sm space-y-1">
          <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> Lợi nhuận
          </span>
          <div className="text-lg font-bold text-emerald-600 truncate" title={`${formatVnd(stats.profit)} (${stats.margin}%)`}>
            {formatVnd(stats.profit)}
            <span className="text-xs font-normal text-muted-foreground ml-1">({stats.margin}%)</span>
          </div>
        </div>
      </div>

      {unresolvedPowerActions.length > 0 && (
        <section className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-600" />
              <h2 className="font-semibold">Thao tác VPS chưa xác định kết quả ({unresolvedPowerActions.length})</h2>
            </div>
            <Button variant="outline" size="sm" onClick={() => refetchUnresolvedPowerActions()}>
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Làm mới
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Hệ thống không tự gửi lại lệnh khi provider timeout/mất kết nối để tránh thao tác hai lần. Chỉ xác nhận sau khi kiểm tra trạng thái thực tế trên portal nhà cung cấp.
          </p>
          <div className="space-y-2">
            {unresolvedPowerActions.map((job: any) => (
              <div key={job.id} className="rounded-lg border bg-card p-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span>Đơn #{job.displayOrderId}</span>
                    <Badge variant="outline">{job.provider}</Badge>
                    <Badge variant="destructive">Chưa xác định</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {job.action === "on" ? "Start" : job.action === "off" ? "Stop" : "Restart"} · Remote ID: {job.remoteId}
                    {job.ip ? ` · IP: ${job.ip}` : ""}
                    {job.packageName ? ` · ${job.packageName}` : ""}
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-400 break-words">{job.error || job.message || "Không có phản hồi xác nhận từ provider"}</p>
                  <p className="text-[11px] text-muted-foreground">Job: {job.id} · {job.createdAt ? new Date(job.createdAt).toLocaleString("vi-VN") : ""}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={resolvePowerActionMutation.isPending}
                    onClick={() => resolveUnknownPowerAction(job, "applied")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Đã thực hiện
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={resolvePowerActionMutation.isPending}
                    onClick={() => resolveUnknownPowerAction(job, "not_applied")}
                  >
                    <X className="h-3.5 w-3.5 mr-1" /> Chưa thực hiện
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bộ chọn Site / Tabs nếu không bị khóa */}
      {!lockSite && (
        <div className="flex flex-wrap gap-2 border-b pb-3">
          {[
            { id: "all", label: "Tất cả nhà cung cấp" },
            { id: "VNCLOUD", label: "VNCLOUD (Chuẩn)" },
            { id: "CLOUDNEST", label: "CLOUDNEST (Platinum)" },
            { id: "H2CLOUD", label: "H2CLOUD (VIP)" },
          ].map((tab) => (
            <Button
              key={tab.id}
              variant={siteFilter === tab.id ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setSiteFilter(tab.id)
                setPage(1)
              }}
            >
              {tab.label}
            </Button>
          ))}
        </div>
      )}

      {/* Thanh tìm kiếm và bộ lọc */}
      <div className="flex flex-col md:flex-row gap-3 items-center justify-between bg-card p-4 rounded-xl border">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo IP, tên đăng nhập, email, ID..."
            className="pl-9 h-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Lọc trạng thái */}
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            aria-label="Lọc theo trạng thái"
            className="h-9 px-3 rounded-md border text-sm bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="on">Đang bật (Active)</option>
            <option value="off">Đã tắt (Off)</option>
            <option value="progressing">Đang tạo (Progressing)</option>
            <option value="rebuild">Cài lại OS (Rebuild)</option>
            <option value="expire">Hết hạn (Expired)</option>
            <option value="suspend">Đã khóa (Suspended)</option>
            <option value="delete_vps">Đã xóa / Hủy (Deleted)</option>
          </select>

          {/* Lọc theo ngày */}
          <select
            value={shortByDate}
            onChange={(e) => {
              setShortByDate(e.target.value)
              setPage(1)
            }}
            aria-label="Lọc theo thời gian"
            className="h-9 px-3 rounded-md border text-sm bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">Mọi thời gian</option>
            <option value="1">Hôm nay</option>
            <option value="2">Tuần này</option>
            <option value="3">Tháng này</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch("")
              setDebouncedSearch("")
              setStatusFilter("all")
              setShortByDate("all")
              setPage(1)
            }}
          >
            Đặt lại
          </Button>
        </div>
      </div>

      {/* Bảng danh sách đơn hàng VPS */}
      <div className="rounded-xl border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-16">ID</TableHead>
              <TableHead>Khách hàng</TableHead>
              <TableHead>Gói / Cấu hình</TableHead>
              <TableHead>Nhà cung cấp</TableHead>
              <TableHead>Địa chỉ IP</TableHead>
              <TableHead>Mật khẩu VPS</TableHead>
              <TableHead>Ngày hết hạn</TableHead>
              <TableHead>Giá bán / Giá vốn / Đã thanh toán</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead className="text-right">Hành động</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={10} className="text-center py-12 text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                    <span>Đang tải danh sách đơn hàng VPS...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : data?.items?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="text-center py-12 text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <AlertCircle className="w-8 h-8 text-muted-foreground" />
                    <p className="font-medium text-foreground">Không tìm thấy đơn hàng VPS nào</p>
                    <p className="text-xs">Vui lòng điều chỉnh bộ lọc hoặc tạo đơn hàng VPS mới</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              data?.items?.map((item: any) => {
                const passwordVisible = Boolean(showPassword[item.id])
                return (
                  <TableRow key={item.id} className="hover:bg-muted/30">
                    {/* ID */}
                    <TableCell className="font-medium">
                      <div className="flex flex-col">
                        <span className="text-xs font-mono text-primary font-bold">
                          #{item.legacyId || item.id.slice(-6)}
                        </span>
                        {item.remoteId && (
                          <span className="text-[10px] text-muted-foreground font-mono" title={`Remote ID: ${item.remoteId}`}>
                            R:{item.remoteId}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    {/* Khách hàng */}
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-foreground">
                          {item.customerUsername || "N/A"}
                        </span>
                        <span className="text-xs text-muted-foreground truncate max-w-[150px]" title={item.customerEmail}>
                          {item.customerEmail}
                        </span>
                      </div>
                    </TableCell>

                    {/* Cấu hình / Gói */}
                    <TableCell>
                      <div className="flex flex-col max-w-[180px]">
                        <span className="text-xs font-medium text-foreground truncate" title={item.planName}>
                          {item.planName || "Cấu hình chuẩn"}
                        </span>
                        {item.os && (
                          <span className="text-[11px] text-muted-foreground truncate" title={item.os}>
                            OS: {item.os}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    {/* Nhà cung cấp */}
                    <TableCell>{renderSiteBadge(item.site)}</TableCell>

                    {/* Địa chỉ IP */}
                    <TableCell>
                      {item.ip ? (
                        <div className="flex items-center gap-1.5 font-mono text-xs">
                          <span className="text-foreground font-medium">{item.ip}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(item.ip, `ip-${item.id}`)}
                            className="text-muted-foreground hover:text-foreground transition-colors"
                            title="Sao chép IP"
                          >
                            {copiedField === `ip-${item.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Chưa có IP</span>
                      )}
                    </TableCell>

                    {/* Mật khẩu VPS */}
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs">
                          {item.vpsPassword
                            ? passwordVisible
                              ? item.vpsPassword
                              : "••••••••"
                            : "••••••"}
                        </span>
                        {item.vpsPassword && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setShowPassword((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                              }
                              className="text-muted-foreground hover:text-foreground transition-colors"
                              title={passwordVisible ? "Ẩn" : "Hiện"}
                            >
                              {passwordVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(item.vpsPassword, `pwd-${item.id}`)}
                              className="text-muted-foreground hover:text-foreground transition-colors"
                              title="Sao chép"
                            >
                              {copiedField === `pwd-${item.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </TableCell>

                    {/* Ngày hết hạn */}
                    <TableCell>
                      <div className="flex flex-col text-xs">
                        <span className="text-foreground">
                          {item.nextDueDate && item.nextDueDate !== "Invalid Date"
                            ? item.nextDueDate
                            : "Chưa cập nhật"}
                        </span>
                        {item.daysLeft !== undefined && item.daysLeft !== "" && (
                          typeof item.daysLeft === "number" ? (
                            item.daysLeft > 0 ? (
                              <span className="text-[11px] text-muted-foreground">Còn {item.daysLeft} ngày</span>
                            ) : item.daysLeft === 0 ? (
                              <span className="text-[11px] text-amber-600 font-medium">Hết hạn hôm nay</span>
                            ) : (
                              <span className="text-[11px] text-rose-500 font-medium">
                                Đã hết hạn ({Math.abs(item.daysLeft)} ngày trước)
                              </span>
                            )
                          ) : (
                            <span className="text-[11px] text-muted-foreground">Còn {item.daysLeft} ngày</span>
                          )
                        )}
                      </div>
                    </TableCell>

                    {/* Giá bán / Giá vốn / Đã thanh toán */}
                    <TableCell>
                      <div className="flex flex-col gap-0.5 text-xs">
                        <span className="font-semibold text-primary">Giá bán: {formatVnd(item.price)}</span>
                        <span className="text-[11px] text-muted-foreground">Giá vốn: {formatVnd(item.cost)}</span>
                        <span className="text-[11px] font-medium text-foreground">Đã thanh toán: {formatVnd(item.totalPrice)}</span>
                      </div>
                    </TableCell>

                    {/* Trạng thái */}
                    <TableCell>{renderStatusBadge(item)}</TableCell>

                    {/* Hành động */}
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuLabel>Thao tác máy chủ</DropdownMenuLabel>

                          <DropdownMenuItem asChild>
                            <Link href={`/adminPanel/vps/history/edit/${item.id}`} className="flex items-center gap-2 cursor-pointer">
                              <Edit className="w-4 h-4 text-blue-500" />
                              <span>Xem & Chỉnh sửa</span>
                            </Link>
                          </DropdownMenuItem>

                          <DropdownMenuSeparator />

                          <DropdownMenuItem
                            onClick={() => actionMutation.mutate({ id: item.id, action: "1" })}
                            disabled={actionMutation.isPending}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <Play className="w-4 h-4 text-emerald-500" />
                            <span>Bật VPS (Start)</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => actionMutation.mutate({ id: item.id, action: "3" })}
                            disabled={actionMutation.isPending}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4 text-amber-500" />
                            <span>Khởi động lại (Reboot)</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => actionMutation.mutate({ id: item.id, action: "2" })}
                            disabled={actionMutation.isPending}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <Pause className="w-4 h-4 text-slate-500" />
                            <span>Tắt VPS (Stop)</span>
                          </DropdownMenuItem>

                          <DropdownMenuSeparator />

                          <DropdownMenuItem
                            onClick={() => {
                              setActionVpsItem(item)
                              setSelectedOsId("")
                              setRebuildOsModalOpen(true)
                            }}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <Key className="w-4 h-4 text-sky-500" />
                            <span>Cài lại OS (Rebuild)</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => actionMutation.mutate({ id: item.id, action: "sync" })}
                            disabled={actionMutation.isPending}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <RefreshCw className="w-4 h-4 text-primary" />
                            <span>Đồng bộ từ Provider</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => {
                              setActionVpsItem(item)
                              setTargetTransferEmail("")
                              setTransferModalOpen(true)
                            }}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <Send className="w-4 h-4 text-purple-500" />
                            <span>Chuyển quyền sở hữu</span>
                          </DropdownMenuItem>

                          <DropdownMenuSeparator />

                          <DropdownMenuItem
                            onClick={() => {
                              setActionVpsItem(item)
                              setDeleteConfirmOpen(true)
                            }}
                            className="flex items-center gap-2 cursor-pointer text-destructive focus:text-destructive"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Xóa đơn hàng</span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>

        {/* Phân trang */}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t text-sm text-muted-foreground">
            <div>
              Hiển thị {(page - 1) * limit + 1} - {Math.min(page * limit, data.total)} trong tổng số {data.total} đơn hàng
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Trước</span>
              </Button>
              <div className="px-3 py-1 font-medium text-foreground">
                Trang {page} / {data.totalPages}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                disabled={page >= data.totalPages}
              >
                <span>Sau</span>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL: ĐỒNG BỘ TOÀN BỘ VPS TỪ PROVIDER */}
      <Dialog open={dialogSyncAllOpen} onOpenChange={setDialogSyncAllOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DownloadCloud className="w-5 h-5 text-primary" />
              Đồng bộ dữ liệu VPS từ Provider API
            </DialogTitle>
            <DialogDescription>
              Hệ thống sẽ kết nối trực tiếp đến API nhà cung cấp để cập nhật trạng thái (on/off), địa chỉ IP, ngày hết hạn và thông tin máy chủ.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Chọn nhà cung cấp cần đồng bộ:</label>
              <select
                value={syncTargetSite}
                onChange={(e) => setSyncTargetSite(e.target.value)}
                className="w-full h-9 px-3 rounded-md border text-sm bg-background text-foreground"
              >
                <option value="all">Tất cả nhà cung cấp</option>
                <option value="VNCLOUD">VNCLOUD</option>
                <option value="CLOUDNEST">CLOUDNEST</option>
                <option value="H2CLOUD">H2CLOUD</option>
              </select>
            </div>

            {syncSummary && (
              <div className="p-3 bg-muted rounded-lg text-xs space-y-1">
                <div className="font-semibold text-foreground">Kết quả đồng bộ:</div>
                <div className="text-emerald-600">Thành công: {syncSummary.succeeded} / {syncSummary.total}</div>
                {syncSummary.failed > 0 && (
                  <div className="text-rose-600">Thất bại / Bỏ qua: {syncSummary.failed}</div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogSyncAllOpen(false)}>
              Đóng
            </Button>
            <Button
              onClick={() => syncAllMutation.mutate({ site: syncTargetSite !== "all" ? syncTargetSite : undefined })}
              disabled={syncAllMutation.isPending}
            >
              {syncAllMutation.isPending ? "Đang đồng bộ..." : "Bắt đầu đồng bộ"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: THÊM VPS THỦ CÔNG */}
      <Dialog open={dialogCreateOpen} onOpenChange={setDialogCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="w-5 h-5 text-primary" />
              Thêm / Gắn VPS thủ công cho khách hàng
            </DialogTitle>
            <DialogDescription>
              Tạo bản ghi đơn hàng VPS trong hệ thống và tự động đồng bộ IP, Hệ điều hành, Cấu hình từ API nhà cung cấp.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            {/* TÌM KIẾM NGƯỜI DÙNG */}
            <div>
              <label className="font-medium text-xs text-foreground flex items-center justify-between mb-1.5">
                <span>Khách hàng nhận VPS (*)</span>
                {selectedUser && (
                  <span className="text-emerald-600 font-normal flex items-center gap-1 text-[11px]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Đã chọn người dùng
                  </span>
                )}
              </label>

              {selectedUser ? (
                <div className="flex items-center justify-between p-3 rounded-lg border border-primary/40 bg-primary/5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 text-xs">
                      <p className="font-semibold text-foreground truncate">
                        {selectedUser.fullname || selectedUser.username}
                        <span className="text-muted-foreground font-normal ml-1.5">(@{selectedUser.username})</span>
                      </p>
                      <p className="text-muted-foreground truncate">{selectedUser.email}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-muted-foreground hover:text-destructive"
                    onClick={handleClearSelectedUser}
                  >
                    <X className="w-4 h-4" />
                    <span className="ml-1 text-xs">Đổi</span>
                  </Button>
                </div>
              ) : (
                <div className="relative">
                  <div className="relative">
                    <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                    <Input
                      value={userSearchText}
                      onChange={(e) => setUserSearchText(e.target.value)}
                      placeholder="Tìm theo username, email hoặc họ tên..."
                      className="h-9 pl-9 pr-8"
                    />
                    {userSearchQuery.isFetching && (
                      <Loader2 className="w-4 h-4 text-muted-foreground animate-spin absolute right-3 top-2.5" />
                    )}
                  </div>

                  {/* Dropdown kết quả tìm kiếm */}
                  {userSearchText.trim().length >= 1 && (
                    <div className="absolute z-50 left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-popover border border-border rounded-md shadow-xl py-1 divide-y divide-border/50 text-xs">
                      {userSearchQuery.isLoading ? (
                        <div className="p-3 text-center text-muted-foreground">Đang tìm kiếm...</div>
                      ) : userSearchQuery.data && userSearchQuery.data.length > 0 ? (
                        userSearchQuery.data.map((u: any) => (
                          <div
                            key={u._id}
                            onClick={() => handleSelectUser(u)}
                            className="p-2.5 hover:bg-muted/80 cursor-pointer flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground truncate">
                                {u.fullname || u.username}
                                <span className="text-muted-foreground font-normal ml-1">(@{u.username})</span>
                              </p>
                              <p className="text-muted-foreground text-[11px] truncate">{u.email}</p>
                            </div>
                            <div className="text-right shrink-0">
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {formatVnd(u.balance || 0)}
                              </Badge>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-3 text-center text-muted-foreground">
                          Không tìm thấy người dùng phù hợp.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Hoặc nhập email trực tiếp */}
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>Hoặc nhập email trực tiếp:</span>
                    <input
                      type="email"
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      placeholder="customer@example.com"
                      className="flex-1 bg-transparent border-b border-border/80 focus:border-primary outline-none px-1 py-0.5 font-mono text-[11px]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-xs">Nhà cung cấp (*)</label>
                <select
                  value={createForm.site}
                  onChange={(e) => setCreateForm({ ...createForm, site: e.target.value as any })}
                  className="w-full h-9 px-3 rounded-md border text-sm bg-background mt-1"
                >
                  <option value="CLOUDNEST">CLOUDNEST</option>
                  <option value="VNCLOUD">VNCLOUD</option>
                  <option value="H2CLOUD">H2CLOUD</option>
                </select>
              </div>

              <div>
                <label className="font-medium text-xs">Remote ID VPS (*)</label>
                <Input
                  value={createForm.remoteId}
                  onChange={(e) => setCreateForm({ ...createForm, remoteId: e.target.value })}
                  placeholder="e.g. 12345"
                  className="h-9 mt-1 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-xs">Chu kỳ thanh toán</label>
                <select
                  value={createForm.billingCycle}
                  onChange={(e) => setCreateForm({ ...createForm, billingCycle: e.target.value })}
                  className="w-full h-9 px-3 rounded-md border text-sm bg-background mt-1"
                >
                  <option value="monthly">1 tháng (Monthly)</option>
                  <option value="quarterly">3 tháng (Quarterly)</option>
                  <option value="semiannually">6 tháng (Semi-annually)</option>
                  <option value="annually">1 năm (Annually)</option>
                </select>
              </div>

              <div>
                <label className="font-medium text-xs">Giá bán (VNĐ)</label>
                <Input
                  type="number"
                  value={createForm.price}
                  onChange={(e) => setCreateForm({ ...createForm, price: e.target.value })}
                  placeholder="0"
                  className="h-9 mt-1"
                />
              </div>
            </div>

            <div>
              <label className="font-medium text-xs">Giá gốc / Giá vốn (VNĐ)</label>
              <Input
                type="number"
                value={createForm.cost}
                onChange={(e) => setCreateForm({ ...createForm, cost: e.target.value })}
                placeholder="0"
                className="h-9 mt-1"
              />
            </div>

            {/* Thông báo tự động đồng bộ từ API */}
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs text-muted-foreground flex items-start gap-2.5">
              <Server className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-foreground">Tự động đồng bộ thông số từ API:</p>
                <p className="text-[11px] mt-0.5 leading-relaxed">
                  Địa chỉ IP, Hệ điều hành và Cấu hình máy chủ sẽ được hệ thống truy vấn và đồng bộ tự động từ nhà cung cấp ngay sau khi bạn xác nhận tạo.
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDialogCreateOpen(false)
                resetCreateForm()
              }}
            >
              Hủy
            </Button>
            <Button
              onClick={() => {
                if (!createForm.remoteId.trim()) {
                  toast.error("Vui lòng nhập Remote ID VPS")
                  return
                }
                if (!createForm.userId && !createForm.email.trim()) {
                  toast.error("Vui lòng tìm kiếm chọn người dùng hoặc nhập email")
                  return
                }
                createMutation.mutate({
                  userId: createForm.userId || undefined,
                  email: createForm.email ? createForm.email.trim() : undefined,
                  remoteId: createForm.remoteId.trim(),
                  site: createForm.site,
                  billingCycle: createForm.billingCycle,
                  price: createForm.price ? Number(createForm.price) : 0,
                  cost: createForm.cost ? Number(createForm.cost) : 0,
                })
              }}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? "Đang đồng bộ & tạo..." : "Xác nhận tạo VPS"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CÀI LẠI HỆ ĐIỀU HÀNH (REBUILD OS) */}
      <Dialog open={rebuildOsModalOpen} onOpenChange={setRebuildOsModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <ShieldAlert className="w-5 h-5" />
              Cài lại hệ điều hành (Rebuild OS)
            </DialogTitle>
            <DialogDescription>
              Hành động này sẽ xóa sạch dữ liệu trên VPS và cài đặt lại hệ điều hành mới. Vui lòng chọn hệ điều hành bạn muốn cài đặt:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <label className="text-xs font-medium">Danh sách Hệ điều hành hỗ trợ:</label>
            {isLoadingVpsDetail ? (
              <div className="py-4 text-center text-xs text-muted-foreground">Đang tải danh sách OS từ provider...</div>
            ) : (
              <select
                value={selectedOsId}
                onChange={(e) => setSelectedOsId(e.target.value)}
                className="w-full h-9 px-3 rounded-md border text-sm bg-background"
              >
                <option value="">-- Chọn hệ điều hành --</option>
                {vpsDetailData?.osList?.map((os: any) => (
                  <option key={os.id} value={os.id}>
                    {os.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRebuildOsModalOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!selectedOsId) {
                  toast.error("Vui lòng chọn hệ điều hành")
                  return
                }
                if (!actionVpsItem) return
                actionMutation.mutate({
                  id: actionVpsItem.id,
                  action: "4",
                  osId: selectedOsId,
                })
              }}
              disabled={actionMutation.isPending || !selectedOsId}
            >
              {actionMutation.isPending ? "Đang xử lý..." : "Xác nhận cài lại"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CHUYỂN QUYỀN SỞ HỮU VPS */}
      <Dialog open={transferModalOpen} onOpenChange={setTransferModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-5 h-5 text-primary" />
              Chuyển quyền sở hữu đơn hàng VPS
            </DialogTitle>
            <DialogDescription>
              Nhập email khách hàng mới để chuyển giao đơn hàng VPS này sang tài khoản của họ.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <label className="text-xs font-medium">Email khách hàng nhận (*):</label>
            <Input
              value={targetTransferEmail}
              onChange={(e) => setTargetTransferEmail(e.target.value)}
              placeholder="new-customer@example.com"
              className="h-9"
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferModalOpen(false)}>
              Hủy
            </Button>
            <Button
              onClick={() => {
                if (!targetTransferEmail || !actionVpsItem) {
                  toast.error("Vui lòng nhập email khách hàng")
                  return
                }
                actionMutation.mutate({
                  id: actionVpsItem.id,
                  action: "transfer",
                  targetEmail: targetTransferEmail,
                })
              }}
              disabled={actionMutation.isPending || !targetTransferEmail}
            >
              {actionMutation.isPending ? "Đang chuyển..." : "Xác nhận chuyển"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: XÁC NHẬN XÓA ĐƠN HÀNG */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="w-5 h-5" />
              Xóa đơn hàng VPS
            </DialogTitle>
            <DialogDescription>
              Bạn có chắc chắn muốn xóa vĩnh viễn đơn hàng VPS này khỏi cơ sở dữ liệu? Hành động này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!actionVpsItem) return
                deleteMutation.mutate({ id: actionVpsItem.id })
              }}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Đang xóa..." : "Xác nhận xóa"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
