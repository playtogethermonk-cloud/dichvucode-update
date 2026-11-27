"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertCircle,
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  Copy,
  Globe2,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  Wifi,
} from "lucide-react"

type ProxyAction = "renew" | "type" | "credentials" | null

type ProxyInstanceView = {
  id: string
  ip: string
  port: number
  status: string
  type: string
  dedicated: boolean
  username: string
  expiresAt?: Date | string | null
  daysLeft: number
  health?: string
  check?: { message?: string } | null
  connection: string
  password: string
}

const moneyDate = (value: any) => value ? new Date(value).toLocaleString("vi-VN") : "—"
const money = (value: number) => `${Number(value || 0).toLocaleString("vi-VN")}đ`
const makeIdempotencyKey = () => `proxy-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`

export function ProxyHistoryClient() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [activeProxy, setActiveProxy] = useState<any>(null)
  const [dialogAction, setDialogAction] = useState<ProxyAction>(null)
  const [operationKey, setOperationKey] = useState("")
  const [renewDays, setRenewDays] = useState("30")
  const [targetType, setTargetType] = useState<"http" | "socks5">("socks5")
  const [newUsername, setNewUsername] = useState("")
  const [newPassword, setNewPassword] = useState("")

  const queryInput = useMemo(() => ({
    page,
    limit: 20,
    search: search || undefined,
    status: status ? status as "active" | "expired" | "deleted" : undefined,
  }), [page, search, status])
  const proxies = useQuery(trpc.proxy.myInstances.queryOptions(queryInput))
  const unresolved = useQuery(trpc.proxy.unresolvedOperations.queryOptions())
  const renewQuote = useQuery(trpc.proxy.quoteRenewal.queryOptions(
    { proxyId: activeProxy?.id || "", days: Number(renewDays) },
    { enabled: dialogAction === "renew" && Boolean(activeProxy?.id) && Number.isInteger(Number(renewDays)) && Number(renewDays) > 0 }
  ))
  const typeQuote = useQuery(trpc.proxy.quoteTypeChange.queryOptions(
    { proxyId: activeProxy?.id || "", type: targetType },
    { enabled: dialogAction === "type" && Boolean(activeProxy?.id) }
  ))

  const refreshLists = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.proxy.myInstances.queryKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.proxy.unresolvedOperations.queryKey() }),
    ])
  }

  const renew = useMutation(trpc.proxy.renew.mutationOptions({
    onSuccess: async (result) => {
      if (result.status === "completed") {
        toast.success("Gia hạn Proxy thành công")
        closeAction()
      } else {
        toast.error(result.message || "Gia hạn đang chờ CloudNest xác nhận; không gửi lại yêu cầu")
        closeAction()
      }
      await refreshLists()
    },
    onError: (error) => { toast.error(error.message); closeAction() },
  }))

  const changeType = useMutation(trpc.proxy.changeType.mutationOptions({
    onSuccess: async (result) => {
      if (result.status === "completed") {
        toast.success("Đổi giao thức Proxy thành công")
        closeAction()
      } else {
        toast.error(result.message || "Đổi giao thức đang chờ đối soát; không gửi lại yêu cầu")
        closeAction()
      }
      await refreshLists()
    },
    onError: (error) => { toast.error(error.message); closeAction() },
  }))

  const changeCredentials = useMutation(trpc.proxy.changeCredentials.mutationOptions({
    onSuccess: async (result) => {
      if (result.status === "completed") {
        toast.success(result.warning || "Đã cập nhật thông tin đăng nhập")
        closeAction()
      } else {
        toast.error(result.message || "Chưa xác nhận được thông tin mới; hãy đồng bộ Proxy trước khi sử dụng")
        closeAction()
      }
      await refreshLists()
    },
    onError: (error) => { toast.error(error.message); closeAction() },
  }))

  const check = useMutation(trpc.proxy.check.mutationOptions({
    onSuccess: async (result) => {
      if (result.check.ok) toast.success(result.check.message || "Proxy hoạt động")
      else toast.error(result.check.message || "Proxy không phản hồi")
      await refreshLists()
    },
    onError: (error) => toast.error(error.message),
  }))

  const refresh = useMutation(trpc.proxy.refresh.mutationOptions({
    onSuccess: async () => {
      toast.success("Đã đồng bộ trạng thái Proxy từ CloudNest")
      await refreshLists()
    },
    onError: (error) => toast.error(error.message),
  }))

  const exportProxies = useMutation(trpc.proxy.export.mutationOptions({
    onSuccess: (content) => {
      if (!content) {
        toast.error("Không có Proxy đang hoạt động để xuất")
        return
      }
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = `vnhost-proxy-${new Date().toISOString().slice(0, 10)}.txt`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      toast.success("Đã xuất danh sách Proxy đang hoạt động")
    },
    onError: (error) => toast.error(error.message),
  }))

  function openAction(proxy: any, action: Exclude<ProxyAction, null>) {
    setActiveProxy(proxy)
    setDialogAction(action)
    setOperationKey(makeIdempotencyKey())
    setRenewDays("30")
    setTargetType(proxy.type === "http" ? "socks5" : "http")
    setNewUsername("")
    setNewPassword("")
  }

  function closeAction() {
    setDialogAction(null)
    setActiveProxy(null)
    setOperationKey("")
    setNewUsername("")
    setNewPassword("")
  }

  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); toast.success("Đã sao chép") }
    catch { toast.error("Không thể sao chép vào clipboard") }
  }

  const submitAction = () => {
    if (!activeProxy || !operationKey) return
    if (dialogAction === "renew") {
      if (!renewQuote.data) return toast.error("Chưa có báo giá gia hạn hợp lệ")
      renew.mutate({ proxyId: activeProxy.id, days: Number(renewDays), idempotencyKey: operationKey })
    } else if (dialogAction === "type") {
      if (!typeQuote.data) return toast.error("Chưa có báo giá đổi giao thức hợp lệ")
      changeType.mutate({ proxyId: activeProxy.id, type: targetType, quotedTotalVnd: typeQuote.data.totalVnd, idempotencyKey: operationKey })
    } else if (dialogAction === "credentials") {
      if (!newUsername.trim() && !newPassword.trim()) return toast.error("Nhập username hoặc password mới")
      changeCredentials.mutate({
        proxyId: activeProxy.id,
        username: newUsername.trim() || undefined,
        password: newPassword.trim() || undefined,
        idempotencyKey: operationKey,
      })
    }
  }

  const actionPending = renew.isPending || changeType.isPending || changeCredentials.isPending

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 text-sm text-muted-foreground">
            <Link href="/proxy" className="hover:text-foreground">Proxy IPv4</Link> / Proxy đã mua</div>
          <h1 className="text-2xl font-bold">Quản lý Proxy</h1>
          <p className="mt-1 text-sm text-muted-foreground">Quản lý hạn dùng, thông tin đăng nhập, giao thức và trạng thái kết nối Proxy.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => exportProxies.mutate()} disabled={exportProxies.isPending}>
            {exportProxies.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowDownToLine className="mr-2 h-4 w-4" />}
            Xuất Proxy đang chạy
          </Button>
        </div>
      </div>

      <div className="grid max-w-4xl gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Globe2 className="h-8 w-8 text-primary" />
            <div>
              <p className="text-2xl font-bold">{proxies.data?.total ?? "—"}</p>
              <p className="text-xs text-muted-foreground">Tổng Proxy</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <ShieldCheck className="h-8 w-8 text-emerald-500" />
            <div>
              <p className="text-2xl font-bold">{proxies.data?.items.filter((item: ProxyInstanceView) => item.status === "active").length ?? "—"}</p>
              <p className="text-xs text-muted-foreground">Đang hoạt động (trang này)</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <Copy className="h-8 w-8 text-muted-foreground" />
            <div>
              <p className="text-2xl font-bold">{proxies.data?.items.filter((item: ProxyInstanceView) => item.status === "expired").length ?? "—"}</p>
              <p className="text-xs text-muted-foreground">Proxy hết hạn (trang này)</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {unresolved.data && unresolved.data.length > 0 && (
        <Card className="border-amber-500/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertCircle className="h-5 w-5" />Thao tác đang chờ đối soát</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {unresolved.data.map((operation) => (
              <div key={operation.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium">{operation.action === "renew" ? "Gia hạn" : operation.action === "change_type" ? "Đổi giao thức" : "Đổi thông tin đăng nhập"} · {operation.status}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{operation.message}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => refresh.mutate({ proxyId: operation.instanceId })} disabled={refresh.isPending}>
                  <RefreshCw className={`mr-2 h-3.5 w-3.5 ${refresh.isPending ? "animate-spin" : ""}`} />Đồng bộ Proxy</Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Danh sách Proxy</CardTitle>
            <p className="text-sm text-muted-foreground">{proxies.data?.total ?? 0} Proxy trong tài khoản</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Tìm IP hoặc username" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
            </div>
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option value="">Tất cả</option>
              <option value="active">Đang chạy</option>
              <option value="expired">Hết hạn</option>
              <option value="deleted">Đã xóa</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {proxies.isLoading ? <p className="py-10 text-center text-sm text-muted-foreground">Đang tải Proxy...</p> : proxies.isError ? <p className="py-10 text-center text-sm text-destructive">{proxies.error.message}</p> : proxies.data?.items.length ? <div className="space-y-3">
            {proxies.data.items.map((proxy: ProxyInstanceView) => (
              <div key={proxy.id} className="rounded-xl border p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{proxy.ip}:{proxy.port}</p>
                      <Badge variant={proxy.status === "active" ? "default" : "secondary"}>{proxy.status === "active" ? "Đang chạy" : proxy.status === "expired" ? "Hết hạn" : proxy.status}</Badge>
                      <Badge variant="outline">{proxy.type.toUpperCase()}</Badge>
                      <Badge variant="outline">{proxy.dedicated ? "Dedicated" : "Shared"}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">Username: <span className="font-mono text-foreground">{proxy.username}</span> · Hạn dùng: {moneyDate(proxy.expiresAt)} · Còn {proxy.daysLeft} ngày</p>
                    <p className="text-xs text-muted-foreground">Health: {proxy.health}{proxy.check?.message ? ` · ${proxy.check.message}` : ""}</p>
                    <p className="text-xs text-muted-foreground">Tự động gia hạn: <span className="font-medium text-foreground">Tắt (mặc định)</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => copy(proxy.connection)}>
                      <Copy className="mr-2 h-3.5 w-3.5" />Copy connection</Button>
                    <Button size="sm" variant="outline" onClick={() => copy(proxy.password)}>
                      <Copy className="mr-2 h-3.5 w-3.5" />Copy password</Button>
                    <Button size="sm" variant="outline" onClick={() => check.mutate({ proxyId: proxy.id })} disabled={check.isPending || proxy.status !== "active"}>
                      <Wifi className="mr-2 h-3.5 w-3.5" />Kiểm tra</Button>
                    <Button size="sm" variant="outline" onClick={() => refresh.mutate({ proxyId: proxy.id })} disabled={refresh.isPending}>
                      <RefreshCw className="mr-2 h-3.5 w-3.5" />Đồng bộ</Button>
                    <Button size="sm" variant="outline" onClick={() => openAction(proxy, "renew")} disabled={proxy.status === "deleted"}>
                      <Wallet className="mr-2 h-3.5 w-3.5" />Gia hạn</Button>
                    <Button size="sm" variant="outline" onClick={() => openAction(proxy, "type")} disabled={proxy.status !== "active"}>
                      <Wifi className="mr-2 h-3.5 w-3.5" />Đổi giao thức</Button>
                    <Button size="sm" variant="outline" onClick={() => openAction(proxy, "credentials")} disabled={proxy.status === "deleted"}>
                      <Pencil className="mr-2 h-3.5 w-3.5" />Đổi đăng nhập</Button>
                  </div>
                </div>
                <details className="mt-3 border-t pt-3">
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Hiển thị thông tin kết nối</summary>
                  <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-muted-foreground">Username</span>
                      <p className="font-mono">{proxy.username}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Password</span>
                      <p className="break-all font-mono">{proxy.password}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-muted-foreground">Connection</span>
                      <p className="break-all font-mono">{proxy.connection}</p>
                    </div>
                  </div>
                </details>
              </div>
            ))}
          </div> : <div className="py-12 text-center">
            <Globe2 className="mx-auto mb-3 h-9 w-9 text-muted-foreground" />
            <p className="font-medium">Bạn chưa có Proxy nào</p>
            <p className="mt-1 text-sm text-muted-foreground">Chọn một gói Proxy để bắt đầu sử dụng.</p>
            <Button asChild className="mt-4">
              <Link href="/proxy">Mua Proxy</Link>
            </Button>
          </div>}
          <div className="mt-5 flex items-center justify-between border-t pt-4">
            <p className="text-xs text-muted-foreground">Trang {proxies.data?.page ?? page}/{proxies.data?.totalPages ?? 1}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                <ChevronLeft className="h-4 w-4" />Trước</Button>
              <Button variant="outline" size="sm" disabled={page >= (proxies.data?.totalPages ?? 1)} onClick={() => setPage((current) => current + 1)}>Sau<ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>


      <Dialog open={Boolean(dialogAction)} onOpenChange={(open) => { if (!open && !actionPending) closeAction() }}>
        <DialogContent>
          {dialogAction === "renew" && (
            <>
              <DialogHeader>
                <DialogTitle>Gia hạn Proxy</DialogTitle>
                <DialogDescription>{activeProxy?.ip}:{activeProxy?.port} · Hạn hiện tại: {moneyDate(activeProxy?.expiresAt)}</DialogDescription>
              </DialogHeader>
              <div className="mt-5 space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="proxy-renew-days">Số ngày gia hạn</Label>
                  <Input id="proxy-renew-days" type="number" min={1} max={365} value={renewDays} onChange={(event) => setRenewDays(event.target.value)} />
                </div>
                <div className="rounded-lg bg-muted p-3 text-sm">
                  {renewQuote.isLoading ? <span className="text-muted-foreground">Đang tính giá...</span> : renewQuote.isError ? <span className="text-destructive">{renewQuote.error.message}</span> : renewQuote.data ? <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Giá/ngày</span>
                      <span>{money(renewQuote.data.pricePerDayVnd)}</span>
                    </div>
                    <div className="mt-2 flex justify-between border-t pt-2 font-semibold">
                      <span>Tổng thanh toán</span>
                      <span className="text-primary">{money(renewQuote.data.totalVnd)}</span>
                    </div></> : <span className="text-muted-foreground">Nhập số ngày hợp lệ để xem giá.</span>}
                </div>
                <p className="text-xs text-muted-foreground">Gia hạn Proxy đã hết hạn sẽ tính thời hạn mới từ thời điểm gia hạn.</p>
              </div>
              <DialogFooter className="mt-5">
                <Button variant="outline" onClick={closeAction} disabled={actionPending}>Hủy</Button>
                <Button onClick={submitAction} disabled={actionPending || !renewQuote.data}>{actionPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Xác nhận gia hạn</Button>
              </DialogFooter>
            </>
          )}
          {dialogAction === "type" && (
            <>
              <DialogHeader>
                <DialogTitle>Đổi giao thức Proxy</DialogTitle>
                <DialogDescription>{activeProxy?.ip}:{activeProxy?.port} · Hiện tại: {activeProxy?.type?.toUpperCase()}</DialogDescription>
              </DialogHeader>
              <div className="mt-5 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Button variant={targetType === "http" ? "default" : "outline"} onClick={() => setTargetType("http")}>HTTP</Button>
                  <Button variant={targetType === "socks5" ? "default" : "outline"} onClick={() => setTargetType("socks5")}>SOCKS5</Button>
                </div>
                <div className="rounded-lg bg-muted p-3 text-sm">{typeQuote.isLoading ? <span className="text-muted-foreground">Đang tính phí...</span> : typeQuote.isError ? <span className="text-destructive">{typeQuote.error.message}</span> : typeQuote.data ? <div className="flex justify-between font-semibold">
                  <span>Phí đổi giao thức</span>
                  <span className="text-primary">{money(typeQuote.data.totalVnd)}</span>
                </div> : null}</div>
                <p className="text-xs text-muted-foreground">Phí được trừ từ số dư ví khi CloudNest xác nhận đổi giao thức. Không gửi lại yêu cầu khi trạng thái đang pending.</p>
              </div>
              <DialogFooter className="mt-5">
                <Button variant="outline" onClick={closeAction} disabled={actionPending}>Hủy</Button>
                <Button onClick={submitAction} disabled={actionPending || !typeQuote.data}>{actionPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Xác nhận đổi</Button>
              </DialogFooter>
            </>
          )}
          {dialogAction === "credentials" && (
            <>
              <DialogHeader>
                <DialogTitle>Đổi thông tin đăng nhập</DialogTitle>
                <DialogDescription>{activeProxy?.ip}:{activeProxy?.port}. Để trống trường không muốn thay đổi.</DialogDescription>
              </DialogHeader>
              <div className="mt-5 space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="proxy-new-username">Username mới</Label>
                  <Input id="proxy-new-username" value={newUsername} onChange={(event) => setNewUsername(event.target.value)} placeholder="4–32 ký tự: chữ, số, _" autoComplete="off" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="proxy-new-password">Password mới</Label>
                  <Input id="proxy-new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="6–64 ký tự: chữ, số, _" autoComplete="new-password" />
                </div>
                <p className="text-xs text-muted-foreground">CloudNest có thể tự thêm hậu tố vào username nếu tên đã tồn tại. VNHOST sẽ lưu username thực tế trong response.</p>
              </div>
              <DialogFooter className="mt-5">
                <Button variant="outline" onClick={closeAction} disabled={actionPending}>Hủy</Button>
                <Button onClick={submitAction} disabled={actionPending || (!newUsername.trim() && !newPassword.trim())}>{actionPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Cập nhật thông tin</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
