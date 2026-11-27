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
  ArrowLeft,
  Save,
  Globe,
  Server,
  User as UserIcon,
  Layers,
  Calendar,
  AlertCircle,
  ExternalLink,
  RotateCcw,
  RefreshCw,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Check,
  ShieldCheck,
  Clock,
} from "lucide-react"

export function AdminHostingEditClient({ id }: { id: string }) {
  const router = useRouter()
  const api = useTRPC()
  const queryClient = useQueryClient()

  // Form states
  const [domainName, setDomainName] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [showPass, setShowPass] = useState(false)
  const [copiedPass, setCopiedPass] = useState(false)

  const [packageId, setPackageId] = useState("")
  const [whmServerId, setWhmServerId] = useState("")
  const [serverIp, setServerIp] = useState("")

  const [status, setStatus] = useState<any>("pending")
  const [provisioningState, setProvisioningState] = useState<any>("queued")

  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [month, setMonth] = useState(1)
  const [price, setPrice] = useState(0)
  const [total, setTotal] = useState(0)
  const [extend, setExtend] = useState(0)

  const [syncToCpanel, setSyncToCpanel] = useState(false)
  const [showRawJson, setShowRawJson] = useState(false)

  // Query detail
  const detailQuery = useQuery({
    ...api.adminHosting.getDetail.queryOptions({ id }),
    refetchOnWindowFocus: false,
  })

  // Query packages & servers for dropdowns
  const packagesQuery = useQuery(
    api.adminServiceCatalog.listHostingPackages.queryOptions({ limit: 100 })
  )
  const serversQuery = useQuery(
    api.adminProviderConfig.listHostingServers.queryOptions({ limit: 100 })
  )

  const data = detailQuery.data

  useEffect(() => {
    if (data) {
      setDomainName(data.domainName || "")
      setUsername(data.username || "")
      setPassword(data.password || "")
      setPackageId(data.packageId || "")
      setWhmServerId(data.whmServerId ? String(data.whmServerId) : "")
      setServerIp(data.serverIp || "")
      setStatus(data.status || "pending")
      setProvisioningState(data.provisioningState || "queued")

      if (data.startDate) {
        setStartDate(new Date(data.startDate).toISOString().slice(0, 10))
      }
      if (data.endDate) {
        setEndDate(new Date(data.endDate).toISOString().slice(0, 10))
      }
      setMonth(data.month ?? 1)
      setPrice(data.price ?? 0)
      setTotal(data.total ?? 0)
      setExtend(data.extend ?? 0)
    }
  }, [data])

  // Mutations
  const updateMutation = useMutation(
    api.adminHosting.update.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Cập nhật thành công")
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.getDetail.queryKey({ id }),
        })
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật thất bại")
      },
    })
  )

  const actionMutation = useMutation(
    api.adminHosting.action.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Thao tác thành công")
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.getDetail.queryKey({ id }),
        })
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Thao tác thất bại")
      },
    })
  )

  const deleteMutation = useMutation(
    api.adminHosting.delete.mutationOptions({
      onSuccess: (res) => {
        toast.success(res.message || "Xoá hosting thành công")
        queryClient.invalidateQueries({
          queryKey: api.adminHosting.list.queryKey(),
        })
        router.push("/adminPanel/hosting/history")
      },
      onError: (err) => {
        toast.error(err.message || "Xoá hosting thất bại")
      },
    })
  )

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    updateMutation.mutate({
      id,
      domainName: domainName.trim(),
      username: username.trim() || undefined,
      password: password.trim() || undefined,
      packageId: packageId || undefined,
      whmServerId: whmServerId || undefined,
      serverIp: serverIp.trim() || undefined,
      status,
      provisioningState,
      startDate: startDate || null,
      endDate: endDate || null,
      month: Number(month),
      price: Number(price),
      total: Number(total),
      extend: Number(extend),
      syncToCpanel,
    })
  }

  // SSO Login
  const handleCpanelLogin = async () => {
    if (!username) {
      toast.error("Hosting chưa có username cPanel")
      return
    }
    const toastId = toast.loading("Đang tạo liên kết cPanel SSO...")
    try {
      const res = await actionMutation.mutateAsync({
        id,
        action: "cpanelLogin",
      })
      toast.dismiss(toastId)
      if (res?.url) {
        window.open(res.url, "_blank", "noopener,noreferrer")
      } else {
        toast.error("Không nhận được URL cPanel từ máy chủ")
      }
    } catch (err: any) {
      toast.dismiss(toastId)
      let msg = err?.message || "Lỗi tạo liên kết cPanel SSO"
      if (typeof msg === "string" && (msg.includes("<!DOCTYPE") || msg.includes("<html") || msg.includes("Unexpected token '<'"))) {
        msg = "Máy chủ hosting phản hồi lỗi không đúng định dạng. Vui lòng kiểm tra lại cấu hình WHM/cPanel."
      }
      toast.error(msg)
    }
  }

  const handleCopyPass = () => {
    if (!password) return
    navigator.clipboard.writeText(password)
    setCopiedPass(true)
    toast.success("Đã sao chép mật khẩu")
    setTimeout(() => setCopiedPass(false), 2000)
  }

  const handleDelete = () => {
    const deleteOnServer = confirm("Bạn có muốn xoá cả tài khoản và dữ liệu cPanel trên máy chủ WHM không?")
    if (confirm(`Xác nhận xoá đơn hàng Hosting [${domainName}]? Thao tác không thể hoàn tác!`)) {
      deleteMutation.mutate({
        id,
        deleteOnServer,
        hardDelete: true,
      })
    }
  }

  const packagesList = (packagesQuery.data as any)?.items ?? []
  const serversList = (serversQuery.data as any)?.items ?? []

  if (detailQuery.isLoading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3">
        <RotateCcw className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Đang tải thông tin Hosting #{id}...</p>
      </div>
    )
  }

  if (detailQuery.isError || !data) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-center">
        <AlertCircle className="h-8 w-8 text-rose-500" />
        <p className="text-sm font-medium">Không tìm thấy hoặc có lỗi xảy ra</p>
        <Link href="/adminPanel/hosting/history">
          <Button variant="outline" size="sm">
            <ArrowLeft className="mr-2 h-4 w-4" /> Quay lại danh sách
          </Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Top Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link href="/adminPanel/hosting/history">
            <Button variant="outline" size="sm" className="h-9 w-9 p-0">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                Hosting: {data.domainName}
              </h1>
              <Badge
                variant={data.status === "active" ? "default" : "secondary"}
                className={
                  data.status === "active"
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                    : data.status === "suspended"
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
                      : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30"
                }
              >
                {data.status}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Mã đơn hàng: #{data.orderId} — Ngày tạo: {data.createdAt ? new Date(data.createdAt).toLocaleString("vi-VN") : "—"}
            </p>
          </div>
        </div>

        {/* Action bar */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="default"
            size="sm"
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
            onClick={handleCpanelLogin}
            disabled={!username || actionMutation.isPending}
          >
            <ExternalLink className="mr-1.5 h-4 w-4" />
            Đăng nhập cPanel
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => actionMutation.mutate({ id, action: "syncFromWhm" })}
            disabled={actionMutation.isPending}
          >
            <RefreshCw className={`mr-1.5 h-4 w-4 ${actionMutation.isPending ? "animate-spin" : ""}`} />
            Đồng bộ WHM
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => actionMutation.mutate({ id, action: "retryProvision" })}
            disabled={actionMutation.isPending}
          >
            <RotateCcw className="mr-1.5 h-4 w-4 text-orange-600" />
            Thử lại tạo host
          </Button>

          <Button
            variant="destructive"
            size="sm"
            onClick={handleDelete}
            disabled={deleteMutation.isPending}
          >
            <Trash2 className="mr-1.5 h-4 w-4" />
            Xoá
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column (2 Cols): Edit Form */}
        <form onSubmit={handleSubmit} className="space-y-6 lg:col-span-2">
          {/* Card: cPanel & Domain */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2 border-b pb-3">
              <Globe className="h-4 w-4 text-primary" />
              Thông tin cPanel & Tên miền
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Tên miền chính</label>
                <Input
                  value={domainName}
                  onChange={(e) => setDomainName(e.target.value)}
                  placeholder="domain.com"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Tài khoản cPanel (Username)</label>
                <Input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="usercpanel"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium text-foreground">Mật khẩu cPanel</label>
                <div className="relative">
                  <Input
                    type={showPass ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mật khẩu tài khoản..."
                    className="pr-20"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="p-1 text-muted-foreground hover:text-foreground"
                      title={showPass ? "Ẩn" : "Hiện"}
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyPass}
                      className="p-1 text-muted-foreground hover:text-foreground"
                      title="Sao chép"
                    >
                      {copiedPass ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Sync to cPanel checkbox */}
            <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-3">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncToCpanel}
                  onChange={(e) => setSyncToCpanel(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                />
                <div className="text-xs">
                  <span className="font-semibold text-foreground block">
                    Đồng bộ trực tiếp lên máy chủ WHM cPanel
                  </span>
                  <span className="text-muted-foreground">
                    Nếu bật, hệ thống sẽ gọi API WHM để đồng bộ thay đổi (đổi mật khẩu, tên miền, gói hosting, tạm dừng).
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Card: Gói Hosting & Máy chủ */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2 border-b pb-3">
              <Server className="h-4 w-4 text-primary" />
              Gói dịch vụ & Máy chủ
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Gói Hosting</label>
                <select
                  value={packageId}
                  onChange={(e) => setPackageId(e.target.value)}
className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">-- Chọn gói Hosting --</option>
                  {packagesList.map((pkg: any) => (
                    <option key={pkg.id || pkg.legacyId} value={pkg.legacyId || pkg.id}>
                      {pkg.name} ({pkg.package_name || pkg.legacyId})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Máy chủ WHM</label>
                <select
                  value={whmServerId}
                  onChange={(e) => setWhmServerId(e.target.value)}
className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">-- Chọn máy chủ --</option>
                  {serversList.map((srv: any) => (
                    <option key={srv.id || srv.site} value={srv.site || srv.ip || srv.id}>
                      {srv.site || srv.ip} ({srv.username || "root"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium text-foreground">Địa chỉ IP Máy chủ</label>
                <Input
                  value={serverIp}
                  onChange={(e) => setServerIp(e.target.value)}
                  placeholder="103.xxx.xxx.xxx"
                />
              </div>
            </div>
          </div>

          {/* Card: Thời hạn & Thanh toán */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2 border-b pb-3">
              <Calendar className="h-4 w-4 text-primary" />
              Thời hạn & Thanh toán
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Ngày kích hoạt (Start Date)</label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Ngày hết hạn (End Date)</label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Thời hạn (Tháng)</label>
                <Input
                  type="number"
                  min="1"
                  max="120"
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Loại đơn hàng</label>
                <select
                  value={extend}
                  onChange={(e) => setExtend(Number(e.target.value))}
className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value={0}>Đăng ký mới</option>
                  <option value={1}>Gia hạn dịch vụ</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Giá mỗi tháng (VNĐ)</label>
                <Input
                  type="number"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(Number(e.target.value))}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Tổng tiền thanh toán (VNĐ)</label>
                <Input
                  type="number"
                  min="0"
                  value={total}
                  onChange={(e) => setTotal(Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          {/* Card: Trạng thái hệ thống */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2 border-b pb-3">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Trạng thái & Tiến trình tạo Host
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Trạng thái đơn hàng</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="active">active (Hoạt động)</option>
                  <option value="suspended">suspended (Tạm dừng)</option>
                  <option value="expired">expired (Hết hạn)</option>
                  <option value="pending">pending (Chờ xử lý)</option>
                  <option value="failed">failed (Thất bại)</option>
                  <option value="cancelled">cancelled (Đã huỷ)</option>
                  <option value="deleted">deleted (Đã xoá)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Trạng thái Khởi tạo (Provisioning)</label>
                <select
                  value={provisioningState}
                  onChange={(e) => setProvisioningState(e.target.value)}
className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="active">active (Hoàn tất)</option>
                  <option value="queued">queued (Đang trong hàng đợi)</option>
                  <option value="blocked">blocked (Bị chặn/Tạm dừng hàng đợi)</option>
                  <option value="provider_created_db_pending">provider_created_db_pending (Đã tạo WHM, chờ cập nhật DB)</option>
                  <option value="failed">failed (Lỗi tạo hosting)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Save Button */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Link href="/adminPanel/hosting/history">
              <Button type="button" variant="outline">
                Hủy bỏ
              </Button>
            </Link>
            <Button type="submit" disabled={updateMutation.isPending} className="min-w-[140px]">
              {updateMutation.isPending ? (
                <>
                  <RotateCcw className="mr-2 h-4 w-4 animate-spin" /> Đang lưu...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" /> Lưu thay đổi
                </>
              )}
            </Button>
          </div>
        </form>

        {/* Right Column (1 Col): Metadata Cards */}
        <div className="space-y-6">
          {/* Customer info */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2 border-b pb-2">
              <UserIcon className="h-4 w-4 text-primary" />
              Thông tin khách hàng
            </h3>
            {data.user ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tài khoản:</span>
                  <span className="font-semibold text-foreground">{data.user.username}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Họ tên:</span>
                  <span className="font-medium text-foreground">{data.user.fullname || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Email:</span>
                  <span className="font-medium text-foreground">{data.user.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Số dư ví:</span>
                  <span className="font-semibold text-emerald-600">
                    {new Intl.NumberFormat("vi-VN").format(data.user.money || 0)}đ
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tổng đã nạp:</span>
                  <span className="font-medium text-foreground">
                    {new Intl.NumberFormat("vi-VN").format(data.user.totalMoney || 0)}đ
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Không tìm thấy thông tin khách hàng.</p>
            )}
          </div>

          {/* Package details */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2 border-b pb-2">
              <Layers className="h-4 w-4 text-primary" />
              Thông số gói Hosting
            </h3>
            {data.package ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Tên gói:</span>
                  <span className="font-semibold text-foreground">{data.package.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Gói trên WHM:</span>
                  <span className="font-mono text-foreground">{data.package.packageName || "—"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Dung lượng ổ đĩa:</span>
                  <span className="font-medium text-foreground">{data.package.diskMb ? `${data.package.diskMb} MB` : "Không giới hạn"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Băng thông:</span>
                  <span className="font-medium text-foreground">{data.package.bandwidthGb ? `${data.package.bandwidthGb} GB` : "Không giới hạn"}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Chưa có thông số chi tiết gói.</p>
            )}
          </div>

          {/* Provisioning Job */}
          <div className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2 border-b pb-2">
              <Clock className="h-4 w-4 text-primary" />
              Tiến trình khởi tạo (Provision Job)
            </h3>
            {data.job ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Trạng thái:</span>
                  <Badge variant="outline">{data.job.status}</Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Số lần thử (Attempt):</span>
                  <span className="font-semibold text-foreground">{data.job.attempt}</span>
                </div>
                {data.job.error && (
                  <div className="rounded bg-rose-500/10 border border-rose-500/20 p-2 text-rose-600">
                    <span className="font-medium block">Lỗi:</span>
                    <span className="text-[11px] break-all">{data.job.error}</span>
                  </div>
                )}
                {data.job.runAfter && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Lần chạy tiếp:</span>
                    <span className="text-foreground">{new Date(data.job.runAfter).toLocaleString("vi-VN")}</span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Không có tiến trình khởi tạo nào đang chờ.</p>
            )}
          </div>

          {/* Technical JSON Toggle */}
          <div className="rounded-xl border bg-card p-4 shadow-sm">
            <button
              type="button"
              onClick={() => setShowRawJson(!showRawJson)}
              className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <span>Dữ liệu thô (Raw JSON / API Response)</span>
              <span>{showRawJson ? "Ẩn" : "Hiện"}</span>
            </button>
            {showRawJson && (
              <pre className="mt-3 max-h-60 overflow-auto rounded bg-muted p-2.5 text-[11px] font-mono text-muted-foreground">
                {JSON.stringify(
                  {
                    orderId: data.orderId,
                    apiResponse: data.apiResponse,
                    serverWhm: data.serverWhm,
                    infoPackage: data.infoPackage,
                  },
                  null,
                  2
                )}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
