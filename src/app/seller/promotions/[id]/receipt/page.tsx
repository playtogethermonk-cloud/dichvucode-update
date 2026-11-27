"use client"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function SellerPromotionReceipt() {
  const { id } = useParams<{
    id: string
  }>(), trpc = useTRPC()
  const { data: r, isLoading, error } = useQuery(trpc.marketplacePromotions.receipt.queryOptions({ requestId: id }))
  return <div className="mx-auto max-w-3xl space-y-4 p-3 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3 print:hidden"><Link href="/seller/promotions" className="text-sm text-primary underline">← Quảng bá gian hàng</Link><Button variant="outline" disabled={!r} onClick={() => window.print()}>In / Lưu PDF từ trình duyệt</Button></div>
    {isLoading ? <p>Đang tải phiếu...</p> : error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : !r ? <p>Không có phiếu đối soát.</p> :
      <Card><CardHeader><CardTitle>Phiếu đối soát dịch vụ Marketplace</CardTitle><p className="text-xs text-muted-foreground">Tài liệu nội bộ — KHÔNG phải hóa đơn VAT, hóa đơn điện tử hoặc chứng từ nộp thuế. Chỉ căn cứ giao dịch đã được Admin đối soát.</p></CardHeader><CardContent className="space-y-3 text-sm">
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">{[
          ["Mã phiếu", r.number], ["Gian hàng", r.shopName], ["Dịch vụ", r.service], ["Trạng thái", r.status],
          ["Hình thức tính phí", r.billingMode], ["Số ngày đăng ký", String(r.days)],
          ["Đơn giá", money(r.unitPrice)], ["Giá trị yêu cầu", money(r.paidAmount)],
          ["Chi phí CPC/CPM đã ghi nhận", money(r.spentVnd)], ["Đã hoàn phí", money(r.refundAmount)],
          ["Mã Seller cung cấp", r.sellerReference], ["Mã ngân hàng Admin xác minh", r.bankReference || "Chưa xác minh"],
          ["Mã chuyển tiền hoàn phí", r.refundBankReference || "Không có"],
          ["Ngày gửi", new Date(r.requestedAt).toLocaleString("vi-VN")],
          ["Ngày Admin xác minh", r.verifiedAt ? new Date(r.verifiedAt).toLocaleString("vi-VN") : "Chưa xác minh"],
          ["Ngày hết hạn", r.endsAt ? new Date(r.endsAt).toLocaleString("vi-VN") : "Chưa kích hoạt"],
        ].map(([label, value]) => <div key={label} className="rounded-lg border p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>)}</dl>
        <p className="text-xs text-muted-foreground">Nếu cần hóa đơn điện tử theo quy định, liên hệ bộ phận kế toán VNHost. Phiếu này không tự phát hành hóa đơn hợp pháp.</p>
      </CardContent></Card>}
  </div>
}
