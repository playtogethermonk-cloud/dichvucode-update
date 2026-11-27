"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
const labels: Record<string, string> = {
  PENDING: "Đang chờ Admin duyệt", NEEDS_INFO: "Cần bổ sung hồ sơ", APPROVED: "Đã phê duyệt",
  REJECTED: "Đã từ chối", WITHDRAWN: "Đã rút hồ sơ"
}
export default function SellerApplicationPage() {
  const trpc = useTRPC()
  const { data, isLoading } = useQuery(trpc.marketplaceSeller.myApplication.queryOptions())
  if (isLoading)
    return <p>Đang tải hồ sơ...</p>
  if (!data?.application)
    return <div><MarketHeading title="Chưa có hồ sơ Seller" /><Link className="text-primary underline" href="/seller/register">Nộp hồ sơ đăng ký</Link></div>
  const a = data.application
  return <div className="mx-auto max-w-3xl"><MarketHeading title="Trạng thái hồ sơ Seller" subtitle="Bạn chỉ có thể bán hàng sau khi Admin phê duyệt." />
<div className="space-y-4 rounded-2xl border bg-card p-5 sm:p-8"><span className="inline-flex rounded-full bg-muted/50 px-3 py-1 text-sm font-semibold text-primary dark:bg-muted dark:text-primary">{labels[a.status] || a.status}</span>
      <h2 className="text-xl font-bold">{a.shopName}</h2>
      <p className="text-sm text-muted-foreground">/shop/{a.shopSlug} · {a.category}</p>
      <p className="whitespace-pre-line text-sm">{a.description}</p>
{a.adminNote && <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200"><strong>Phản hồi từ Admin:</strong> {a.adminNote}</div>}
{data.store?.status === "ACTIVE" && <Link href="/seller/dashboard" className="inline-block rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">Vào Seller Center</Link>}
{(["NEEDS_INFO", "REJECTED", "WITHDRAWN"].includes(a.status)) && <Link href="/seller/register" className="inline-block rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">Cập nhật và gửi lại hồ sơ</Link>}
      {a.status === "PENDING" && <p className="text-sm text-muted-foreground">Hồ sơ đang được xét duyệt. Bạn sẽ thấy trạng thái mới khi tải lại trang.</p>}
    </div>
  </div>
}
