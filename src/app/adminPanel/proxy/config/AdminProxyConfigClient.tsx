"use client"
import { useState, type FormEvent } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "react-hot-toast"
import { CheckCircle2, ChevronRight, KeyRound, Loader2, Save, ShieldCheck } from "lucide-react"
type InitialValues = {
  hasApiKey: boolean
  apiKeyHeader: string
  enabled: boolean
  updatedAt: string | null
}
export default function AdminProxyConfigClient({ initialValues }: {
  initialValues: InitialValues
}) {
  const [apiKey, setApiKey] = useState("")
  const [apiKeyHeader, setApiKeyHeader] = useState(initialValues.apiKeyHeader || "api-key")
  const [hasApiKey, setHasApiKey] = useState(initialValues.hasApiKey)
  const [enabled, setEnabled] = useState(initialValues.enabled)
  const [updatedAt, setUpdatedAt] = useState(initialValues.updatedAt)
  const [saving, setSaving] = useState(false)
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!hasApiKey && !apiKey.trim()) {
      toast.error("Vui lòng nhập API Key CloudNest Proxy")
      return
    }
    setSaving(true)
    try {
      const response = await fetch("/api/admin/proxy-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey, apiKeyHeader }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.ok) {
        throw new Error(result?.msg || "Không thể lưu API Key CloudNest Proxy")
      }
      if (apiKey.trim())
        setHasApiKey(true)
      setEnabled(true)
      setUpdatedAt(new Date().toISOString())
      setApiKey("")
      toast.success(result.msg || "Đã lưu API Key CloudNest Proxy")
    }
    catch (error) {
      toast.error(error instanceof Error ? error.message : "Lỗi khi lưu API Key CloudNest Proxy")
    }
    finally {
      setSaving(false)
    }
  }
  return (<div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/adminPanel" className="hover:text-foreground">Trang chủ</Link>
        <ChevronRight className="h-4 w-4" />
        <Link href="/adminPanel/proxy" className="hover:text-foreground">Proxy</Link>
        <ChevronRight className="h-4 w-4" />
        <span className="font-medium text-foreground">Cấu hình API</span>
      </div>
      <div>
        <p className="text-sm text-muted-foreground">DỊCH VỤ / PROXY</p>
        <h1 className="mt-1 text-2xl font-bold">Cấu hình API CloudNest Proxy</h1>
        <p className="mt-1 text-sm text-muted-foreground">Quản lý thông tin xác thực dùng để kết nối API Proxy của CloudNest.</p>
      </div>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Điều hướng quản trị Proxy">
        <Link href="/adminPanel/proxy" className="rounded-md border px-3 py-2 transition-colors hover:bg-muted">Catalog & giá bán</Link>
        <Link href="/adminPanel/proxy/orders" className="rounded-md border px-3 py-2 transition-colors hover:bg-muted">Đơn hàng</Link>
        <Link href="/adminPanel/proxy/operations" className="rounded-md border px-3 py-2 transition-colors hover:bg-muted">Đối soát thao tác</Link>
        <Link href="/adminPanel/proxy/config" className="rounded-md border border-primary bg-primary/10 px-3 py-2 text-primary">Cấu hình API</Link>
      </nav>
    </div>

    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><KeyRound className="size-5" /></div>
            <div>
              <CardTitle>API Key CloudNest Proxy</CardTitle>
              <CardDescription>Kết nối riêng cho API Proxy, độc lập hoàn toàn với API VPS.</CardDescription>
            </div>
          </div>
          <Badge variant={enabled && hasApiKey ? "default" : "secondary"}>
            {enabled && hasApiKey ? "Đã có API Key" : "Chưa cấu hình API Key"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="proxy-api-key-header">Tên header API Key</Label>
            <Input id="proxy-api-key-header" value={apiKeyHeader} onChange={(event) => setApiKeyHeader(event.target.value)} autoComplete="off" placeholder="api-key" maxLength={64} />
            <p className="text-xs text-muted-foreground">Nhập đúng tên header xác thực do CloudNest cung cấp (ví dụ: api-key hoặc x-api-key). Tên header được lưu riêng, không phải credential của VPS.</p>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="proxy-api-key">API Key</Label>
              {hasApiKey ? <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="size-3.5" /> API Key đã được lưu</span> : <span className="text-xs text-amber-600">Chưa có API Key</span>}
            </div>
            <Input id="proxy-api-key" type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="new-password" placeholder={hasApiKey ? "Để trống để giữ API Key hiện tại" : "Nhập API Key CloudNest cấp cho Proxy"} />
            <p className="text-xs text-muted-foreground">API Key được mã hóa trước khi lưu. Key chỉ dùng cho API Proxy và không đọc hoặc thay đổi credential CloudNest VPS.</p>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-sm text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/20 dark:text-blue-200">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Thông tin kết nối</p>
                <p>Proxy gọi trực tiếp API v1 tại <code className="break-all">https://client.cloudnest.vn/api/v1/proxy</code> và gửi API Key qua header có tên bạn cấu hình ở trên. Không sử dụng luồng lấy auth-token hay credential của API VPS.</p>
                <p>File <code>cloudnestproxy.md</code> hiện không ghi tên header xác thực; cần đối chiếu tên header trong mục API tích hợp của Portal CloudNest và nhập chính xác tại đây.</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">{updatedAt ? `Cập nhật gần nhất: ${new Date(updatedAt).toLocaleString("vi-VN")}` : "Chưa lưu API Key Proxy"}</p>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}
              {saving ? "Đang lưu..." : "Lưu cấu hình API"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  </div>)
}
