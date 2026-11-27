"use client"

import { useState } from "react"
import Link from "next/link"
import {
  Layers,
  ChevronRight,
  Info,
  Save,
  Loader2,
  Server,
  Cloud,
  Zap,
  CheckCircle2,
  EyeOff,
  RotateCcw,
  Copy,
  Check,
  Eye,
  Lock,
  Percent,
  CircleDollarSign,
  Terminal,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { fetchJson, type ApiResult } from "@/lib/client-api"

type Values = Record<string, string>

const PROVIDERS = [
  {
    id: "vncloud",
    title: "VNCLOUD",
    alias: "VPS Gold",
    defaultName: "VPS Gold (VNCLOUD)",
    statusKey: "status_name_vncloud",
    nameKey: "name_vncloud",
    userKey: "api_username",
    appKey: "api_app",
    secretKey: "api_secret",
    marginPercentKey: "ck_vncloud",
    marginFixedKey: "price_ck_vncloud",
    addonPercentKey: "addon_ck_vncloud",
    addonFixedKey: "addon_price_ck_vncloud",
    icon: Server,
    color: "text-amber-500 bg-amber-500/10 border-amber-500/20",
    badgeColor: "border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30",
  },
  {
    id: "cloudnest",
    title: "CLOUDNEST",
    alias: "VPS Platinum",
    defaultName: "Cloud VPS Platinum",
    statusKey: "status_name_cloudnest",
    nameKey: "name_cloudnest",
    userKey: "api_username_cloudnest",
    appKey: "api_app_cloudnest",
    secretKey: "api_secret_cloudnest",
    marginPercentKey: "ck_cloudnest",
    marginFixedKey: "price_ck_cloudnest",
    addonPercentKey: "addon_ck_cloudnest",
    addonFixedKey: "addon_price_ck_cloudnest",
    icon: Cloud,
    color: "text-blue-500 bg-blue-500/10 border-blue-500/20",
    badgeColor: "border-blue-500/40 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30",
  },
  {
    id: "h2cloud",
    title: "H2CLOUD",
    alias: "VPS VIP",
    defaultName: "Cloud VPS VIP",
    statusKey: "status_name_h2cloud",
    nameKey: "name_h2cloud",
    userKey: "api_username_h2cloud",
    appKey: "api_app_h2cloud",
    secretKey: "api_secret_h2cloud",
    marginPercentKey: "ck_h2cloud",
    marginFixedKey: "price_ck_h2cloud",
    addonPercentKey: "addon_ck_h2cloud",
    addonFixedKey: "addon_price_ck_h2cloud",
    icon: Zap,
    color: "text-purple-500 bg-purple-500/10 border-purple-500/20",
    badgeColor: "border-purple-500/40 text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/30",
  },
] as const

export default function AdminVpsConfigForm({
  initialValues,
  siteUrl,
}: {
  initialValues: Values
  siteUrl: string
}) {
  const [values, setValues] = useState<Values>(initialValues)
  const [busy, setBusy] = useState(false)
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({})
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const handleTextChange = (key: string, val: string) => {
    setValues((prev) => ({ ...prev, [key]: val }))
  }

  const handleToggle = (key: string, checked: boolean) => {
    setValues((prev) => ({ ...prev, [key]: checked ? "1" : "0" }))
  }

  const toggleSecret = (key: string) => {
    setShowSecrets((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    toast.success("Đã sao chép đường dẫn cron job")
    setTimeout(() => setCopiedKey(null), 2000)
  }

  const handleReset = () => {
    setValues(initialValues)
    toast.success("Đã hoàn tác cấu hình về ban đầu")
  }

  const handleSave = async () => {
    setBusy(true)
    try {
      const res = await fetchJson<ApiResult>("/api/admin/vps-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ values }),
      })
      if (res && res.status === "error") {
        toast.error(res.msg || "Không thể lưu cấu hình")
      } else {
        toast.success(res.msg || "Đã lưu cấu hình Cloud VPS thành công")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi lưu cấu hình")
    } finally {
      setBusy(false)
    }
  }

  const configured = PROVIDERS.some(
    (p) => values[p.userKey] && values[p.appKey] && values[p.secretKey]
  )

  const cronJobs = [
    {
      id: "plan",
      label: "Đồng bộ gói VPS (Plans)",
      url: `${siteUrl}/api/v1/cloudvps/plan`,
      desc: "Cập nhật danh sách cấu hình và giá gói từ tất cả đại lý",
    },
    {
      id: "os",
      label: "Đồng bộ hệ điều hành (OS Templates)",
      url: `${siteUrl}/api/v1/cloudvps/os`,
      desc: "Cập nhật template hệ điều hành (Windows, Linux) mới nhất",
    },
    {
      id: "addon",
      label: "Đồng bộ tiện ích bổ sung (Addons)",
      url: `${siteUrl}/api/v1/cloudvps/addon`,
      desc: "Cập nhật giá mở rộng RAM, CPU, SSD và IP bổ sung",
    },
  ]

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Breadcrumb matching vnhost.io.vn */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground flex-wrap">
        <Link href="/adminPanel" className="hover:text-foreground transition-colors">
          Trang chủ
        </Link>
        <ChevronRight className="h-4 w-4" />
        <Link href="/adminPanel/vps/plan" className="hover:text-foreground transition-colors">
          VPS
        </Link>
        <ChevronRight className="h-4 w-4" />
        <span className="font-medium text-foreground">Cấu hình API Cloud</span>
      </div>

      {/* Header bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-xs">
            <Layers className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Cấu hình thông tin API Cloud</h1>
            <p className="text-sm text-muted-foreground">
              Quản lý khóa API kết nối nhà cung cấp Cloud VPS và thiết lập tỷ lệ lợi nhuận kinh doanh.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleReset}
            disabled={busy}
            className="gap-1.5"
          >
            <RotateCcw className="h-4 w-4" />
            Hoàn tác
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={busy}
            className="gap-2"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang lưu…
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Lưu cấu hình
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Info notice */}
<div className="flex items-start gap-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/20 p-4 text-blue-900 dark:text-blue-200 shadow-xs">
        <Info className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
        <div className="text-sm space-y-1">
          <p className="font-medium">Lưu ý tích hợp API nhà cung cấp:</p>
          <p className="text-blue-800/90 dark:text-blue-300/80 leading-relaxed text-xs sm:text-sm">
            Vui lòng liên hệ nhà cung cấp để nhận thông tin API và đảm bảo IP máy chủ đã được thêm vào danh sách trắng (whitelist) của nhà cung cấp.
            Nếu bất kỳ thông tin API nào bị bỏ trống, các tác vụ tự động (Cron job và tạo VPS) sẽ tự động bỏ qua nhà cung cấp đó.
          </p>
        </div>
      </div>

      {/* Cron jobs card if configured */}
      {configured && (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              <CardTitle className="text-base font-semibold text-amber-900 dark:text-amber-200">
                Lệnh Cron Job đồng bộ dữ liệu tự động
              </CardTitle>
            </div>
            <CardDescription className="text-xs text-amber-800/80 dark:text-amber-300/70">
              Thiết lập cron job định kỳ trên máy chủ để cập nhật giá gói, hệ điều hành và addon từ các nhà cung cấp có API.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-0">
            {cronJobs.map((cj) => (
              <div
                key={cj.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-lg border bg-background/80"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[11px] font-mono font-semibold uppercase">
                      {cj.id}
                    </Badge>
                    <span className="text-xs font-medium text-foreground">{cj.label}</span>
                  </div>
                  <code className="text-xs font-mono text-muted-foreground break-all select-all block">
                    {cj.url}
                  </code>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopy(cj.url, cj.id)}
                  className="h-8 shrink-0 gap-1.5 self-start sm:self-center"
                >
                  {copiedKey === cj.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      <span className="text-xs text-emerald-600 font-medium">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span className="text-xs">Sao chép</span>
                    </>
                  )}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* 3 Provider Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {PROVIDERS.map((p) => {
          const Icon = p.icon
          const isEnabled = values[p.statusKey] === "1"
          const currentName = values[p.nameKey] ?? ""

          return (
            <Card key={p.id} className="transition-all duration-200 hover:shadow-md border-border/80 flex flex-col justify-between">
              <div>
                <CardHeader className="pb-4 border-b">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className={`p-2 rounded-lg border ${p.color}`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <CardTitle className="text-base font-semibold">{p.title}</CardTitle>
                        <CardDescription className="text-xs">{p.alias}</CardDescription>
                      </div>
                    </div>
                    <Badge variant="outline" className={`text-xs font-semibold px-2 py-0.5 ${p.badgeColor}`}>
                      {p.id.toUpperCase()}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-6 pt-5">
                  {/* Status & Name */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/30">
                      <div className="space-y-0.5">
                        <Label htmlFor={p.statusKey} className="text-sm font-medium cursor-pointer">
                          Trạng thái hoạt động
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          {isEnabled ? "Đang bật cung cấp" : "Tạm ẩn"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="secondary"
                          className={
                            isEnabled
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[11px]"
                              : "bg-muted text-muted-foreground border-border text-[11px]"
                          }
                        >
                          {isEnabled ? (
                            <span className="flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Bật
                            </span>
                          ) : (
                            <span className="flex items-center gap-1">
                              <EyeOff className="h-3 w-3" /> Ẩn
                            </span>
                          )}
                        </Badge>
                        <Switch
                          id={p.statusKey}
                          checked={isEnabled}
                          onCheckedChange={(checked) => handleToggle(p.statusKey, checked)}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={p.nameKey} className="text-xs font-medium text-muted-foreground">
                        Tên loại VPS ({p.alias})
                      </Label>
                      <Input
                        id={p.nameKey}
                        value={currentName}
                        placeholder={p.defaultName}
                        onChange={(e) => handleTextChange(p.nameKey, e.target.value)}
                        className="h-9"
                      />
                    </div>
                  </div>

                  {/* API Credentials */}
                  <div className="space-y-3 pt-2 border-t">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <Lock className="h-3.5 w-3.5" />
                      Thông tin API ({p.title})
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={p.userKey} className="text-xs text-muted-foreground">
                        API Username (Được cấp)
                      </Label>
                      <Input
                        id={p.userKey}
                        value={values[p.userKey] || ""}
                        placeholder="username"
                        onChange={(e) => handleTextChange(p.userKey, e.target.value)}
                        className="h-9 font-mono text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor={p.appKey} className="text-xs text-muted-foreground">
                        API App / Client ID
                      </Label>
                      <Input
                        id={p.appKey}
                        value={values[p.appKey] || ""}
                        placeholder="app-id-or-key"
                        onChange={(e) => handleTextChange(p.appKey, e.target.value)}
                        className="h-9 font-mono text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor={p.secretKey} className="text-xs text-muted-foreground">
                          API Secret
                        </Label>
                        <button
                          type="button"
                          onClick={() => toggleSecret(p.secretKey)}
                          className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1"
                        >
                          {showSecrets[p.secretKey] ? (
                            <>
                              <EyeOff className="h-3 w-3" /> Ẩn
                            </>
                          ) : (
                            <>
                              <Eye className="h-3 w-3" /> Hiện
                            </>
                          )}
                        </button>
                      </div>
                      <Input
                        id={p.secretKey}
                        type={showSecrets[p.secretKey] ? "text" : "password"}
                        value={values[p.secretKey] || ""}
                        placeholder="••••••••••••"
                        onChange={(e) => handleTextChange(p.secretKey, e.target.value)}
                        className="h-9 font-mono text-xs"
                      />
                    </div>
                  </div>

                  {/* VPS Profit Margin */}
                  <div className="space-y-3 pt-2 border-t">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <Percent className="h-3.5 w-3.5" />
                      Lợi nhuận gói VPS
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor={p.marginPercentKey} className="text-xs text-muted-foreground">
                          Lãi (%)
                        </Label>
                        <div className="relative">
                          <Input
                            id={p.marginPercentKey}
                            value={values[p.marginPercentKey] || ""}
                            placeholder="15"
                            onChange={(e) => handleTextChange(p.marginPercentKey, e.target.value)}
                            className="h-9 pr-7"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            %
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor={p.marginFixedKey} className="text-xs text-muted-foreground">
                          Lãi cụ thể (VND)
                        </Label>
                        <div className="relative">
                          <Input
                            id={p.marginFixedKey}
                            value={values[p.marginFixedKey] || ""}
                            placeholder="50000"
                            onChange={(e) => handleTextChange(p.marginFixedKey, e.target.value)}
                            className="h-9 pr-7"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            đ
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Addon Profit Margin */}
                  <div className="space-y-3 pt-2 border-t">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <CircleDollarSign className="h-3.5 w-3.5" />
                      Lợi nhuận Addon VPS
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor={p.addonPercentKey} className="text-xs text-muted-foreground">
                          Lãi Addon (%)
                        </Label>
                        <div className="relative">
                          <Input
                            id={p.addonPercentKey}
                            value={values[p.addonPercentKey] || ""}
                            placeholder="10"
                            onChange={(e) => handleTextChange(p.addonPercentKey, e.target.value)}
                            className="h-9 pr-7"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            %
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor={p.addonFixedKey} className="text-xs text-muted-foreground">
                          Lãi Addon (VND)
                        </Label>
                        <div className="relative">
                          <Input
                            id={p.addonFixedKey}
                            value={values[p.addonFixedKey] || ""}
                            placeholder="20000"
                            onChange={(e) => handleTextChange(p.addonFixedKey, e.target.value)}
                            className="h-9 pr-7"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            đ
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </div>

              <CardFooter className="pt-2 pb-4 text-xs text-muted-foreground border-t bg-muted/10 flex justify-between items-center">
                <span>Nhà cung cấp: <strong className="text-foreground">{p.title}</strong></span>
                <span>Trạng thái: {isEnabled ? "Active" : "Hidden"}</span>
              </CardFooter>
            </Card>
          )
        })}
      </div>

      <Card className="border-primary/20 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Lock className="h-4 w-4" />Bảo vệ chống spam API VPS</CardTitle>
<CardDescription>Áp dụng cho mua, gia hạn và nâng cấp VPS khi nhà cung cấp báo thiếu số dư. Khi đạt ngưỡng, các thao tác tiếp theo của khách bị chặn trước khi gọi API; admin nhận một cảnh báo Telegram cho mỗi lần khóa.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
<div className="space-y-2"><Label>Số lần lỗi API tối đa</Label><Input type="number" min="1" max="100" value={values.vps_api_error_max_attempts || "5"} onChange={(e) => handleTextChange("vps_api_error_max_attempts", e.target.value)} /><p className="text-xs text-muted-foreground">Mặc định: 5 lần.</p></div>
<div className="space-y-2"><Label>Thời gian khóa (giây)</Label><Input type="number" min="1" max="86400" value={values.vps_api_error_block_seconds || "300"} onChange={(e) => handleTextChange("vps_api_error_block_seconds", e.target.value)} /><p className="text-xs text-muted-foreground">Mặc định: 300 giây.</p></div>
        </CardContent>
      </Card>

      {/* Note & Bottom Save Bar */}
      <Card className="border-dashed bg-muted/20">
        <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>
<strong>Mẹo định giá:</strong> Nếu muốn tính lãi theo số tiền cố định thay vì tỷ lệ %, hãy điền ô &quot;Lãi cụ thể (VND)&quot; và để trống ô &quot;Lãi (%)&quot;.
            </span>
          </div>
          <Button
            type="button"
            onClick={handleSave}
            disabled={busy}
            className="w-full sm:w-auto gap-2"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang lưu thay đổi…
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Lưu tất cả cấu hình
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
