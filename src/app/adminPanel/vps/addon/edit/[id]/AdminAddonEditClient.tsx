"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "@/components/ui/card"
import { money, dateTime } from "@/lib/format"
import {
  ArrowLeft,
  Save,
  Layers,
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Server,
  Tag,
  DollarSign,
  TrendingUp,
} from "lucide-react"

interface AdminAddonEditClientProps {
  id: string
}

export function AdminAddonEditClient({ id }: AdminAddonEditClientProps) {
  const router = useRouter()
  const trpc = useTRPC()

  const [values, setValues] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<string>("1")
  const [hasInitialized, setHasInitialized] = useState(false)

  const addonQuery = useQuery(
    trpc.adminServiceCatalog.getVpsAddon.queryOptions({ id })
  ) as any

  const data = addonQuery.data
  const isLoading = addonQuery.isLoading
  const error = addonQuery.error

  useEffect(() => {
    if (data && !hasInitialized) {
      const sale = data.sale || {}
      const initialValues: Record<string, string> = {}
      for (const [key, item] of Object.entries(sale as Record<string, any>)) {
        initialValues[key] = item?.amount != null ? String(item.amount) : ""
      }
      setValues(initialValues)
      setStatus(String(data.status ?? "1"))
      setHasInitialized(true)
    }
  }, [data, hasInitialized])

  const updateMutation = useMutation(
    trpc.adminServiceCatalog.updateVpsAddon.mutationOptions({
      onSuccess: () => {
        toast.success("Lưu cấu hình Addon VPS thành công!")
        addonQuery.refetch()
      },
      onError: (err: any) => {
        toast.error(err.message || "Có lỗi xảy ra khi lưu Addon VPS")
      },
    })
  )

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    updateMutation.mutate({
      id,
      prices: values,
      status,
    })
  }

  if (isLoading) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Đang tải thông tin addon VPS...</p>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="container mx-auto p-4 md:p-6 space-y-4 max-w-5xl">
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-destructive mb-2" />
          <h3 className="text-lg font-semibold text-destructive">Không tìm thấy Addon VPS</h3>
          <p className="text-sm text-muted-foreground mt-1">
            {error?.message || "Addon với ID này không tồn tại trong hệ thống."}
          </p>
          <Button variant="outline" className="mt-4" asChild>
            <Link href="/adminPanel/vps/addon">
              <ArrowLeft className="h-4 w-4 mr-2" /> Quay lại danh sách
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  const pricing = data.pricing || {}
  const sale = data.sale || {}
  const row = data.row || {}

  // Gom các chu kỳ từ cả pricing và sale
  const allCycles = Array.from(
    new Set([...Object.keys(pricing), ...Object.keys(sale)])
  )

  const getCycleTitle = (cycleKey: string) => {
    return (
      sale[cycleKey]?.billing_cycle ||
      pricing[cycleKey]?.billing_cycle ||
      cycleKey
    )
  }

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6 max-w-5xl">
      {/* Breadcrumb & Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <Link href="/adminPanel" className="hover:text-foreground transition-colors">
              Admin
            </Link>
            <span>/</span>
            <Link href="/adminPanel/vps/addon" className="hover:text-foreground transition-colors">
              Addon VPS
            </Link>
            <span>/</span>
            <span className="text-foreground font-medium">Chỉnh sửa</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Layers className="h-6 w-6 text-primary" />
            Chỉnh sửa Addon {data.name} VPS
          </h1>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/adminPanel/vps/addon">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Quay lại danh sách
          </Link>
        </Button>
      </div>

      <form onSubmit={handleSubmit}>
        <Card className="shadow-sm">
          <CardHeader className="bg-muted/30 border-b pb-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg font-bold uppercase tracking-wide">
                  CHỈNH SỬA ADDON {String(data.name || "").toUpperCase()} VPS - #{String(data.id || "")}
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Mã sản phẩm: <code className="bg-muted px-1.5 py-0.5 rounded text-foreground font-mono">{data.productId || data.id}</code>
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-200">
                  <Server className="h-3 w-3 mr-1" />
                  {data.site || "N/A"}
                </Badge>
                {data.typeAddon && (
                  <Badge variant="outline" className="bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border-purple-200">
                    <Tag className="h-3 w-3 mr-1" />
                    {data.typeAddon.toUpperCase()}
                  </Badge>
                )}
                {status === "1" ? (
                  <Badge className="bg-emerald-600 hover:bg-emerald-700">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Đang hoạt động
                  </Badge>
                ) : (
                  <Badge variant="destructive">
                    <AlertCircle className="h-3 w-3 mr-1" />
                    Tạm tắt
                  </Badge>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-6 space-y-6">
            {/* Section 1: Giá gốc (Nhà cung cấp) */}
            <div className="rounded-lg border border-red-200/60 bg-red-50/30 dark:bg-red-950/10 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-red-600" />
                <h3 className="font-semibold text-sm text-red-600 dark:text-red-400">
                  Giá gốc (Nhà cung cấp):
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {allCycles.map((cycleKey) => {
                  const origAmount = pricing[cycleKey]?.amount
                  return (
                    <div key={`orig-${cycleKey}`} className="space-y-1">
                      <Label className="text-xs font-medium text-muted-foreground">
                        {getCycleTitle(cycleKey)}
                      </Label>
                      <Input
                        type="text"
                        value={origAmount != null ? money(origAmount) : "0 VNĐ"}
                        disabled
                        className="bg-background/80 text-xs font-semibold text-red-600 dark:text-red-400 cursor-not-allowed"
                      />
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Section 2: Giá bán (Khách hàng) */}
            <div className="rounded-lg border border-emerald-200/60 bg-emerald-50/30 dark:bg-emerald-950/10 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-600" />
                <h3 className="font-semibold text-sm text-emerald-600 dark:text-emerald-400">
                  Giá bán (Khách hàng):
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {allCycles.map((cycleKey) => (
                  <div key={`sale-${cycleKey}`} className="space-y-1">
                    <Label className="text-xs font-medium">
                      {getCycleTitle(cycleKey)}
                    </Label>
                    <div className="relative">
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        value={values[cycleKey] ?? ""}
                        onChange={(e) =>
                          setValues((prev) => ({
                            ...prev,
                            [cycleKey]: e.target.value,
                          }))
                        }
                        placeholder="0"
                        className="bg-background text-xs font-semibold text-foreground focus-visible:ring-emerald-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Section 3: Cấu hình trạng thái & ngày tháng */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="status" className="text-xs font-medium">
                  Trạng thái:
                </Label>
                <select
                  id="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="1">Hoạt động (Hiển thị và cho phép mua)</option>
                  <option value="0">Tắt (Ẩn khỏi trang mua hàng)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" />
                  Ngày tạo:
                </Label>
                <Input
                  type="text"
                  value={dateTime(row.created_at || data.created_at)}
                  disabled
                  className="bg-muted/50 cursor-not-allowed text-xs text-muted-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  Cập nhật lần cuối:
                </Label>
                <Input
                  type="text"
                  value={dateTime(row.updated_at || data.updated_at)}
                  disabled
                  className="bg-muted/50 cursor-not-allowed text-xs text-muted-foreground"
                />
              </div>
            </div>
          </CardContent>

          <CardFooter className="flex items-center justify-between border-t bg-muted/20 px-6 py-4">
            <Button variant="outline" type="button" asChild>
              <Link href="/adminPanel/vps/addon">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                QUAY LẠI
              </Link>
            </Button>
            <Button
              type="submit"
              disabled={updateMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white min-w-[120px]"
            >
              {updateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ĐANG LƯU...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 mr-2" />
                  LƯU NGAY
                </>
              )}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  )
}
