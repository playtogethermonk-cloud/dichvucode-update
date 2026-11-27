"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation } from "@tanstack/react-query"
import { CustomerShell } from "@/components/customer/customer-shell"
import { useSession } from "@/components/auth-session-provider"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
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
  Loader2,
  Wallet,
  ArrowRight,
  ShieldCheck,
  Server,
  Cpu,
  Globe,
  HardDrive,
  Zap,
  MapPin,
  Calendar,
  Layers,
  CheckCircle2,
  Minus,
  Plus,
  Ticket,
  Receipt,
  Sliders,
  X,
  Sparkles,
  Check,
  MemoryStick,
} from "lucide-react"
import type { VpsPlanDetail } from "@/lib/vps-catalog"

function formatVnd(amount: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(amount)
}

const OS_IMAGE_MAP: Record<string, string> = {
  ubuntu: "/assets/images/ubuntu.png",
  debian: "/assets/images/debian.png",
  centos: "/assets/images/centos.png",
  almalinux: "/assets/images/almalinux.png",
  windows: "/assets/images/windows.png",
}

function resolveOsImage(os: { id: string; name: string; image?: string }): string {
  if (os.image && !os.image.endsWith(".svg")) return os.image
  const lower = `${os.name} ${os.id}`.toLowerCase()
  for (const [key, path] of Object.entries(OS_IMAGE_MAP)) {
    if (lower.includes(key)) return path
  }
  return "/assets/images/ubuntu.png"
}

const DEFAULT_OS_LIST = [
  { id: "ubuntu-22.04", name: "Ubuntu 22.04 LTS", image: "/assets/images/ubuntu.png" },
  { id: "ubuntu-20.04", name: "Ubuntu 20.04 LTS", image: "/assets/images/ubuntu.png" },
  { id: "debian-12", name: "Debian 12", image: "/assets/images/debian.png" },
  { id: "debian-11", name: "Debian 11", image: "/assets/images/debian.png" },
  { id: "almalinux-9", name: "AlmaLinux 9", image: "/assets/images/almalinux.png" },
  { id: "centos-7", name: "CentOS 7", image: "/assets/images/centos.png" },
  { id: "windows-2022", name: "Windows Server 2022", image: "/assets/images/windows.png" },
  { id: "windows-2019", name: "Windows Server 2019", image: "/assets/images/windows.png" },
]

export function CloudVpsConfigureClient({ id }: { id: string }) {
  const router = useRouter()
  const session = useSession()
  const trpc = useTRPC()

  const [selectedCycle, setSelectedCycle] = useState("monthly")
  const [selectedOsId, setSelectedOsId] = useState("")
  const [extraCpu, setExtraCpu] = useState(0)
  const [extraRam, setExtraRam] = useState(0)
  const [extraDisk, setExtraDisk] = useState(0)
  const [quantity, setQuantity] = useState(1)

  const [couponInput, setCouponInput] = useState("")
  const [appliedCoupon, setAppliedCoupon] = useState("")
  const [couponDiscountPercent, setCouponDiscountPercent] = useState(0)
  const [couponDiscountAmount, setCouponDiscountAmount] = useState(0)

  const [osValidationError, setOsValidationError] = useState("")
  const [idempotencyKey, setIdempotencyKey] = useState(() => Math.random().toString(36).substring(2))

  // Checkout modal states
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false)
  const [insufficientBalanceModal, setInsufficientBalanceModal] = useState(false)

  // Fetch user stats / wallet balance
  const isLoggedIn = !!session
  const statsQuery = useQuery({
    ...trpc.dashboard.stats.queryOptions(),
    enabled: isLoggedIn,
  })
  const userBalance = Number(statsQuery.data?.balance ?? session?.money ?? 0)

  // Chỉ lấy thông tin gói từ MongoDB qua tRPC.
  const vpsPlanQuery = useQuery({
    ...trpc.hosting.vpsPlanById.queryOptions({ id }),
  })

  // 2. Fetch Dynamic Addon Pricing from CLOUDNEST
  const addonsQuery = useQuery({
    ...trpc.hosting.vpsAddons.queryOptions({ site: "CLOUDNEST" }),
    staleTime: 5 * 60 * 1000,
  })

  // 3. Fetch OS list from CLOUDNEST
  const osListQuery = useQuery({
    ...trpc.hosting.vpsOsList.queryOptions(),
    staleTime: 10 * 60 * 1000,
  })

  const plan = ((vpsPlanQuery.data as any)?.plan || vpsPlanQuery.data || null) as VpsPlanDetail | null
  const rawOsList = (osListQuery.data as Array<{ id: string; name: string; image?: string }>) || []
  const osList = rawOsList.length > 0 ? rawOsList : DEFAULT_OS_LIST

  // Pre-select first OS once available
  useEffect(() => {
    if (!selectedOsId && osList.length > 0) {
      setSelectedOsId(osList[0].id)
    }
  }, [osList, selectedOsId])

  // Ensure selectedCycle matches an available cycle in plan
  useEffect(() => {
    if (plan?.pricing) {
      const keys = Object.keys(plan.pricing)
      if (keys.length > 0 && (!selectedCycle || !plan.pricing[selectedCycle])) {
        const defaultKey = keys.includes("monthly") ? "monthly" : keys[0]
        setSelectedCycle(defaultKey)
      }
    }
  }, [plan, selectedCycle])

  // Rates for addons
  const addonRates = {
    cpu: (addonsQuery.data as any)?.cpu ?? (addonsQuery.data as any)?.cpuRate ?? 70000,
    ram: (addonsQuery.data as any)?.ram ?? (addonsQuery.data as any)?.ramRate ?? 50000,
    disk: (addonsQuery.data as any)?.disk ?? (addonsQuery.data as any)?.diskRate ?? 25000, // per 10GB
  }

  // Calculate pricing breakdown
  const availableCycles = plan
    ? Object.entries(plan.pricing).filter(
      ([, item]) => item && typeof item.amount === "number" && item.amount > 0
    )
    : []

  const currentMonths = plan?.pricing[selectedCycle]?.months || 1
  const basePlanPrice = plan?.pricing[selectedCycle]?.amount || 0

  const cpuAddonPrice = extraCpu * addonRates.cpu * currentMonths
  const ramAddonPrice = extraRam * addonRates.ram * currentMonths
  const diskAddonPrice = extraDisk * addonRates.disk * currentMonths
  const totalAddonsPrice = cpuAddonPrice + ramAddonPrice + diskAddonPrice

  const unitSubtotal = basePlanPrice + totalAddonsPrice
  const subtotal = unitSubtotal * quantity
  const finalPrice = Math.max(0, subtotal - couponDiscountAmount)

  // Re-validate coupon when total changes
  const validateCouponMutation = useMutation(trpc.hosting.validateCoupon.mutationOptions())

  const handleApplyCoupon = () => {
    if (!couponInput.trim()) return

    validateCouponMutation.mutate(
      {
        code: couponInput.trim().toUpperCase(),
        orderAmount: subtotal,
        scope: "vps",
        hasAddons: extraCpu > 0 || extraRam > 0 || extraDisk > 0,
        action: "new",
      },
      {
        onSuccess: (data) => {
          setAppliedCoupon(couponInput.trim().toUpperCase())
          setCouponDiscountPercent(data.discount)
          setCouponDiscountAmount(data.discountAmount)
          toast.success(`Áp dụng mã thành công: Tiết kiệm ${formatVnd(data.discountAmount)} (${data.discount}%)`)
        },
        onError: (err: any) => {
          setAppliedCoupon("")
          setCouponDiscountPercent(0)
          setCouponDiscountAmount(0)
          toast.error(err.message || "Mã ưu đãi không hợp lệ. Vui lòng kiểm tra lại.")
        },
      }
    )
  }

  const handleRemoveCoupon = () => {
    setAppliedCoupon("")
    setCouponDiscountPercent(0)
    setCouponDiscountAmount(0)
    setCouponInput("")
    toast.success("Đã hủy áp dụng mã giảm giá")
  }

  useEffect(() => {
    if (appliedCoupon) {
      validateCouponMutation.mutate(
        {
          code: appliedCoupon,
          orderAmount: subtotal,
          scope: "vps",
          hasAddons: extraCpu > 0 || extraRam > 0 || extraDisk > 0,
          action: "new",
        },
        {
          onSuccess: (data) => {
            setCouponDiscountPercent(data.discount)
            setCouponDiscountAmount(data.discountAmount)
          },
          onError: () => {
            setAppliedCoupon("")
            setCouponDiscountPercent(0)
            setCouponDiscountAmount(0)
          },
        }
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal, extraCpu, extraRam, extraDisk, quantity])

  // Checkout Mutation
  const checkoutMutation = useMutation({
    ...trpc.hosting.vpsCheckout.mutationOptions(),
    onSuccess: (data) => {
      toast.success(data.message || "Đăng ký Cloud VPS thành công!")
      setIsConfirmModalOpen(false)
      router.push("/customer/history/vps/platinum")
    },
    onError: (err) => {
      if (err.message?.includes("Số dư không đủ") || err.message?.includes("balance")) {
        setIsConfirmModalOpen(false)
        setInsufficientBalanceModal(true)
      } else {
        toast.error(err.message || "Đăng ký thất bại. Đã xảy ra lỗi.")
      }
    },
  })

  const handleOpenCheckout = () => {
    if (!isLoggedIn) {
      router.push(`/authentication/login?redirect=${encodeURIComponent(`/cloudvps/${plan?.mongoId || id}`)}`)
      return
    }

    if (!selectedOsId) {
      setOsValidationError("Vui lòng chọn hệ điều hành để tiếp tục")
      const el = document.getElementById("vps-os-options")
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" })
      return
    }

    if (userBalance < finalPrice) {
      setInsufficientBalanceModal(true)
      return
    }

    setIsConfirmModalOpen(true)
  }

  const handleConfirmPayment = () => {
    if (!plan) return
    checkoutMutation.mutate({
      packageId: String(plan.mongoId || plan.id || id),
      site: (plan.site as any) || "CLOUDNEST",
      billingCycle: selectedCycle,
      os: selectedOsId,
      cpu: Number(plan.cpu) + extraCpu,
      ram: Number(plan.ram) + extraRam,
      disk: Number(plan.disk) + extraDisk * 10,
      quantity,
      coupon: appliedCoupon || undefined,
      idempotencyKey,
    })
  }

  // Loading state
  if (vpsPlanQuery.isLoading) {
    return (
      <CustomerShell>
        <div className="w-full max-w-none space-y-6 pb-16">
          <div className="space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-9 w-72" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6">
              <div className="rounded-xl border border-border/80 bg-card p-6 space-y-4">
                <Skeleton className="h-6 w-1/3" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Skeleton className="h-28 rounded-xl" />
                  <Skeleton className="h-28 rounded-xl" />
                  <Skeleton className="h-28 rounded-xl" />
                </div>
              </div>
              <div className="rounded-xl border border-border/80 bg-card p-6 space-y-4">
                <Skeleton className="h-6 w-1/3" />
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-20 rounded-xl" />
                  <Skeleton className="h-20 rounded-xl" />
                </div>
              </div>
            </div>
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-xl border border-border/80 bg-card p-6 space-y-4">
                <Skeleton className="h-6 w-1/2" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-10 w-full rounded-xl mt-6" />
              </div>
            </div>
          </div>
        </div>
      </CustomerShell>
    )
  }

  // Not found state
  if (!plan) {
    return (
      <CustomerShell>
        <div className="py-20 max-w-xl mx-auto text-center px-4">
          <Card className="p-8">
            <h2 className="text-xl font-bold mb-2 text-foreground">Không tìm thấy gói Cloud VPS</h2>
            <p className="text-sm text-muted-foreground mb-6">
              Gói dịch vụ không tồn tại hoặc đã ngừng hỗ trợ đăng ký mới.
            </p>
            <Button asChild>
              <Link href="/vps">
                <ArrowRight className="h-4 w-4 mr-2 rotate-180" />
                Xem danh sách Cloud VPS
              </Link>
            </Button>
          </Card>
        </div>
      </CustomerShell>
    )
  }

  const selectedOs = osList.find((o) => o.id === selectedOsId)

  return (
    <CustomerShell>
      <div className="w-full max-w-none space-y-6 pb-16">
        {/* Breadcrumb & Page Head */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <nav className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
              <Link href="/" className="hover:text-foreground transition-colors">
                Trang chủ
              </Link>
              <span>/</span>
              <Link href="/vps" className="hover:text-foreground transition-colors">
                Cloud VPS
              </Link>
              <span>/</span>
              <span className="font-medium text-foreground">{plan.name}</span>
            </nav>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-3">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Server className="size-5" />
              </span>
              Cấu hình & Đăng ký {plan.name}
            </h1>
          </div>
          <Button variant="outline" size="sm" asChild className="self-start sm:self-auto gap-2">
            <Link href="/vps">
              <ArrowRight className="size-4 rotate-180" />
              Chọn gói VPS khác
            </Link>
          </Button>
        </div>

        {/* Main 2-Column Responsive Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Configuration Options */}
          <div className="lg:col-span-8 space-y-6">
            {/* Section 1: Tài nguyên bổ sung */}
            <Card className="bg-card border-border/80 shadow-sm">
              <CardHeader className="pb-4 border-b border-border/60">
                <div className="flex items-center gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Sliders className="size-4" />
                  </div>
                  <div>
                    <CardTitle className="text-base sm:text-lg font-bold">1. Tài nguyên bổ sung (Tùy chọn)</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Nâng cấp thêm CPU, RAM hoặc dung lượng ổ cứng NVMe tùy theo nhu cầu
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* CPU Stepper Card */}
                  <div className="rounded-xl border border-border/70 bg-card/60 p-4 transition-all hover:border-border">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                      <div className="flex items-center gap-2">
                        <Cpu className="size-4 text-primary" />
                        <span className="text-sm font-semibold text-foreground">CPU thêm</span>
                      </div>
                      <Badge variant="secondary" className="text-[11px] font-semibold text-primary bg-primary/10 border-primary/20">
                        +{formatVnd(addonRates.cpu)}/Core
                      </Badge>
                    </div>

                    <div className="flex items-center rounded-lg border border-border bg-background/50 p-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 rounded-md hover:bg-muted"
                        disabled={extraCpu <= 0}
                        onClick={() => setExtraCpu(Math.max(0, extraCpu - 1))}
                        aria-label="Giảm CPU"
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <div className="flex-1 text-center font-bold text-sm text-foreground">
                        {extraCpu} <span className="text-xs font-normal text-muted-foreground">Core</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 rounded-md hover:bg-muted"
                        disabled={extraCpu >= 10}
                        onClick={() => setExtraCpu(Math.min(10, extraCpu + 1))}
                        aria-label="Tăng CPU"
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>

                    <div className="mt-2.5 text-xs text-muted-foreground flex justify-between items-center">
                      <span>Thành tiền:</span>
                      <span className={`font-semibold ${extraCpu > 0 ? "text-primary font-bold" : "text-muted-foreground"}`}>
                        {extraCpu > 0 ? `+${formatVnd(cpuAddonPrice)}` : "0 ₫"}
                      </span>
                    </div>
                  </div>

                  {/* RAM Stepper Card */}
                  <div className="rounded-xl border border-border/70 bg-card/60 p-4 transition-all hover:border-border">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                      <div className="flex items-center gap-2">
                        <MemoryStick className="size-4 text-primary" />
                        <span className="text-sm font-semibold text-foreground">RAM thêm</span>
                      </div>
                      <Badge variant="secondary" className="text-[11px] font-semibold text-primary bg-primary/10 border-primary/20">
                        +{formatVnd(addonRates.ram)}/GB
                      </Badge>
                    </div>

                    <div className="flex items-center rounded-lg border border-border bg-background/50 p-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 rounded-md hover:bg-muted"
                        disabled={extraRam <= 0}
                        onClick={() => setExtraRam(Math.max(0, extraRam - 1))}
                        aria-label="Giảm RAM"
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <div className="flex-1 text-center font-bold text-sm text-foreground">
                        {extraRam} <span className="text-xs font-normal text-muted-foreground">GB</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 rounded-md hover:bg-muted"
                        disabled={extraRam >= 10}
                        onClick={() => setExtraRam(Math.min(10, extraRam + 1))}
                        aria-label="Tăng RAM"
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>

                    <div className="mt-2.5 text-xs text-muted-foreground flex justify-between items-center">
                      <span>Thành tiền:</span>
                      <span className={`font-semibold ${extraRam > 0 ? "text-primary font-bold" : "text-muted-foreground"}`}>
                        {extraRam > 0 ? `+${formatVnd(ramAddonPrice)}` : "0 ₫"}
                      </span>
                    </div>
                  </div>

                  {/* SSD Stepper Card */}
                  <div className="rounded-xl border border-border/70 bg-card/60 p-4 transition-all hover:border-border">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3">
                      <div className="flex items-center gap-2">
                        <HardDrive className="size-4 text-primary" />
                        <span className="text-sm font-semibold text-foreground">SSD thêm</span>
                      </div>
                      <Badge variant="secondary" className="text-[11px] font-semibold text-primary bg-primary/10 border-primary/20">
                        +{formatVnd(addonRates.disk)}/10GB
                      </Badge>
                    </div>

                    <div className="flex items-center rounded-lg border border-border bg-background/50 p-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 rounded-md hover:bg-muted"
                        disabled={extraDisk <= 0}
                        onClick={() => setExtraDisk(Math.max(0, extraDisk - 1))}
                        aria-label="Giảm SSD"
                      >
                        <Minus className="size-3.5" />
                      </Button>
                      <div className="flex-1 text-center font-bold text-sm text-foreground">
                        {extraDisk * 10} <span className="text-xs font-normal text-muted-foreground">GB</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 rounded-md hover:bg-muted"
                        disabled={extraDisk >= 10}
                        onClick={() => setExtraDisk(Math.min(10, extraDisk + 1))}
                        aria-label="Tăng SSD"
                      >
                        <Plus className="size-3.5" />
                      </Button>
                    </div>

                    <div className="mt-2.5 text-xs text-muted-foreground flex justify-between items-center">
                      <span>Thành tiền:</span>
                      <span className={`font-semibold ${extraDisk > 0 ? "text-primary font-bold" : "text-muted-foreground"}`}>
                        {extraDisk > 0 ? `+${formatVnd(diskAddonPrice)}` : "0 ₫"}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Section 2: Chu kỳ thanh toán */}
            <Card className="bg-card border-border/80 shadow-sm">
              <CardHeader className="pb-4 border-b border-border/60">
                <div className="flex items-center gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Calendar className="size-4" />
                  </div>
                  <div>
                    <CardTitle className="text-base sm:text-lg font-bold">2. Chu kỳ thanh toán</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Chọn chu kỳ thanh toán dài hạn để nhận mức giá ưu đãi hấp dẫn
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-6">
                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                  {availableCycles.map(([key, value]) => {
                    const months = value.months || 1
                    const perMonth = Math.round(value.amount / months)
                    const isSelected = selectedCycle === key
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedCycle(key)}
                        className={`relative flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all cursor-pointer ${isSelected
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm"
                          : "border-border/70 bg-card/60 hover:border-primary/50 hover:bg-muted/30"
                          }`}
                      >
                        {isSelected && (
                          <span className="absolute top-2.5 right-2.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="size-3" />
                          </span>
                        )}
                        <div>
                          <p className={`text-xs sm:text-sm font-bold ${isSelected ? "text-primary" : "text-foreground"}`}>
                            {value.label}
                          </p>
                          <p className="text-sm sm:text-base font-extrabold text-foreground mt-1">
                            {formatVnd(value.amount)}
                          </p>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-2 font-medium">
                          {months > 1 ? `~${formatVnd(perMonth)}/tháng` : "Gói tiêu chuẩn"}
                        </p>
                      </button>
                    )
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Section 3: Hệ điều hành */}
            <Card id="vps-os-options" className="bg-card border-border/80 shadow-sm">
              <CardHeader className="pb-4 border-b border-border/60">
                <div className="flex items-center gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Layers className="size-4" />
                  </div>
                  <div>
                    <CardTitle className="text-base sm:text-lg font-bold">3. Hệ điều hành</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Chọn hệ điều hành cài đặt sẵn trên máy chủ Cloud VPS
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-6">
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                  {osList.map((item) => {
                    const isSelected = selectedOsId === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedOsId(item.id)
                          setOsValidationError("")
                        }}
                        className={`relative flex flex-col items-center justify-center p-4 rounded-xl border text-center transition-all cursor-pointer min-h-[96px] gap-2.5 ${isSelected
                          ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm"
                          : "border-border/70 bg-card/60 hover:border-primary/50 hover:bg-muted/30"
                          }`}
                      >
                        {isSelected && (
                          <span className="absolute top-2 right-2 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <Check className="size-2.5" />
                          </span>
                        )}
                        <img
                          src={resolveOsImage(item)}
                          alt={item.name}
                          className="size-8 object-contain"
                          onError={(e) => {
                            ; (e.currentTarget as HTMLImageElement).src = "/assets/images/ubuntu.png"
                          }}
                        />
                        <span className={`text-xs font-semibold ${isSelected ? "text-primary" : "text-foreground"}`}>
                          {item.name}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {osValidationError && (
                  <p className="text-xs text-destructive font-medium mt-3 flex items-center gap-1.5">
                    <X className="size-3.5" />
                    {osValidationError}
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Section 4: Mã giảm giá */}
            <Card className="bg-card border-border/80 shadow-sm">
              <CardHeader className="pb-4 border-b border-border/60">
                <div className="flex items-center gap-3">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Ticket className="size-4" />
                  </div>
                  <div>
                    <CardTitle className="text-base sm:text-lg font-bold">4. Mã ưu đãi / Giảm giá</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Nhập mã khuyến mãi để nhận chiết khấu trực tiếp vào đơn hàng
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-6 space-y-3">
                <div className="flex gap-2 max-w-md">
                  <Input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Nhập mã ưu đãi (VD: VNHOST)"
                    disabled={validateCouponMutation.isPending}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        handleApplyCoupon()
                      }
                    }}
                    className="font-mono uppercase text-sm"
                  />
                  <Button
                    type="button"
                    onClick={handleApplyCoupon}
                    disabled={validateCouponMutation.isPending || !couponInput.trim()}
                    className="shrink-0"
                  >
                    {validateCouponMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      "Áp dụng"
                    )}
                  </Button>
                </div>

                {appliedCoupon && (
                  <div className="flex items-center justify-between p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm">
                    <div className="flex items-center gap-2">
                      <Sparkles className="size-4 shrink-0 text-emerald-500" />
                      <span>
                        Đã áp dụng mã: <strong className="font-mono">{appliedCoupon}</strong> (Giảm {couponDiscountPercent}% &bull; Tiết kiệm {formatVnd(couponDiscountAmount)})
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRemoveCoupon}
                      className="size-7 p-0 text-muted-foreground hover:text-destructive"
                      title="Hủy mã"
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Order Summary (Sticky on wide desktop) */}
          <div className="xl:col-span-4 xl:sticky xl:top-6 space-y-4">
            <Card className="bg-card border-border/80 shadow-md">
              <CardHeader className="pb-3 border-b border-border/60">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Receipt className="size-4" />
                  </div>
                  <div>
                    <CardTitle className="text-base font-bold text-foreground">Tóm tắt đơn hàng</CardTitle>
                    <p className="text-[11px] text-muted-foreground">Thông tin gói dịch vụ & thanh toán</p>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-5 space-y-4">
                {/* 1. Gói dịch vụ */}
                <div className="flex items-center justify-between py-1 text-sm">
                  <span className="text-muted-foreground">Gói dịch vụ</span>
                  <span className="font-bold text-primary">{plan.name}</span>
                </div>

                {/* 2. Chu kỳ thanh toán */}
                <div className="flex items-center justify-between py-1 text-sm">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Calendar className="size-3.5 text-primary opacity-80" />
                    Chu kỳ
                  </span>
                  <span className="font-semibold text-foreground">
                    {plan.pricing?.[selectedCycle]?.label || selectedCycle}
                  </span>
                </div>

                {/* 3. Hệ điều hành */}
                <div className="flex items-center justify-between py-1 text-sm">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Layers className="size-3.5 text-primary opacity-80" />
                    Hệ điều hành
                  </span>
                  <span className="font-semibold text-foreground truncate max-w-[140px] sm:max-w-[180px] text-right">
                    {selectedOs?.name || "Chưa chọn"}
                  </span>
                </div>

                {/* 4. Số lượng */}
                <div className="flex items-center justify-between py-1 text-sm">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <Server className="size-3.5 text-primary opacity-80" />
                    Số lượng
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-7 rounded-lg border-border"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    >
                      <Minus className="size-3" />
                    </Button>
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      value={quantity}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10)
                        if (!isNaN(val) && val >= 1 && val <= 50) {
                          setQuantity(val)
                        } else if (e.target.value === "") {
                          setQuantity(1)
                        }
                      }}
                      className="h-7 w-12 text-center text-xs font-bold p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-7 rounded-lg border-border"
                      disabled={quantity >= 50}
                      onClick={() => setQuantity((q) => Math.min(50, q + 1))}
                    >
                      <Plus className="size-3" />
                    </Button>
                  </div>
                </div>

                {/* 5. Tài nguyên thêm (chỉ hiển thị khi có chọn thêm) */}
                {totalAddonsPrice > 0 && (
                  <div className="flex items-center justify-between py-1 text-sm text-primary">
                    <span className="flex items-center gap-1.5">
                      <Sliders className="size-3.5 text-primary opacity-80" />
                      Tài nguyên thêm
                    </span>
                    <span className="font-bold">+{formatVnd(totalAddonsPrice)}</span>
                  </div>
                )}

                {/* 5. Mã giảm giá (chỉ hiển thị khi áp dụng thành công) */}
                {appliedCoupon && couponDiscountAmount > 0 && (
                  <div className="flex items-center justify-between py-1 text-sm text-emerald-600 dark:text-emerald-400">
                    <span className="flex items-center gap-1.5">
                      <Ticket className="size-3.5 opacity-80" />
                      Mã ưu đãi ({appliedCoupon})
                    </span>
                    <span className="font-bold">-{formatVnd(couponDiscountAmount)}</span>
                  </div>
                )}

                <Separator className="my-2" />

                {/* Tổng thanh toán */}
                <div className="rounded-xl bg-primary/5 border border-primary/15 p-3.5 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-semibold text-foreground">Tổng thanh toán:</span>
                  <span className="text-lg sm:text-xl font-black text-primary">
                    {formatVnd(finalPrice)}
                  </span>
                </div>

                {/* Nút hành động */}
                <div className="pt-1">
                  {isLoggedIn ? (
                    <Button
                      type="button"
                      size="lg"
                      className="w-full font-bold shadow-md h-11 text-sm"
                      disabled={checkoutMutation.isPending || !selectedOsId}
                      onClick={handleOpenCheckout}
                    >
                      {checkoutMutation.isPending ? (
                        <>
                          <Loader2 className="mr-2 size-4 animate-spin" />
                          Đang khởi tạo máy chủ...
                        </>
                      ) : !selectedOsId ? (
                        "Vui lòng chọn Hệ điều hành"
                      ) : (
                        "Thanh toán ngay"
                      )}
                    </Button>
                  ) : (
                    <Button asChild size="lg" className="w-full font-bold shadow-md h-11 text-sm">
                      <Link href={`/authentication/login?redirect=/cloudvps/${plan?.mongoId || id}`}>
                        Đăng nhập để đăng ký
                      </Link>
                    </Button>
                  )}
                </div>

              </CardContent>
            </Card>
          </div>
        </div>

        {/* Confirmation Modal */}
        <Dialog open={isConfirmModalOpen} onOpenChange={setIsConfirmModalOpen}>
          <DialogContent className="max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <DialogHeader className="text-left">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <ShieldCheck className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    Xác nhận đăng ký Cloud VPS
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Hệ thống sẽ trừ tiền ví và khởi tạo máy chủ ngay lập tức.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="my-3 space-y-2 rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Gói dịch vụ:</span>
                <strong className="text-foreground">{plan.name}</strong>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Chu kỳ:</span>
                <strong className="text-foreground">{plan.pricing?.[selectedCycle]?.label || selectedCycle}</strong>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Hệ điều hành:</span>
                <strong className="text-foreground">{selectedOs?.name}</strong>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Số lượng:</span>
                <strong className="text-primary font-bold">{quantity} máy chủ</strong>
              </div>
              {totalAddonsPrice > 0 && (
                <div className="flex justify-between text-primary">
                  <span>Tài nguyên thêm:</span>
                  <strong>+{formatVnd(totalAddonsPrice)}</strong>
                </div>
              )}
              {appliedCoupon && couponDiscountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Mã ưu đãi ({appliedCoupon}):</span>
                  <strong>-{formatVnd(couponDiscountAmount)}</strong>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-2 text-sm">
                <span className="font-semibold text-foreground">Tổng thanh toán:</span>
                <strong className="text-primary font-black">{formatVnd(finalPrice)}</strong>
              </div>
              <div className="flex justify-between text-muted-foreground pt-1">
                <span>Số dư sau thanh toán:</span>
                <span className="font-bold text-foreground">{formatVnd(userBalance - finalPrice)}</span>
              </div>
            </div>

            <DialogFooter className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 pt-2 w-full">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto h-11 sm:h-12 px-6 rounded-xl text-sm font-semibold hover:bg-muted"
                onClick={() => setIsConfirmModalOpen(false)}
                disabled={checkoutMutation.isPending}
              >
                Hủy
              </Button>
              <Button
                type="button"
                className="w-full sm:flex-1 h-11 sm:h-12 px-6 rounded-xl text-sm sm:text-base font-bold shadow-md bg-primary hover:bg-primary/90 text-primary-foreground whitespace-normal"
                onClick={handleConfirmPayment}
                disabled={checkoutMutation.isPending}
              >
                {checkoutMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Đang khởi tạo máy chủ...
                  </>
                ) : (
                  "Xác nhận & Khởi tạo VPS"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Insufficient Balance Modal */}
        <Dialog open={insufficientBalanceModal} onOpenChange={setInsufficientBalanceModal}>
          <DialogContent className="max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <DialogHeader className="text-left">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                  <Wallet className="size-5" />
                </div>
                <div>
                  <DialogTitle className="text-base font-bold text-foreground">
                    Số dư tài khoản không đủ
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Vui lòng nạp thêm tiền vào tài khoản để hoàn tất đăng ký gói Cloud VPS này.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="my-3 space-y-2.5 rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Cần thanh toán:</span>
                <strong className="text-foreground">{formatVnd(finalPrice)}</strong>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Số dư hiện tại:</span>
                <strong className="text-destructive">{formatVnd(userBalance)}</strong>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-sm">
                <span className="font-semibold text-foreground">Số tiền cần nạp thêm:</span>
                <strong className="font-extrabold text-destructive">{formatVnd(Math.max(0, finalPrice - userBalance))}</strong>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg text-xs"
                onClick={() => setInsufficientBalanceModal(false)}
              >
                Để sau
              </Button>
              <Button asChild className="flex-1 rounded-lg text-xs font-semibold shadow-md">
                <Link href="/customer/deposit">
                  <Wallet className="mr-1.5 size-4" />
                  Nạp tiền ngay
                  <ArrowRight className="ml-1.5 size-4" />
                </Link>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </CustomerShell>
  )
}
