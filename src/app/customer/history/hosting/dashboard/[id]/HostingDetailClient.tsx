"use client"

import { useState, useEffect, useCallback, useRef, useMemo } from "react"
import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { CustomerShell } from "@/components/customer/customer-shell"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Progress } from "@/components/ui/progress"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "react-hot-toast"
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  Server,
  AlertTriangle,
  HardDrive,
  User,
  Calendar,
  CreditCard,
  Globe,
  Key,
  Mail,
  Settings,
  Share2,
  MessageSquare,
  Database,
  Folder,
  BarChart3,
  Clock,
  ShieldAlert,
  UserCheck,
  Wrench,
  Layers,
  Network,
  RotateCcw,
  CheckCircle2,
  Info,
  ShieldCheck,
  ArrowUpRight,
  TrendingUp,
  Shield,
  Tag,
} from "lucide-react"

// Formatting helpers
function formatVnd(amount: number): string {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount)
}

function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "—"
  try {
    return new Date(date).toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
  } catch {
    return String(date)
  }
}

function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes || bytes <= 0) return "0 MB"
  const k = 1024
  const sizes = ["Bytes", "KB", "MB", "GB", "TB"]
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`
}

function getStatusBadge(statusStr: string) {
  const s = String(statusStr || "").toLowerCase().trim()
  if (/(?:^|[_-])(delete(?:d)?|removed|cancel(?:led)?|da-huy)(?:$|[_-])/.test(s)) {
    return {
      label: "Đã hủy",
      badgeClass: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    }
  }
  if (/(?:^|[_-])(suspend(?:ed)?|lock(?:ed)?|tam-dung|khoa)(?:$|[_-])/.test(s)) {
    return {
      label: "Tạm khóa",
      badgeClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
    }
  }
  if (/(?:^|[_-])(expired|het-han)(?:$|[_-])/.test(s)) {
    return {
      label: "Hết hạn",
      badgeClass: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20",
    }
  }
  if (/(?:^|[_-])(active|running|hoat-dong)(?:$|[_-])/.test(s)) {
    return {
      label: "Đang hoạt động",
      badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    }
  }
  return {
    label: statusStr || "Chờ xử lý",
    badgeClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  }
}

function generateRandomPassword(length = 14): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+"
  let result = ""
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

type DialogType =
  | "renew"
  | "upgrade"
  | "password"
  | "reinstall"
  | null

export function HostingDetailClient({ id }: { id: string }) {
  const trpc = useTRPC()
  const qc = useQueryClient()

  // Queries
  const hostingQuery = useQuery({
    ...trpc.hosting.dashboardDetail.queryOptions({ id }),
    refetchInterval: (query) => {
      const data = query.state.data as any
      return data?.status === "pending" || data?.provisioningState === "queued" ? 3000 : false
    },
  })
  const packagesQuery = useQuery(trpc.hosting.packages.queryOptions())

  const hosting = hostingQuery.data as any
  const packages = (packagesQuery.data || []) as any[]

  // Canonicalize URL to MongoDB _id if accessed via legacyId or domain
  useEffect(() => {
    if (hosting?.id && id !== hosting.id && typeof window !== "undefined") {
      window.history.replaceState(null, "", `/customer/history/hosting/dashboard/${hosting.id}`)
    }
  }, [hosting?.id, id])

  // Local UI state
  const [showPassword, setShowPassword] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [activeDialog, setActiveDialog] = useState<DialogType>(null)
  const [activeTab, setActiveTab] = useState("tools")

  // Resource metrics state. Unknown is kept separate from a real 0 MB reading.
  const [resources, setResources] = useState<{
    diskUsed: number
    diskUsedKnown: boolean
    diskLimit: number
    diskLimitKnown: boolean
    diskPercent: number
    bwUsed: number
    bwUsedKnown: boolean
    bwLimit: number
    bwLimitKnown: boolean
    bwPercent: number
    updatedAt: string | null
  }>({
    diskUsed: 0,
    diskUsedKnown: false,
    diskLimit: (hosting?.diskMb || 0) * 1024 * 1024,
    diskLimitKnown: Number(hosting?.diskMb || 0) > 0,
    diskPercent: 0,
    bwUsed: 0,
    bwUsedKnown: false,
    bwLimit: (hosting?.bandwidthGb && hosting.bandwidthGb < 100000) ? hosting.bandwidthGb * 1024 * 1024 * 1024 : 0,
    bwLimitKnown: Boolean(hosting?.bandwidthGb && hosting.bandwidthGb < 100000),
    bwPercent: 0,
    updatedAt: null,
  })
  const [resourceLoading, setResourceLoading] = useState(false)

  // Đồng bộ giới hạn theo gói trong lúc chờ dữ liệu thật từ WHM/cPanel.
  useEffect(() => {
    if (hosting) {
      setResources((prev) => ({
        ...prev,
        diskLimit: prev.diskLimitKnown ? prev.diskLimit : (hosting.diskMb || 0) * 1024 * 1024,
        diskLimitKnown: prev.diskLimitKnown || Number(hosting.diskMb || 0) > 0,
        bwLimit:
          prev.bwLimitKnown
            ? prev.bwLimit
            : hosting.bandwidthGb && hosting.bandwidthGb < 100000
              ? hosting.bandwidthGb * 1024 * 1024 * 1024
              : 0,
        bwLimitKnown: prev.bwLimitKnown || Boolean(hosting.bandwidthGb && hosting.bandwidthGb < 100000),
      }))
    }
  }, [hosting?.diskMb, hosting?.bandwidthGb])

  // Dialog Form states
  const [renewMonths, setRenewMonths] = useState(1)
  const [renewCoupon, setRenewCoupon] = useState("")
  const [renewCouponApplied, setRenewCouponApplied] = useState<{
    code: string
    discount: number
    discountAmount: number
  } | null>(null)
  const validateCouponMutation = useMutation(trpc.hosting.validateCoupon.mutationOptions())

  const renewCycles = useMemo(() => {
    if (hosting?.renewalCycles && hosting.renewalCycles.length > 0) {
      return hosting.renewalCycles
    }
    const baseMonthly = Number(
      hosting?.monthlyPrice ||
      (hosting?.month && hosting?.month > 0 && hosting?.price
        ? Math.round(Number(hosting.price) / Number(hosting.month))
        : hosting?.price || hosting?.total || 0)
    )
    return [
      { months: 1, label: "1 Tháng", price: baseMonthly * 1, discountPercent: 0 },
      { months: 3, label: "3 Tháng", price: baseMonthly * 3, discountPercent: 0 },
      { months: 6, label: "6 Tháng", price: baseMonthly * 6, discountPercent: 0 },
      { months: 12, label: "12 Tháng", price: baseMonthly * 12, discountPercent: 0 },
    ]
  }, [hosting])

  const selectedCycle = renewCycles.find((c: any) => c.months === renewMonths) || renewCycles[0]
  const renewBaseAmount = selectedCycle?.price ?? 0
  const renewDiscountAmount = renewCouponApplied
    ? Math.min(renewBaseAmount, Math.round((renewBaseAmount * renewCouponApplied.discount) / 100))
    : 0
  const renewFinalAmount = Math.max(0, renewBaseAmount - renewDiscountAmount)

  const handleApplyRenewCoupon = async () => {
    const code = renewCoupon.trim()
    if (!code) {
      toast.error("Vui lòng nhập mã giảm giá")
      return
    }
    try {
      const res = await validateCouponMutation.mutateAsync({
        code,
        orderAmount: renewBaseAmount,
        scope: "hosting",
        action: "renewal",
      })
      if (res && ((res as any).valid || res.code)) {
        setRenewCouponApplied({
          code: res.code,
          discount: res.discount,
          discountAmount: res.discountAmount,
        })
        toast.success(`Áp dụng mã ${res.code} (-${res.discount}%) thành công!`)
      } else {
        toast.error("Mã giảm giá không hợp lệ")
      }
    } catch (err: any) {
      toast.error(err.message || "Không thể áp dụng mã giảm giá")
    }
  }
  const [selectedUpgradePkg, setSelectedUpgradePkg] = useState("")

  const currentHostingStats = useMemo(() => {
    if (!hosting) return null
    const now = new Date()
    const endDate = hosting.endDate ? new Date(hosting.endDate) : now
    const daysRemaining = Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
    const oldMonthlyPrice = Number(
      hosting.monthlyPrice ||
      (hosting.month && hosting.month > 0 && hosting.price ? Math.round(Number(hosting.price) / Number(hosting.month)) : hosting.price || 0)
    )
    const oldDailyPrice = oldMonthlyPrice / 30
    const oldSurplus = Math.round(oldDailyPrice * daysRemaining)
    return {
      daysRemaining,
      oldMonthlyPrice,
      oldDailyPrice,
      oldSurplus,
      endDate,
    }
  }, [hosting])

  const upgradeQuote = useMemo(() => {
    if (!selectedUpgradePkg || !hosting || !currentHostingStats) return null
    const targetPkg = packages.find(
      (p: any) => String(p.id) === String(selectedUpgradePkg) || String(p.legacyId) === String(selectedUpgradePkg)
    )
    if (!targetPkg) return null

    const { daysRemaining, oldMonthlyPrice, oldDailyPrice, oldSurplus } = currentHostingStats
    const now = new Date()
    const newMonthlyPrice = Number(targetPkg.price || 0)
    const isDowngrade = newMonthlyPrice < oldMonthlyPrice

    let upgradeFee = 0
    let newDaysRemaining = 0
    let newEndDate: Date

    if (isDowngrade) {
      const newDailyPrice = newMonthlyPrice > 0 ? newMonthlyPrice / 30 : (oldDailyPrice || 1)
      newDaysRemaining = Math.max(1, Math.round(oldSurplus / newDailyPrice))
      newEndDate = new Date(now.getTime() + newDaysRemaining * 24 * 60 * 60 * 1000)
      upgradeFee = 0
    } else {
      const newPackageCost = newMonthlyPrice * 1
      upgradeFee = Math.max(0, newPackageCost - oldSurplus)
      newDaysRemaining = 30
      newEndDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    }

    return {
      targetPkg,
      isDowngrade,
      daysRemaining,
      oldMonthlyPrice,
      newMonthlyPrice,
      oldDailyPrice,
      oldSurplus,
      upgradeFee,
      newDaysRemaining,
      newEndDate,
    }
  }, [selectedUpgradePkg, hosting, packages, currentHostingStats])
  const [newPassword, setNewPassword] = useState("")
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [newDomain, setNewDomain] = useState("")
  const [addonDomain, setAddonDomain] = useState("")
  const [subdomainPrefix, setSubdomainPrefix] = useState("")
  const [cronMinute, setCronMinute] = useState(15)
  const [cronCommand, setCronCommand] = useState("")
  const [ipActionType, setIpActionType] = useState<"block" | "unblock">("block")
  const [ipAddress, setIpAddress] = useState("")
  const [transferEmail, setTransferEmail] = useState("")
  const [reinstallConfirm, setReinstallConfirm] = useState(false)

  // Service action mutation
  const actionMutation = useMutation(
    trpc.hosting.action.mutationOptions({
      onSuccess: async (result: any) => {
        if (result?.silent) {
          await qc.invalidateQueries()
          return
        }
        if (result.url) {
          toast.success("Mở phiên đăng nhập cPanel thành công!")
          window.open(result.url, "_blank")
          return
        }
        toast.success(result.message || "Thao tác thành công!")
        setActiveDialog(null)
        await qc.invalidateQueries()
      },
      onError: (error: any) => {
        let msg = error?.message || "Đã xảy ra lỗi khi thực hiện thao tác"
        if (typeof msg === "string" && (msg.includes("<!DOCTYPE") || msg.includes("<html") || msg.includes("Unexpected token '<'"))) {
          msg = "Máy chủ hosting phản hồi lỗi không đúng định dạng. Vui lòng kiểm tra lại cấu hình WHM/cPanel."
        }
        toast.error(msg)
      },
    })
  )

  // Copy helper
  const copyToClipboard = (text: string, key: string) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    toast.success(`Đã sao chép: ${key}`)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  // SSO Login to cPanel
  const handleCpanelLogin = (app?: string) => {
    actionMutation.mutate({
      type: "hosting",
      id,
      action: "cpanelLogin",
      data: app ? { app } : {},
    })
  }

  // Refresh resource stats
  const refreshResources = useCallback(
    async (showToast = true) => {
      setResourceLoading(true)
      try {
        const res: any = await actionMutation.mutateAsync({
          type: "hosting",
          id,
          action: "usageStats",
          data: {},
        })

        const stats = res?.stats ?? {}
        const diskKnown = stats.diskKnown === true || typeof stats.diskUsedBytes === "number"
        const bandwidthKnown = stats.bandwidthKnown === true || typeof stats.bwUsedBytes === "number"
        const diskLimitKnown = stats.diskLimitKnown === true || Number(hosting?.diskMb || 0) > 0
        const bandwidthLimitKnown = stats.bandwidthLimitKnown === true || Boolean(hosting?.bandwidthGb && hosting.bandwidthGb < 100000)
        const diskUsed = diskKnown ? Math.max(0, Number(stats.diskUsedBytes) || 0) : 0
        const bandwidthUsed = bandwidthKnown ? Math.max(0, Number(stats.bwUsedBytes) || 0) : 0
        const diskLimit = stats.diskLimitKnown === true
          ? Math.max(0, Number(stats.diskLimitBytes) || 0)
          : (hosting?.diskMb || 0) * 1024 * 1024
        const bandwidthLimit = stats.bandwidthLimitKnown === true
          ? Math.max(0, Number(stats.bwLimitBytes) || 0)
          : hosting?.bandwidthGb && hosting.bandwidthGb < 100000
            ? hosting.bandwidthGb * 1024 * 1024 * 1024
            : 0

        setResources((previous) => {
          const nextDiskUsed = diskKnown ? diskUsed : previous.diskUsed
          const nextDiskLimit = diskLimitKnown ? diskLimit : previous.diskLimit
          const nextBandwidthUsed = bandwidthKnown ? bandwidthUsed : previous.bwUsed
          const nextBandwidthLimit = bandwidthLimitKnown ? bandwidthLimit : previous.bwLimit
          const nextDiskUsedKnown = diskKnown || previous.diskUsedKnown
          const nextBandwidthUsedKnown = bandwidthKnown || previous.bwUsedKnown
          const nextDiskLimitKnown = diskLimitKnown || previous.diskLimitKnown
          const nextBandwidthLimitKnown = bandwidthLimitKnown || previous.bwLimitKnown
          return {
            diskUsed: nextDiskUsed,
            diskUsedKnown: nextDiskUsedKnown,
            diskLimit: nextDiskLimit,
            diskLimitKnown: nextDiskLimitKnown,
            diskPercent: nextDiskLimit > 0 && nextDiskUsedKnown
              ? Math.min(100, Math.round((nextDiskUsed / nextDiskLimit) * 100))
              : 0,
            bwUsed: nextBandwidthUsed,
            bwUsedKnown: nextBandwidthUsedKnown,
            bwLimit: nextBandwidthLimit,
            bwLimitKnown: nextBandwidthLimitKnown,
            bwPercent: nextBandwidthLimit > 0 && nextBandwidthUsedKnown
              ? Math.min(100, Math.round((nextBandwidthUsed / nextBandwidthLimit) * 100))
              : 0,
            updatedAt: diskKnown || bandwidthKnown ? new Date().toLocaleTimeString("vi-VN") : previous.updatedAt,
          }
        })

        if (showToast) {
          if (diskKnown && bandwidthKnown) {
            toast.success("Đã đồng bộ thông số tài nguyên từ WHM/cPanel!")
          } else {
            toast.error("WHM/cPanel chưa trả đủ số liệu tài nguyên. Dữ liệu cũ được giữ nguyên, vui lòng thử lại.")
          }
        }
      } catch {
        // Mutation hiển thị lỗi kết nối; không ghi đè số liệu gần nhất bằng 0.
      } finally {
        setResourceLoading(false)
      }
    },
    [actionMutation, id, hosting?.diskMb, hosting?.bandwidthGb]
  )

  // Auto-fetch resource stats on mount if hosting is active
  const initialFetchDone = useRef(false)
  useEffect(() => {
    if (hosting && hosting.status === "active" && !initialFetchDone.current) {
      initialFetchDone.current = true
      refreshResources(false)
    }
  }, [hosting, refreshResources])

  // Auto renew toggle
  const handleToggleAutoRenew = (enabled: boolean) => {
    actionMutation.mutate({
      type: "hosting",
      id,
      action: "autoRenew",
      data: { enabled },
    })
  }

  // Loading Skeleton
  if (hostingQuery.isLoading) {
    return (
      <CustomerShell>
        <div className="space-y-6 pb-12">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-24 rounded-lg" />
            <Skeleton className="h-6 w-48" />
          </div>
          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-2">
                <Skeleton className="h-7 w-56" />
                <Skeleton className="h-4 w-40" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-10 w-36 rounded-lg" />
                <Skeleton className="h-10 w-28 rounded-lg" />
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        </div>
      </CustomerShell>
    )
  }

  // Not found or error state
  if (!hosting || hostingQuery.isError) {
    return (
      <CustomerShell>
        <div className="space-y-6 py-16 text-center max-w-xl mx-auto">
          <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold">Không tìm thấy thông tin Hosting</h2>
          <p className="text-muted-foreground text-sm">
            Dịch vụ Hosting này không tồn tại hoặc bạn không có quyền truy cập.
          </p>
          <Button asChild variant="outline">
            <Link href="/customer/history/hosting">
              <ArrowLeft className="mr-2 h-4 w-4" /> Quay lại danh sách Hosting
            </Link>
          </Button>
        </div>
      </CustomerShell>
    )
  }

  const statusBadge = getStatusBadge(hosting.status)
  const isSuspendedOrExpired = hosting.status === "suspended" || hosting.status === "expired"
  const isProvisioning = hosting.status === "pending" || hosting.provisioningState === "queued"

  return (
    <CustomerShell>
      <div className="space-y-6 pb-12">
        {/* Navigation Breadcrumb */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link
              href="/customer/history/hosting"
              className="hover:text-foreground transition-colors flex items-center gap-1 font-medium"
            >
              <ArrowLeft className="h-4 w-4" /> Danh sách Hosting
            </Link>
            <span>/</span>
            <span className="text-foreground font-semibold truncate max-w-[200px] sm:max-w-none">
              {hosting.domain || "Hosting"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => qc.invalidateQueries()}
              disabled={hostingQuery.isFetching}
              className="gap-1.5 h-8 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${hostingQuery.isFetching ? "animate-spin" : ""}`} />
              Làm mới
            </Button>
          </div>
        </div>

        {/* Notice banner if provisioning or reinstalling */}
        {isProvisioning && (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 text-blue-800 dark:text-blue-400 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <RefreshCw className="h-5 w-5 shrink-0 mt-0.5 animate-spin text-blue-600 dark:text-blue-400" />
              <div>
                <h4 className="font-semibold text-sm">
                  Đang khởi tạo / cài đặt lại dịch vụ...
                </h4>
                <p className="text-xs mt-0.5 text-blue-700/90 dark:text-blue-300/90">
                  Hệ thống đang tiến hành cài đặt lại Hosting trên máy chủ trong hàng đợi. Trang sẽ tự động cập nhật khi hoàn tất.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Warning banner if suspended or expired */}
        {isSuspendedOrExpired && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-800 dark:text-amber-400 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-sm">
                  Dịch vụ đang ở trạng thái {statusBadge.label}
                </h4>
                <p className="text-xs mt-0.5 text-amber-700/90 dark:text-amber-300/90">
                  Một số thao tác quản trị trực tiếp trên cPanel có thể bị tạm khóa. Vui lòng gia hạn hoặc liên hệ hỗ trợ.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => setActiveDialog("renew")}
              className="bg-amber-600 hover:bg-amber-700 text-white shrink-0 text-xs h-8"
            >
              Gia hạn ngay
            </Button>
          </div>
        )}

        {/* Main Service Header Card */}
        <div className="relative overflow-hidden rounded-xl border bg-card p-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-foreground font-mono">
                  {hosting.domain}
                </h1>
                <button
                  type="button"
                  onClick={() => copyToClipboard(hosting.domain, "Tên miền")}
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  title="Sao chép tên miền"
                >
                  {copiedKey === "Tên miền" ? (
                    <Check className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
                <Badge variant="outline" className={`font-medium ${statusBadge.badgeClass}`}>
                  {statusBadge.label}
                </Badge>
                {hosting.packageName && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    {hosting.packageName}
                  </Badge>
                )}
              </div>

              <p className="text-xs text-muted-foreground flex items-center gap-2">
                <span>Mã đơn: <strong className="font-mono text-foreground">#{hosting.id.slice(-6)}</strong></span>
                <span>•</span>
                <span>IP Máy chủ: <strong className="font-mono text-foreground">{hosting.serverIp}</strong></span>
              </p>
            </div>

            {/* Quick Actions Bar */}
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                onClick={() => handleCpanelLogin()}
                disabled={actionMutation.isPending || isSuspendedOrExpired}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow gap-2 h-10 px-5"
              >
                {actionMutation.isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Đang kết nối...
                  </>
                ) : (
                  <>
                    <ExternalLink className="h-4 w-4" />
                    Đăng nhập cPanel
                  </>
                )}
              </Button>

              <Button asChild variant="outline" className="h-10 gap-2">
                <a
                  href={`http://${hosting.domain}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2"
                >
                  <Globe className="h-4 w-4" />
                  Xem Website
                </a>
              </Button>
            </div>
          </div>
        </div>

        {/* 4 Info Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Máy chủ */}
          <Card className="border bg-card shadow-sm flex flex-col justify-between">
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Máy chủ
                </span>
                <div className="h-8 w-8 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Server className="h-4 w-4" />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-1 space-y-2 text-xs">
              <div>
                <span className="text-muted-foreground">Gói dịch vụ: </span>
                <span className="font-semibold text-foreground">{hosting.packageName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Link cPanel: </span>
                {hosting.cpanelUrl ? (
                  <a
                    href={hosting.cpanelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary hover:underline font-mono truncate max-w-[130px]"
                  >
                    {hosting.cpanelUrl}
                  </a>
                ) : (
                  <span className="text-muted-foreground">Chưa cập nhật</span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Địa chỉ IP: </span>
                <div className="flex items-center gap-1 font-mono font-bold text-foreground">
                  <span>{hosting.serverIp}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(hosting.serverIp, "IP")}
                    className="text-muted-foreground hover:text-foreground"
                    title="Sao chép IP"
                  >
                    {copiedKey === "IP" ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>
              <div className="pt-1 border-t space-y-1">
                <span className="text-[11px] text-muted-foreground">Nameservers:</span>
                <div className="flex items-center justify-between font-mono text-[11px] bg-muted/40 px-2 py-0.5 rounded">
                  <span>{(hosting as any)?.ns1 || hosting?.nameservers?.[0] || "ns1.vnhost.vn"}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard((hosting as any)?.ns1 || hosting?.nameservers?.[0] || "ns1.vnhost.vn", "NS1")}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    {copiedKey === "NS1" ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] bg-muted/40 px-2 py-0.5 rounded">
                  <span>{(hosting as any)?.ns2 || hosting?.nameservers?.[1] || "ns2.vnhost.vn"}</span>
                  <button
                    type="button"
                    onClick={() => copyToClipboard((hosting as any)?.ns2 || hosting?.nameservers?.[1] || "ns2.vnhost.vn", "NS2")}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    {copiedKey === "NS2" ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Tài khoản */}
          <Card className="border bg-card shadow-sm flex flex-col justify-between">
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tài khoản
                </span>
                <div className="h-8 w-8 rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                  <User className="h-4 w-4" />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-1 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Username: </span>
                <div className="flex items-center gap-1 font-mono font-bold text-foreground">
                  <span>{hosting.username || "Chưa có"}</span>
                  {hosting.username && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(hosting.username, "Username")}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      {copiedKey === "Username" ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Mật khẩu: </span>
                <div className="flex items-center gap-1.5 font-mono">
                  {hosting.password ? (
                    <>
                      <span className="font-bold text-foreground">
                        {showPassword ? hosting.password : "••••••••"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="text-muted-foreground hover:text-foreground"
                        title={showPassword ? "Ẩn" : "Hiện"}
                      >
                        {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(hosting.password, "Mật khẩu")}
                        className="text-muted-foreground hover:text-foreground"
                        title="Sao chép mật khẩu"
                      >
                        {copiedKey === "Mật khẩu" ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </>
                  ) : (
                    <span className="text-muted-foreground italic">Đã mã hóa</span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Tên miền: </span>
                <span className="font-mono truncate max-w-[130px] font-semibold text-foreground">
                  {hosting.domain}
                </span>
              </div>

              <div className="pt-2 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveDialog("password")}
                  className="w-full h-8 text-xs font-medium cursor-pointer"
                >
                  <Key className="mr-1.5 h-3.5 w-3.5 text-amber-500" /> Đổi mật khẩu
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Card 3: Tài nguyên */}
          <Card className="border bg-card shadow-sm flex flex-col justify-between">
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Tài nguyên
                </span>
                <button
                  type="button"
                  disabled={resourceLoading}
                  onClick={() => refreshResources(true)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 transition-colors"
                  title="Cập nhật tài nguyên từ cPanel"
                >
                  <RefreshCw className={`h-3 w-3 ${resourceLoading ? "animate-spin" : ""}`} />
                  {resourceLoading ? "Đang tải…" : "Làm mới"}
                </button>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-1 space-y-3 text-xs">
              {/* Disk Progress */}
              <div className="space-y-1">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <HardDrive className="h-3 w-3 text-emerald-500" /> Dung lượng (Disk)
                  </span>
                  <span className="font-mono font-medium">
                    {`${resources.diskUsedKnown ? formatBytes(resources.diskUsed) : "Chưa có dữ liệu"} / ${resources.diskLimitKnown ? (resources.diskLimit > 0 ? formatBytes(resources.diskLimit) : "Không giới hạn") : "Chưa xác định"}`}
                  </span>
                </div>
                <Progress
                  value={resources.diskUsedKnown && resources.diskLimitKnown && resources.diskLimit > 0 ? resources.diskPercent : 0}
                  className="h-1.5"
                  indicatorClassName={
                    resources.diskPercent > 85 ? "bg-rose-500" : resources.diskPercent > 65 ? "bg-amber-500" : "bg-emerald-500"
                  }
                />
              </div>

              {/* Bandwidth Progress */}
              <div className="space-y-1">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <BarChart3 className="h-3 w-3 text-blue-500" /> Băng thông (BW)
                  </span>
                  <span className="font-mono font-medium">
                    {`${resources.bwUsedKnown ? formatBytes(resources.bwUsed) : "Chưa có dữ liệu"} / ${resources.bwLimitKnown ? (resources.bwLimit > 0 ? formatBytes(resources.bwLimit) : "Không giới hạn") : "Chưa xác định"}`}
                  </span>
                </div>
                <Progress
                  value={resources.bwUsedKnown && resources.bwLimitKnown && resources.bwLimit > 0 ? resources.bwPercent : 0}
                  className="h-1.5"
                  indicatorClassName={
                    resources.bwPercent > 85 ? "bg-rose-500" : resources.bwPercent > 65 ? "bg-amber-500" : "bg-blue-500"
                  }
                />
              </div>

              <div className="pt-1 border-t text-[11px] text-muted-foreground flex justify-between items-center">
                <span>Cập nhật lần cuối:</span>
                <span className="font-mono">{resources.updatedAt || "Chưa đồng bộ"}</span>
              </div>
            </CardContent>
          </Card>

          {/* Card 4: Thanh toán */}
          <Card className="border bg-card shadow-sm flex flex-col justify-between">
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Thanh toán
                </span>
                <div className="h-8 w-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <CreditCard className="h-4 w-4" />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-1 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Ngày đăng ký:</span>
                <span className="font-medium text-foreground">{formatDate(hosting.startDate)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Ngày hết hạn:</span>
                <span className="font-bold text-foreground">{formatDate(hosting.endDate)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Chu kỳ / Giá:</span>
                <span className="font-medium text-foreground">
                  {hosting.month || 1} tháng ({formatVnd(hosting.price || hosting.total || 0)})
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 border-t">
                <span className="text-muted-foreground text-[11px]">Tự động gia hạn:</span>
                <Switch
                  checked={Boolean(hosting.autoRenew)}
                  onCheckedChange={handleToggleAutoRenew}
                  disabled={actionMutation.isPending}
                />
              </div>
              <div className="pt-2 border-t grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveDialog("upgrade")}
                  className="h-7 text-[11px] px-2"
                >
                  <TrendingUp className="mr-1 h-3 w-3 text-blue-500" /> Nâng cấp
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => setActiveDialog("renew")}
                  className="h-7 text-[11px] px-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <Calendar className="mr-1 h-3 w-3" /> Gia hạn
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Section: Công cụ cPanel (cPanel Quick Tools - 14 Grid Buttons) */}
        <Card className="border bg-card shadow-sm">
          <CardHeader className="p-5 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Wrench className="h-5 w-5 text-primary" />
                  Công cụ cPanel
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  Truy cập nhanh vào các phân hệ quản trị trên cPanel và các tính năng mở rộng
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 pt-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-8 gap-3">
              {/* Tool 1: File Manager */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("FileManager_Home")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Folder className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  File Manager
                </span>
              </button>

              {/* Tool 2: phpMyAdmin */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("Database_phpMyAdmin")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Database className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  phpMyAdmin
                </span>
              </button>

              {/* Tool 3: MySQL Databases */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("Database_MySQL")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <HardDrive className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  MySQL DB
                </span>
              </button>

              {/* Tool 4: Email Accounts */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("Email_Accounts")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Mail className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  Email
                </span>
              </button>

              {/* Tool 5: Email Forwarders */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("Email_Forwarders")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Share2 className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  Forwarders
                </span>
              </button>

              {/* Tool 6: Email AutoResponders */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("Email_AutoResponders")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <MessageSquare className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  Tự động trả lời
                </span>
              </button>

              {/* Tool 7: AWStats */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("Stats_AWStats")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <BarChart3 className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  AWStats
                </span>
              </button>

              {/* Tool 8: PHP Manager */}
              <button
                type="button"
                onClick={() => handleCpanelLogin("Software_MultiPHP_Manager")}
                disabled={actionMutation.isPending}
                className="group flex flex-col items-center justify-center p-3.5 rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 transition-all text-center space-y-2 cursor-pointer shadow-2xs"
              >
                <div className="h-10 w-10 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Settings className="h-5 w-5" />
                </div>
                <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                  PHP Config
                </span>
              </button>
            </div>
          </CardContent>
        </Card>

        {/* Section: Quản lý & Cấu hình dịch vụ (4 Tabs) */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full flex flex-col space-y-6">
          <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full h-auto p-1.5 bg-muted/60 rounded-xl gap-2 border shadow-2xs">
            <TabsTrigger
              value="tools"
              className="py-2.5 px-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
            >
              <Globe className="h-4 w-4 shrink-0 text-sky-500" />
              <span>Hướng dẫn DNS</span>
            </TabsTrigger>
            <TabsTrigger
              value="domains"
              className="py-2.5 px-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
            >
              <Layers className="h-4 w-4 shrink-0 text-primary" />
              <span className="hidden sm:inline">Tên miền & Subdomain</span>
              <span className="sm:hidden">Tên miền</span>
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="py-2.5 px-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
              <span className="hidden sm:inline">Tự động hóa & Bảo mật</span>
              <span className="sm:hidden">Bảo mật & Cron</span>
            </TabsTrigger>
            <TabsTrigger
              value="account"
              className="py-2.5 px-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 rounded-lg data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
            >
              <Settings className="h-4 w-4 shrink-0 text-amber-500" />
              <span>Tác vụ tài khoản</span>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: DNS GUIDE */}
          <TabsContent value="tools" className="w-full space-y-4 pt-1 data-[state=inactive]:hidden">
                <div className="rounded-2xl border border-sky-500/20 bg-gradient-to-br from-sky-500/5 via-background to-muted/20 p-4 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border/60">
                    <div className="flex items-start sm:items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                        <Globe className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="text-base font-bold text-foreground">
                          Hướng dẫn cấu hình bản ghi DNS tên miền
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Cấu hình 2 bản ghi bên dưới tại nhà quản lý tên miền của bạn để kết nối tên miền với hosting:
                        </p>
                      </div>
                    </div>
                    <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs self-start sm:self-auto shrink-0">
                      <a href={`https://dnschecker.org/#A/${hosting.domain}`} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Kiểm tra DNS toàn cầu
                      </a>
                    </Button>
                  </div>

                  {/* 2 Dedicated Record Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Record 1: Bản ghi A */}
                    <div className="rounded-xl border bg-card/90 p-4 space-y-3 shadow-xs hover:border-sky-500/40 transition-colors">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                          Bản ghi A (Bắt buộc)
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded">
                          TTL: Tự động hoặc 300s
                        </span>
                      </div>

                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Tên bản ghi (Host):</span>
                          <span className="font-mono font-semibold text-foreground bg-muted/60 px-2 py-0.5 rounded">
                            @ (hoặc {hosting.domain})
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Loại bản ghi (Type):</span>
                          <span className="font-mono font-semibold text-foreground bg-muted/60 px-2 py-0.5 rounded">
                            A
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t space-y-1.5">
                        <span className="text-[11px] text-muted-foreground block">Địa chỉ IP đích (IPv4):</span>
                        <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-muted/50 border font-mono">
                          <span className="font-bold text-sm text-primary truncate">{hosting.serverIp}</span>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => copyToClipboard(hosting.serverIp, "DNS A")}
                            className="h-7 px-2.5 text-xs gap-1 shrink-0"
                          >
                            {copiedKey === "DNS A" ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Đã chép</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Sao chép</span>
                              </>
                            )}
                          </Button>
                        </div>
                      </div>

                      <p className="text-[11px] text-muted-foreground leading-relaxed pt-1">
                        Trỏ tên miền chính <strong className="text-foreground">{hosting.domain}</strong> về địa chỉ IP của máy chủ hosting.
                      </p>
                    </div>

                    {/* Record 2: Bản ghi CNAME */}
                    <div className="rounded-xl border bg-card/90 p-4 space-y-3 shadow-xs hover:border-indigo-500/40 transition-colors">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                          Bản ghi CNAME (Khuyên dùng)
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground bg-muted px-2 py-0.5 rounded">
                          TTL: Tự động hoặc 300s
                        </span>
                      </div>

                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Tên bản ghi (Host):</span>
                          <span className="font-mono font-semibold text-foreground bg-muted/60 px-2 py-0.5 rounded">
                            www
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-muted-foreground">
                          <span>Loại bản ghi (Type):</span>
                          <span className="font-mono font-semibold text-foreground bg-muted/60 px-2 py-0.5 rounded">
                            CNAME
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t space-y-1.5">
                        <span className="text-[11px] text-muted-foreground block">Giá trị đích (Target / Alias):</span>
                        <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-muted/50 border font-mono">
                          <span className="font-bold text-sm text-primary truncate">{hosting.domain}</span>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => copyToClipboard(hosting.domain, "DNS CNAME")}
                            className="h-7 px-2.5 text-xs gap-1 shrink-0"
                          >
                            {copiedKey === "DNS CNAME" ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                                <span>Đã chép</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Sao chép</span>
                              </>
                            )}
                          </Button>
                        </div>
                      </div>

                      <p className="text-[11px] text-muted-foreground leading-relaxed pt-1">
                        Đảm bảo người dùng gõ <strong className="text-foreground">www.{hosting.domain}</strong> cũng mở được website của bạn.
                      </p>
                    </div>
                  </div>

                  {/* Informational tip */}
                  <div className="p-3.5 rounded-xl border border-sky-500/20 bg-sky-500/5 text-xs text-muted-foreground flex items-start gap-2.5">
                    <Info className="h-4 w-4 text-sky-500 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      Thời gian cập nhật DNS (propagation) thông thường từ <strong>5 đến 30 phút</strong> tùy thuộc nhà đăng ký tên miền. Sau khi trỏ xong, bạn có thể kiểm tra trạng thái hoạt động website bằng nút <strong>Xem Website</strong> ở đầu trang.
                    </span>
                  </div>
                </div>
              </TabsContent>

          {/* TAB 2: DOMAINS & SUBDOMAINS */}
          <TabsContent value="domains" className="w-full space-y-4 data-[state=inactive]:hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Add Addon Domain */}
              <Card className="border bg-card shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Layers className="h-4 w-4 text-primary" />
                    Thêm tên miền phụ (Addon Domain)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Chạy thêm website độc lập khác trên cùng gói hosting cPanel của bạn.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Tên miền Addon</label>
                    <Input
                      type="text"
                      placeholder="landingpage.vn"
                      value={addonDomain}
                      onChange={(e) => setAddonDomain(e.target.value.toLowerCase().trim())}
                      className="font-mono text-sm"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Thư mục lưu trữ mã nguồn sẽ tự động tạo dưới đường dẫn /public_html/tenmien
                    </p>
                  </div>

                  <Button
                    type="button"
                    onClick={() => {
                      if (!addonDomain.trim()) return toast.error("Vui lòng nhập tên miền addon")
                      actionMutation.mutate({
                        type: "hosting",
                        id,
                        action: "addonDomain",
                        data: { domain: addonDomain.trim().toLowerCase() },
                      })
                      setAddonDomain("")
                    }}
                    disabled={actionMutation.isPending || !addonDomain.trim()}
                    className="w-full text-xs"
                  >
                    {actionMutation.isPending ? "Đang xử lý..." : "Thêm Addon Domain"}
                  </Button>
                </CardContent>
              </Card>

              {/* Add Subdomain */}
              <Card className="border bg-card shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Network className="h-4 w-4 text-primary" />
                    Tạo tên miền con (Subdomain)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Tạo subdomain dạng prefix.{hosting.domain} để chạy blog, api hoặc shop.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Tiền tố Subdomain</label>
                    <div className="flex items-center gap-2">
                      <Input
                        type="text"
                        placeholder="vd: blog"
                        value={subdomainPrefix}
                        onChange={(e) => setSubdomainPrefix(e.target.value.toLowerCase().trim())}
                        className="font-mono text-sm"
                      />
                      <span className="font-mono text-xs font-semibold text-muted-foreground whitespace-nowrap">
                        .{hosting.domain}
                      </span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      if (!subdomainPrefix.trim()) return toast.error("Vui lòng nhập tiền tố subdomain")
                      actionMutation.mutate({
                        type: "hosting",
                        id,
                        action: "subdomain",
                        data: {
                          subdomain: subdomainPrefix.trim().toLowerCase(),
                          rootDomain: hosting.domain,
                        },
                      })
                      setSubdomainPrefix("")
                    }}
                    disabled={actionMutation.isPending || !subdomainPrefix.trim()}
                    className="w-full text-xs"
                  >
                    {actionMutation.isPending ? "Đang xử lý..." : "Khởi tạo Subdomain"}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 3: SECURITY & CRON */}
          <TabsContent value="security" className="w-full space-y-4 data-[state=inactive]:hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Cron Jobs */}
              <Card className="border bg-card shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Clock className="h-4 w-4 text-primary" />
                    Cấu hình tác vụ định kỳ (Cron Job)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Tự động chạy các tập lệnh PHP hoặc bash script theo chu kỳ thời gian.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Chu kỳ chạy (phút)</label>
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={cronMinute}
                      onChange={(e) => setCronMinute(Number(e.target.value))}
                      className="text-sm"
                    />
                    <span className="text-[11px] text-muted-foreground">Ví dụ: 15 (cứ mỗi 15 phút chạy 1 lần)</span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Câu lệnh (Command hoặc URL)</label>
                    <Input
                      type="text"
                      placeholder={`https://${hosting.domain}/cron.php hoặc curl -s ...`}
                      value={cronCommand}
                      onChange={(e) => setCronCommand(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>

                  <Button
                    type="button"
                    onClick={() => {
                      if (!cronCommand.trim()) return toast.error("Vui lòng nhập lệnh hoặc URL cronjob")
                      actionMutation.mutate({
                        type: "hosting",
                        id,
                        action: "cronjob",
                        data: {
                          command: cronCommand.trim(),
                          minute: cronMinute,
                        },
                      })
                      setCronCommand("")
                    }}
                    disabled={actionMutation.isPending || !cronCommand.trim()}
                    className="w-full text-xs"
                  >
                    {actionMutation.isPending ? "Đang xử lý..." : "Thêm Cron Job"}
                  </Button>
                </CardContent>
              </Card>

              {/* IP Blocker */}
              <Card className="border bg-card shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-primary" />
                    Quản lý chặn / mở IP (IP Blocker)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Chặn hoặc gỡ bỏ các địa chỉ IP tấn công truy cập vào website của bạn.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={ipActionType === "block" ? "default" : "outline"}
                      onClick={() => setIpActionType("block")}
                      className="flex-1 text-xs"
                    >
                      Chặn IP
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={ipActionType === "unblock" ? "default" : "outline"}
                      onClick={() => setIpActionType("unblock")}
                      className="flex-1 text-xs"
                    >
                      Gỡ chặn IP
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Địa chỉ IPv4</label>
                    <Input
                      type="text"
                      placeholder="vd: 123.45.67.89"
                      value={ipAddress}
                      onChange={(e) => setIpAddress(e.target.value.trim())}
                      className="font-mono text-sm"
                    />
                  </div>

                  <Button
                    type="button"
                    variant={ipActionType === "block" ? "destructive" : "secondary"}
                    onClick={() => {
                      if (!ipAddress.trim()) return toast.error("Vui lòng nhập địa chỉ IP")
                      actionMutation.mutate({
                        type: "hosting",
                        id,
                        action: ipActionType === "block" ? "blockIp" : "unblockIp",
                        data: { ip: ipAddress.trim() },
                      })
                      setIpAddress("")
                    }}
                    disabled={actionMutation.isPending || !ipAddress.trim()}
                    className="w-full text-xs"
                  >
                    {actionMutation.isPending
                      ? "Đang xử lý..."
                      : ipActionType === "block"
                      ? "Chặn địa chỉ IP này"
                      : "Gỡ chặn địa chỉ IP này"}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 4: ACCOUNT ACTIONS */}
          <TabsContent value="account" className="w-full space-y-4 data-[state=inactive]:hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Change Domain */}
              <Card className="border bg-card shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Globe className="h-4 w-4 text-primary" />
                    Đổi tên miền chính (Primary Domain)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Thay đổi tên miền chính của hosting trên cPanel / WHM.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Tên miền mới</label>
                    <Input
                      type="text"
                      placeholder="vd: domainmoi.com"
                      value={newDomain}
                      onChange={(e) => setNewDomain(e.target.value.toLowerCase().trim())}
                      className="font-mono text-sm"
                    />
                  </div>

                  <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-400">
                    Bạn cần trỏ bản ghi A của tên miền mới về IP <span className="font-mono font-bold">{hosting.serverIp}</span> trước khi đổi.
                  </div>

                  <Button
                    type="button"
                    onClick={() => {
                      if (!newDomain.trim()) return toast.error("Vui lòng nhập tên miền mới")
                      actionMutation.mutate({
                        type: "hosting",
                        id,
                        action: "changeDomain",
                        data: { domain: newDomain.trim().toLowerCase() },
                      })
                      setNewDomain("")
                    }}
                    disabled={actionMutation.isPending || !newDomain.trim()}
                    className="w-full text-xs"
                  >
                    {actionMutation.isPending ? "Đang xử lý..." : "Lưu thay đổi tên miền"}
                  </Button>
                </CardContent>
              </Card>

              {/* Transfer Hosting */}
              <Card className="border bg-card shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-primary" />
                    Chuyển quyền quản trị Hosting
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Chuyển dịch vụ Hosting này sang tài khoản thành viên khác trong hệ thống.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Email người nhận</label>
                    <Input
                      type="email"
                      placeholder="user@example.com"
                      value={transferEmail}
                      onChange={(e) => setTransferEmail(e.target.value.trim())}
                      className="text-sm"
                    />
                  </div>

                  <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-400">
                    Lưu ý: Sau khi chuyển, bạn sẽ mất quyền quản trị dịch vụ Hosting này.
                  </div>

                  <Button
                    type="button"
                    onClick={() => {
                      if (!transferEmail.trim()) return toast.error("Vui lòng nhập email người nhận")
                      actionMutation.mutate({
                        type: "hosting",
                        id,
                        action: "transfer",
                        data: { email: transferEmail.trim() },
                      })
                      setTransferEmail("")
                    }}
                    disabled={actionMutation.isPending || !transferEmail.trim()}
                    className="w-full text-xs"
                  >
                    {actionMutation.isPending ? "Đang xử lý..." : "Xác nhận chuyển quyền"}
                  </Button>
                </CardContent>
              </Card>

            {/* Reinstall Hosting (Danger Zone) */}
            <Card className="md:col-span-2 border border-destructive/30 bg-destructive/5 shadow-sm">
              <CardHeader>
                <CardTitle className="text-base font-semibold flex items-center gap-2 text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                  Khu vực nguy hiểm: Cài đặt lại Hosting (Khôi phục ban đầu)
                </CardTitle>
                <CardDescription className="text-xs">
                  Xóa toàn bộ mã nguồn website, cơ sở dữ liệu MySQL, tài khoản email và đưa hosting về trạng thái ban đầu khi mới tạo gói.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="p-3.5 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive leading-relaxed">
                  <strong>Cảnh báo quan trọng:</strong> Hành động này không thể hoàn tác! Toàn bộ tệp tin trong thư mục public_html, cơ sở dữ liệu và cấu hình tùy chỉnh sẽ bị xóa sạch hoàn toàn để khởi tạo lại tài khoản cPanel mới. Hãy chắc chắn bạn đã tải về bản sao lưu dữ liệu trước khi tiếp tục.
                </div>
                <div className="flex justify-end pt-1">
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setActiveDialog("reinstall")}
                    disabled={isProvisioning || actionMutation.isPending}
                    className="text-xs gap-1.5 cursor-pointer font-medium"
                  >
                    <RotateCcw className={`h-3.5 w-3.5 ${isProvisioning ? "animate-spin" : ""}`} />
                    {isProvisioning ? "Đang cài đặt lại..." : "Cài đặt lại Hosting"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

    {/* DIALOG 1: Gia hạn Hosting (Renew) */}
        <Dialog open={activeDialog === "renew"} onOpenChange={(open) => !open && setActiveDialog(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-emerald-600" />
                Gia hạn dịch vụ Hosting
              </DialogTitle>
              <DialogDescription>
                Chọn chu kỳ bạn muốn gia hạn cho hosting <strong className="text-foreground">{hosting.domain}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">Chọn chu kỳ gia hạn:</label>
                <div className="grid grid-cols-2 gap-2">
                  {renewCycles.map((cycle: any) => (
                    <button
                      key={cycle.months}
                      type="button"
                      onClick={() => {
                        setRenewMonths(cycle.months)
                        setRenewCouponApplied(null)
                      }}
                      className={`p-3 rounded-lg border text-left transition-all ${
                        renewMonths === cycle.months
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">{cycle.label}</span>
                        {cycle.discountPercent > 0 && (
                          <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                            -{cycle.discountPercent}%
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {formatVnd(cycle.price)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Mã giảm giá */}
              <div className="space-y-2 border-t pt-3">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5" />
                  Mã giảm giá (Coupon)
                </label>
                <div className="flex gap-2">
                  <Input
                    placeholder="Nhập mã coupon..."
                    value={renewCoupon}
                    onChange={(e) => setRenewCoupon(e.target.value.toUpperCase())}
                    disabled={validateCouponMutation.isPending || !!renewCouponApplied}
                    className="h-9 font-mono uppercase"
                  />
                  {renewCouponApplied ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setRenewCouponApplied(null)
                        setRenewCoupon("")
                      }}
                      className="h-9 text-xs text-rose-500 hover:text-rose-600"
                    >
                      Hủy mã
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={!renewCoupon.trim() || validateCouponMutation.isPending}
                      onClick={handleApplyRenewCoupon}
                      className="h-9 text-xs px-3"
                    >
                      {validateCouponMutation.isPending ? "Đang áp dụng..." : "Áp dụng"}
                    </Button>
                  )}
                </div>
                {renewCouponApplied && (
                  <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1.5 rounded-md border border-emerald-500/20 font-medium">
                    <span>Mã {renewCouponApplied.code}</span>
                    <span>-{renewCouponApplied.discount}% (-{formatVnd(renewDiscountAmount)})</span>
                  </div>
                )}
              </div>

              <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Hạn sử dụng hiện tại:</span>
                  <span className="font-semibold">{formatDate(hosting.endDate)}</span>
                </div>
                {renewDiscountAmount > 0 && (
                  <>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Tạm tính ({renewMonths} tháng):</span>
                      <span>{formatVnd(renewBaseAmount)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                      <span>Giảm giá ({renewCouponApplied?.code}):</span>
                      <span>-{formatVnd(renewDiscountAmount)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between items-center pt-1 border-t">
                  <span className="text-muted-foreground font-medium">Tổng thanh toán:</span>
                  <span className="font-bold text-primary text-base">
                    {formatVnd(renewFinalAmount)}
                  </span>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setActiveDialog(null)
                  setRenewCouponApplied(null)
                  setRenewCoupon("")
                }}
              >
                Hủy bỏ
              </Button>
              <Button
                onClick={() => {
                  actionMutation.mutate({
                    type: "hosting",
                    id,
                    action: "renew",
                    data: {
                      months: renewMonths,
                      coupon: renewCouponApplied ? renewCouponApplied.code : undefined,
                    },
                  })
                }}
                disabled={actionMutation.isPending}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {actionMutation.isPending ? "Đang xử lý..." : "Xác nhận gia hạn"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DIALOG 2: Nâng cấp gói Hosting (Upgrade) */}
        {/* DIALOG 2: Nâng cấp gói Hosting (Upgrade) - Thiết kế không cuộn */}
        <Dialog open={activeDialog === "upgrade"} onOpenChange={(open) => !open && setActiveDialog(null)}>
          <DialogContent className="max-w-xl p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <TrendingUp className="h-5 w-5 text-primary" />
                Nâng cấp / Thay đổi gói Hosting
              </DialogTitle>
              <DialogDescription className="text-xs">
                Chuyển sang gói cPanel hosting mới với dung lượng và tài nguyên phù hợp hơn.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {/* So sánh Gói hiện tại vs Gói muốn đổi */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Cột 1: Gói hiện tại */}
                <div className="rounded-xl border border-muted-foreground/15 bg-muted/30 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Gói hiện tại
                    </span>
                    <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium">
                      Đang dùng
                    </Badge>
                  </div>
                  <div>
                    <div className="text-base font-bold text-foreground">
                      {hosting?.packageName || "cPanel Hosting"}
                    </div>
                    <div className="text-xs font-mono font-bold text-primary">
                      {formatVnd(hosting?.monthlyPrice || hosting?.price || 0)}/tháng
                    </div>
                  </div>
                  <div className="text-[11px] text-muted-foreground pt-2 border-t border-border/60 flex flex-col gap-1.5">
                    <div className="flex justify-between items-center">
                      <span>Dung lượng:</span>
                      <strong className="text-foreground">
                        {hosting?.diskMb ? (hosting.diskMb >= 1024 ? `${hosting.diskMb / 1024} GB` : `${hosting.diskMb} MB`) : "KGH"}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Băng thông:</span>
                      <strong className="text-foreground">
                        {hosting?.bandwidthGb ? `${hosting.bandwidthGb} GB` : "KGH"}
                      </strong>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>Hạn còn lại:</span>
                      <strong className="text-foreground font-mono">
                        {currentHostingStats ? `${currentHostingStats.daysRemaining} ngày` : "—"}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Cột 2: Chọn gói mới */}
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-2.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                      Gói mới muốn đổi
                    </span>
                    {upgradeQuote && (
                      <Badge
                        variant="outline"
                        className={
                          upgradeQuote.isDowngrade
                            ? "text-[10px] text-amber-600 bg-amber-500/10 border-amber-500/20 font-medium"
                            : "text-[10px] text-blue-600 bg-blue-500/10 border-blue-500/20 font-medium"
                        }
                      >
                        {upgradeQuote.isDowngrade ? "Hạ cấp" : "Nâng cấp"}
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] text-muted-foreground font-medium block">
                      Chọn gói cPanel:
                    </label>
                    <Select value={selectedUpgradePkg} onValueChange={setSelectedUpgradePkg}>
                      <SelectTrigger className="w-full h-9 text-xs bg-background">
                        <SelectValue placeholder="-- Chọn gói hosting mới --" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {packages.map((pkg) => {
                          const isCurrent =
                            String(pkg.id) === String(hosting?.packageId) ||
                            String(pkg.legacyId) === String(hosting?.packageId)
                          const diskStr = pkg.diskMb
                            ? pkg.diskMb >= 1024
                              ? `${pkg.diskMb / 1024} GB`
                              : `${pkg.diskMb} MB`
                            : "KGH"
                          const bwStr = pkg.bandwidthGb ? `${pkg.bandwidthGb} GB` : "KGH"
                          return (
                            <SelectItem
                              key={pkg.id}
                              value={String(pkg.id)}
                              disabled={isCurrent}
                              className="text-xs"
                            >
                              <div className="flex items-center justify-between gap-3 w-full">
                                <span className="font-semibold text-foreground">{pkg.name}</span>
                                <span className="text-muted-foreground text-[11px]">
                                  {diskStr} • {bwStr}
                                </span>
                                <span className="font-mono font-bold text-primary ml-auto pl-2">
                                  {formatVnd(pkg.price)}
                                </span>
                                {isCurrent && (
                                  <span className="text-[10px] text-emerald-600 ml-1 font-semibold">
                                    (Gói hiện tại)
                                  </span>
                                )}
                              </div>
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </div>

                  {upgradeQuote ? (
                    <div className="text-[11px] text-muted-foreground pt-2 border-t border-border/60 flex flex-col gap-1.5">
                      <div className="flex justify-between items-center">
                        <span>Dung lượng mới:</span>
                        <strong className="text-foreground">
                          {upgradeQuote.targetPkg.diskMb
                            ? upgradeQuote.targetPkg.diskMb >= 1024
                              ? `${upgradeQuote.targetPkg.diskMb / 1024} GB`
                              : `${upgradeQuote.targetPkg.diskMb} MB`
                            : "KGH"}
                        </strong>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Băng thông mới:</span>
                        <strong className="text-foreground">
                          {upgradeQuote.targetPkg.bandwidthGb ? `${upgradeQuote.targetPkg.bandwidthGb} GB` : "KGH"}
                        </strong>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Giá gói mới:</span>
                        <strong className="text-primary font-mono font-bold">
                          {formatVnd(upgradeQuote.newMonthlyPrice)}/tháng
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-muted-foreground py-2 text-center italic bg-background/50 rounded-lg border border-dashed border-border/60">
                      Vui lòng chọn 1 gói từ danh sách trên
                    </div>
                  )}
                </div>
              </div>

              {/* Chi tiết tính toán nâng / hạ cấp theo công thức */}
              {upgradeQuote ? (
                <div className="rounded-xl border bg-muted/40 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-semibold text-foreground pb-1.5 border-b border-border/60">
                    <span className="flex items-center gap-1.5">
                      <TrendingUp className="h-4 w-4 text-primary" />
                      {upgradeQuote.isDowngrade ? "Chi tiết khấu trừ hạ cấp:" : "Chi tiết thanh toán nâng cấp:"}
                    </span>
                    <span className="text-[11px] text-muted-foreground font-normal">
                      Hạn còn lại: <strong className="text-foreground">{upgradeQuote.daysRemaining} ngày</strong>
                    </span>
                  </div>

                  <div className="space-y-1.5 text-muted-foreground pt-0.5">
                    <div className="flex justify-between items-center">
                      <span>1. Phí gói mới (1 tháng):</span>
                      <span className="font-medium text-foreground">{formatVnd(upgradeQuote.newMonthlyPrice)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span>
                        2. Phí dư gói cũ ({formatVnd(Math.round(upgradeQuote.oldDailyPrice))}/ngày x {upgradeQuote.daysRemaining} ngày):
                      </span>
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        -{formatVnd(upgradeQuote.oldSurplus)}
                      </span>
                    </div>

                    {upgradeQuote.isDowngrade ? (
                      <div className="flex justify-between items-center pt-2 border-t border-border/60 text-amber-600 dark:text-amber-400 font-semibold">
                        <span>3. Thời hạn quy đổi gói mới:</span>
                        <span>+{upgradeQuote.newDaysRemaining} ngày (đến {upgradeQuote.newEndDate.toLocaleDateString("vi-VN")})</span>
                      </div>
                    ) : (
                      <div className="flex justify-between items-center pt-2 border-t border-border/60 text-foreground font-semibold">
                        <span>3. Phí nâng cấp cần thanh toán:</span>
                        <span className="text-primary font-bold text-sm">
                          {upgradeQuote.upgradeFee > 0 ? formatVnd(upgradeQuote.upgradeFee) : "0 VNĐ (Đã bù đủ phí)"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg border border-border/60 bg-muted/20 text-xs text-muted-foreground text-center">
                  Chọn gói hosting mới ở trên để hệ thống tự động tính toán phí nâng cấp hoặc số ngày quy đổi hạ cấp.
                </div>
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button variant="outline" onClick={() => setActiveDialog(null)}>
                Hủy bỏ
              </Button>
              <Button
                onClick={() => {
                  if (!selectedUpgradePkg) return toast.error("Vui lòng chọn một gói hosting để nâng cấp")
                  actionMutation.mutate({
                    type: "hosting",
                    id,
                    action: "upgrade",
                    data: { packageId: selectedUpgradePkg },
                  })
                }}
                disabled={actionMutation.isPending || !selectedUpgradePkg}
              >
                {actionMutation.isPending
                  ? "Đang xử lý..."
                  : upgradeQuote?.isDowngrade
                  ? "Xác nhận hạ cấp (Miễn phí)"
                  : upgradeQuote?.upgradeFee && upgradeQuote.upgradeFee > 0
                  ? `Xác nhận nâng cấp (${formatVnd(upgradeQuote.upgradeFee)})`
                  : "Xác nhận nâng cấp"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DIALOG 3: Đổi mật khẩu Hosting (Password) */}
        <Dialog open={activeDialog === "password"} onOpenChange={(open) => !open && setActiveDialog(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Key className="h-5 w-5 text-amber-600" />
                Đổi mật khẩu Hosting cPanel
              </DialogTitle>
              <DialogDescription>
                Mật khẩu mới sẽ được cập nhật đồng bộ trực tiếp lên hệ thống cPanel.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-foreground">Mật khẩu mới</label>
                  <button
                    type="button"
                    onClick={() => {
                      const rand = generateRandomPassword(14)
                      setNewPassword(rand)
                      setShowNewPassword(true)
                    }}
                    className="text-primary hover:underline flex items-center gap-1 font-medium"
                  >
                    <RefreshCw className="h-3 w-3" /> Tạo mật khẩu mạnh
                  </button>
                </div>
                <div className="relative">
                  <Input
                    type={showNewPassword ? "text" : "password"}
                    placeholder="Tối thiểu 8 ký tự..."
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="font-mono text-sm pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-3 top-2.5 text-muted-foreground hover:text-foreground"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setActiveDialog(null)}>
                Hủy bỏ
              </Button>
              <Button
                onClick={() => {
                  if (newPassword.length < 8) return toast.error("Mật khẩu phải dài tối thiểu 8 ký tự")
                  actionMutation.mutate({
                    type: "hosting",
                    id,
                    action: "changePassword",
                    data: { password: newPassword },
                  })
                }}
                disabled={actionMutation.isPending || newPassword.length < 8}
              >
                {actionMutation.isPending ? "Đang xử lý..." : "Cập nhật mật khẩu"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DIALOG 4: Cài lại Hosting (Reinstall) */}
        <Dialog open={activeDialog === "reinstall"} onOpenChange={(open) => !open && setActiveDialog(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                Cài lại Hosting (Khôi phục gốc)
              </DialogTitle>
              <DialogDescription className="text-destructive font-medium text-xs">
                Cảnh báo nguy hiểm: Thao tác này sẽ xóa vĩnh viễn toàn bộ dữ liệu!
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-xs text-muted-foreground">
              <p>Khi xác nhận cài lại:</p>
              <ul className="list-disc list-inside space-y-1 pl-1">
                <li>Toàn bộ file mã nguồn trong <code className="font-mono text-foreground">public_html</code> sẽ bị xóa.</li>
                <li>Toàn bộ cơ sở dữ liệu MySQL và tài khoản email sẽ bị xóa sạch.</li>
                <li>Tài khoản cPanel sẽ được tái tạo hoàn toàn mới và sạch 100%.</li>
              </ul>

              <div className="flex items-start space-x-2 pt-2 border-t">
                <input
                  type="checkbox"
                  id="reinstall-dialog-check"
                  checked={reinstallConfirm}
                  onChange={(e) => setReinstallConfirm(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-destructive focus:ring-destructive cursor-pointer mt-0.5"
                />
                <label htmlFor="reinstall-dialog-check" className="text-xs font-semibold text-destructive cursor-pointer">
                  Tôi đã sao lưu dữ liệu và đồng ý xóa trắng toàn bộ dữ liệu hosting này.
                </label>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setActiveDialog(null)}>
                Hủy bỏ
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  actionMutation.mutate({
                    type: "hosting",
                    id,
                    action: "reinstall",
                    data: {},
                  })
                }}
                disabled={actionMutation.isPending || !reinstallConfirm || isProvisioning}
                className="gap-2"
              >
                {actionMutation.isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Đang cài lại...
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-4 w-4" /> Xác nhận Cài lại
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </CustomerShell>
  )
}
