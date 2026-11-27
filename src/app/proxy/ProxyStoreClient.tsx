"use client"

import Link from "next/link"
import { useMemo, useRef, useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { toast } from "react-hot-toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CheckCircle2, Clock3, Globe2, Loader2, Package, RefreshCw, ShieldCheck } from "lucide-react"

type Product = {
  id: string
  code: string
  name: string
  category: string
  dedicated: boolean
  minDays: number
  maxDays: number
  maxQuantity: number
  tiers: { minDays: number; maxDays: number; pricePerDayVnd: number }[]
}

const money = (value: number) => `${Number(value || 0).toLocaleString("vi-VN")}đ`

export function ProxyStoreClient() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const productsQuery = useQuery(trpc.proxy.products.queryOptions())
  const [selectedCode, setSelectedCode] = useState("")
  const [days, setDays] = useState(30)
  const [quantity, setQuantity] = useState(1)
  const [type, setType] = useState<"http" | "socks5">("http")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [quote, setQuote] = useState<any>(null)
  const [lastOrder, setLastOrder] = useState<any>(null)
  const purchaseKeyRef = useRef<{ fingerprint: string; key: string } | null>(null)

  const products = (productsQuery.data || []) as Product[]
  const selected = products.find((product) => product.code === selectedCode) || products[0]
  const currentTier = useMemo(() => selected?.tiers.find((tier) => days >= tier.minDays && days <= tier.maxDays), [selected, days])
  const estimate = currentTier ? currentTier.pricePerDayVnd * days * quantity : 0

  const quoteMutation = useMutation(trpc.proxy.quote.mutationOptions({
    onSuccess: (data) => {
      setQuote(data)
      toast.success("Đã cập nhật báo giá")
    },
    onError: (error) => toast.error(error.message),
  }))

  const purchaseMutation = useMutation({ ...trpc.proxy.purchase.mutationOptions(), 
    onSuccess: async (data) => {
      setLastOrder(data)
      setQuote(null)
      await queryClient.invalidateQueries({ queryKey: trpc.proxy.myInstances.queryKey() })
      await queryClient.invalidateQueries({ queryKey: trpc.proxy.myOrders.queryKey() })
      if (data.status === "delivered" || data.status === "partial") {
        purchaseKeyRef.current = null
        toast.success(data.message)
      } else toast.error(data.message)
    },
    onError: (error) => {
      const code = (error as any)?.data?.code
      if (["BAD_REQUEST", "PRECONDITION_FAILED", "FORBIDDEN", "TOO_MANY_REQUESTS", "SERVICE_UNAVAILABLE", "NOT_FOUND"].includes(code)) {
        // These are definitive application rejections; an ambiguous transport failure keeps the key.
        purchaseKeyRef.current = null
      }
      toast.error(error.message)
    },
   })

  const chooseProduct = (code: string) => {
    setSelectedCode(code)
    setQuote(null)
    setLastOrder(null)
    purchaseKeyRef.current = null
  }

  const requestQuote = () => {
    if (!selected) return
    quoteMutation.mutate({ product: selected.code, days, quantity, type })
  }

  const purchase = () => {
    if (!selected) return
    // Reuse the same key for the same cart after an ambiguous client-side failure.
    const fingerprint = JSON.stringify({ product: selected.code, days, quantity, type, username: username.trim(), password: password.trim() })
    if (!purchaseKeyRef.current || purchaseKeyRef.current.fingerprint !== fingerprint) {
      const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
      purchaseKeyRef.current = { fingerprint, key: `proxy-${random}` }
    }
    purchaseMutation.mutate({
      product: selected.code,
      days,
      quantity,
      type,
      username: username.trim() || undefined,
      password: password.trim() || undefined,
      idempotencyKey: purchaseKeyRef.current.key,
    })
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Link href="/dashboard" className="hover:text-foreground">Trang chủ</Link>
            <span>/</span>
            <span className="font-medium text-foreground">Proxy IPv4</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Thuê Proxy IPv4 tĩnh</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">Proxy IPv4 bán theo ngày, thanh toán trực tiếp bằng số dư ví. Chọn thời hạn và số lượng để xem giá chính xác.</p>
        </div>
      </div>

      {productsQuery.isLoading ? (
        <div className="rounded-xl border p-10 text-center text-muted-foreground">
          <Loader2 className="mx-auto mb-3 h-6 w-6 animate-spin" />Đang tải sản phẩm Proxy...</div>
      ) : productsQuery.isError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-8 text-center">
          <p className="font-semibold">Không tải được catalog Proxy</p>
          <p className="mt-1 text-sm text-muted-foreground">{productsQuery.error.message}</p>
          <Button className="mt-4" variant="outline" onClick={() => productsQuery.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" />Thử lại</Button>
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-dashed p-12 text-center">
          <Package className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
          <h2 className="font-semibold">Chưa có sản phẩm Proxy</h2>
          <p className="mt-1 text-sm text-muted-foreground">Chưa có proxy nào được mở bán vui lòng liên hệ admin hoặc quay lại sau.</p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {products.map((product) => {
                const tier = product.tiers.find((item) => days >= item.minDays && days <= item.maxDays) || product.tiers[0]
                return (
                  <button key={product.id} type="button" onClick={() => chooseProduct(product.code)} className={`rounded-2xl border bg-card p-5 text-left transition hover:border-primary/60 hover:shadow-sm ${selected?.code === product.code ? "border-primary ring-1 ring-primary/30" : "border-border"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-semibold">{product.name}</h2>
                        <p className="mt-1 text-xs text-muted-foreground">{product.category}</p>
                      </div>
                      <Badge variant={product.dedicated ? "default" : "secondary"}>{product.dedicated ? "Dedicated" : "Shared"}</Badge>
                    </div>
                    <p className="mt-5 text-2xl font-bold">{money(tier?.pricePerDayVnd || 0)}<span className="text-sm font-normal text-muted-foreground"> / ngày</span>
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <span className="rounded-full bg-muted px-2.5 py-1">{product.minDays}–{product.maxDays} ngày</span>
                      <span className="rounded-full bg-muted px-2.5 py-1">Tối đa {product.maxQuantity} IP</span>
                    </div>
                  </button>
                )
              })}
            </div>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />Thông tin sản phẩm</CardTitle>
                <CardDescription>Thông số và chính sách thuê từ nhà cung cấp CloudNest.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
                <div className="flex items-center gap-3">
                  <Globe2 className="h-4 w-4 text-primary" />
                  <span>Giao thức HTTP / SOCKS5</span>
                </div>
                <div className="flex items-center gap-3">
                  <Clock3 className="h-4 w-4 text-primary" />
                  <span>Thuê theo ngày</span>
                </div>
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  <span>Proxy IPv4 tĩnh</span>
                </div>
                <div className="flex items-center gap-3">
                  <Package className="h-4 w-4 text-primary" />
                  <span>Giao thông tin sau khi CloudNest xác nhận</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="h-fit lg:sticky lg:top-6">
            <CardHeader>
              <CardTitle>Cấu hình thuê Proxy</CardTitle>
              <CardDescription>{selected?.name || "Chọn sản phẩm để bắt đầu"}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="proxy-days">Số ngày</Label>
                  <Input id="proxy-days" type="number" min={selected?.minDays || 1} max={selected?.maxDays || 365} value={days} onChange={(event) => { setDays(Number(event.target.value)); setQuote(null); purchaseKeyRef.current = null }} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="proxy-quantity">Số lượng</Label>
                  <Input id="proxy-quantity" type="number" min={1} max={selected?.maxQuantity || 500} value={quantity} onChange={(event) => { setQuantity(Number(event.target.value)); setQuote(null); purchaseKeyRef.current = null }} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Giao thức</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant={type === "http" ? "default" : "outline"} onClick={() => { setType("http"); setQuote(null); purchaseKeyRef.current = null }}>HTTP</Button>
                  <Button type="button" variant={type === "socks5" ? "default" : "outline"} onClick={() => { setType("socks5"); setQuote(null); purchaseKeyRef.current = null }}>SOCKS5</Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="proxy-username">Username (không bắt buộc)</Label>
                <Input id="proxy-username" placeholder="4–32 ký tự, chữ/số/_" value={username} onChange={(event) => { setUsername(event.target.value); purchaseKeyRef.current = null }} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="proxy-password">Password (không bắt buộc)</Label>
                <Input id="proxy-password" type="password" placeholder="6–64 ký tự, chữ/số/_" value={password} onChange={(event) => { setPassword(event.target.value); purchaseKeyRef.current = null }} />
              </div>
              <div className="rounded-xl bg-muted/60 p-4">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Giá dự kiến</span>
                  <span>{money(estimate)}</span>
                </div>
                {quote ? <>
                  <div className="mt-2 flex justify-between text-sm">
                    <span className="text-muted-foreground">Báo giá CloudNest</span>
                    <span>{money(quote.totalVnd)}</span>
                  </div>
                  <div className="mt-3 flex justify-between border-t pt-3 font-semibold">
                    <span>Tổng thanh toán</span>
                    <span className="text-lg text-primary">{money(quote.totalVnd)}</span>
                  </div></> : <p className="mt-2 text-xs text-muted-foreground">Giá cuối cùng được xác nhận bằng API quote của CloudNest.</p>}
              </div>
              <Button className="w-full" variant="outline" disabled={!selected || quoteMutation.isPending || !Number.isInteger(days) || !Number.isInteger(quantity)} onClick={requestQuote}>
                {quoteMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Kiểm tra báo giá
              </Button>
              <Button className="w-full" disabled={!quote || purchaseMutation.isPending} onClick={purchase}>
                {purchaseMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Mua Proxy bằng số dư ví
              </Button>
              {lastOrder && <div className={`rounded-lg border p-3 text-sm ${["delivered",
                "partial"].includes(lastOrder.status) ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5"}`}>
                <p className="font-semibold">Đơn {lastOrder.orderNo || lastOrder.id.slice(-8)} · {lastOrder.status}</p>
                <p className="mt-1 text-muted-foreground">{lastOrder.message}</p>
                <p className="mt-1">Đã giao: {lastOrder.fulfilled}/{lastOrder.quantity} · Đã thu: {money(lastOrder.chargedAmount)}</p>
                {lastOrder.status === "reconciliation_required" || lastOrder.status === "pending" ? <p className="mt-2 font-medium text-amber-700 dark:text-amber-400">Không gửi lại đơn này. VNHOST đang giữ tiền để đối soát kết quả với CloudNest.</p> : null}
                {lastOrder.fulfilled > 0 && <Link className="mt-2 inline-flex items-center font-medium text-primary underline" href="/customer/history/proxy">Xem Proxy đã nhận</Link>}
              </div>}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
