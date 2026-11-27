"use client"
import { useClockNow } from "@/hooks/use-clock-now"

import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, useEffect, useMemo } from "react"
import { CustomerShell } from "@/components/customer/customer-shell"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Server,
  Lock,
  Settings,
  CreditCard,
  Play,
  Power,
  RefreshCw,
  HardDrive,
  Users,
  Trash2,
  CalendarPlus,
  Eye,
  EyeOff,
  Copy,
  Check,
  AlertTriangle,
  ArrowLeft,
  X,
  Cpu,
  Database,
  TrendingUp,
  ShieldAlert,
  Tag,
  Plus,
  Minus,
} from "lucide-react"
import { toast } from "react-hot-toast"

function formatMoney(amount: number | string | undefined | null): string {
  const num = typeof amount === "string" ? parseFloat(amount) : Number(amount || 0)
  if (isNaN(num)) return "0 đ"
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(num)
}

function formatDate(date: string | Date | undefined | null): string {
  if (!date) return "—"
  try {
    const d = new Date(date)
    if (isNaN(d.getTime())) return String(date)
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(d)
  } catch {
    return String(date)
  }
}

function parseVpsDateTime(value: string | Date | undefined | null): number {
  if (!value) return 0
  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isFinite(time) ? time : 0
  }

  const raw = String(value).trim()
  if (!raw) return 0

  // Provider date strings may be DD-MM-YYYY. Treat date-only expiry values
  // as valid through the end of that calendar day in the user's local zone.
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (dmy) {
    const day = Number(dmy[1])
    const month = Number(dmy[2])
    const year = Number(dmy[3])
    const date = new Date(year, month - 1, day, 23, 59, 59, 999)
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
      ? date.getTime()
      : 0
  }

  const isoDateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1])
    const month = Number(isoDateOnly[2])
    const day = Number(isoDateOnly[3])
    const date = new Date(year, month - 1, day, 23, 59, 59, 999)
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
      ? date.getTime()
      : 0
  }

  const parsed = new Date(raw)
  const time = parsed.getTime()
  return Number.isFinite(time) ? time : 0
}

interface StatusBadge {
  label: string
  dotClass: string
  badgeClass: string
  state: "running" | "stopped" | "expired" | "cancelled" | "pending" | "unknown"
}

function getStatusBadge(status: string | undefined): StatusBadge {
  const s = String(status || "").trim().toLowerCase()

  if (/(?:^|[_-])(running|active|dang-chay|1|on)(?:$|[_-])/.test(s)) {
    return {
      label: "Đang hoạt động",
      dotClass: "bg-emerald-500",
      badgeClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
      state: "running",
    }
  }
  if (/(?:^|[_-])(stopped|stop|off|da-tat|poweroff|2)(?:$|[_-])/.test(s)) {
    return {
      label: "Đã tắt",
      dotClass: "bg-zinc-400",
      badgeClass: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
      state: "stopped",
    }
  }
  if (/(?:^|[_-])(expired|expire|het-han|qua-han)(?:$|[_-])/.test(s)) {
    return {
      label: "Hết hạn",
      dotClass: "bg-amber-500",
      badgeClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
      state: "expired",
    }
  }
  if (/(?:^|[_-])(cancelled|cancel|deleted|delete_vps|da-huy|xoa)(?:$|[_-])/.test(s)) {
    return {
      label: "Đã hủy",
      dotClass: "bg-red-500",
      badgeClass: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
      state: "cancelled",
    }
  }
  if (/(?:^|[_-])(pending|pending_setup|installing|progressing|setup|khoi-tao|dang-cai|queued)(?:$|[_-])/.test(s)) {
    return {
      label: "Đang khởi tạo",
      dotClass: "bg-blue-500 animate-pulse",
      badgeClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
      state: "pending",
    }
  }
  return {
    label: status || "Chưa xác định",
    dotClass: "bg-zinc-400",
    badgeClass: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20",
    state: "unknown",
  }
}

interface OsItem {
  id: string
  name: string
  image?: string
}

interface RenewalOptionItem {
  cycle: string
  label: string
  months: number
  days: number
  amount: number
  baseAmount: number
  discount: number
  discountPercent: number
}

export interface VpsDetailClientProps {
  id: string
  backUrl?: string
  backLabel?: string
  dashboardBaseUrl?: string
}

export function VpsDetailClient({
  id,
  backUrl = "/customer/history/vps",
  backLabel = "Quay lại danh sách Cloud VPS",
  dashboardBaseUrl = "/customer/history/vps/dashboard",
}: VpsDetailClientProps) {
  const now = useClockNow()

  const trpc = useTRPC()
  const qc = useQueryClient()
  const query = useQuery({
    ...trpc.hosting.orderById.queryOptions({ type: "vps", id }),
    refetchInterval: (q) => {
      const data = q.state.data as any
      if (!data) return false
      const st = String(data?.status || "").toLowerCase()
      const vpsSt = String(data?.vpsStatus || "").toLowerCase()
      const ip = String(data?.ip || "").trim()
      const isPending =
        st === "pending" ||
        st === "queued" ||
        vpsSt === "progressing" ||
        vpsSt === "pending" ||
        vpsSt === "installing" ||
        !ip ||
        ip === "Đang khởi tạo..."
      return isPending ? 3000 : false
    },
  })
  const order = query.data as any

  // Canonicalize URL to MongoDB _id if accessed via legacyId or remoteId
  useEffect(() => {
    if (order?.id && id !== order.id && typeof window !== "undefined") {
      window.history.replaceState(null, "", `${dashboardBaseUrl}/${order.id}`)
    }
  }, [order?.id, id, dashboardBaseUrl])

  const [showPassword, setShowPassword] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: "success" | "error" | "pending"; text: string } | null>(null)
  const [activePowerOperationId, setActivePowerOperationId] = useState<string | null>(null)
  const [isPowerActionProcessing, setIsPowerActionProcessing] = useState(false)
  const activePowerJobQuery = useQuery({
    ...trpc.hosting.vpsActiveAction.queryOptions({ id: order?.id || id }),
    enabled: Boolean(order?.id || id),
    refetchOnMount: "always",
    retry: false,
  })

  useEffect(() => {
    const job = activePowerJobQuery.data
    if (!job || !["pending", "running", "unknown"].includes(String(job.status))) return
    setActivePowerOperationId(job.id)
    setIsPowerActionProcessing(true)
    setMessage({
      type: job.status === "unknown" ? "error" : "pending",
      text: job.status === "unknown"
        ? (job.message || "Kết quả thao tác VPS chưa xác định. Vui lòng liên hệ quản trị viên đối soát.")
        : "Đang tiếp tục theo dõi yêu cầu thao tác VPS đã được gửi trước đó...",
    })
  }, [activePowerJobQuery.data])

  // Dialog states
  const [activeDialog, setActiveDialog] = useState<"os" | "upgrade" | "transfer" | "cancel" | "renew" | null>(null)
  const [osList, setOsList] = useState<OsItem[]>([])
  const [loadingOs, setLoadingOs] = useState(false)
  const [selectedOs, setSelectedOs] = useState("")

  // Upgrade state
  const [addonCpu, setAddonCpu] = useState(0)
  const [addonRam, setAddonRam] = useState(0)
  const [addonDisk, setAddonDisk] = useState(0)

  // Transfer state
  const [targetEmail, setTargetEmail] = useState("")

  // Renew state
  const [renewCycle, setRenewCycle] = useState("monthly")

  // Estimated upgrade cost calculation
  const hasAddonSelection = addonCpu > 0 || addonRam > 0 || addonDisk > 0
  const estimatedUpgradeQuote = useMemo(() => {
    if (!hasAddonSelection) return null
    const cpuRate = 25000
    const ramRate = 25000
    const diskRatePerGb = 1500
    const monthlyTotal = addonCpu * cpuRate + addonRam * ramRate + addonDisk * diskRatePerGb

    const expiryDate =
      order?.expiryDate ||
      order?.expiredAt ||
      (order?.info as any)?.next_due ||
      (order?.info as any)?.["next-due-date"] ||
      (order?.info as any)?.next_due_date
    const expiryTime = parseVpsDateTime(expiryDate)
    const cycle = String(order?.billingCycle || (order?.info as any)?.["billing-cycle"] || "1 Tháng")
    let fullCycleDays = 30
    if (/năm|year/i.test(cycle) || cycle.includes("12")) fullCycleDays = 365
    else if (cycle.includes("6")) fullCycleDays = 180
    else if (cycle.includes("3")) fullCycleDays = 90

    const orderMarkedExpired = String(order?.serviceStatus || "").toLowerCase() === "expired"
    const hasFutureExpiry = !orderMarkedExpired && expiryTime > now
    const termExpired = orderMarkedExpired || (expiryTime > 0 && !hasFutureExpiry)
    const dayLeft = hasFutureExpiry
      ? Math.max(1, Math.min(fullCycleDays, Math.ceil((expiryTime - now) / (1000 * 60 * 60 * 24))))
      : termExpired
        ? fullCycleDays
        : 30
    const months = fullCycleDays >= 365 ? 12 : fullCycleDays >= 180 ? 6 : fullCycleDays >= 90 ? 3 : 1
    const proration = hasFutureExpiry
      ? Math.min(1, Math.max(0.02, dayLeft / fullCycleDays))
      : termExpired
        ? 1
        : Math.min(1, Math.max(0.02, dayLeft / fullCycleDays))
    const amountToPay = Math.max(1000, Math.round(monthlyTotal * months * proration))
    return {
      monthlyTotal,
      dayLeft,
      fullCycleDays,
      amountToPay,
      billingBasis: termExpired ? "full-cycle" : "remaining-term",
    }
  }, [hasAddonSelection, addonCpu, addonRam, addonDisk, order, now])

  // Xử lý giới hạn nhập thông số nâng cấp: CPU max 16, RAM max 16, Disk max 200
  const handleCpuChange = (val: number | string) => {
    if (val === "" || val === null || val === undefined) {
      setAddonCpu(0)
      return
    }
    const num = typeof val === "string" ? parseInt(val, 10) : val
    if (isNaN(num) || num < 0) {
      setAddonCpu(0)
    } else if (num > 16) {
      setAddonCpu(16)
    } else {
      setAddonCpu(Math.floor(num))
    }
  }

  const handleRamChange = (val: number | string) => {
    if (val === "" || val === null || val === undefined) {
      setAddonRam(0)
      return
    }
    const num = typeof val === "string" ? parseInt(val, 10) : val
    if (isNaN(num) || num < 0) {
      setAddonRam(0)
    } else if (num > 16) {
      setAddonRam(16)
    } else {
      setAddonRam(Math.floor(num))
    }
  }

  const handleDiskChange = (val: number | string) => {
    if (val === "" || val === null || val === undefined) {
      setAddonDisk(0)
      return
    }
    const num = typeof val === "string" ? parseInt(val, 10) : val
    if (isNaN(num) || num < 0) {
      setAddonDisk(0)
    } else if (num > 200) {
      setAddonDisk(200)
    } else {
      setAddonDisk(Math.floor(num))
    }
  }

  const action = useMutation(
    trpc.hosting.action.mutationOptions({
      onSuccess: async (result: any) => {
        setActiveDialog(null)
        if (result?.accepted && result?.operationId) {
          setActivePowerOperationId(String(result.operationId))
          setIsPowerActionProcessing(true)
          setMessage({ type: "pending", text: result.message || "Đã tiếp nhận yêu cầu. Đang chờ nhà cung cấp xác nhận..." })
          return
        }
        setMessage({ type: "success", text: result.message || "Thao tác VPS thành công!" })
        await qc.invalidateQueries()
      },
      onError: (error: any) => {
        const rawMessage = String(error?.message || "")
        const friendlyMessage = /Unexpected token ['\"]?</i.test(rawMessage) || /<!doctype html/i.test(rawMessage)
          ? "Máy chủ API trả về HTML thay vì JSON. Yêu cầu chưa được xác nhận; không tự gửi lại lệnh để tránh thao tác trùng. Vui lòng kiểm tra trạng thái VPS hoặc log máy chủ."
          : rawMessage || "Đã xảy ra lỗi khi thao tác VPS"
        setMessage({ type: "error", text: friendlyMessage })
      },
    })
  )

  // Theo dõi job nền. Provider không còn được gọi trong HTTP request của trình duyệt,
  // vì vậy reverse proxy không phải giữ kết nối mở trong suốt thời gian CloudNest xử lý.
  useEffect(() => {
    if (!activePowerOperationId) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const startedAt = Date.now()

    const poll = async () => {
      if (stopped) return
      try {
        const operation = await qc.fetchQuery({
          ...trpc.hosting.vpsActionStatus.queryOptions({ id: activePowerOperationId }),
          staleTime: 0,
          retry: false,
        })
        if (stopped) return

        if (operation.status === "completed") {
          setIsPowerActionProcessing(false)
          setActivePowerOperationId(null)
          setMessage({ type: "success", text: operation.message || "Nhà cung cấp đã xác nhận thao tác VPS thành công." })
          await qc.invalidateQueries()
          return
        }

        if (operation.status === "failed" || operation.status === "unknown") {
          setIsPowerActionProcessing(false)
          setActivePowerOperationId(null)
          setMessage({
            type: "error",
            text: operation.message || operation.error || "Nhà cung cấp không xác nhận thao tác VPS.",
          })
          await qc.invalidateQueries()
          return
        }
      } catch {
        // Poll errors are transient (deploy/restart/provider load); keep checking
        // the job instead of resubmitting the power command.
      }

      if (Date.now() - startedAt >= 420_000) {
        setIsPowerActionProcessing(false)
        setActivePowerOperationId(null)
        setMessage({
          type: "pending",
          text: "Yêu cầu vẫn chưa có kết quả xác nhận. Hệ thống không tự gửi lại lệnh; vui lòng tải lại trạng thái VPS hoặc liên hệ quản trị viên kiểm tra job.",
        })
        return
      }
      timer = setTimeout(poll, 2_500)
    }

    void poll()
    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
    }
  }, [activePowerOperationId, qc, trpc])

  // Riêng biệt mutation tải danh sách OS để không tự đóng modal và không hiển thị thông báo thành công sớm
  const osQueryAction = useMutation(trpc.hosting.action.mutationOptions())

  const copyToClipboard = (text: string, key: string) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  const runAction = (act: string, data: Record<string, unknown> = {}, confirmPrompt?: string) => {
    setMessage(null)
    if (confirmPrompt && !confirm(confirmPrompt)) {
      return
    }
    const isPowerAction = ["1", "start", "on", "2", "stop", "off", "3", "restart", "reboot"].includes(act)
    const requestId = isPowerAction
      ? (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
      : undefined
    action.mutate({
      type: "vps",
      id: order?.id || id,
      action: act,
      data: requestId ? { ...data, requestId } : data,
    })
  }

  const handleOpenOsDialog = async () => {
    setActiveDialog("os")
    setMessage(null)
    if (osList.length === 0) {
      setLoadingOs(true)
      try {
        const res: any = await osQueryAction.mutateAsync({ type: "vps", id: order?.id || id, action: "osList" })
        if (res?.list && Array.isArray(res.list) && res.list.length > 0) {
          setOsList(res.list)
          if (!selectedOs && res.list[0]) setSelectedOs(res.list[0].id)
        } else {
          const defaults = [
            { id: "ubuntu-22.04", name: "Ubuntu 22.04 LTS (64-bit)" },
            { id: "ubuntu-20.04", name: "Ubuntu 20.04 LTS (64-bit)" },
            { id: "debian-12", name: "Debian 12 Bookworm (64-bit)" },
            { id: "debian-11", name: "Debian 11 Bullseye (64-bit)" },
            { id: "almalinux-9", name: "AlmaLinux 9 (64-bit)" },
            { id: "rocky-9", name: "Rocky Linux 9 (64-bit)" },
            { id: "windows-2019", name: "Windows Server 2019 Standard" },
            { id: "windows-2022", name: "Windows Server 2022 Standard" },
          ]
          setOsList(defaults)
          if (!selectedOs) setSelectedOs(defaults[0].id)
        }
      } catch {
        const defaults = [
          { id: "ubuntu-22.04", name: "Ubuntu 22.04 LTS (64-bit)" },
          { id: "ubuntu-20.04", name: "Ubuntu 20.04 LTS (64-bit)" },
          { id: "debian-12", name: "Debian 12 Bookworm (64-bit)" },
          { id: "debian-11", name: "Debian 11 Bullseye (64-bit)" },
          { id: "almalinux-9", name: "AlmaLinux 9 (64-bit)" },
          { id: "rocky-9", name: "Rocky Linux 9 (64-bit)" },
          { id: "windows-2019", name: "Windows Server 2019 Standard" },
          { id: "windows-2022", name: "Windows Server 2022 Standard" },
        ]
        setOsList(defaults)
        if (!selectedOs) setSelectedOs(defaults[0].id)
      } finally {
        setLoadingOs(false)
      }
    }
  }

  const serviceStatus = String(order?.serviceStatus || "").trim().toLowerCase()
  const providerStatus = String(order?.providerStatus || order?.vpsStatus || order?.status || "").trim().toLowerCase()
  const providerBadge = getStatusBadge(providerStatus)
  const expiryValue = order?.expiryDate || order?.expiredAt || (order?.info as any)?.next_due || (order?.info as any)?.["next-due-date"] || (order?.info as any)?.next_due_date
  const expiryTime = parseVpsDateTime(expiryValue)
  const expiredByDate = expiryTime > 0 && expiryTime < now

  const effectiveStatus = (() => {
    const ip = String(order?.ip || "").trim()
    const remoteId = String(order?.remoteId || order?.vpsId || (order?.info as any)?.["vps-id"] || (order?.info as any)?.vps_id || "").trim()
    if (serviceStatus === "cancelled" || serviceStatus === "cancel" || providerBadge.state === "cancelled") {
      return "cancelled"
    }
    // Subscription expiry takes precedence over provider power state. The
    // provider can still report "running" for a resource whose paid term ended.
    if (serviceStatus === "expired" || expiredByDate) return remoteId ? "expired" : "pending"
    if (
      ((!ip || ip === "Đang khởi tạo...") && !remoteId) ||
      providerStatus === "progressing" ||
      providerStatus === "queued" ||
      providerStatus === "pending" ||
      providerStatus === "installing"
    ) {
      return "pending"
    }
    return order?.providerStatus || order?.vpsStatus || order?.status || order?.provisioningState
  })()
  const badge = getStatusBadge(effectiveStatus)
  const isCancelled = badge.state === "cancelled"
  const isExpired = badge.state === "expired"
  const isRunning = providerBadge.state === "running"
  const isStopped = providerBadge.state === "stopped"
  const isPending = badge.state === "pending" || providerBadge.state === "pending"

  // Build renewal options list without discount
  const availableRenewalOptions: RenewalOptionItem[] = (() => {
    if (Array.isArray(order?.renewalOptions) && order.renewalOptions.length > 0) {
      return order.renewalOptions
    }
    const baseMonthly = Number(order?.price || order?.totalPrice || 0)
    return [
      { cycle: "monthly", label: "1 Tháng", months: 1, days: 30, amount: baseMonthly, baseAmount: baseMonthly, discount: 0, discountPercent: 0 },
      { cycle: "quarterly", label: "3 Tháng", months: 3, days: 90, amount: baseMonthly * 3, baseAmount: baseMonthly * 3, discount: 0, discountPercent: 0 },
      { cycle: "semiannually", label: "6 Tháng", months: 6, days: 180, amount: baseMonthly * 6, baseAmount: baseMonthly * 6, discount: 0, discountPercent: 0 },
      { cycle: "annually", label: "1 Năm (12 Tháng)", months: 12, days: 365, amount: baseMonthly * 12, baseAmount: baseMonthly * 12, discount: 0, discountPercent: 0 },
      { cycle: "biennially", label: "2 Năm (24 Tháng)", months: 24, days: 730, amount: baseMonthly * 24, baseAmount: baseMonthly * 24, discount: 0, discountPercent: 0 },
      { cycle: "triennially", label: "3 Năm (36 Tháng)", months: 36, days: 1095, amount: baseMonthly * 36, baseAmount: baseMonthly * 36, discount: 0, discountPercent: 0 },
    ]
  })()

  // Make sure renewCycle points to a valid option
  useEffect(() => {
    if (availableRenewalOptions.length > 0 && !availableRenewalOptions.some((o) => o.cycle === renewCycle)) {
      setRenewCycle(availableRenewalOptions[0].cycle)
    }
  }, [availableRenewalOptions, renewCycle])

  const selectedRenewalOption = availableRenewalOptions.find((o) => o.cycle === renewCycle) || availableRenewalOptions[0]

  const [renewCoupon, setRenewCoupon] = useState("")
  const [renewCouponApplied, setRenewCouponApplied] = useState<{
    code: string
    discount: number
    discountAmount: number
  } | null>(null)
  const validateCouponMutation = useMutation(trpc.hosting.validateCoupon.mutationOptions())

  const renewBaseAmount = selectedRenewalOption?.amount || 0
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
    const hasAddons = Boolean(order?.extraCpu || order?.extraRam || order?.extraDisk)
    try {
      const res = await validateCouponMutation.mutateAsync({
        code,
        orderAmount: renewBaseAmount,
        scope: "vps",
        hasAddons,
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

  return (
    <CustomerShell>
      {/* Nút quay lại */}
      <div className="mb-4">
        <Link
          href={backUrl}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </Link>
      </div>

      {/* Thông báo thao tác */}
      {message && (
        <div
          className={`mb-6 flex items-start justify-between rounded-xl p-4 text-sm font-medium ${message.type === "success"
            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
            : message.type === "pending"
              ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20"
              : "bg-red-500/10 text-red-700 dark:text-red-400 border border-red-500/20"
            }`}
        >
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {query.isLoading ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <Skeleton className="h-9 w-64 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-44 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      ) : query.isError || !order ? (
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground/60" />
          <h2 className="mt-3 text-base font-semibold">Không tìm thấy thông tin Cloud VPS</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Dịch vụ này có thể đã bị hủy hoặc bạn không có quyền truy cập.
          </p>
          <Link href={backUrl} className="mt-4 inline-block">
            <Button variant="outline" size="sm">
              Quay lại danh sách
            </Button>
          </Link>
        </div>
      ) : (
        <>
          {/* Header VPS */}
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {order?.name || order?.label || "Cloud VPS"}
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.badgeClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`} />
                  {badge.label}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {order?.label || "Cloud VPS"} · IP:{" "}
                <span className="font-mono font-medium text-foreground">
                  {order?.ip || "Đang cập nhật"}
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Button
                variant="outline"
                size="sm"
                disabled={action.isPending || isPowerActionProcessing || isExpired}
                onClick={() => runAction("sync")}
                className="gap-1.5"
                title={isExpired ? "VPS đã hết hạn; vui lòng gia hạn để mở khóa công cụ quản lý" : "Đồng bộ trạng thái từ nhà cung cấp"}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${action.isPending ? "animate-spin" : ""}`} />
                Đồng bộ
              </Button>
            </div>
          </div>

          {/* Banner tự động cập nhật Live 3s khi đang khởi tạo */}
          {isPending && (
            <div className="mb-6 flex items-center gap-3.5 rounded-2xl border border-blue-500/30 bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-blue-500/10 p-4 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-600 dark:text-blue-400">
                <RefreshCw className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
              </div>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-blue-900 dark:text-blue-200">
                  Hệ thống đang tiến hành cài đặt Cloud VPS...
                </p>
                <p className="text-xs text-blue-700/80 dark:text-blue-300/80">
                  Nhà cung cấp đang tạo máy ảo và nạp hệ điều hành. Trang đang bật chế độ cập nhật trực tiếp (Live 3s) và sẽ tự động hiển thị IP, mật khẩu ngay khi hoàn tất.
                </p>
              </div>
            </div>
          )}

          {/* 4 Info Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Card 1: Máy chủ */}
            <div className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    <Server className="h-4 w-4" />
                  </div>
                  Máy chủ
                </div>
                <div className="mt-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">Cấu hình</span>
                    <span className="font-semibold text-right max-w-[140px] truncate" title={order.name || order.label}>
                      {order.name || order.label || "Gói VPS"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">CPU</span>
                    <span className="font-semibold">{order.cpu || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">RAM</span>
                    <span className="font-semibold">{order.ram || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">Ổ cứng</span>
                    <span className="font-semibold">{order.disk || "—"}</span>
                  </div>
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-muted-foreground">Địa chỉ IP</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold text-primary">{order.ip || "—"}</span>
                      {order.ip && (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(order.ip, "ip")}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title="Sao chép IP"
                        >
                          {copiedKey === "ip" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Đăng nhập */}
            <div className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <Lock className="h-4 w-4" />
                  </div>
                  Đăng nhập
                </div>
                <div className="mt-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">Port SSH / RDP</span>
                    <span className="font-mono font-semibold">{order.osName?.toLowerCase().includes("win") ? "3389" : "22"}</span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">Tài khoản</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold">{order.username || "root"}</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(order.username || "root", "username")}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="Sao chép tài khoản"
                      >
                        {copiedKey === "username" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="border-b pb-2">
                    <span className="text-xs text-muted-foreground">Mật khẩu</span>
                    <div className="mt-1 flex items-center justify-between rounded-lg border bg-muted/40 px-2.5 py-1">
                      <span className="font-mono text-xs font-semibold truncate max-w-[120px]">
                        {showPassword ? order.password || "••••••••" : "••••••••••••"}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                        >
                          {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(order.password || "", "password")}
                          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                          title="Sao chép mật khẩu"
                        >
                          {copiedKey === "password" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-muted-foreground">Hệ điều hành</span>
                    <span className="font-semibold text-right max-w-[130px] truncate" title={order.osName}>
                      {order.osName || "—"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 3: Điều khiển */}
            <div className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <Settings className="h-4 w-4" />
                  </div>
                  Điều khiển
                </div>
                <div className="mt-4">
                  {isCancelled ? (
                    <div className="rounded-xl bg-destructive/10 p-3 text-xs font-medium text-destructive">
                      Máy chủ này đã bị xóa hoặc hủy, không thể gửi lệnh điều khiển.
                    </div>
                  ) : isExpired ? (
                    <div className="rounded-xl bg-amber-500/10 p-3 text-xs font-medium text-amber-700 dark:text-amber-400">
                      VPS đã hết hạn. Vui lòng gia hạn dịch vụ để mở khóa các công cụ quản lý máy chủ.
                    </div>
                  ) : isPending ? (
                    <div className="rounded-xl bg-blue-500/10 p-3 text-xs font-medium text-blue-700 dark:text-blue-400">
                      Máy chủ đang trong quá trình khởi tạo từ nhà cung cấp.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Button
                        size="sm"
                        disabled={action.isPending || isPowerActionProcessing || isRunning}
                        onClick={() => runAction("1", {}, "Khởi động máy chủ VPS?")}
                        className="w-full justify-start gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <Play className="h-3.5 w-3.5" /> Khởi động (Start)
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={action.isPending || isPowerActionProcessing || isStopped}
                        onClick={() => runAction("2", {}, "Tắt nguồn máy chủ VPS? Các tiến trình đang chạy có thể bị dừng đột ngột.")}
                        className="w-full justify-start gap-2"
                      >
                        <Power className="h-3.5 w-3.5" /> Tắt máy (Stop)
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={action.isPending || isPowerActionProcessing || isStopped}
                        onClick={() => runAction("3", {}, "Khởi động lại máy chủ VPS ngay?")}
                        className="w-full justify-start gap-2"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Khởi động lại (Restart)
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Card 4: Thanh toán */}
            <div className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                    <CreditCard className="h-4 w-4" />
                  </div>
                  Thanh toán
                </div>
                <div className="mt-4 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">Ngày tạo</span>
                    <span className="font-semibold">{formatDate(order.createdAt)}</span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">Hết hạn</span>
                    <span className="font-semibold text-rose-600 dark:text-rose-400">{formatDate(order.endDate)}</span>
                  </div>
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <span className="text-muted-foreground">Chu kỳ</span>
                    <span className="font-semibold">{order.billingCycle || "1 Tháng"}</span>
                  </div>
                  <div className="flex items-center justify-between pb-1.5">
                    <span className="text-muted-foreground">Chi phí</span>
                    <span className="font-semibold text-primary">{formatMoney(order.price || order.totalPrice)}</span>
                  </div>
                </div>
              </div>
              <div className="mt-3 pt-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={action.isPending || isPowerActionProcessing || isCancelled}
                  onClick={() => setActiveDialog("renew")}
                  className="w-full gap-2 border-primary/30 text-primary hover:bg-primary/5"
                >
                  <CalendarPlus className="h-4 w-4" /> Gia hạn dịch vụ
                </Button>
              </div>
            </div>
          </div>

          {/* Công cụ quản lý */}
          <section className="mt-8 rounded-2xl border bg-card p-6 shadow-sm">
            <div className="flex items-center gap-2.5 border-b pb-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Settings className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Công cụ quản lý</h2>
                <p className="text-xs text-muted-foreground">Các chức năng quản trị và cấu hình nâng cao cho Cloud VPS</p>
              </div>
            </div>
            {isExpired && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
                Dịch vụ VPS đã hết hạn. Tất cả công cụ quản lý đã bị khóa; vui lòng gia hạn dịch vụ để tiếp tục sử dụng.
              </div>
            )}

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {/* Tool 1: Cài hệ điều hành */}
              <button
                type="button"
                disabled={isCancelled || isExpired || isPending}
                onClick={handleOpenOsDialog}
                className="flex flex-col items-start rounded-xl border bg-card p-4 text-left transition-all hover:border-primary hover:bg-accent/40 disabled:pointer-events-none disabled:opacity-50 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <HardDrive className="h-5 w-5" />
                </div>
                <div className="mt-3 font-semibold text-sm">Cài hệ điều hành</div>
                <p className="mt-1 text-xs text-muted-foreground">Cài lại OS (Rebuild) nhanh chóng từ kho mẫu có sẵn.</p>
              </button>

              {/* Tool 2: Nâng cấp VPS */}
              <button
                type="button"
                disabled={isCancelled || isExpired || isPending}
                onClick={() => setActiveDialog("upgrade")}
                className="flex flex-col items-start rounded-xl border bg-card p-4 text-left transition-all hover:border-primary hover:bg-accent/40 disabled:pointer-events-none disabled:opacity-50 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <div className="mt-3 font-semibold text-sm">Nâng cấp tài nguyên</div>
                <p className="mt-1 text-xs text-muted-foreground">Mở rộng thêm CPU Core, dung lượng RAM và Ổ cứng SSD.</p>
              </button>

              {/* Tool 3: Chuyển quyền */}
              <button
                type="button"
                disabled={isCancelled || isExpired || isPending}
                onClick={() => setActiveDialog("transfer")}
                className="flex flex-col items-start rounded-xl border bg-card p-4 text-left transition-all hover:border-primary hover:bg-accent/40 disabled:pointer-events-none disabled:opacity-50 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
                  <Users className="h-5 w-5" />
                </div>
                <div className="mt-3 font-semibold text-sm">Chuyển quyền VPS</div>
                <p className="mt-1 text-xs text-muted-foreground">Chuyển giao quyền sở hữu máy chủ sang tài khoản email khác.</p>
              </button>

              {/* Tool 4: Hủy VPS */}
              <button
                type="button"
                disabled={isCancelled || isExpired || isPending}
                onClick={() => setActiveDialog("cancel")}
                className="flex flex-col items-start rounded-xl border border-destructive/20 bg-card p-4 text-left transition-all hover:border-destructive hover:bg-destructive/5 disabled:pointer-events-none disabled:opacity-50 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div className="mt-3 font-semibold text-sm text-destructive">Hủy máy chủ VPS</div>
                <p className="mt-1 text-xs text-muted-foreground">Xóa và ngừng gia hạn máy chủ vĩnh viễn.</p>
              </button>
            </div>
          </section>
        </>
      )}

      {/* DIALOG 1: Cài lại hệ điều hành (Rebuild OS) */}
      {activeDialog === "os" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-xl animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <HardDrive className="h-4 w-4" />
                </div>
                <h3 className="text-base font-semibold">Cài lại hệ điều hành (Rebuild OS)</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>Cảnh báo:</strong> Thao tác cài lại hệ điều hành sẽ xóa sạch toàn bộ dữ liệu hiện tại trên ổ cứng VPS. Hãy chắc chắn bạn đã sao lưu các dữ liệu quan trọng!
                </span>
              </div>

              <div>
                <label className="text-sm font-medium">Chọn hệ điều hành mong muốn:</label>
                {loadingOs ? (
                  <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                    <RefreshCw className="h-4 w-4 animate-spin" /> Đang tải danh sách hệ điều hành...
                  </div>
                ) : (
                  <div className="mt-2 max-h-60 overflow-y-auto space-y-1.5 rounded-xl border p-2">
                    {osList.map((os) => (
                      <label
                        key={os.id}
                        className={`flex items-center gap-3 rounded-lg p-2.5 text-sm cursor-pointer transition-colors ${selectedOs === os.id
                          ? "bg-primary/10 text-primary font-semibold border border-primary/30"
                          : "hover:bg-muted text-foreground"
                          }`}
                      >
                        <input
                          type="radio"
                          name="os"
                          value={os.id}
                          checked={selectedOs === os.id}
                          onChange={(e) => setSelectedOs(e.target.value)}
                          className="h-4 w-4 text-primary"
                        />
                        <span>{os.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2 border-t pt-4">
              <Button variant="outline" size="sm" onClick={() => setActiveDialog(null)}>
                Hủy bỏ
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={action.isPending || isPowerActionProcessing || !selectedOs}
                onClick={() =>
                  runAction(
                    "4",
                    { osId: selectedOs },
                    `Xác nhận cài lại hệ điều hành cho VPS với gói: ${selectedOs}? Toàn bộ dữ liệu cũ sẽ bị xóa.`
                  )
                }
              >
                {action.isPending ? "Đang xử lý..." : "Cài lại hệ điều hành"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 2: Nâng cấp tài nguyên */}
      {activeDialog === "upgrade" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border bg-card p-6 shadow-xl animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <TrendingUp className="h-4 w-4" />
                </div>
                <h3 className="text-base font-semibold">Nâng cấp cấu hình VPS</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <p className="text-muted-foreground">
                Chọn số lượng tài nguyên bạn muốn bổ sung thêm cho máy chủ ảo này:
              </p>

              {/* Addon CPU */}
              <div className="space-y-2 rounded-xl border bg-card/60 p-3">
                <div className="flex items-center justify-between">
                  <label className="font-medium flex items-center gap-1.5 text-foreground">
                    <Cpu className="h-4 w-4 text-primary" />
                    <span>Bổ sung CPU (tối đa 16 Core):</span>
                  </label>
                  <span className="font-semibold text-primary">
                    +{addonCpu} vCPU
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    disabled={addonCpu <= 0}
                    onClick={() => handleCpuChange(addonCpu - 1)}
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <div className="relative flex-1">
                    <Input
                      type="number"
                      min={0}
                      max={16}
                      value={addonCpu === 0 ? "" : addonCpu}
                      placeholder="Nhập số core (0 - 16)"
                      onChange={(e) => handleCpuChange(e.target.value)}
                      className="text-center font-semibold text-sm h-9"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                      Core
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    disabled={addonCpu >= 16}
                    onClick={() => handleCpuChange(addonCpu + 1)}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-1.5 pt-1 overflow-x-auto">
                  <span className="text-[11px] text-muted-foreground shrink-0">Chọn nhanh:</span>
                  {[0, 1, 2, 4, 8, 16].map((val) => (
                    <Button
                      key={val}
                      type="button"
                      size="sm"
                      variant={addonCpu === val ? "default" : "outline"}
                      onClick={() => handleCpuChange(val)}
                      className="h-6 px-2 text-[11px] rounded-md"
                    >
                      {val === 0 ? "0" : `+${val}`}
                    </Button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  * Nhập số lượng CPU cần tăng (tối đa 16 vCPU, nếu nhập quá 16 sẽ tự động về 16).
                </p>
              </div>

              {/* Addon RAM */}
              <div className="space-y-2 rounded-xl border bg-card/60 p-3">
                <div className="flex items-center justify-between">
                  <label className="font-medium flex items-center gap-1.5 text-foreground">
                    <Database className="h-4 w-4 text-primary" />
                    <span>Bổ sung RAM (tối đa 16 GB):</span>
                  </label>
                  <span className="font-semibold text-primary">
                    +{addonRam} GB
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    disabled={addonRam <= 0}
                    onClick={() => handleRamChange(addonRam - 1)}
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <div className="relative flex-1">
                    <Input
                      type="number"
                      min={0}
                      max={16}
                      value={addonRam === 0 ? "" : addonRam}
                      placeholder="Nhập số GB (0 - 16)"
                      onChange={(e) => handleRamChange(e.target.value)}
                      className="text-center font-semibold text-sm h-9"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                      GB
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    disabled={addonRam >= 16}
                    onClick={() => handleRamChange(addonRam + 1)}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-1.5 pt-1 overflow-x-auto">
                  <span className="text-[11px] text-muted-foreground shrink-0">Chọn nhanh:</span>
                  {[0, 1, 2, 4, 8, 16].map((val) => (
                    <Button
                      key={val}
                      type="button"
                      size="sm"
                      variant={addonRam === val ? "default" : "outline"}
                      onClick={() => handleRamChange(val)}
                      className="h-6 px-2 text-[11px] rounded-md"
                    >
                      {val === 0 ? "0" : `+${val}GB`}
                    </Button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  * Nhập số lượng RAM cần tăng (tối đa 16 GB RAM, nếu nhập quá 16 sẽ tự động về 16).
                </p>
              </div>

              {/* Addon Disk */}
              <div className="space-y-2 rounded-xl border bg-card/60 p-3">
                <div className="flex items-center justify-between">
                  <label className="font-medium flex items-center gap-1.5 text-foreground">
                    <HardDrive className="h-4 w-4 text-primary" />
                    <span>Bổ sung Dung lượng SSD (tối đa 200 GB):</span>
                  </label>
                  <span className="font-semibold text-primary">
                    +{addonDisk} GB
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    disabled={addonDisk <= 0}
                    onClick={() => handleDiskChange(Math.max(0, addonDisk - 10))}
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <div className="relative flex-1">
                    <Input
                      type="number"
                      min={0}
                      max={200}
                      value={addonDisk === 0 ? "" : addonDisk}
                      placeholder="Nhập số GB (0 - 200)"
                      onChange={(e) => handleDiskChange(e.target.value)}
                      className="text-center font-semibold text-sm h-9"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
                      GB SSD
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    disabled={addonDisk >= 200}
                    onClick={() => handleDiskChange(Math.min(200, addonDisk + 10))}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-1.5 pt-1 overflow-x-auto">
                  <span className="text-[11px] text-muted-foreground shrink-0">Chọn nhanh:</span>
                  {[0, 10, 20, 50, 100, 200].map((val) => (
                    <Button
                      key={val}
                      type="button"
                      size="sm"
                      variant={addonDisk === val ? "default" : "outline"}
                      onClick={() => handleDiskChange(val)}
                      className="h-6 px-2 text-[11px] rounded-md"
                    >
                      {val === 0 ? "0" : `+${val}GB`}
                    </Button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  * Nhập số lượng Ổ cứng cần tăng (tối đa 200 GB SSD, nếu nhập quá 200 sẽ tự động về 200).
                </p>
              </div>

              {hasAddonSelection && estimatedUpgradeQuote?.billingBasis === "full-cycle" && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
                  VPS đã hết hạn nên phí nâng cấp được tính theo toàn bộ chu kỳ thanh toán hiện tại, không tính theo số ngày còn lại.
                </div>
              )}
              {hasAddonSelection && estimatedUpgradeQuote ? (
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-2 text-xs">
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>Đơn giá niêm yết:</span>
                    <span>25.000đ/CPU · 25.000đ/GB RAM · 15.000đ/10GB SSD</span>
                  </div>
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>Thời hạn còn lại của máy chủ:</span>
                    <span className="font-semibold text-foreground">{estimatedUpgradeQuote.dayLeft} ngày</span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t font-medium text-sm">
                    <span className="text-foreground">Chi phí thanh toán (tỷ lệ ngày):</span>
                    <span className="font-bold text-primary text-base">
                      {formatMoney(estimatedUpgradeQuote.amountToPay)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-blue-500/10 p-3 text-xs text-blue-700 dark:text-blue-300">
                  Biểu phí: 25.000đ/Core CPU/tháng, 25.000đ/GB RAM/tháng, 15.000đ/10GB SSD/tháng. Chi phí sẽ được tính chính xác theo số ngày sử dụng còn lại của máy chủ.
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2 border-t pt-4">
              <Button variant="outline" size="sm" onClick={() => setActiveDialog(null)}>
                Đóng
              </Button>
              <Button
                size="sm"
                disabled={action.isPending || isPowerActionProcessing || !hasAddonSelection}
                onClick={() =>
                  runAction(
                    "10",
                    { cpu: addonCpu, ram: addonRam, disk: addonDisk },
                    `Xác nhận nâng cấp tài nguyên VPS: +${addonCpu} Core CPU, +${addonRam}GB RAM, +${addonDisk}GB SSD với chi phí tạm tính khoảng ${estimatedUpgradeQuote ? formatMoney(estimatedUpgradeQuote.amountToPay) : ""}? Số tiền sẽ được trừ trực tiếp từ số dư tài khoản.`
                  )
                }
              >
                {action.isPending ? "Đang xử lý..." : "Nâng cấp ngay"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 3: Chuyển quyền */}
      {activeDialog === "transfer" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
                  <Users className="h-4 w-4" />
                </div>
                <h3 className="text-base font-semibold">Chuyển quyền quản trị VPS</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-sm text-muted-foreground">
                Sau khi chuyển giao thành công, quyền quản trị và quản lý máy chủ VPS sẽ thuộc về tài khoản nhận.
              </p>

              <div>
                <label className="text-sm font-medium">Email tài khoản nhận:</label>
                <Input
                  type="email"
                  placeholder="user@example.com"
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  className="mt-1.5"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2 border-t pt-4">
              <Button variant="outline" size="sm" onClick={() => setActiveDialog(null)}>
                Hủy bỏ
              </Button>
              <Button
                size="sm"
                disabled={action.isPending || isPowerActionProcessing || !targetEmail.trim()}
                onClick={() =>
                  runAction(
                    "7",
                    { email: targetEmail },
                    `Xác nhận chuyển quyền sở hữu máy chủ VPS này sang tài khoản: ${targetEmail}?`
                  )
                }
              >
                {action.isPending ? "Đang xử lý..." : "Chuyển quyền"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 4: Hủy VPS */}
      {activeDialog === "cancel" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
                  <Trash2 className="h-4 w-4" />
                </div>
                <h3 className="text-base font-semibold text-destructive">Hủy máy chủ VPS</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <div>
                  <h4 className="font-bold text-sm mb-1">Hủy VPS là xóa hoàn toàn dịch vụ</h4>
                  <p className="mb-2"><strong>Đây không phải thao tác cài lại hệ điều hành.</strong> Khi xác nhận, hệ thống sẽ gửi yêu cầu hủy VPS hoàn toàn tới nhà cung cấp:</p>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>VPS và toàn bộ dữ liệu trên máy chủ sẽ bị xóa vĩnh viễn.</li>
                    <li>Không thể khôi phục VPS sau khi nhà cung cấp xử lý yêu cầu hủy.</li>
                    <li>Khoản tiền đã thanh toán cho thời gian sử dụng còn lại <strong>không được hoàn lại</strong>.</li>
                  </ul>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Bạn có chắc chắn muốn hủy máy chủ <strong>{order.name || order.label}</strong> không?
              </p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2 border-t pt-4">
              <Button variant="outline" size="sm" onClick={() => setActiveDialog(null)}>
                Đóng
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={action.isPending || isPowerActionProcessing}
                onClick={() => runAction("6", {}, "Bạn có chắc chắn muốn hủy vĩnh viễn VPS này không?")}
              >
                {action.isPending ? "Đang hủy..." : "Xác nhận hủy dịch vụ"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 5: Gia hạn VPS (Không chiết khấu, trừ thẳng số dư) */}
      {activeDialog === "renew" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                  <CalendarPlus className="h-4 w-4" />
                </div>
                <h3 className="text-base font-semibold">Gia hạn Cloud VPS</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <p className="text-xs text-muted-foreground">
                Chọn thời hạn gia hạn máy chủ VPS. Số tiền gia hạn sẽ được trừ trực tiếp vào số dư tài khoản của bạn.
              </p>

              <div>
                <label className="text-sm font-medium mb-2 block">Thời hạn gia hạn:</label>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {availableRenewalOptions.map((item) => (
                    <label
                      key={item.cycle}
                      className={`flex items-center justify-between rounded-xl border p-3 cursor-pointer transition-all ${renewCycle === item.cycle
                        ? "border-primary bg-primary/10 text-primary font-semibold ring-1 ring-primary/30"
                        : "hover:bg-muted/60 text-foreground"
                        }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="renewCycle"
                          value={item.cycle}
                          checked={renewCycle === item.cycle}
                          onChange={(e) => setRenewCycle(e.target.value)}
                          className="h-4 w-4 text-primary"
                        />
                        <span className="text-sm">{item.label}</span>
                      </div>
                      <span className="text-sm font-semibold">{formatMoney(item.amount)}</span>
                    </label>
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
                    <span>-{renewCouponApplied.discount}% (-{formatMoney(renewDiscountAmount)})</span>
                  </div>
                )}
              </div>

              {/* Hộp tổng thanh toán */}
              <div className="rounded-xl bg-muted/60 p-3.5 border space-y-1.5">
                {renewDiscountAmount > 0 && (
                  <>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Tạm tính:</span>
                      <span>{formatMoney(renewBaseAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      <span>Giảm giá ({renewCouponApplied?.code}):</span>
                      <span>-{formatMoney(renewDiscountAmount)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between pt-1 border-t border-border/50">
                  <span className="text-sm font-medium text-muted-foreground">Thanh toán:</span>
                  <span className="text-base font-bold text-primary">
                    {formatMoney(renewFinalAmount)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2 border-t pt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActiveDialog(null)
                  setRenewCouponApplied(null)
                  setRenewCoupon("")
                }}
              >
                Đóng
              </Button>
              <Button
                size="sm"
                disabled={action.isPending || isPowerActionProcessing || !selectedRenewalOption || selectedRenewalOption.amount <= 0}
                onClick={() =>
                  runAction(
                    "5",
                    {
                      billingcycle: renewCycle,
                      coupon: renewCouponApplied ? renewCouponApplied.code : undefined,
                    },
                    `Xác nhận gia hạn VPS thêm ${selectedRenewalOption?.label} và thanh toán ${formatMoney(renewFinalAmount)} từ số dư tài khoản?`
                  )
                }
              >
                {action.isPending ? "Đang xử lý..." : "Xác nhận gia hạn"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </CustomerShell>
  )
}
