"use client"

import { useState, useEffect, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/components/ui/toast"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ArrowLeft,
  Save,
  Server,
  Key,
  Calendar,
  User,
  CreditCard,
  TrendingUp,
  RefreshCw,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  Send,
  Eye,
  EyeOff,
  Copy,
  Check,
  ShieldAlert,
  HardDrive,
  Cpu,
  Layers,
} from "lucide-react"

interface AdminVpsEditClientProps {
  id: string
}

export function AdminVpsEditClient({ id }: AdminVpsEditClientProps) {
  const router = useRouter()
  const api = useTRPC()
  const queryClient = useQueryClient()

  const [passwordVisible, setPasswordVisible] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  // Dialog states
  const [rebuildModalOpen, setRebuildModalOpen] = useState(false)
  const [selectedOsId, setSelectedOsId] = useState("")
  const [transferModalOpen, setTransferModalOpen] = useState(false)
  const [transferEmail, setTransferEmail] = useState("")
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  // Form states
  const [form, setForm] = useState({
    site: "VNCLOUD" as "VNCLOUD" | "CLOUDNEST" | "H2CLOUD",
    vpsId: "",
    remoteId: "",
    status: "active" as "active" | "pending" | "cancel" | "cancelled" | "expired" | "suspended" | "deleted",
    ip: "",
    username: "root",
    password: "",
    os: "",
    price: 0,
    cost: 0,
    totalPrice: 0,
    totalCost: 0,
    billingCycle: "monthly",
    billingCycleDay: 30,
    nextDueDate: "",
    textConfig: "",
  })

  // Query VPS detail
  const { data: vps, isLoading, isError, refetch, isFetching } = useQuery({
    ...api.adminVps.getDetail.queryOptions({ id }),
    refetchOnWindowFocus: false,
  })

  // Sync form state when query returns data
  useEffect(() => {
    if (vps) {
      setForm({
        site: (vps.site || "VNCLOUD") as any,
        vpsId: vps.vpsId || "",
        remoteId: vps.remoteId || "",
        status: (vps.status || "active") as any,
        ip: vps.ip || "",
        username: vps.username || "root",
        password: vps.password || "",
        os: vps.os || "",
        price: vps.price || 0,
        cost: vps.cost || 0,
        totalPrice: vps.totalPrice || 0,
        totalCost: vps.totalCost || 0,
        billingCycle: vps.billingCycle || "monthly",
        billingCycleDay: vps.billingCycleDay || 30,
        nextDueDate: vps.nextDueDate || "",
        textConfig: vps.textConfig || "",
      })
    }
  }, [vps])

  // Update mutation
  const updateMutation = useMutation(
    api.adminVps.update.mutationOptions({
      onSuccess: () => {
        toast.success("Cập nhật thông tin đơn hàng VPS thành công!")
        queryClient.invalidateQueries({ queryKey: api.adminVps.getDetail.queryKey({ id }) })
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
      },
      onError: (err: any) => {
        toast.error(err.message || "Lỗi cập nhật VPS!")
      },
    })
  )

  // Action mutation
  const actionMutation = useMutation(
    api.adminVps.action.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Thao tác thành công!")
        queryClient.invalidateQueries({ queryKey: api.adminVps.getDetail.queryKey({ id }) })
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
        setRebuildModalOpen(false)
        setTransferModalOpen(false)
      },
      onError: (err: any) => {
        toast.error(err.message || "Thao tác thất bại!")
      },
    })
  )

  // Delete mutation
  const deleteMutation = useMutation(
    api.adminVps.delete.mutationOptions({
      onSuccess: () => {
        toast.success("Đã xóa đơn hàng VPS!")
        queryClient.invalidateQueries({ queryKey: api.adminVps.list.queryKey() })
        router.push("/adminPanel/vps/history")
      },
      onError: (err: any) => {
        toast.error(err.message || "Xóa đơn hàng thất bại!")
      },
    })
  )

  const handleCopy = (text: string, key: string) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    toast.success("Đã sao chép vào bộ nhớ tạm")
    setTimeout(() => setCopiedKey(null), 2000)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    updateMutation.mutate({
      id,
      ...form,
    })
  }

  const formatVnd = (val: number) => {
    return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val || 0)
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-muted-foreground">
        <RefreshCw className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm">Đang tải chi tiết đơn hàng VPS #{id}...</p>
      </div>
    )
  }

  if (isError || !vps) {
    return (
      <div className="p-8 text-center space-y-4">
        <div className="text-rose-500 font-semibold text-lg">Không tìm thấy đơn hàng VPS</div>
        <p className="text-sm text-muted-foreground">Đơn hàng không tồn tại hoặc đã bị xóa.</p>
        <Button asChild variant="outline">
          <Link href="/adminPanel/vps/history">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Quay lại danh sách
          </Link>
        </Button>
      </div>
    )
  }

  // Tính lợi nhuận
  const profit = (form.totalPrice || 0) - (form.totalCost || 0)
  const margin = form.totalPrice > 0 ? Math.round((profit / form.totalPrice) * 100) : 0

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" asChild>
            <Link href="/adminPanel/vps/history">
              <ArrowLeft className="w-4 h-4" />
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Đơn hàng VPS #{vps.legacyId || vps.id.slice(-6)}
              </h1>
              <Badge variant="outline" className="font-mono text-xs">
                {vps.site}
              </Badge>
              {vps.remoteInfo?.status ? (
                <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
                  {vps.remoteInfo.status === "on" ? "Máy chủ đang bật" : "Máy chủ đã tắt"}
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Khách hàng: <span className="font-medium text-foreground">{vps.customerUsername}</span> ({vps.customerEmail})
            </p>
          </div>
        </div>

        {/* Nút thao tác nhanh trên máy chủ */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => actionMutation.mutate({ id, action: "sync" })}
            disabled={actionMutation.isPending || isFetching}
            className="flex items-center gap-1.5"
            title="Đồng bộ trực tiếp từ nhà cung cấp"
          >
            <RefreshCw className={`w-4 h-4 ${actionMutation.isPending || isFetching ? "animate-spin text-primary" : ""}`} />
            <span>Đồng bộ Live</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => actionMutation.mutate({ id, action: "1" })}
            disabled={actionMutation.isPending}
            className="flex items-center gap-1.5 text-emerald-600 hover:text-emerald-700"
          >
            <Play className="w-4 h-4" />
            <span>Bật (Start)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => actionMutation.mutate({ id, action: "3" })}
            disabled={actionMutation.isPending}
            className="flex items-center gap-1.5 text-amber-600 hover:text-amber-700"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reboot</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => actionMutation.mutate({ id, action: "2" })}
            disabled={actionMutation.isPending}
            className="flex items-center gap-1.5 text-slate-600 hover:text-slate-700"
          >
            <Pause className="w-4 h-4" />
            <span>Tắt (Stop)</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSelectedOsId("")
              setRebuildModalOpen(true)
            }}
            disabled={actionMutation.isPending}
            className="flex items-center gap-1.5 text-sky-600 hover:text-sky-700"
          >
            <Key className="w-4 h-4" />
            <span>Cài lại OS</span>
          </Button>

          <Button
            variant="destructive"
            size="sm"
            onClick={() => setDeleteConfirmOpen(true)}
            disabled={deleteMutation.isPending}
            className="flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>Xóa</span>
          </Button>
        </div>
      </div>

      {/* Banner thông tin nhà cung cấp live nếu có */}
      {vps.remoteInfo && (
        <div className="p-4 rounded-xl border bg-muted/40 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            <span className="flex items-center gap-1.5">
              <Server className="w-4 h-4 text-primary" />
              Thông tin trực tiếp từ Provider ({vps.site})
            </span>
            <span>Remote ID: {vps.remoteId}</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm pt-1">
            <div>
              <span className="text-xs text-muted-foreground block">Trạng thái máy chủ:</span>
              <span className="font-semibold text-foreground capitalize">
                {vps.remoteInfo.status || "N/A"}
              </span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">IP Provider:</span>
              <span className="font-mono text-foreground">{vps.remoteInfo.ip || form.ip || "N/A"}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Hạn dùng Provider:</span>
              <span className="text-foreground">{vps.remoteInfo.expiration_date || vps.remoteInfo.expire_at || "N/A"}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Hệ điều hành Provider:</span>
              <span className="text-foreground">{vps.remoteInfo.os || form.os || "N/A"}</span>
            </div>
          </div>
        </div>
      )}

      {/* Form chỉnh sửa chính */}
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* CỘT TRÁI: THÔNG SỐ MÁY CHỦ (2 CỘT) */}
          <div className="lg:col-span-2 space-y-6">
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2 border-b pb-3">
                <Server className="w-4 h-4 text-primary" />
                Thông số Máy chủ & Kết nối
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Nhà cung cấp (Provider Site)</label>
                  <select
                    value={form.site}
                    onChange={(e) => setForm({ ...form, site: e.target.value as any })}
                    className="w-full h-9 px-3 rounded-md border text-sm bg-background text-foreground"
                  >
                    <option value="VNCLOUD">VNCLOUD (Chuẩn)</option>
                    <option value="CLOUDNEST">CLOUDNEST (Platinum)</option>
                    <option value="H2CLOUD">H2CLOUD (VIP)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Mã máy chủ trên Provider (Remote ID)</label>
                  <Input
                    value={form.remoteId}
                    onChange={(e) => setForm({ ...form, remoteId: e.target.value })}
                    className="h-9 font-mono"
                    placeholder="e.g. 98214"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Địa chỉ IP Máy chủ</label>
                  <div className="relative">
                    <Input
                      value={form.ip}
                      onChange={(e) => setForm({ ...form, ip: e.target.value })}
                      className="h-9 font-mono pr-8"
                      placeholder="103.xxx.xxx.xxx"
                    />
                    {form.ip && (
                      <button
                        type="button"
                        onClick={() => handleCopy(form.ip, "ip")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {copiedKey === "ip" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Trạng thái đơn hàng</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as any })}
                    className="w-full h-9 px-3 rounded-md border text-sm bg-background text-foreground"
                  >
                    <option value="active">Hoạt động (Active)</option>
                    <option value="pending">Chờ xử lý (Pending)</option>
                    <option value="suspended">Tạm khóa (Suspended)</option>
                    <option value="expired">Hết hạn (Expired)</option>
                    <option value="cancelled">Đã hủy (Cancelled)</option>
                    <option value="deleted">Đã xóa (Deleted)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Tài khoản đăng nhập SSH/RDP</label>
                  <Input
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="h-9 font-mono"
                    placeholder="root / Administrator"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Mật khẩu VPS</label>
                  <div className="relative">
                    <Input
                      type={passwordVisible ? "text" : "password"}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="h-9 font-mono pr-16"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPasswordVisible(!passwordVisible)}
                        className="text-muted-foreground hover:text-foreground p-1"
                        title={passwordVisible ? "Ẩn" : "Hiện"}
                      >
                        {passwordVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(form.password, "pwd")}
                        className="text-muted-foreground hover:text-foreground p-1"
                        title="Sao chép"
                      >
                        {copiedKey === "pwd" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs font-medium text-foreground">Hệ điều hành (OS)</label>
                  <Input
                    value={form.os}
                    onChange={(e) => setForm({ ...form, os: e.target.value })}
                    className="h-9"
                    placeholder="Ubuntu 22.04 LTS (64-bit)"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs font-medium text-foreground">Mô tả cấu hình gói (Hardware spec)</label>
                  <Input
                    value={form.textConfig}
                    onChange={(e) => setForm({ ...form, textConfig: e.target.value })}
                    className="h-9"
                    placeholder="2 CPU - 4GB RAM - 40GB NVMe - 1 IPv4"
                  />
                </div>
              </div>
            </div>

            {/* Quick Actions Bar */}
            <div className="p-4 rounded-xl border bg-card flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => actionMutation.mutate({ id, action: "renew" })}
                  disabled={actionMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  <Calendar className="w-4 h-4 text-emerald-600" />
                  <span>Gia hạn thêm 30 ngày</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTransferEmail("")
                    setTransferModalOpen(true)
                  }}
                  className="flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4 text-purple-600" />
                  <span>Chuyển quyền sở hữu</span>
                </Button>
              </div>

              <Button
                type="submit"
                disabled={updateMutation.isPending}
                className="flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{updateMutation.isPending ? "Đang lưu..." : "Lưu thay đổi"}</span>
              </Button>
            </div>
          </div>

          {/* CỘT PHẢI: KHÁCH HÀNG & TÀI CHÍNH (1 CỘT) */}
          <div className="space-y-6">
            {/* Thẻ Khách hàng */}
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2 border-b pb-3">
                <User className="w-4 h-4 text-primary" />
                Thông tin Khách hàng
              </h2>

              <div className="space-y-3 text-sm">
                <div>
                  <span className="text-xs text-muted-foreground block">Tên người dùng:</span>
                  <span className="font-semibold text-foreground">{vps.customerUsername || "N/A"}</span>
                </div>

                <div>
                  <span className="text-xs text-muted-foreground block">Email khách hàng:</span>
                  <span className="font-mono text-foreground break-all">{vps.customerEmail || "N/A"}</span>
                </div>

                <div>
                  <span className="text-xs text-muted-foreground block">Số dư ví hiện tại:</span>
                  <span className="font-semibold text-emerald-600">{formatVnd(vps.customerBalance || 0)}</span>
                </div>
              </div>
            </div>

            {/* Thẻ Tài chính & Chu kỳ */}
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h2 className="text-base font-semibold text-foreground flex items-center gap-2 border-b pb-3">
                <CreditCard className="w-4 h-4 text-primary" />
                Tài chính & Hạn dùng
              </h2>

              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Doanh thu / Giá bán (VNĐ)</label>
                  <Input
                    type="number"
                    value={form.totalPrice}
                    onChange={(e) => setForm({ ...form, totalPrice: Number(e.target.value) })}
                    className="h-9 font-semibold text-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Giá vốn nhà cung cấp (VNĐ)</label>
                  <Input
                    type="number"
                    value={form.totalCost}
                    onChange={(e) => setForm({ ...form, totalCost: Number(e.target.value) })}
                    className="h-9 font-semibold text-amber-600"
                  />
                </div>

                <div className="p-3 bg-muted/50 rounded-lg space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Lợi nhuận tạm tính:</span>
                    <span className="font-bold text-emerald-600">{formatVnd(profit)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Tỷ suất lợi nhuận:</span>
                    <span className="font-medium text-foreground">{margin}%</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Ngày hết hạn (Next Due Date)</label>
                  <Input
                    type="text"
                    value={form.nextDueDate}
                    onChange={(e) => setForm({ ...form, nextDueDate: e.target.value })}
                    className="h-9"
                    placeholder="YYYY-MM-DD"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Chu kỳ thanh toán</label>
                  <select
                    value={form.billingCycle}
                    onChange={(e) => setForm({ ...form, billingCycle: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border text-sm bg-background text-foreground"
                  >
                    <option value="monthly">1 Tháng (Monthly)</option>
                    <option value="quarterly">3 Tháng (Quarterly)</option>
                    <option value="semi_annually">6 Tháng (Semi-Annually)</option>
                    <option value="annually">12 Tháng (Annually)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* MODAL: CÀI LẠI HỆ ĐIỀU HÀNH (REBUILD OS) */}
      <Dialog open={rebuildModalOpen} onOpenChange={setRebuildModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <ShieldAlert className="w-5 h-5" />
              Cài lại hệ điều hành (Rebuild OS)
            </DialogTitle>
            <DialogDescription>
              Hành động này sẽ xóa toàn bộ dữ liệu trên VPS và cài đặt lại hệ điều hành. Vui lòng chọn hệ điều hành bạn muốn cài đặt:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <label className="text-xs font-medium">Hệ điều hành được hỗ trợ:</label>
            <select
              value={selectedOsId}
              onChange={(e) => setSelectedOsId(e.target.value)}
              className="w-full h-9 px-3 rounded-md border text-sm bg-background"
            >
              <option value="">-- Chọn hệ điều hành --</option>
              {vps.osList?.map((os: any) => (
                <option key={os.id} value={os.id}>
                  {os.name}
                </option>
              ))}
            </select>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setRebuildModalOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!selectedOsId) {
                  toast.error("Vui lòng chọn hệ điều hành")
                  return
                }
                actionMutation.mutate({
                  id,
                  action: "4",
                  osId: selectedOsId,
                })
              }}
              disabled={actionMutation.isPending || !selectedOsId}
            >
              {actionMutation.isPending ? "Đang cài lại..." : "Xác nhận cài lại"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CHUYỂN QUYỀN SỞ HỮU */}
      <Dialog open={transferModalOpen} onOpenChange={setTransferModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="w-5 h-5 text-primary" />
              Chuyển giao đơn hàng VPS
            </DialogTitle>
            <DialogDescription>
              Đơn hàng này sẽ được gán sang tài khoản khách hàng mới.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <label className="text-xs font-medium">Email khách hàng nhận (*):</label>
            <Input
              value={transferEmail}
              onChange={(e) => setTransferEmail(e.target.value)}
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
                if (!transferEmail) {
                  toast.error("Vui lòng nhập email khách hàng")
                  return
                }
                actionMutation.mutate({
                  id,
                  action: "transfer",
                  targetEmail: transferEmail,
                })
              }}
              disabled={actionMutation.isPending || !transferEmail}
            >
              {actionMutation.isPending ? "Đang chuyển..." : "Xác nhận chuyển"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: XÁC NHẬN XÓA */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="w-5 h-5" />
              Xóa đơn hàng VPS
            </DialogTitle>
            <DialogDescription>
              Bạn có chắc chắn muốn xóa vĩnh viễn đơn hàng VPS này? Thao tác không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteMutation.mutate({ id })}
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
