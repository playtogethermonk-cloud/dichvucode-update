"use client"

import { useState, useId, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation } from "@tanstack/react-query"
import { CustomerShell } from "@/components/customer/customer-shell"
import { useSession } from "@/components/auth-session-provider"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { toast } from "react-hot-toast"
import {
  Globe,
  Sliders,
  Receipt,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Sparkles,
  Lock,
  User,
  Wallet,
  ArrowRight,
  X,
  CreditCard,
  HardDrive,
  Activity,
  Zap,
  Loader2,
} from "lucide-react"

type HostingPackageClientProps = {
  id: string
}

function formatVnd(val: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(val || 0)
}

function generateRandomPassword(length = 14): string {
  const lowercase = "abcdefghjkmnpqrstuvwxyz"
  const uppercase = "ABCDEFGHJKMNPQRSTUVWXYZ"
  const numbers = "23456789"
  const specials = "!@#$%^&*"
  const allChars = lowercase + uppercase + numbers + specials

  let pass = ""
  pass += lowercase[Math.floor(Math.random() * lowercase.length)]
  pass += uppercase[Math.floor(Math.random() * uppercase.length)]
  pass += numbers[Math.floor(Math.random() * numbers.length)]
  pass += specials[Math.floor(Math.random() * specials.length)]

  for (let i = 4; i < length; i++) {
    pass += allChars[Math.floor(Math.random() * allChars.length)]
  }

  // Shuffle
  return pass
    .split("")
    .sort(() => 0.5 - Math.random())
    .join("")
}

export function HostingPackageClient({ id }: HostingPackageClientProps) {
  const router = useRouter()
  const trpc = useTRPC()
  const session = useSession()
  const isLoggedIn = Boolean(session)

  // Form states
  const [domain, setDomain] = useState<string>("")
  const [months, setMonths] = useState<number>(1)
  const [credentialMode, setCredentialMode] = useState<"auto" | "manual">("auto")
  const [username, setUsername] = useState<string>("")
  const [password, setPassword] = useState<string>("")
  const [showPassword, setShowPassword] = useState<boolean>(false)

  // Coupon states
  const [couponInput, setCouponInput] = useState<string>("")
  const [appliedCoupon, setAppliedCoupon] = useState<string>("")

  // Modal states
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false)
  const [insufficientBalanceModal, setInsufficientBalanceModal] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string>("")

  // Unique key for idempotency per session
  const defaultKey = useId().replace(/[:/]/g, "")
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => `hosting-${Date.now()}-${defaultKey}`)

  // Fetch package details
  const packageQuery = useQuery(trpc.hosting.packageById.queryOptions({ id }))
  const pkg = packageQuery.data

  // Canonicalize URL to MongoDB _id if accessed via legacyId
  useEffect(() => {
    if (pkg?.id && id !== pkg.id && typeof window !== "undefined") {
      window.history.replaceState(null, "", `/hosting/${pkg.id}`)
    }
  }, [pkg?.id, id])

  // Fetch user balance
  const statsQuery = useQuery({
    ...trpc.dashboard.stats.queryOptions(),
    enabled: isLoggedIn,
  })
  const userBalance = statsQuery.data?.balance ?? session?.money ?? null

  // Live price quote calculation
  const quoteQuery = useQuery({
    ...trpc.hosting.quote.queryOptions({
      packageId: pkg?.legacyId || id,
      months,
      coupon: appliedCoupon || undefined,
      domain: domain.trim() || undefined,
    }),
    enabled: Boolean(pkg?.legacyId || id),
  })

  // Set default billing cycle once package data is loaded
  const cycles = pkg?.cycles || [
    { months: 1, price: pkg?.price || 0, description: "1 Tháng" },
    { months: 3, price: (pkg?.price || 0) * 3, description: "3 Tháng" },
    { months: 6, price: (pkg?.price || 0) * 6, description: "6 Tháng" },
    { months: 12, price: (pkg?.price || 0) * 12, description: "12 Tháng" },
  ]

  // Pricing calculations
  const rawSubtotal = pkg?.price ? pkg.price * months : 0
  const subtotal = quoteQuery.data?.subtotal ?? rawSubtotal
  const discount = quoteQuery.data?.discountAmount ?? 0
  const totalPrice = quoteQuery.data?.total ?? Math.max(0, subtotal - discount)

  // Validation rules
  const cleanDomain = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  const isDomainValid = Boolean(
    cleanDomain.length >= 3 &&
    cleanDomain.includes(".") &&
    /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(cleanDomain)
  )

  const isManualValid = Boolean(
    credentialMode === "auto" ||
    (
      /^[a-z][a-z0-9]{5,15}$/.test(username.trim()) &&
      password.length >= 12
    )
  )

  // Requirement 6: Button is only enabled when all required fields are valid
  const isFormValid = isDomainValid && isManualValid

  // Mutation to execute order checkout
  const checkoutMutation = useMutation(
    trpc.hosting.checkout.mutationOptions({
      onSuccess: (result) => {
        setIsConfirmModalOpen(false)
        toast.success("Đã thanh toán và tạo dịch vụ Hosting thành công!")
        // Refresh balance query
        statsQuery.refetch?.()
        // Redirect to hosting dashboard or history (Requirement 10)
        if (result?.orderId) {
          router.push(`/customer/history/hosting/dashboard/${result.orderId}`)
        } else {
          router.push("/customer/history/hosting")
        }
      },
      onError: (err: any) => {
        const msg = err?.message || "Đã xảy ra lỗi trong quá trình tạo gói Hosting."
        setErrorMessage(msg)

        // Check if insufficient balance (Requirement 11)
        if (
          msg.toLowerCase().includes("số dư") ||
          msg.toLowerCase().includes("không đủ") ||
          msg.toLowerCase().includes("insufficient") ||
          (userBalance !== null && userBalance < totalPrice)
        ) {
          setIsConfirmModalOpen(false)
          setInsufficientBalanceModal(true)
        } else {
          // Requirement 12: display specific error message clearly
          toast.error(msg)
        }
      },
    })
  )

  // Coupon validation mutation
  const validateCouponMutation = useMutation(trpc.hosting.validateCoupon.mutationOptions())

  // Coupon handling
  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase()
    if (!code) {
      toast.error("Vui lòng nhập mã giảm giá")
      return
    }

    validateCouponMutation.mutate(
      {
        code,
        orderAmount: subtotal,
        scope: "hosting",
        action: "new",
      },
      {
        onSuccess: (data) => {
          setAppliedCoupon(data.code)
          toast.success(`Áp dụng mã ${data.code} thành công (-${data.discount}%)`)
        },
        onError: (err: any) => {
          setAppliedCoupon("")
          toast.error(err.message || "Mã giảm giá không hợp lệ")
        },
      }
    )
  }

  const handleRemoveCoupon = () => {
    setAppliedCoupon("")
    setCouponInput("")
    toast.success("Đã gỡ mã giảm giá")
  }

  // Password & Username generation helpers (Requirement 5)
  const handleGeneratePassword = () => {
    const randomPass = generateRandomPassword(14)
    setPassword(randomPass)
    setShowPassword(true)
    toast.success("Đã tự động tạo mật khẩu ngẫu nhiên an toàn!")
  }

  // Handle click on "Thanh toán" or "Đăng nhập để thanh toán" (Requirement 6, 7, 13)
  const handleCheckoutClick = () => {
    if (!isLoggedIn) {
      // Requirement 13: Redirect to login if guest
      const currentPath = `/hosting/${encodeURIComponent(pkg?.id || id)}`
      router.push(`/authentication/login?redirect=${encodeURIComponent(currentPath)}`)
      return
    }

    if (!isFormValid) {
      if (!isDomainValid) {
        toast.error("Vui lòng nhập tên miền hợp lệ (ví dụ: example.com)")
      } else if (credentialMode === "manual") {
        if (!username.trim() || username.trim().length < 3) {
          toast.error("Vui lòng nhập Username tối thiểu 3 ký tự (chữ cái thường và số)")
        } else if (!password || password.length < 8) {
          toast.error("Vui lòng nhập Mật khẩu tối thiểu 8 ký tự")
        }
      }
      return
    }

    // Open confirmation modal (Requirement 7)
    setErrorMessage("")
    setIsConfirmModalOpen(true)
  }

  // Handle confirm payment (Requirement 9, 10, 11)
  const handleConfirmPayment = () => {
    if (!pkg) return

    // Pre-check coupon validity if applied
    if (appliedCoupon && quoteQuery.data?.couponValid === false) {
      toast.error(quoteQuery.data?.couponMessage || "Mã giảm giá không hợp lệ")
      return
    }

    // Pre-check balance before calling API (Requirement 11)
    if (userBalance !== null && userBalance < totalPrice) {
      setIsConfirmModalOpen(false)
      setInsufficientBalanceModal(true)
      return
    }

    checkoutMutation.mutate({
      packageId: pkg.id || pkg.legacyId || id,
      domain: cleanDomain,
      months,
      idempotencyKey,
      coupon: appliedCoupon || undefined,
      username: credentialMode === "manual" && username.trim() ? username.trim().toLowerCase() : undefined,
      password: credentialMode === "manual" && password ? password : undefined,
    })
  }

  if (packageQuery.isLoading) {
    return (
      <CustomerShell>
        <div className="space-y-6 pb-12">
          {/* Breadcrumb Skeleton */}
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-16" />
            <span className="text-muted-foreground/40">/</span>
            <Skeleton className="h-4 w-16" />
            <span className="text-muted-foreground/40">/</span>
            <Skeleton className="h-4 w-28" />
          </div>

          {/* 2-Column Grid Layout Skeleton */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-6">
              <Card className="shadow-sm border">
                <CardHeader className="pb-4 border-b">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-11 w-11 rounded-xl" />
                    <div className="space-y-2">
                      <Skeleton className="h-5 w-40" />
                      <Skeleton className="h-4 w-64" />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6 pt-6">
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      {[1, 2, 3, 4].map((i) => (
                        <Skeleton key={i} className="h-20 w-full rounded-xl" />
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                </CardContent>
              </Card>
            </div>
            <div className="lg:col-span-4 space-y-4">
              <Card className="shadow-sm border">
                <CardHeader className="pb-3 border-b">
                  <Skeleton className="h-5 w-36" />
                </CardHeader>
                <CardContent className="space-y-4 pt-4">
                  <div className="space-y-3">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-full" />
                  </div>
                  <Skeleton className="h-11 w-full rounded-lg" />
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </CustomerShell>
    )
  }

  if (!pkg) {
    return (
      <CustomerShell>
        <div className="py-16 text-center space-y-4">
          <AlertCircle className="mx-auto h-12 w-12 text-destructive" />
          <h2 className="text-xl font-bold">Không tìm thấy gói Hosting</h2>
          <p className="text-sm text-muted-foreground">
            Gói dịch vụ này hiện không khả dụng hoặc đã ngừng cung cấp.
          </p>
          <Link href="/hosting">
            <Button variant="outline">Quay lại danh sách Hosting</Button>
          </Link>
        </div>
      </CustomerShell>
    )
  }

  return (
    <CustomerShell>
      <div className="space-y-6 pb-12">
        {/* Breadcrumb matching vnhost.vn/hosting/18 */}
        <nav className="flex items-center gap-2 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground transition-colors">
            Trang chủ
          </Link>
          <span>/</span>
          <Link href="/hosting" className="hover:text-foreground transition-colors">
            Hosting
          </Link>
          <span>/</span>
          <span className="font-medium text-foreground">{pkg.name}</span>
        </nav>

        {/* 2-Column Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left Column: Cấu hình dịch vụ (col-lg-8) */}
          <div className="lg:col-span-8 space-y-6">
            <Card className="shadow-sm border bg-card">
              <CardHeader className="pb-4 border-b">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center font-bold">
                    <Sliders className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-lg font-bold">Cấu hình dịch vụ</CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Tùy chỉnh thông số gói hosting theo nhu cầu của bạn
                    </p>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-6 pt-6">
                
                {/* 1. Tên miền (Domain) * (Requirement 2) */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold flex items-center gap-1">
                    <span>Tên miền (Domain)</span>
                    <span className="text-destructive">*</span>
                  </label>
                  
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 flex items-center pointer-events-none text-muted-foreground">
                      <Globe className="h-4 w-4" />
                    </div>
                    
                    <Input
                      type="text"
                      placeholder="example.com"
                      value={domain}
                      onChange={(e) => setDomain(e.target.value.toLowerCase().trim())}
                      className="pl-10 pr-10 h-11 text-sm bg-background font-mono"
                    />

                    {/* Clear button (Requirement 2) */}
                    {domain.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setDomain("")}
                        title="Xóa nhanh nội dung tên miền"
                        className="absolute right-3 p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  
                  <p className="text-xs text-muted-foreground">
                    Nhập tên miền bạn muốn sử dụng cho gói hosting này (VD: example.com)
                  </p>
                </div>

                {/* 2. Chu kỳ thanh toán * */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold flex items-center gap-1">
                    <span>Chu kỳ thanh toán</span>
                    <span className="text-destructive">*</span>
                  </label>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {cycles.map((c) => {
                      const isSelected = months === c.months
                      return (
                        <div
                          key={c.months}
                          onClick={() => setMonths(c.months)}
                          className={`relative cursor-pointer rounded-xl border p-3.5 text-center transition-all ${
                            isSelected
                              ? "border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm"
                              : "border-border hover:border-primary/50 hover:bg-muted/40"
                          }`}
                        >
                          {isSelected && (
                            <div className="absolute top-2 right-2 text-primary">
                              <CheckCircle2 className="h-4 w-4 fill-primary text-primary-foreground" />
                            </div>
                          )}
                          <div className="text-sm font-bold text-foreground">
                            {c.description || `${c.months} Tháng`}
                          </div>
                          <div className="mt-1 text-xs font-semibold text-primary">
                            {formatVnd(c.price)}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* 3. Thông tin đăng nhập Hosting (Requirement 3, 4, 5) */}
                <div className="space-y-3 pt-2">
                  <label className="text-sm font-semibold flex items-center justify-between">
                    <span>Thông tin đăng nhập Hosting</span>
                  </label>

                  {/* Segmented control: Tự động tạo vs Tự nhập (Requirement 3) */}
                  <div className="inline-flex rounded-lg border bg-muted/40 p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setCredentialMode("auto")}
                      className={`px-4 py-2 rounded-md font-medium transition-all ${
                        credentialMode === "auto"
                          ? "bg-background text-foreground shadow-sm font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Tự động tạo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCredentialMode("manual")
                      }}
                      className={`px-4 py-2 rounded-md font-medium transition-all ${
                        credentialMode === "manual"
                          ? "bg-background text-foreground shadow-sm font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Tự nhập
                    </button>
                  </div>

                  {/* Mode: Tự động tạo note (Requirement 3) */}
                  {credentialMode === "auto" ? (
                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex items-center gap-3">
                      <ShieldCheck className="h-5 w-5 text-primary shrink-0" />
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Username được tạo theo tên miền (ví dụ sieuthicode.net → sieuthicode1). Hệ thống kiểm tra trùng trên dữ liệu nội bộ và WHM; nếu đã có sẽ tự tăng số thứ tự. Mật khẩu được tạo ngẫu nhiên an toàn.
                      </p>
                    </div>
                  ) : (
                    /* Mode: Tự nhập fields (Requirement 4 & 5) */
                    <div className="rounded-xl border bg-muted/20 p-4 space-y-4">
                      {/* Username input */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                          <User className="h-3.5 w-3.5" />
                          <span>Username</span>
                          <span className="text-destructive">*</span>
                        </label>
                        <Input
                          type="text"
                          placeholder="Username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""))}
                          className="h-10 text-sm font-mono bg-background"
                          maxLength={16}
                        />
                        <p className="text-[11px] text-muted-foreground">
                          Username phải bắt đầu bằng chữ, gồm 6–16 ký tự chữ thường hoặc số
                        </p>
                      </div>

                      {/* Password input with toggle show/hide and random generator (Requirement 5) */}
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                          <Lock className="h-3.5 w-3.5" />
                          <span>Mật khẩu</span>
                          <span className="text-destructive">*</span>
                        </label>
                        <div className="relative flex items-center">
                          <Input
                            type={showPassword ? "text" : "password"}
                            placeholder="Mật khẩu"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="h-10 text-sm font-mono pr-20 bg-background"
                          />
                          <div className="absolute right-2 flex items-center gap-1">
                            {/* Toggle show/hide password icon */}
                            <button
                              type="button"
                              onClick={() => setShowPassword(!showPassword)}
                              title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                              className="p-1 rounded text-muted-foreground hover:text-foreground transition"
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                            {/* Generate random password icon */}
                            <button
                              type="button"
                              onClick={handleGeneratePassword}
                              title="Tạo mật khẩu ngẫu nhiên"
                              className="p-1 rounded text-indigo-500 hover:text-indigo-600 transition"
                            >
                              <Sparkles className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Mật khẩu tối thiểu 12 ký tự
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. Mã giảm giá (Coupon) */}
                <div className="space-y-2 pt-2 border-t">
                  <label className="text-sm font-semibold">Mã giảm giá (Coupon)</label>
                  <div className="flex gap-2">
                    <Input
                      type="text"
                      placeholder="Nhập mã giảm giá nếu có"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !appliedCoupon) {
                          e.preventDefault()
                          handleApplyCoupon()
                        }
                      }}
                      disabled={validateCouponMutation.isPending}
                      className="h-10 text-sm uppercase bg-background"
                    />
                    {appliedCoupon ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleRemoveCoupon}
                        className="shrink-0 h-10 text-xs text-destructive border-destructive/30 hover:bg-destructive/10"
                      >
                        Hủy mã
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={validateCouponMutation.isPending}
                        className="shrink-0 h-10 text-xs px-4"
                      >
                        {validateCouponMutation.isPending && (
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        )}
                        Áp dụng
                      </Button>
                    )}
                  </div>
                  {appliedCoupon && quoteQuery.data?.couponValid !== false && (
                    <div className="text-xs text-emerald-600 font-medium flex items-center justify-between gap-1.5 mt-1">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Đã áp dụng mã: <strong>{appliedCoupon}</strong></span>
                      </div>
                      {discount > 0 && (
                        <span className="font-semibold shrink-0">(-{formatVnd(discount)})</span>
                      )}
                    </div>
                  )}
                  {appliedCoupon && quoteQuery.data?.couponValid === false && (
                    <div className="text-xs text-destructive font-medium flex items-center gap-1.5 mt-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{quoteQuery.data?.couponMessage || "Mã không hợp lệ cho gói này"}</span>
                    </div>
                  )}
                </div>

              </CardContent>
            </Card>
          </div>

          {/* Right Column: Tổng quan đơn hàng (col-lg-4) */}
          <div className="lg:col-span-4 sticky top-20 space-y-4">
            <Card className="shadow-sm border bg-card">
              <CardHeader className="pb-3 border-b">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Receipt className="h-5 w-5 text-primary" />
                  <span>Tổng quan đơn hàng</span>
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-4 pt-4">
                {/* Pricing breakdown */}
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Gói dịch vụ:</span>
                    <span className="font-medium text-foreground">{pkg.name}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Chu kỳ:</span>
                    <span className="font-medium text-foreground">{months} Tháng</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Tên miền:</span>
                    <span className="font-medium text-foreground truncate max-w-[170px]">
                      {cleanDomain || <span className="text-muted-foreground/60 italic">Chưa nhập</span>}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Tạm tính:</span>
                    <span className="font-medium text-foreground">{formatVnd(subtotal)}</span>
                  </div>
                  {discount > 0 && appliedCoupon && quoteQuery.data?.couponValid !== false && (
                    <div className="flex justify-between text-emerald-600 font-medium">
                      <span>Giảm giá ({appliedCoupon}):</span>
                      <span>-{formatVnd(discount)}</span>
                    </div>
                  )}
                </div>

                <Separator />

                {/* Total amount */}
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold">Tổng thanh toán:</span>
                  <span className="text-xl font-extrabold text-primary">
                    {formatVnd(totalPrice)}
                  </span>
                </div>

                {/* Balance display (if logged in) */}
                {isLoggedIn && (
                  <div className="rounded-lg bg-muted/40 p-2.5 text-xs flex items-center justify-between text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-primary" />
                      <span>Số dư tài khoản:</span>
                    </span>
                    <span className="font-bold text-foreground">
                      {userBalance !== null ? formatVnd(userBalance) : "0 đ"}
                    </span>
                  </div>
                )}

                {/* Checkout button (Requirement 6 & 13) */}
                {!isLoggedIn ? (
                  /* Requirement 13: Đăng nhập để thanh toán */
                  <Button
                    type="button"
                    onClick={handleCheckoutClick}
                    className="w-full h-11 rounded-xl text-sm font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-md transition"
                  >
                    Đăng nhập để thanh toán
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  /* Requirement 6: Nút 'Thanh toán' chỉ sáng lên và click được khi nhập đủ thông tin */
                  <Button
                    type="button"
                    disabled={!isFormValid || checkoutMutation.isPending}
                    onClick={handleCheckoutClick}
                    className={`w-full h-11 rounded-xl text-sm font-bold transition-all duration-200 ${
                      isFormValid && !checkoutMutation.isPending
                        ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/25 cursor-pointer opacity-100"
                        : "bg-muted text-muted-foreground border cursor-not-allowed opacity-50 pointer-events-none"
                    }`}
                  >
                    {checkoutMutation.isPending ? "Đang xử lý..." : "Thanh toán"}
                  </Button>
                )}

                <div className="text-[11px] text-center text-muted-foreground flex items-center justify-center gap-1.5 pt-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Kích hoạt tự động ngay sau khi thanh toán</span>
                </div>

              </CardContent>
            </Card>
          </div>

        </div>
      </div>

      {/* Confirmation Modal (Requirements 7, 8, 9, 10, 11) */}
      <Dialog open={isConfirmModalOpen} onOpenChange={setIsConfirmModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
              <CreditCard className="h-5 w-5 text-primary" />
              Xác nhận thanh toán Hosting
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Kiểm tra thông tin chi tiết đơn hàng trước khi tiến hành trừ tiền ví và kích hoạt dịch vụ.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            {/* Order details summary list (Requirement 7) */}
            <div className="rounded-xl border bg-muted/40 p-3.5 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tên gói Hosting:</span>
                <span className="font-bold text-foreground">{pkg.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tên miền:</span>
                <span className="font-semibold text-foreground font-mono">{cleanDomain}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Chu kỳ:</span>
                <span className="font-semibold text-foreground">{months} tháng</span>
              </div>
              <Separator />
              <div className="flex justify-between items-baseline pt-1">
                <span className="font-semibold text-foreground">Tổng tiền cần thanh toán:</span>
                <span className="text-base font-extrabold text-primary">
                  {formatVnd(totalPrice)}
                </span>
              </div>
            </div>

            {/* Warning note box (Requirement 7) */}
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <p className="leading-relaxed">
                Vui lòng xác nhận trước khi thanh toán. Hệ thống sẽ trừ tiền tự động trong tài khoản của bạn và tạo gói Hosting này ngay lập tức. Hành động này không thể hoàn tác.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            {/* Requirement 8: Nút 'Hủy thanh toán' đóng modal và không làm gì cả */}
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmModalOpen(false)}
              disabled={checkoutMutation.isPending}
            >
              Hủy thanh toán
            </Button>

            {/* Requirement 9: Nút 'Xác nhận thanh toán' */}
            <Button
              type="button"
              onClick={handleConfirmPayment}
              disabled={checkoutMutation.isPending}
              className="bg-primary text-primary-foreground font-semibold"
            >
              {checkoutMutation.isPending ? "Đang xử lý..." : "Xác nhận thanh toán"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Insufficient Balance Modal (Requirement 11) */}
      <Dialog open={insufficientBalanceModal} onOpenChange={setInsufficientBalanceModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-destructive">
              <AlertCircle className="h-5 w-5 text-destructive" />
              Số dư không đủ
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-sm">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Số dư tài khoản của bạn không đủ để thanh toán đơn hàng này. Vui lòng nạp thêm tiền để tiếp tục.
            </p>

            <div className="rounded-xl border bg-muted/40 p-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tổng tiền đơn hàng:</span>
                <span className="font-bold text-foreground">{formatVnd(totalPrice)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Số dư hiện tại:</span>
                <span className="font-semibold text-foreground">{formatVnd(userBalance || 0)}</span>
              </div>
              <Separator />
              <div className="flex justify-between text-destructive font-bold">
                <span>Số tiền còn thiếu:</span>
                <span>{formatVnd(Math.max(0, totalPrice - (userBalance || 0)))}</span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setInsufficientBalanceModal(false)}
            >
              Đóng
            </Button>
            {/* Requirement 11: Nút 'Nạp tiền ngay' chuyển hướng sang trang nạp tiền */}
            <Button
              type="button"
              onClick={() => {
                setInsufficientBalanceModal(false)
                router.push("/customer/deposit")
              }}
              className="bg-primary text-primary-foreground font-semibold"
            >
              Nạp tiền ngay
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </CustomerShell>
  )
}
