"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { useTRPC } from "@/trpc/client"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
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
import { toast } from "react-hot-toast"
import {
  Search,
  Filter,
  RefreshCw,
  Key,
  Globe,
  Layers,
  Trash2,
  Edit,
  ExternalLink,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
  Check,
  Eye,
  EyeOff,
  MoreHorizontal,
  User as UserIcon,
  Server,
  HardDrive,
  AlertTriangle,
  RotateCcw,
  Plus,
  X,
  Pause,
  Play,
  ArrowRightLeft,
  Settings,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ShieldCheck,
  PauseCircle,
  DollarSign,
} from "lucide-react"

export function AdminHostingHistoryClient() {
  const api = useTRPC()
  const queryClient = useQueryClient()

  // Pagination & Filters
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [packageFilter, setPackageFilter] = useState("all")
  const [serverFilter, setServerFilter] = useState("all")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search)
      setPage(1)
    }, 400)
    return () => clearTimeout(timer)
  }, [search])

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // UI helpers
  const [showPassword, setShowPassword] = useState<Record<string, boolean>>({})
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [activeItem, setActiveItem] = useState<any | null>(null)

  // Dialog types
  const [dialogType, setDialogType] = useState<
    | "detail"
    | "password"
    | "domain"
    | "package"
    | "suspend"
    | "delete"
    | "transfer"
    | "provision"
    | "bulkPassword"
    | "bulkDelete"
    | null
  >(null)

  // Dialog Form States
  const [newPassword, setNewPassword] = useState("")
  const [newDomain, setNewDomain] = useState("")
  const [newPackageId, setNewPackageId] = useState("")
  const [suspendReason, setSuspendReason] = useState("")
  const [deleteOnServer, setDeleteOnServer] = useState(false)
  const [isSSOLoading, setIsSSOLoading] = useState<string | null>(null)

  // Provision Form
  const [provMode, setProvMode] = useState<"auto" | "manual">("auto")
  const [provUserSearch, setProvUserSearch] = useState("")
  const [debouncedProvUserSearch, setDebouncedProvUserSearch] = useState("")
  const [provSelectedUser, setProvSelectedUser] = useState<any | null>(null)
  const [provPackageId, setProvPackageId] = useState("")
  const [provWhmServerId, setProvWhmServerId] = useState("")
  const [provDomain, setProvDomain] = useState("")
  const [provUsername, setProvUsername] = useState("")
  const [provPassword, setProvPassword] = useState("")
  const [provServerIp, setProvServerIp] = useState("")
  const [provAccountServer, setProvAccountServer] = useState("root")
  const [provCustomizeCredentials, setProvCustomizeCredentials] = useState(false)
  const [provMonths, setProvMonths] = useState(1)
  const [provPrice, setProvPrice] = useState<number | undefined>(undefined)
  const [provStatus, setProvStatus] = useState<"active" | "pending" | "suspended">("active")

  // Transfer Form
  const [transferUserSearch, setTransferUserSearch] = useState("")
  const [debouncedTransferUserSearch, setDebouncedTransferUserSearch] = useState("")
  const [transferSelectedUser, setTransferSelectedUser] = useState<any | null>(null)

  // Bulk Password Form
  const [bulkPassMode, setBulkPassMode] = useState<"random" | "custom">("random")
  const [bulkCustomPass, setBulkCustomPass] = useState("")

  // Bulk Delete Form
  const [bulkDeleteOnServer, setBulkDeleteOnServer] = useState(false)

  // Debounce User Searches for Provision & Transfer
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedProvUserSearch(provUserSearch)
    }, 300)
    return () => clearTimeout(timer)
  }, [provUserSearch])

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTransferUserSearch(transferUserSearch)
    }, 300)
    return () => clearTimeout(timer)
  }, [transferUserSearch])

  // Queries for User Search Pickers
  const provUserQuery = useQuery({
    ...api.adminUser.searchLite.queryOptions(
      { keyword: debouncedProvUserSearch.trim(), limit: 8 },
      { enabled: debouncedProvUserSearch.trim().length >= 1 }
    ),
  })

  const transferUserQuery = useQuery({
    ...api.adminUser.searchLite.queryOptions(
      { keyword: debouncedTransferUserSearch.trim(), limit: 8 },
      { enabled: debouncedTransferUserSearch.trim().length >= 1 }
    ),
  })

  // Queries for hosting list, packages, servers
  const hostingQuery = useQuery({
    ...api.adminHosting.list.queryOptions({
      page,
      limit,
      search: debouncedSearch || undefined,
      status: statusFilter !== "all" ? statusFilter : undefined,
      packageId: packageFilter !== "all" ? packageFilter : undefined,
      whmServerId: serverFilter !== "all" ? serverFilter : undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    }),
    placeholderData: (prev) => prev,
  })

  const packagesQuery = useQuery(
    api.adminServiceCatalog.listHostingPackages.queryOptions({ limit: 100 })
  )

  const serversQuery = useQuery(
    api.adminProviderConfig.listHostingServers.queryOptions({ limit: 100 })
  )

  // Mutations
  const actionMutation = useMutation(
    api.adminHosting.action.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Thao tác thành công")
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
        closeDialog()
      },
      onError: (err) => {
        toast.error(err.message || "Thao tác thất bại")
      },
    })
  )

  const deleteMutation = useMutation(
    api.adminHosting.delete.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Đã xoá đơn hàng")
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
        setSelectedIds((prev) => prev.filter((id) => id !== activeItem?.id))
        closeDialog()
      },
      onError: (err) => {
        toast.error(err.message || "Xoá thất bại")
      },
    })
  )

  const updateMutation = useMutation(
    api.adminHosting.update.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Cập nhật thành công")
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
        closeDialog()
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật thất bại")
      },
    })
  )

  const bulkDeleteMutation = useMutation(
    api.adminHosting.bulkDelete.mutationOptions({
      onSuccess: (res) => {
        toast.success(`Đã xoá ${res.succeeded}/${res.total} đơn hàng`)
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
        setSelectedIds([])
        closeDialog()
      },
      onError: (err) => {
        toast.error(err.message || "Xoá hàng loạt thất bại")
      },
    })
  )

  const bulkChangePasswordMutation = useMutation(
    api.adminHosting.bulkChangePassword.mutationOptions({
      onSuccess: (res) => {
        toast.success(`Đã đổi mật khẩu ${res.succeeded}/${res.total} đơn hàng`)
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
        setSelectedIds([])
        closeDialog()
      },
      onError: (err) => {
        toast.error(err.message || "Đổi mật khẩu hàng loạt thất bại")
      },
    })
  )

  const bulkSyncWhmMutation = useMutation(
    api.adminHosting.bulkSyncWhm.mutationOptions({
      onSuccess: (res) => {
        toast.success(`Đã đồng bộ WHM ${res.succeeded}/${res.total} đơn hàng`)
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Đồng bộ WHM hàng loạt thất bại")
      },
    })
  )

  const provisionMutation = useMutation(
    api.adminHosting.provision.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Tạo đơn hàng Hosting thành công")
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
        closeDialog()
      },
      onError: (err) => {
        toast.error(err.message || "Tạo đơn hàng Hosting thất bại")
      },
    })
  )

  const ssoMutation = useMutation(
    api.adminHosting.action.mutationOptions({
      onSuccess: (res) => {
        setIsSSOLoading(null)
        if (res.data?.redirectUrl) {
          window.open(res.data.redirectUrl, "_blank", "noopener,noreferrer")
          toast.success("Đang mở cPanel...")
        } else {
          toast.error("Không nhận được URL đăng nhập SSO từ WHM")
        }
      },
      onError: (err) => {
        setIsSSOLoading(null)
        toast.error(err.message || "Không thể lấy link cPanel SSO")
      },
    })
  )

  const items = hostingQuery.data?.items || []
  const totalItems = hostingQuery.data?.total || 0
  const totalPages = Math.ceil(totalItems / limit) || 1
  const packagesList = packagesQuery.data?.items || []
  const serversList = serversQuery.data?.items || []

  // Checkbox Selection Logic
  const allCurrentIds = useMemo(() => items.map((i: any) => i.id), [items])
  const isAllSelected =
    allCurrentIds.length > 0 && allCurrentIds.every((id) => selectedIds.includes(id))
  const isSomeSelected =
    allCurrentIds.some((id) => selectedIds.includes(id)) && !isAllSelected

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds((prev) => prev.filter((id) => !allCurrentIds.includes(id)))
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...allCurrentIds])))
    }
  }

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  // Summary Metrics (calculated from current data or total)
  const summaryStats = useMemo(() => {
    let active = 0
    let suspended = 0
    let expiredOrFailed = 0

    items.forEach((item: any) => {
      if (item.status === "active") active++
      else if (item.status === "suspended") suspended++
      else if (item.status === "expired" || item.status === "failed") expiredOrFailed++
    })

    return {
      total: totalItems,
      pageActive: active,
      pageSuspended: suspended,
      pageExpired: expiredOrFailed,
    }
  }, [items, totalItems])

  const copyToClipboard = (text: string, field: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(field)
    toast.success(`Đã sao chép ${field}`)
    setTimeout(() => setCopiedField(null), 2000)
  }

  const generateRandomPassword = () => {
    const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%"
    let pass = ""
    for (let i = 0; i < 14; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return pass
  }

  const handleOpenAction = (item: any, type: typeof dialogType) => {
    setActiveItem(item)
    setDialogType(type)

    if (type === "password") {
      setNewPassword(generateRandomPassword())
    } else if (type === "domain") {
      setNewDomain(item.domainName)
    } else if (type === "package") {
      setNewPackageId(item.packageId || "")
    } else if (type === "suspend") {
      setSuspendReason("")
    } else if (type === "delete") {
      setDeleteOnServer(false)
    } else if (type === "transfer") {
      setTransferUserSearch("")
      setTransferSelectedUser(null)
    }
  }

  const openProvisionModal = () => {
    setProvMode("auto")
    setProvUserSearch("")
    setProvSelectedUser(null)
    const initialPkg = packagesList[0]
    setProvPackageId(initialPkg?.id || initialPkg?.legacyId || "")
    setProvPrice(initialPkg?.price !== undefined ? Number(initialPkg.price) : undefined)
    setProvWhmServerId(serversList[0]?.site || serversList[0]?.id || "")
    setProvDomain("")
    setProvUsername("")
    setProvPassword("")
    setProvServerIp(serversList[0]?.ip || "")
    setProvAccountServer("root")
    setProvCustomizeCredentials(false)
    setProvMonths(1)
    setProvStatus("active")
    setDialogType("provision")
  }

  const closeDialog = () => {
    setDialogType(null)
    setActiveItem(null)
  }

  const handleCpanelSSO = (item: any) => {
    setIsSSOLoading(item.id)
    ssoMutation.mutate({
      id: item.id,
      action: "cpanelLogin",
    })
  }

  const handleSyncWhm = (item: any) => {
    actionMutation.mutate({
      id: item.id,
      action: "syncFromWhm",
    })
  }

  const handleToggleStatus = (item: any) => {
    if (item.status === "suspended") {
      actionMutation.mutate({
        id: item.id,
        action: "unsuspend",
      })
    } else {
      handleOpenAction(item, "suspend")
    }
  }

  const handleRetryProvision = (item: any) => {
    if (confirm(`Thử lại tiến trình khởi tạo Hosting cho domain ${item.domainName}?`)) {
      actionMutation.mutate({
        id: item.id,
        action: "retryProvision",
      })
    }
  }

  const formatPrice = (p: number | null | undefined) => {
    if (!p) return "0đ"
    return new Intl.NumberFormat("vi-VN").format(p) + "đ"
  }

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return "—"
    return new Date(dateStr).toLocaleDateString("vi-VN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return (
          <Badge className="bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25 border-emerald-500/20 text-xs font-medium">
            <CheckCircle2 className="mr-1 h-3 w-3" />
            Hoạt động
          </Badge>
        )
      case "suspended":
        return (
          <Badge className="bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 border-amber-500/20 text-xs font-medium">
            <AlertCircle className="mr-1 h-3 w-3" />
            Tạm dừng
          </Badge>
        )
      case "expired":
        return (
          <Badge className="bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 border-rose-500/20 text-xs font-medium">
            <Clock className="mr-1 h-3 w-3" />
            Hết hạn
          </Badge>
        )
      case "pending":
        return (
          <Badge className="bg-blue-500/15 text-blue-600 hover:bg-blue-500/25 border-blue-500/20 text-xs font-medium">
            <Clock className="mr-1 h-3 w-3" />
            Chờ xử lý
          </Badge>
        )
      case "failed":
        return (
          <Badge className="bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 border-rose-500/20 text-xs font-medium">
            <ShieldAlert className="mr-1 h-3 w-3" />
            Thất bại
          </Badge>
        )
      case "deleted":
        return (
          <Badge className="bg-zinc-500/15 text-zinc-600 hover:bg-zinc-500/25 border-zinc-500/20 text-xs font-medium">
            <Trash2 className="mr-1 h-3 w-3" />
            Đã xoá
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="text-xs">
            {status}
          </Badge>
        )
    }
  }

  const getProvisionBadge = (pState: string) => {
    switch (pState) {
      case "active":
        return (
          <span className="inline-flex items-center text-xs text-emerald-600 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 mr-1.5" />
            Đã đồng bộ
          </span>
        )
      case "queued":
        return (
          <span className="inline-flex items-center text-xs text-amber-600 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500 mr-1.5 animate-pulse" />
            Đang xếp hàng
          </span>
        )
      case "provider_created_db_pending":
        return (
          <span className="inline-flex items-center text-xs text-blue-600 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-500 mr-1.5 animate-pulse" />
            Đã tạo host (chờ DB)
          </span>
        )
      case "failed":
        return (
          <span className="inline-flex items-center text-xs text-rose-600 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500 mr-1.5" />
            Lỗi WHM
          </span>
        )
      case "blocked":
        return (
          <span className="inline-flex items-center text-xs text-red-600 font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500 mr-1.5" />
            Bị chặn
          </span>
        )
      default:
        return <span className="text-xs text-muted-foreground">{pState || "—"}</span>
    }
  }

  // Calculate days remaining
  const getRemainingDays = (endDateStr: string | null | undefined) => {
    if (!endDateStr) return null
    const end = new Date(endDateStr).getTime()
    const now = new Date().getTime()
    const diff = Math.ceil((end - now) / (1000 * 60 * 60 * 24))
    return diff
  }

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* ─── Breadcrumb & Top Header ─── */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/adminPanel" className="hover:text-foreground transition-colors">
              Admin
            </Link>
            <span>/</span>
            <Link href="/adminPanel/hosting/package" className="hover:text-foreground transition-colors">
              Hosting
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium">Lịch sử đơn hàng</span>
          </div>
          <h1 className="mt-1 flex items-center gap-2 text-xl sm:text-2xl font-bold tracking-tight">
            <HardDrive className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" />
            <span>Lịch sử Đơn hàng Hosting</span>
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Quản lý tài khoản cPanel/WHM: Đăng nhập SSO, đổi mật khẩu, đổi gói, chuyển giao và đồng bộ trạng thái.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => hostingQuery.refetch()}
            disabled={hostingQuery.isFetching}
            className="h-9 gap-1.5"
          >
            <RotateCcw className={`h-4 w-4 ${hostingQuery.isFetching ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
          <Link href="/adminPanel/hosting/config">
            <Button variant="outline" size="sm" className="h-9 gap-1.5">
              <Settings className="h-4 w-4 text-muted-foreground" />
              <span className="hidden sm:inline">Cấu hình</span>
            </Button>
          </Link>
          <Link href="/adminPanel/hosting/package">
            <Button variant="outline" size="sm" className="h-9 gap-1.5">
              <Layers className="h-4 w-4 text-muted-foreground" />
              <span className="hidden sm:inline">Gói hosting</span>
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={openProvisionModal}
            className="h-9 gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm Hosting mới</span>
          </Button>
        </div>
      </div>

      {/* ─── Metric Summary Cards (Unclickable & Hiển thị tổng doanh thu bán không bao gồm admin) ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="rounded-xl border p-4 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Tổng đơn hàng</span>
            <HardDrive className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="mt-2 text-2xl font-bold">{summaryStats.total}</div>
          <div className="mt-1 text-xs text-muted-foreground">Tất cả tài khoản hosting</div>
        </div>

        <div className="rounded-xl border p-4 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-600">Đang hoạt động</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">
            {hostingQuery.data?.summary?.active ?? summaryStats.pageActive}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">Trang web trực tuyến</div>
        </div>

        <div className="rounded-xl border p-4 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-600">Tạm dừng</span>
            <PauseCircle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {hostingQuery.data?.summary?.suspended ?? summaryStats.pageSuspended}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">Bị đình chỉ dịch vụ</div>
        </div>

        <div className="rounded-xl border p-4 bg-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-rose-600">Hết hạn / Lỗi</span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600">
            {hostingQuery.data?.summary?.expired ?? summaryStats.pageExpired}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">Chờ gia hạn hoặc xử lý</div>
        </div>

        <div className="rounded-xl border p-4 bg-card col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-600">Tổng doanh thu bán</span>
            <DollarSign className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600 font-mono">
            {new Intl.NumberFormat("vi-VN").format(hostingQuery.data?.summary?.revenue ?? 0)}đ
          </div>
          <div className="mt-1 text-xs text-muted-foreground">Loại trừ tài khoản Admin</div>
        </div>
      </div>

      {/* ─── Filter & Search Toolbar ─── */}
      <div className="rounded-xl border bg-card p-4 space-y-3 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* Search text */}
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Tìm kiếm domain, cPanel username, email, user..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-sm"
            />
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPage(1)
              }}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Hoạt động (Active)</option>
              <option value="suspended">Tạm dừng (Suspended)</option>
              <option value="expired">Hết hạn (Expired)</option>
              <option value="pending">Chờ xử lý (Pending)</option>
              <option value="failed">Thất bại (Failed)</option>
              <option value="deleted">Đã xoá (Deleted)</option>
            </select>
          </div>

          {/* Package Filter */}
          <div>
            <select
              value={packageFilter}
              onChange={(e) => {
                setPackageFilter(e.target.value)
                setPage(1)
              }}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="all">Tất cả gói hosting</option>
              {packagesList.map((pkg: any) => (
                <option key={pkg.id || pkg.legacyId} value={pkg.legacyId || pkg.id}>
                  {pkg.name}
                </option>
              ))}
            </select>
          </div>

          {/* WHM Server Filter */}
          <div>
            <select
              value={serverFilter}
              onChange={(e) => {
                setServerFilter(e.target.value)
                setPage(1)
              }}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="all">Tất cả máy chủ WHM</option>
              {serversList.map((srv: any) => (
                <option key={srv.id} value={srv.id}>
                  {srv.name} ({srv.host})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Date Filter & Clear row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-muted-foreground font-medium">Hạn sử dụng:</span>
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value)
                  setPage(1)
                }}
                className="h-8 text-xs w-36"
                title="Từ ngày"
              />
              <span className="text-muted-foreground">-</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value)
                  setPage(1)
                }}
                className="h-8 text-xs w-36"
                title="Đến ngày"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(search ||
              statusFilter !== "all" ||
              packageFilter !== "all" ||
              serverFilter !== "all" ||
              dateFrom ||
              dateTo) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch("")
                  setStatusFilter("all")
                  setPackageFilter("all")
                  setServerFilter("all")
                  setDateFrom("")
                  setDateTo("")
                  setPage(1)
                }}
                className="h-8 text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="mr-1 h-3.5 w-3.5" />
                Xoá bộ lọc
              </Button>
            )}

            <div className="text-muted-foreground">
              Tìm thấy <strong className="text-foreground">{totalItems}</strong> đơn hàng
            </div>
          </div>
        </div>
      </div>

      {/* ─── Sticky Bulk Actions Bar (when items selected) ─── */}
      {selectedIds.length > 0 && (
        <div className="sticky top-16 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 backdrop-blur-md px-4 py-3 shadow-md animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2">
            <Badge className="bg-primary text-primary-foreground font-semibold px-2 py-0.5">
              {selectedIds.length}
            </Badge>
            <span className="text-sm font-medium">đơn hàng đang được chọn</span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setBulkPassMode("random")
                setBulkCustomPass("")
                setDialogType("bulkPassword")
              }}
              className="h-8 text-xs gap-1.5 bg-background shadow-xs hover:bg-muted"
            >
              <Key className="h-3.5 w-3.5 text-blue-600" />
              <span>Đổi mật khẩu hàng loạt</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (
                  confirm(
                    `Đồng bộ trạng thái WHM cho ${selectedIds.length} hosting đang chọn?`
                  )
                ) {
                  bulkSyncWhmMutation.mutate({ ids: selectedIds })
                }
              }}
              disabled={bulkSyncWhmMutation.isPending}
              className="h-8 text-xs gap-1.5 bg-background shadow-xs hover:bg-muted"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-cyan-600 ${
                  bulkSyncWhmMutation.isPending ? "animate-spin" : ""
                }`}
              />
              <span>Đồng bộ WHM</span>
            </Button>

            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setBulkDeleteOnServer(false)
                setDialogType("bulkDelete")
              }}
              className="h-8 text-xs gap-1.5 shadow-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xoá hàng loạt</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds([])}
              className="h-8 text-xs text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
              <span>Bỏ chọn</span>
            </Button>
          </div>
        </div>
      )}

      {/* ─── Main Table Section ─── */}
      <div className="rounded-xl border bg-card shadow-xs overflow-hidden">
        <div className="overflow-x-auto min-w-0 max-w-full">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="w-10 px-3 text-center">
                  <Checkbox
                    checked={isAllSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label="Chọn tất cả"
                    className={isSomeSelected ? "opacity-70" : ""}
                  />
                </TableHead>
                <TableHead className="min-w-[170px]">Khách hàng</TableHead>
                <TableHead className="min-w-[210px]">Tên miền & cPanel</TableHead>
                <TableHead className="min-w-[170px]">Gói & Máy chủ</TableHead>
                <TableHead className="min-w-[130px]">Giá & Chu kỳ</TableHead>
                <TableHead className="min-w-[120px]">Trạng thái</TableHead>
                <TableHead className="min-w-[120px]">Đồng bộ WHM</TableHead>
                <TableHead className="min-w-[140px]">Hạn sử dụng</TableHead>
                <TableHead className="w-24 text-right pr-4">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {hostingQuery.isLoading ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-48 text-center">
                    <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                      <RefreshCw className="h-6 w-6 animate-spin text-primary" />
                      <span className="text-sm">Đang tải danh sách đơn hàng Hosting...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="h-48 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <HardDrive className="h-8 w-8 text-muted-foreground/50" />
                      <span className="text-sm">Không tìm thấy đơn hàng Hosting nào phù hợp.</span>
                      {(search || statusFilter !== "all") && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSearch("")
                            setStatusFilter("all")
                            setPage(1)
                          }}
                          className="mt-2 text-xs"
                        >
                          Xoá bộ lọc tìm kiếm
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                items.map((row: any) => {
                  const isSelected = selectedIds.includes(row.id)
                  const passVisible = showPassword[row.id] || false
                  const remainingDays = getRemainingDays(row.endDate)

                  return (
                    <TableRow
                      key={row.id}
                      className={`hover:bg-muted/30 transition-colors ${
                        isSelected ? "bg-primary/5 hover:bg-primary/10" : ""
                      }`}
                    >
                      {/* Checkbox */}
                      <TableCell className="px-3 text-center">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleSelectRow(row.id)}
                          aria-label={`Chọn đơn hàng ${row.domainName}`}
                        />
                      </TableCell>

                      {/* Customer info */}
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-xs ring-1 ring-primary/20">
                            {row.user?.username ? row.user.username.slice(0, 2).toUpperCase() : "U"}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <Link
                              href={(row.user?._id || row.user?.id) ? `/adminPanel/users/${row.user?._id || row.user?.id}` : "#"}
                              className="font-medium text-foreground hover:text-primary transition-colors truncate text-sm flex items-center gap-1"
                              title={row.user?.username || "Ẩn danh"}
                            >
                              <span>{row.user?.username || "Ẩn danh"}</span>
                              {(row.user?._id || row.user?.id) && <ExternalLink className="h-3 w-3 opacity-40 hover:opacity-100" />}
                            </Link>
                            <span className="text-xs text-muted-foreground truncate" title={row.user?.email}>
                              {row.user?.email || "—"}
                            </span>
                          </div>
                        </div>
                      </TableCell>

                      {/* Domain & cPanel credentials */}
                      <TableCell>
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 font-medium text-sm text-foreground">
                            <Globe className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                            <a
                              href={`https://${row.domainName}`}
                              target="_blank"
                              rel="noreferrer"
                              className="hover:underline hover:text-blue-600 truncate max-w-[170px]"
                              title={row.domainName}
                            >
                              {row.domainName}
                            </a>
                            <button
                              onClick={() => copyToClipboard(row.domainName, "tên miền")}
                              className="text-muted-foreground hover:text-foreground shrink-0 p-0.5"
                              title="Sao chép tên miền"
                            >
                              {copiedField === "tên miền" ? (
                                <Check className="h-3 w-3 text-emerald-500" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
                            <span className="inline-flex items-center gap-1 font-mono bg-muted/60 px-1.5 py-0.5 rounded text-[11px]">
                              user: <strong>{row.username || "—"}</strong>
                            </span>
                            {row.password && (
                              <div className="inline-flex items-center gap-1 font-mono bg-muted/60 px-1.5 py-0.5 rounded text-[11px]">
                                <span>{passVisible ? row.password : "••••••••"}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowPassword((prev) => ({
                                      ...prev,
                                      [row.id]: !passVisible,
                                    }))
                                  }
                                  className="text-muted-foreground hover:text-foreground"
                                  title={passVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                                >
                                  {passVisible ? (
                                    <EyeOff className="h-3 w-3" />
                                  ) : (
                                    <Eye className="h-3 w-3" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(row.password, "mật khẩu")}
                                  className="text-muted-foreground hover:text-foreground"
                                  title="Sao chép mật khẩu"
                                >
                                  {copiedField === "mật khẩu" ? (
                                    <Check className="h-3 w-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* Package & Server */}
                      <TableCell>
                        <div className="space-y-0.5">
                          <div className="font-medium text-foreground">
                            <Badge variant="outline" className="text-xs font-normal">
                              {row.package?.name || row.packageName || row.packageId || "—"}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Server className="h-3 w-3 text-muted-foreground shrink-0" />
                            <span className="truncate max-w-[140px]" title={row.server?.name || row.serverName || row.serverIp}>
                              {row.server?.name || row.serverName || row.serverIp || "Chưa gắn server"}
                            </span>
                          </div>
                        </div>
                      </TableCell>

                      {/* Pricing & Duration */}
                      <TableCell>
                        <div className="space-y-0.5">
                          <div className="font-semibold text-emerald-600 dark:text-emerald-400 text-sm">
                            {formatPrice(row.total)}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {row.month} tháng {row.extend ? "(Gia hạn)" : ""}
                          </div>
                        </div>
                      </TableCell>

                      {/* Status */}
                      <TableCell>{getStatusBadge(row.status)}</TableCell>

                      {/* Provision State */}
                      <TableCell>{getProvisionBadge(row.provisioningState)}</TableCell>

                      {/* Expiry Date & Remaining Days */}
                      <TableCell>
                        <div className="space-y-0.5 text-xs">
                          <div className="font-medium text-foreground">{formatDate(row.endDate)}</div>
                          {remainingDays !== null && (
                            <div>
                              {remainingDays > 0 ? (
                                <span
                                  className={`inline-block px-1.5 py-0.2 rounded text-[11px] font-medium ${
                                    remainingDays <= 7
                                      ? "bg-amber-500/15 text-amber-600"
                                      : "bg-emerald-500/15 text-emerald-600"
                                  }`}
                                >
                                  Còn {remainingDays} ngày
                                </span>
                              ) : (
                                <span className="inline-block px-1.5 py-0.2 rounded text-[11px] font-medium bg-rose-500/15 text-rose-600">
                                  Đã hết hạn
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* Actions dropdown */}
                      <TableCell className="text-right pr-4">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                              <span className="sr-only">Mở menu</span>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuLabel className="text-xs text-muted-foreground">
                              Tác vụ cPanel / WHM
                            </DropdownMenuLabel>

                            <DropdownMenuItem
                              onClick={() => handleCpanelSSO(row)}
                              disabled={isSSOLoading === row.id}
                              className="cursor-pointer font-medium text-primary"
                            >
                              <ExternalLink className="mr-2 h-4 w-4 text-primary" />
                              {isSSOLoading === row.id ? "Đang mở SSO..." : "Đăng nhập cPanel SSO"}
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleOpenAction(row, "detail")}
                              className="cursor-pointer"
                            >
                              <Eye className="mr-2 h-4 w-4 text-sky-600" />
                              Xem chi tiết đầy đủ
                            </DropdownMenuItem>

                            <DropdownMenuItem asChild className="cursor-pointer">
                              <Link href={`/adminPanel/hosting/history/edit/${row.id}`}>
                                <Edit className="mr-2 h-4 w-4 text-blue-600" />
                                Chỉnh sửa đơn hàng
                              </Link>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleOpenAction(row, "transfer")}
                              className="cursor-pointer"
                            >
                              <ArrowRightLeft className="mr-2 h-4 w-4 text-indigo-600" />
                              Chuyển quyền sở hữu
                            </DropdownMenuItem>

                            <DropdownMenuSeparator />
                            <DropdownMenuLabel className="text-xs text-muted-foreground">
                              Cấu hình tài khoản
                            </DropdownMenuLabel>

                            <DropdownMenuItem
                              onClick={() => handleOpenAction(row, "password")}
                              className="cursor-pointer"
                            >
                              <Key className="mr-2 h-4 w-4 text-amber-600" />
                              Đổi mật khẩu hosting
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleOpenAction(row, "domain")}
                              className="cursor-pointer"
                            >
                              <Globe className="mr-2 h-4 w-4 text-emerald-600" />
                              Đổi tên miền chính
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleOpenAction(row, "package")}
                              className="cursor-pointer"
                            >
                              <Layers className="mr-2 h-4 w-4 text-purple-600" />
                              Nâng / Hạ gói dịch vụ
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleToggleStatus(row)}
                              className="cursor-pointer"
                            >
                              {row.status === "suspended" ? (
                                <>
                                  <Play className="mr-2 h-4 w-4 text-emerald-600" />
                                  Kích hoạt lại (Mở khoá)
                                </>
                              ) : (
                                <>
                                  <Pause className="mr-2 h-4 w-4 text-amber-600" />
                                  Tạm dừng (Khoá host)
                                </>
                              )}
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={() => handleSyncWhm(row)}
                              className="cursor-pointer"
                            >
                              <RefreshCw className="mr-2 h-4 w-4 text-cyan-600" />
                              Đồng bộ từ WHM
                            </DropdownMenuItem>

                            {row.provisioningState === "failed" && (
                              <DropdownMenuItem
                                onClick={() => handleRetryProvision(row)}
                                className="cursor-pointer text-orange-600"
                              >
                                <RotateCcw className="mr-2 h-4 w-4" />
                                Thử lại tạo host
                              </DropdownMenuItem>
                            )}

                            <DropdownMenuSeparator />

                            <DropdownMenuItem
                              onClick={() => handleOpenAction(row, "delete")}
                              className="cursor-pointer text-rose-600 focus:text-rose-600"
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              Xoá đơn hàng Hosting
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
        </div>

        {/* ─── Table Pagination Footer ─── */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Hiển thị</span>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value))
                setPage(1)
              }}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="text-muted-foreground">mục mỗi trang</span>
          </div>

          <div className="flex items-center gap-1.5 text-muted-foreground">
            <span>
              Trang <strong className="text-foreground">{page}</strong> / {totalPages} (Tổng{" "}
              <strong className="text-foreground">{totalItems}</strong> đơn hàng)
            </span>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={page <= 1 || hostingQuery.isLoading}
              onClick={() => setPage(1)}
              title="Trang đầu"
            >
              <ChevronsLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs"
              disabled={page <= 1 || hostingQuery.isLoading}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft className="mr-1 h-3.5 w-3.5" />
              Trước
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs"
              disabled={page >= totalPages || hostingQuery.isLoading}
              onClick={() => setPage((p) => p + 1)}
            >
              Sau
              <ChevronRight className="ml-1 h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0"
              disabled={page >= totalPages || hostingQuery.isLoading}
              onClick={() => setPage(totalPages)}
              title="Trang cuối"
            >
              <ChevronsRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════════════ */}
      {/* ─── MODALS & DIALOGS ─── */}
      {/* ════════════════════════════════════════════════════════════════════════════ */}

      {/* DIALOG: Thêm Hosting Mới (Provision) */}
      {dialogType === "provision" && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Plus className="h-5 w-5 text-primary" />
                Thêm đơn hàng Hosting mới
              </DialogTitle>
              <DialogDescription>
                Tạo tài khoản Hosting cho khách hàng. Hệ thống có thể tự động tạo trên máy chủ WHM hoặc ghi nhận thủ công.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {/* Provision Mode selection */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setProvMode("auto")}
                  className={`flex flex-col items-start gap-1 p-3.5 rounded-xl border text-left transition-all ${
                    provMode === "auto"
                      ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/30"
                      : "border-border hover:bg-muted/50 text-muted-foreground"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <span>Thêm Hosting tự động</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Hệ thống gọi API WHM tự tạo cPanel, IP & mật khẩu.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setProvMode("manual")}
                  className={`flex flex-col items-start gap-1 p-3.5 rounded-xl border text-left transition-all ${
                    provMode === "manual"
                      ? "border-amber-500 bg-amber-500/10 text-amber-900 dark:text-amber-200 shadow-xs ring-1 ring-amber-500/30"
                      : "border-border hover:bg-muted/50 text-muted-foreground"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <HardDrive className="h-4 w-4 text-amber-500" />
                    <span>Thêm Hosting thủ công</span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Chỉ thêm dịch vụ đã tồn tại ở nhà cung cấp vào cơ sở dữ liệu.
                  </p>
                </button>
              </div>

              {/* Notice callout */}
              {provMode === "auto" ? (
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-foreground flex items-start gap-2.5">
                  <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold text-primary">Chế độ tự động (Gọi API WHM)</div>
                    <div className="text-muted-foreground leading-relaxed">
                      Hệ thống sẽ kết nối trực tiếp đến máy chủ WHM để khởi tạo tài khoản cPanel, cấu hình gói, cấp phát IP và tạo đơn hàng. Tài khoản & mật khẩu cPanel được tự động sinh ngẫu nhiên an toàn.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-foreground flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-semibold text-amber-700 dark:text-amber-300">Chế độ thủ công (Ghi nhận Database)</div>
                    <div className="text-muted-foreground leading-relaxed">
                      Dành cho hosting <strong>đã được tạo sẵn trên máy chủ</strong>. Hệ thống <strong>chỉ lưu bản ghi vào CSDL</strong> mà <u>không gọi API tạo mới tài khoản trên WHM</u>. Vui lòng điền đủ IP máy chủ, tài khoản và mật khẩu cPanel đã có bên dưới.
                    </div>
                  </div>
                </div>
              )}

              {/* User Selection */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Khách hàng sở hữu (*)</label>
                {provSelectedUser ? (
                  <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/40">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-xs">
                        {provSelectedUser.username.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-medium text-sm text-foreground">
                          {provSelectedUser.username}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {provSelectedUser.email}
                        </div>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setProvSelectedUser(null)}
                      className="h-8 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Đổi user
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Tìm username, email, tên khách hàng..."
                        value={provUserSearch}
                        onChange={(e) => setProvUserSearch(e.target.value)}
                        className="pl-9 text-sm"
                      />
                    </div>
                    {provUserQuery.data && provUserQuery.data.length > 0 && (
                      <div className="max-h-40 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md space-y-1">
                        {provUserQuery.data.map((u: any) => (
                          <div
                            key={u.id}
                            onClick={() => {
                              setProvSelectedUser(u)
                              setProvUserSearch("")
                            }}
                            className="flex items-center justify-between p-2 rounded hover:bg-muted/60 cursor-pointer text-xs"
                          >
                            <span className="font-medium text-foreground">{u.username}</span>
                            <span className="text-muted-foreground">{u.email}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {provUserSearch.trim().length >= 1 && provUserQuery.data?.length === 0 && (
                      <p className="text-xs text-muted-foreground italic">Không tìm thấy người dùng phù hợp.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Domain Name */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Tên miền chính (*)</label>
                <Input
                  placeholder="vidu: mywebsite.com"
                  value={provDomain}
                  onChange={(e) => setProvDomain(e.target.value.toLowerCase().trim())}
                  className="font-mono text-sm"
                />
              </div>

              {/* Package & (Server if auto) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Gói Hosting (*)</label>
                  <select
                    value={provPackageId}
                    onChange={(e) => {
                      const selectedId = e.target.value
                      setProvPackageId(selectedId)
                      const found = packagesList.find((p: any) => String(p.id) === selectedId || String(p.legacyId) === selectedId)
                      if (found && found.price !== undefined) {
                        setProvPrice(Number(found.price))
                      }
                    }}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">-- Chọn gói --</option>
                    {packagesList.map((pkg: any) => (
                      <option key={pkg.id || pkg.legacyId} value={pkg.legacyId || pkg.id}>
                        {pkg.name} ({pkg.package_name || pkg.legacyId})
                      </option>
                    ))}
                  </select>
                </div>

                {provMode === "auto" ? (
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Máy chủ WHM (Tùy chọn)</label>
                    <select
                      value={provWhmServerId}
                      onChange={(e) => setProvWhmServerId(e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="">-- Tự động theo gói --</option>
                      {serversList.map((srv: any) => (
                        <option key={srv.id} value={srv.site || srv.id}>
                          {srv.ip} - {srv.site || srv.username}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Thời hạn (Tháng) (*)</label>
                    <Input
                      type="number"
                      min={1}
                      max={120}
                      value={provMonths}
                      onChange={(e) => setProvMonths(Number(e.target.value) || 1)}
                      className="text-sm"
                    />
                  </div>
                )}
              </div>

              {/* CONDITIONAL SECTION: AUTO MODE vs MANUAL MODE */}
              {provMode === "auto" ? (
                /* ── AUTO MODE: Credentials summary or optional customization ── */
                <div className="space-y-3">
                  {!provCustomizeCredentials ? (
                    <div className="rounded-lg border border-border bg-muted/40 p-3 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0">
                          <ShieldCheck className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-foreground">Tài khoản & mật khẩu cPanel tự động</div>
                          <div className="text-[11px] text-muted-foreground leading-relaxed">
                            WHM sẽ tự sinh username & mật khẩu ngẫu nhiên an toàn. Bạn có thể xem lại trong chi tiết sau khi tạo.
                          </div>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setProvCustomizeCredentials(true)}
                        className="h-8 text-xs shrink-0 ml-2"
                      >
                        Tùy biến
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-border bg-card p-3 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-foreground">Tùy biến tài khoản & mật khẩu cPanel</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setProvCustomizeCredentials(false)
                            setProvUsername("")
                            setProvPassword("")
                          }}
                          className="h-7 text-xs text-muted-foreground hover:text-foreground"
                        >
                          Để tự sinh ngẫu nhiên
                        </Button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium">Tài khoản cPanel</label>
                          <Input
                            placeholder="Tự tạo theo domain nếu để trống"
                            value={provUsername}
                            onChange={(e) => setProvUsername(e.target.value.toLowerCase().trim())}
                            className="font-mono text-xs"
                            maxLength={16}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-medium">Mật khẩu cPanel</label>
                            <button
                              type="button"
                              onClick={() => setProvPassword(generateRandomPassword())}
                              className="text-[11px] text-primary hover:underline flex items-center gap-1"
                            >
                              <Sparkles className="h-3 w-3" />
                              Tạo ngẫu nhiên
                            </button>
                          </div>
                          <Input
                            placeholder="Tự sinh nếu để trống"
                            value={provPassword}
                            onChange={(e) => setProvPassword(e.target.value)}
                            className="font-mono text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Months, Price & Status for Auto Mode */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Thời hạn (Tháng)</label>
                      <Input
                        type="number"
                        min={1}
                        max={120}
                        value={provMonths}
                        onChange={(e) => setProvMonths(Number(e.target.value) || 1)}
                        className="text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Đơn giá tuỳ chỉnh (VNĐ)</label>
                      <Input
                        type="number"
                        placeholder="Theo gói"
                        value={provPrice !== undefined ? provPrice : ""}
                        onChange={(e) =>
                          setProvPrice(e.target.value ? Number(e.target.value) : undefined)
                        }
                        className="text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Trạng thái ban đầu</label>
                      <select
                        value={provStatus}
                        onChange={(e) => setProvStatus(e.target.value as any)}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                      >
                        <option value="active">Hoạt động (Active)</option>
                        <option value="pending">Chờ xử lý (Pending)</option>
                        <option value="suspended">Tạm dừng (Suspended)</option>
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                /* ── MANUAL MODE: Mandatory existing server info & credentials ── */
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      <HardDrive className="h-4 w-4" />
                      <span>Thông số máy chủ & tài khoản đã có sẵn (* Bắt buộc)</span>
                    </div>

                    {/* IP máy chủ & Tài khoản quản trị máy chủ */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium">IP máy chủ (*)</label>
                        <Input
                          placeholder="vd: 103.56.160.10"
                          value={provServerIp}
                          onChange={(e) => setProvServerIp(e.target.value.trim())}
                          className="font-mono text-sm bg-background"
                        />
                        <p className="text-[11px] text-muted-foreground">Địa chỉ IP nơi lưu trữ tài khoản Hosting</p>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium">Tài khoản máy chủ (*)</label>
                        <Input
                          placeholder="root hoặc tên reseller"
                          value={provAccountServer}
                          onChange={(e) => setProvAccountServer(e.target.value.trim())}
                          className="font-mono text-sm bg-background"
                        />
                        <p className="text-[11px] text-muted-foreground">Tài khoản quản trị server (root hoặc reseller)</p>
                      </div>
                    </div>

                    {/* Tài khoản cPanel & Mật khẩu cPanel */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium">Tài khoản Hosting cPanel (*)</label>
                        <Input
                          placeholder="vd: cpaneluser"
                          value={provUsername}
                          onChange={(e) => setProvUsername(e.target.value.toLowerCase().trim())}
                          className="font-mono text-sm bg-background"
                          maxLength={16}
                        />
                        <p className="text-[11px] text-muted-foreground">Username đã tồn tại trên cPanel</p>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium">Mật khẩu Hosting cPanel (*)</label>
                        <Input
                          type="password"
                          placeholder="Mật khẩu cPanel"
                          value={provPassword}
                          onChange={(e) => setProvPassword(e.target.value)}
                          className="font-mono text-sm bg-background"
                        />
                        <p className="text-[11px] text-muted-foreground">Mật khẩu cPanel của tài khoản đã tồn tại</p>
                      </div>
                    </div>
                  </div>

                  {/* Price & Status for Manual Mode */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Đơn giá tuỳ chỉnh (VNĐ)</label>
                      <Input
                        type="number"
                        placeholder="Theo gói"
                        value={provPrice !== undefined ? provPrice : ""}
                        onChange={(e) =>
                          setProvPrice(e.target.value ? Number(e.target.value) : undefined)
                        }
                        className="text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Trạng thái ban đầu</label>
                      <select
                        value={provStatus}
                        onChange={(e) => setProvStatus(e.target.value as any)}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                      >
                        <option value="active">Hoạt động (Active)</option>
                        <option value="pending">Chờ xử lý (Pending)</option>
                        <option value="suspended">Tạm dừng (Suspended)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                disabled={
                  !provSelectedUser ||
                  !provPackageId ||
                  !provDomain ||
                  (provMode === "manual" && (!provServerIp.trim() || !provUsername.trim() || !provPassword.trim())) ||
                  provisionMutation.isPending
                }
                onClick={() => {
                  provisionMutation.mutate({
                    userId: provSelectedUser.id,
                    packageId: provPackageId,
                    whmServerId: provMode === "auto" ? (provWhmServerId || undefined) : undefined,
                    domain: provDomain,
                    username: provUsername.trim() || undefined,
                    password: provPassword.trim() || undefined,
                    serverIp: provMode === "manual" ? provServerIp.trim() : undefined,
                    accountServer: provMode === "manual" ? provAccountServer.trim() : undefined,
                    months: provMonths,
                    price: provPrice,
                    status: provStatus,
                    mode: provMode,
                  })
                }}
              >
                {provMode === "auto" ? (
                  <>
                    <Sparkles className="h-4 w-4 mr-1.5" />
                    {provisionMutation.isPending ? "Đang kết nối WHM tạo Hosting..." : "Khởi tạo Hosting tự động trên WHM"}
                  </>
                ) : (
                  <>
                    <HardDrive className="h-4 w-4 mr-1.5" />
                    {provisionMutation.isPending ? "Đang lưu CSDL..." : "Lưu đơn hàng Hosting thủ công"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Chuyển quyền sở hữu (Transfer Owner) */}
      {dialogType === "transfer" && activeItem && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-indigo-600">
                <ArrowRightLeft className="h-5 w-5" />
                Chuyển quyền sở hữu Hosting
              </DialogTitle>
              <DialogDescription>
                Chuyển hosting <strong>{activeItem.domainName}</strong> sang một tài khoản khách hàng khác trong hệ thống.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="p-3 rounded-lg border bg-muted/40 space-y-1">
                <div className="text-xs text-muted-foreground">Chủ sở hữu hiện tại:</div>
                <div className="font-semibold text-sm text-foreground">
                  {activeItem.user?.username || "Ẩn danh"}
                </div>
                <div className="text-xs text-muted-foreground">{activeItem.user?.email || "—"}</div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium">Chọn chủ sở hữu mới (*)</label>
                {transferSelectedUser ? (
                  <div className="flex items-center justify-between p-3 rounded-lg border bg-primary/5 border-primary/30">
                    <div>
                      <div className="font-semibold text-sm text-foreground">
                        {transferSelectedUser.username}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {transferSelectedUser.email}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setTransferSelectedUser(null)}
                      className="h-8 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Đổi user
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Tìm username, email mới..."
                        value={transferUserSearch}
                        onChange={(e) => setTransferUserSearch(e.target.value)}
                        className="pl-9 text-sm"
                      />
                    </div>
                    {transferUserQuery.data && transferUserQuery.data.length > 0 && (
                      <div className="max-h-40 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md space-y-1">
                        {transferUserQuery.data.map((u: any) => (
                          <div
                            key={u.id}
                            onClick={() => {
                              setTransferSelectedUser(u)
                              setTransferUserSearch("")
                            }}
                            className="flex items-center justify-between p-2 rounded hover:bg-muted/60 cursor-pointer text-xs"
                          >
                            <span className="font-medium text-foreground">{u.username}</span>
                            <span className="text-muted-foreground">{u.email}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                disabled={!transferSelectedUser || updateMutation.isPending}
                onClick={() => {
                  updateMutation.mutate({
                    id: activeItem.id,
                    userId: transferSelectedUser.id,
                  })
                }}
              >
                {updateMutation.isPending ? "Đang chuyển..." : "Xác nhận chuyển giao"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Đổi mật khẩu hàng loạt (Bulk Password) */}
      {dialogType === "bulkPassword" && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-blue-600">
                <Key className="h-5 w-5" />
                Đổi mật khẩu {selectedIds.length} Hosting
              </DialogTitle>
              <DialogDescription>
                Mật khẩu mới sẽ được cập nhật đồng thời lên máy chủ WHM và cơ sở dữ liệu.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer text-sm">
                  <input
                    type="radio"
                    name="bulkPassMode"
                    checked={bulkPassMode === "random"}
                    onChange={() => setBulkPassMode("random")}
                    className="h-4 w-4 text-primary"
                  />
                  <span>Tự động tạo mật khẩu ngẫu nhiên cho từng hosting</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-sm">
                  <input
                    type="radio"
                    name="bulkPassMode"
                    checked={bulkPassMode === "custom"}
                    onChange={() => setBulkPassMode("custom")}
                    className="h-4 w-4 text-primary"
                  />
                  <span>Đặt chung một mật khẩu cho tất cả</span>
                </label>
              </div>

              {bulkPassMode === "custom" && (
                <div className="space-y-1.5 pt-2">
                  <label className="text-sm font-medium">Nhập mật khẩu mới (*)</label>
                  <Input
                    placeholder="Tối thiểu 8 ký tự"
                    value={bulkCustomPass}
                    onChange={(e) => setBulkCustomPass(e.target.value)}
                    className="font-mono text-sm"
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                disabled={
                  bulkChangePasswordMutation.isPending ||
                  (bulkPassMode === "custom" && bulkCustomPass.trim().length < 6)
                }
                onClick={() => {
                  bulkChangePasswordMutation.mutate({
                    ids: selectedIds,
                    password: bulkPassMode === "custom" ? bulkCustomPass.trim() : undefined,
                  })
                }}
              >
                {bulkChangePasswordMutation.isPending ? "Đang xử lý..." : "Xác nhận đổi mật khẩu"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Xoá hàng loạt (Bulk Delete) */}
      {dialogType === "bulkDelete" && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-rose-600">
                <Trash2 className="h-5 w-5" />
                Xoá hàng loạt {selectedIds.length} Hosting
              </DialogTitle>
              <DialogDescription>
                Bạn sắp chuyển {selectedIds.length} Hosting đã chọn sang trạng thái Đã xoá. Bản ghi lịch sử vẫn được giữ trong database.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-sm">
              <label className="flex items-start gap-2.5 cursor-pointer rounded-lg border p-3 hover:bg-muted/50">
                <Checkbox
                  checked={bulkDeleteOnServer}
                  onCheckedChange={(c) => setBulkDeleteOnServer(!!c)}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-foreground block">
                    Xoá luôn tài khoản cPanel trên máy chủ WHM
                  </span>
                  <span className="text-xs text-muted-foreground">
WHM sẽ xoá tài khoản cPanel cùng dữ liệu hosting trên máy chủ. Bản ghi lịch sử trên website vẫn được giữ.
                  </span>
                </div>
              </label>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                variant="destructive"
                disabled={bulkDeleteMutation.isPending}
                onClick={() => {
                  bulkDeleteMutation.mutate({
                    ids: selectedIds,
                    deleteOnServer: bulkDeleteOnServer,
                  })
                }}
              >
                {bulkDeleteMutation.isPending ? "Đang xoá..." : "Xác nhận xoá"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Chi tiết & menu thao tác */}
      {dialogType === "detail" && activeItem && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-primary" />
                Quản lý Hosting: {activeItem.domainName}
              </DialogTitle>
              <DialogDescription>
                Mã đơn hàng: #{activeItem.orderId || activeItem.id} — Khách hàng:{" "}
                {activeItem.user?.username || "Ẩn danh"}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-sm">
              {/* Credentials & Access */}
              <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
                <div className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">
                  Thông tin kết nối cPanel
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-muted-foreground">Tài khoản:</span>{" "}
                    <strong className="font-mono">{activeItem.username || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Mật khẩu:</span>{" "}
                    <strong className="font-mono">{activeItem.password || "—"}</strong>
                  </div>
                  <div className="col-span-2">
                    <span className="text-muted-foreground">Server IP:</span>{" "}
                    <strong className="font-mono">{activeItem.serverIp || activeItem.server?.host || "—"}</strong>
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-2">
                  <Button
                    size="sm"
                    className="w-full text-xs gap-1.5"
                    onClick={() => handleCpanelSSO(activeItem)}
                    disabled={isSSOLoading === activeItem.id}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Đăng nhập cPanel qua SSO
                  </Button>
                </div>
              </div>

              {/* Service Details */}
              <div className="grid grid-cols-2 gap-2 text-xs border rounded-lg p-3 bg-card">
                <div>
                  <span className="text-muted-foreground">Gói Hosting:</span>
                  <div className="font-medium mt-0.5">{activeItem.package?.name || (activeItem as any).packageName || activeItem.packageId}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Máy chủ WHM:</span>
                  <div className="font-medium mt-0.5">{activeItem.server?.name || (activeItem as any).serverName || activeItem.serverIp || "Chưa gắn"}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Ngày bắt đầu:</span>
                  <div className="font-medium mt-0.5">{formatDate(activeItem.startDate)}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Hạn sử dụng:</span>
                  <div className="font-medium mt-0.5">{formatDate(activeItem.endDate)}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Giá / Tháng:</span>
                  <div className="font-medium mt-0.5">{formatPrice(activeItem.price)}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Tổng tiền đơn hàng:</span>
                  <div className="font-medium mt-0.5 text-emerald-600 font-semibold">
                    {formatPrice(activeItem.total)}
                  </div>
                </div>
              </div>

              {/* Quick Actions List */}
              <div className="space-y-1 pt-1">
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                  Thao tác nhanh
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    className="justify-start text-xs h-9"
                    onClick={() => handleOpenAction(activeItem, "password")}
                  >
                    <Key className="mr-2 h-3.5 w-3.5 text-amber-600" />
                    Đổi mật khẩu
                  </Button>

                  <Button
                    variant="outline"
                    className="justify-start text-xs h-9"
                    onClick={() => handleOpenAction(activeItem, "domain")}
                  >
                    <Globe className="mr-2 h-3.5 w-3.5 text-emerald-600" />
                    Đổi tên miền
                  </Button>

                  <Button
                    variant="outline"
                    className="justify-start text-xs h-9"
                    onClick={() => handleOpenAction(activeItem, "package")}
                  >
                    <Layers className="mr-2 h-3.5 w-3.5 text-purple-600" />
                    Nâng / hạ gói
                  </Button>

                  <Button
                    variant="outline"
                    className="justify-start text-xs h-9"
                    onClick={() => handleOpenAction(activeItem, "transfer")}
                  >
                    <ArrowRightLeft className="mr-2 h-3.5 w-3.5 text-indigo-600" />
                    Chuyển sở hữu
                  </Button>

                  <Button
                    variant="outline"
                    className="justify-start text-xs h-9"
                    onClick={() => handleSyncWhm(activeItem)}
                  >
                    <RefreshCw className="mr-2 h-3.5 w-3.5 text-cyan-600" />
                    Đồng bộ WHM
                  </Button>

                  <Link href={`/adminPanel/hosting/history/edit/${activeItem.id}`} className="w-full">
                    <Button variant="outline" className="w-full justify-start text-xs h-9">
                      <Edit className="mr-2 h-3.5 w-3.5 text-blue-600" />
                      Trang sửa chi tiết
                    </Button>
                  </Link>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Đóng
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Đổi mật khẩu hosting đơn lẻ */}
      {dialogType === "password" && activeItem && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Key className="h-5 w-5 text-amber-500" />
                Đổi mật khẩu Hosting
              </DialogTitle>
              <DialogDescription>
                Tài khoản <strong>{activeItem.username}</strong> ({activeItem.domainName}).
                Mật khẩu mới sẽ được cập nhật đồng thời lên máy chủ WHM.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Mật khẩu mới</label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateRandomPassword())}
                    className="text-xs text-primary hover:underline flex items-center gap-1"
                  >
                    <Sparkles className="h-3 w-3" />
                    Tạo ngẫu nhiên
                  </button>
                </div>
                <Input
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nhập mật khẩu mới..."
                  className="font-mono text-sm"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                disabled={!newPassword || actionMutation.isPending}
                onClick={() => {
                  actionMutation.mutate({
                    id: activeItem.id,
                    action: "changePassword",
                    data: { password: newPassword },
                  })
                }}
              >
                {actionMutation.isPending ? "Đang cập nhật..." : "Xác nhận đổi mật khẩu"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Đổi tên miền */}
      {dialogType === "domain" && activeItem && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Globe className="h-5 w-5 text-emerald-500" />
                Thay đổi tên miền chính
              </DialogTitle>
              <DialogDescription>
                Đổi domain cho tài khoản cPanel <strong>{activeItem.username}</strong>. WHM sẽ cập nhật vhost tương ứng.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Tên miền mới</label>
                <Input
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="tenmienmoi.com"
                  className="font-mono text-sm"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                disabled={!newDomain || newDomain === activeItem.domainName || actionMutation.isPending}
                onClick={() => {
                  actionMutation.mutate({
                    id: activeItem.id,
                    action: "changeDomain",
                    data: { domain: newDomain },
                  })
                }}
              >
                {actionMutation.isPending ? "Đang xử lý..." : "Xác nhận đổi tên miền"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Đổi gói dịch vụ */}
      {dialogType === "package" && activeItem && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-purple-500" />
                Thay đổi gói dịch vụ Hosting
              </DialogTitle>
              <DialogDescription>
                Chuyển đổi gói lưu trữ cho tài khoản <strong>{activeItem.username}</strong>.
                WHM sẽ nâng/hạ hạn mức dung lượng và băng thông tương ứng.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Chọn gói Hosting mới</label>
                <select
                  value={newPackageId}
                  onChange={(e) => setNewPackageId(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">-- Chọn gói mới --</option>
                  {packagesList.map((pkg: any) => (
                    <option key={pkg.id || pkg.legacyId} value={pkg.legacyId || pkg.id}>
                      {pkg.name} ({pkg.package_name || pkg.legacyId})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                disabled={!newPackageId || updateMutation.isPending}
                onClick={() => {
                  updateMutation.mutate({
                    id: activeItem.id,
                    packageId: newPackageId,
                    syncToCpanel: true,
                  })
                }}
              >
                {updateMutation.isPending ? "Đang áp dụng..." : "Áp dụng gói mới"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Tạm dừng hosting */}
      {dialogType === "suspend" && activeItem && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-amber-600 flex items-center gap-2">
                <PauseCircle className="h-5 w-5" />
                Tạm dừng dịch vụ Hosting
              </DialogTitle>
              <DialogDescription>
                Trang web của khách hàng <strong>{activeItem.domainName}</strong> sẽ tạm ngưng hoạt động.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Lý do tạm dừng</label>
                <Input
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Vi phạm điều khoản / Hết hạn thanh toán..."
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                variant="destructive"
                disabled={actionMutation.isPending}
                onClick={() => {
                  actionMutation.mutate({
                    id: activeItem.id,
                    action: "suspend",
                    data: { reason: suspendReason },
                  })
                }}
              >
                {actionMutation.isPending ? "Đang tạm dừng..." : "Xác nhận tạm dừng"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* DIALOG: Xóa hosting đơn lẻ */}
      {dialogType === "delete" && activeItem && (
        <Dialog open={true} onOpenChange={closeDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-rose-600 flex items-center gap-2">
                <Trash2 className="h-5 w-5" />
                Xác nhận xoá Hosting
              </DialogTitle>
              <DialogDescription>
                Bạn sắp chuyển Hosting <strong>{activeItem.domainName}</strong> (User: {activeItem.username}) sang trạng thái Đã xoá. Bản ghi lịch sử vẫn được giữ trong database.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-sm">
              <label className="flex items-start gap-2.5 cursor-pointer rounded-lg border p-3 hover:bg-muted/50">
                <Checkbox
                  checked={deleteOnServer}
                  onCheckedChange={(c) => setDeleteOnServer(!!c)}
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-foreground block">
                    Xoá luôn tài khoản cPanel trên máy chủ WHM
                  </span>
                  <span className="text-xs text-muted-foreground">
WHM sẽ xoá tài khoản cPanel cùng dữ liệu hosting trên máy chủ. Bản ghi lịch sử trên website vẫn được giữ.
                  </span>
                </div>
              </label>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button
                variant="destructive"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  deleteMutation.mutate({
                    id: activeItem.id,
                    deleteOnServer,
                  })
                }}
              >
                {deleteMutation.isPending ? "Đang xoá..." : "Xác nhận xoá"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

export default AdminHostingHistoryClient

