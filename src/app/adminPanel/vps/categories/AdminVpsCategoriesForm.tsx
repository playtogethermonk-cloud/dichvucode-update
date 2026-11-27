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
    nameKey: "name_vncloud",
    statusKey: "status_name_vncloud",
    defaultName: "VPS Gold (VNCLOUD)",
    icon: Server,
    color: "text-amber-500 bg-amber-500/10 border-amber-500/20",
    badgeVariant: "outline" as const,
    badgeColor: "border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30",
  },
  {
    id: "cloudnest",
    title: "CLOUDNEST",
    alias: "VPS Platinum",
    nameKey: "name_cloudnest",
    statusKey: "status_name_cloudnest",
    defaultName: "Cloud VPS Platinum",
    icon: Cloud,
    color: "text-blue-500 bg-blue-500/10 border-blue-500/20",
    badgeVariant: "outline" as const,
    badgeColor: "border-blue-500/40 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30",
  },
  {
    id: "h2cloud",
    title: "H2CLOUD",
    alias: "VPS VIP",
    nameKey: "name_h2cloud",
    statusKey: "status_name_h2cloud",
    defaultName: "Cloud VPS VIP",
    icon: Zap,
    color: "text-purple-500 bg-purple-500/10 border-purple-500/20",
    badgeVariant: "outline" as const,
    badgeColor: "border-purple-500/40 text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/30",
  },
] as const

export default function AdminVpsCategoriesForm({
  initialValues,
}: {
  initialValues: Values
}) {
  const [values, setValues] = useState<Values>(initialValues)
  const [busy, setBusy] = useState(false)

  const handleTextChange = (key: string, val: string) => {
    setValues((prev) => ({ ...prev, [key]: val }))
  }

  const handleToggle = (key: string, checked: boolean) => {
    setValues((prev) => ({ ...prev, [key]: checked ? "1" : "0" }))
  }

  const handleReset = () => {
    setValues(initialValues)
    toast.success("Đã hoàn tác cấu hình về ban đầu")
  }

  const handleSave = async () => {
    setBusy(true)
    try {
      const res = await fetchJson<ApiResult>("/api/admin/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ values }),
      })
      if (res && res.status === "error") {
        toast.error(res.msg || "Không thể cập nhật danh mục")
      } else {
        toast.success(res.msg || "Đã cập nhật danh mục VPS thành công")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi khi lưu cấu hình")
    } finally {
      setBusy(false)
    }
  }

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
        <span className="font-medium text-foreground">Danh mục VPS</span>
      </div>

      {/* Header bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-xs">
            <Layers className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Quản lý danh mục VPS</h1>
            <p className="text-sm text-muted-foreground">
              Cấu hình tên hiển thị và trạng thái hiển thị cho từng nhà cung cấp Cloud VPS trên website.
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
                Lưu thay đổi
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Info notice */}
      <div className="flex items-start gap-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/20 p-4 text-blue-900 dark:text-blue-200 shadow-xs">
        <Info className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
        <div className="text-sm space-y-1">
          <p className="font-medium">Hướng dẫn cấu hình danh mục:</p>
          <p className="text-blue-800/90 dark:text-blue-300/80 leading-relaxed text-xs sm:text-sm">
            Tên danh mục sẽ được hiển thị trên menu điều hướng, thanh lọc sản phẩm và trang bảng giá.
            Khi tắt trạng thái một nhà cung cấp, khách hàng sẽ không thấy các gói VPS của nhà cung cấp đó trên giao diện người dùng.
          </p>
        </div>
      </div>

      {/* 3 Provider Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {PROVIDERS.map((p) => {
          const Icon = p.icon
          const isEnabled = values[p.statusKey] === "1"
          const currentName = values[p.nameKey] ?? ""

          return (
            <Card key={p.id} className="transition-all duration-200 hover:shadow-md border-border/80 flex flex-col justify-between">
              <div>
                <CardHeader className="pb-4">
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
                    <Badge variant={p.badgeVariant} className={`text-xs font-semibold px-2 py-0.5 ${p.badgeColor}`}>
                      {p.id.toUpperCase()}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5 pt-0">
                  {/* Name field */}
                  <div className="space-y-2">
                    <Label htmlFor={p.nameKey} className="text-xs font-medium text-muted-foreground">
                      Tên hiển thị danh mục
                    </Label>
                    <Input
                      id={p.nameKey}
                      name={p.nameKey}
                      value={currentName}
                      placeholder={p.defaultName}
                      onChange={(e) => handleTextChange(p.nameKey, e.target.value)}
                      className="h-9"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Hiển thị cho gói {p.alias} trên giao diện khách hàng.
                    </p>
                  </div>

                  {/* Status switch */}
                  <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/30">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <Label htmlFor={p.statusKey} className="text-sm font-medium cursor-pointer">
                          Trạng thái hiển thị
                        </Label>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {isEnabled ? "Đang bật hiển thị trên website" : "Đang ẩn khỏi khách hàng"}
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
                </CardContent>
              </div>

              <CardFooter className="pt-2 pb-4 text-xs text-muted-foreground border-t bg-muted/10 flex justify-between items-center">
                <span>Khóa cài đặt: <code className="text-[11px] bg-muted px-1 py-0.5 rounded">{p.nameKey}</code></span>
                <span>Trạng thái: {isEnabled ? "Active" : "Hidden"}</span>
              </CardFooter>
            </Card>
          )
        })}
      </div>

      {/* Bottom Save Bar */}
      <Card className="border-dashed bg-muted/20">
        <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>Mọi thay đổi sẽ có hiệu lực ngay lập tức sau khi nhấn &quot;Lưu cấu hình danh mục&quot;.</span>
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
                Lưu cấu hình danh mục
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
