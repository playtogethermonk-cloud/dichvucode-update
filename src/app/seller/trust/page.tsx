"use client"
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useTRPC } from '@/trpc/client'
import { MarketHeading } from '@/components/marketplace/market-app-frame'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
export default function SellerTrustPage() {
  const trpc = useTRPC()
  const { data, error, isLoading } = useQuery(trpc.marketplaceSafety.myTrust.queryOptions())
  const tier: Record<string, string> = { ESTABLISHED: 'Uy tín lâu dài', STANDARD: 'Tiêu chuẩn', WATCH: 'Cần cải thiện', CRITICAL: 'Cần Admin rà soát' }
  return <div className="space-y-5">
    <MarketHeading title="Uy tín & tuân thủ gian hàng" subtitle="Dữ liệu thật, giải trình minh bạch; điểm không được mua bằng quảng cáo hay Premium." />
    <div className="flex gap-3 text-sm"><Link href="/seller/dashboard" className="text-primary underline">Trung tâm Seller</Link><Link href="/seller/risk" className="text-primary underline">Hồ sơ kiểm tra và kháng nghị</Link></div>
    {error && <p role="alert" className="text-destructive">{error.message}</p>}
    {isLoading && <p className="text-muted-foreground">Đang tổng hợp giao dịch...</p>}
    {data && <>
      <Card><CardHeader><CardTitle>Điểm uy tín hiện tại</CardTitle></CardHeader><CardContent className="space-y-3">
        <p className="text-3xl font-bold">{data.score.points} <span className="text-base font-normal text-muted-foreground">điểm · {tier[data.score.tier]}</span></p>
        <p className="text-xs text-muted-foreground">Khởi tạo 100 điểm; tính từ đơn đã hoàn tất, đánh giá thật, giao trễ và điều chỉnh có hồ sơ trong tối đa {data.score.windowDays} ngày. Mỗi Buyer chỉ được tính tối đa 5 đơn mỗi ngày. Điểm thấp chỉ tạo tín hiệu kiểm tra, không tự trừ ví.</p>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <p>Đơn hợp lệ: {data.score.metrics.completed}</p><p>Đánh giá 5 sao: {data.score.metrics.fiveStars}</p>
          <p>Đánh giá 1–2 sao: {data.score.metrics.lowStars}</p><p>Giao trễ: {data.score.metrics.late}</p>
          <p>Điều chỉnh sau kiểm tra: {data.score.metrics.manualDelta}</p>
        </div>
        {data.score.requiresHumanReview && <p className="rounded-md border p-3 text-sm">Điểm dưới ngưỡng kiểm tra. Mọi biện pháp hạn chế cần có hồ sơ và quyết định của Admin.</p>}
        {!!data.score.adjustments.length && <div><h3 className="mb-2 font-semibold">Lịch sử điều chỉnh</h3><ul className="space-y-2 text-sm">{data.score.adjustments.map(x => <li key={x.caseId} className="rounded-md bg-muted p-2">{x.delta > 0 ? '+' : ''}{x.delta} · {x.reason} · {new Date(x.createdAt).toLocaleString('vi-VN')}</li>)}</ul></div>}
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Quyết định xử lý và hạn chế</CardTitle></CardHeader><CardContent className="space-y-2">
        {!data.sanctions.length ? <p className="text-sm text-muted-foreground">Không có quyết định xử lý.</p> : data.sanctions.map(s => <section key={s.id} className="rounded-lg border p-3 text-sm">
          <strong>Cấp {s.level} · {s.status} · {s.effect}</strong><p className="mt-1 whitespace-pre-wrap">{s.reason}</p>
          {s.expiresAt && <p className="text-xs text-muted-foreground">Hết hiệu lực dự kiến: {new Date(s.expiresAt).toLocaleString('vi-VN')}</p>}
          {s.revokeReason && <p className="text-xs text-muted-foreground">Lý do hủy: {s.revokeReason}</p>}
          <Link href="/seller/risk" className="mt-2 inline-block text-primary underline">Xem hồ sơ và kháng nghị</Link>
        </section>)}
      </CardContent></Card>
    </>}
  </div>
}
