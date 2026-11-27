"use client"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
export default function SellerToolsPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: store } = useQuery(trpc.marketplaceSellerProducts.myStore.queryOptions())
  const { data: health, error } = useQuery(trpc.marketplaceExtensions.sellerHealth.queryOptions())
  const { data: staff } = useQuery(trpc.marketplaceExtensions.staff.queryOptions())
  const { data: questions } = useQuery(trpc.marketplaceExtensions.sellerQuestions.queryOptions())
  const [userId, setUserId] = useState(""), [role, setRole] = useState<"PRODUCTS" | "ORDERS" | "SUPPORT">("SUPPORT")
  const [selected, setSelected] = useState<string | null>(null), [answer, setAnswer] = useState(""), [notice, setNotice] = useState("")
  const vacation = useMutation(trpc.marketplaceExtensions.setVacation.mutationOptions({
    onSuccess: async () => { setNotice("Đã cập nhật trạng thái nhận đơn mới."); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myStore.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  const staffMut = useMutation(trpc.marketplaceExtensions.upsertStaff.mutationOptions({
    onSuccess: async () => { setUserId(""); setNotice("Đã cập nhật quyền nhân viên."); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.staff.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  const answerMut = useMutation(trpc.marketplaceExtensions.answerQuestion.mutationOptions({
    onSuccess: async () => { setSelected(null); setAnswer(""); setNotice("Đã trả lời câu hỏi."); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.sellerQuestions.queryKey() }) },
    onError: e => setNotice(e.message)
  }))
  return <div className="space-y-6">
    <MarketHeading title="Công cụ gian hàng" subtitle="Quản lý kỳ nghỉ, sức khỏe gian hàng, nhân viên và hỏi đáp sản phẩm. Không có quyền API nhà cung cấp." />
    <div className="flex flex-wrap gap-4 text-sm">
      <Link href="/seller/dashboard" className="text-primary underline">← Trung tâm người bán</Link>
      <Link href="/seller/vouchers" className="text-primary underline">Voucher</Link>
      <Link href="/seller/bundles" className="text-primary underline">Combo</Link>
      <Link href="/seller/promotions" className="text-primary underline">Quảng bá & gói Seller</Link>
      <Link href="/seller/analytics" className="text-primary underline">Thống kê 30 ngày</Link>
      <Link href="/seller/trust" className="text-primary underline">Uy tín & chế tài V4.4</Link>
      <Link href="/seller/risk" className="text-primary underline">Hồ sơ rủi ro & kháng nghị</Link>
    </div>
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}{error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Tạm nghỉ bán</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-4 text-sm">
          <span>Cho phép khách tạo đơn mới (đơn cũ vẫn xử lý bình thường)</span>
          <Switch checked={store?.acceptingOrders !== false} disabled={!store || vacation.isPending} onCheckedChange={acceptingOrders => vacation.mutate({ acceptingOrders })} />
        </label>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Sức khỏe gian hàng — dữ liệu thật</CardTitle>
      </CardHeader>
      <CardContent>
        {!health ? <p className="text-sm text-muted-foreground">Đang tải dữ liệu gian hàng...</p> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[["Tổng số đơn", health.total], ["Hoàn tất", health.completed], ["Đang tranh chấp", health.disputed], ["Đã hủy",
            health.cancelled], ["Đang quá hạn", health.overdue], ["Đánh giá đã xác minh", health.reviewCount]].map(([label,
              value]) => <div key={String(label)} className="rounded-lg border p-3">
                <p className="text-xl font-semibold">{value}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>)}
          {health.averageRating != null && <div className="rounded-lg border p-3">
            <p className="text-xl font-semibold">{health.averageRating.toFixed(1)}/5</p>
            <p className="text-xs text-muted-foreground">Trung bình đánh giá thật</p>
          </div>}
        </div>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Nhân viên gian hàng</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">Nhập ObjectId tài khoản VNHost muốn cấp quyền. Chỉ chủ gian hàng được cấp quyền. Nhân viên không được truy cập tài chính hoặc API nhà cung cấp.</p>
        <form onSubmit={e => {
          e.preventDefault()
          staffMut.mutate({
            userId, role,
            active: true
          })
        }} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
          <input required pattern="[0-9a-fA-F]{24}" placeholder="User ObjectId" value={userId} onChange={e => setUserId(e.target.value)} className="min-w-0 rounded-lg border bg-background p-2 text-sm" />
          <select value={role} onChange={e => setRole(e.target.value as typeof role)} className="rounded-lg border bg-background p-2 text-sm">
            <option value="PRODUCTS">Sản phẩm & kho</option>
            <option value="ORDERS">Giao hàng</option>
            <option value="SUPPORT">Hỗ trợ khách</option>
          </select>
          <Button type="submit" disabled={staffMut.isPending}>Cấp quyền</Button>
        </form>
        {!staff?.length ? <p className="text-sm text-muted-foreground">Chưa có nhân viên.</p> : <div className="space-y-2">{staff.map(s => <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
          <span className="break-all">{s.userId} · {s.role} · {s.active ? "Đang cấp quyền" : "Đã thu hồi"}</span>
          <Button variant="outline" size="sm" onClick={() => staffMut.mutate({
            userId: s.userId,
            role: s.role, active: !s.active
          })}>{s.active ? "Thu hồi" : "Kích hoạt"}</Button>
        </div>)}</div>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Hỏi đáp sản phẩm</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!questions?.length ? <p className="text-sm text-muted-foreground">Chưa có câu hỏi.</p> : questions.map(q => <section key={q.id} className="rounded-lg border p-3 text-sm">
          <p className="font-medium">{q.question}</p>{q.answer ? <p className="mt-2 text-muted-foreground">Đã trả lời: {q.answer}</p> : <>
            {selected !== q.id ? <Button className="mt-2" variant="outline" size="sm" onClick={() => { setSelected(q.id); setAnswer("") }}>Trả lời</Button> : <div className="mt-2 space-y-2">
              <textarea value={answer} onChange={e => setAnswer(e.target.value)} rows={3} maxLength={1200} className="w-full rounded-lg border bg-background p-2" />
              <Button disabled={answer.trim().length < 5 || answerMut.isPending} onClick={() => answerMut.mutate({
                questionId: q.id,
                answer
              })}>Gửi câu trả lời</Button>
            </div>}
          </>}</section>)}
      </CardContent>
    </Card>
  </div>
}
