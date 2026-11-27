"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
export default function SmmAttributionPage() {
  const trpc = useTRPC()
  const summary = useQuery(trpc.adminSmm.utmSummary.queryOptions())
  return <main className="mx-auto max-w-4xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Thống kê nguồn truy cập SMM</h1><Link href="/adminPanel/smm" className="underline">Về SMM</Link>
    <p className="text-sm text-muted-foreground">Chỉ tính lượt đồng ý rõ ràng trên trang SMM. Số liệu tổng hợp, không đại diện lượt truy cập thực tế. Không lưu định danh/IP và tự hết hạn sau {summary.data?.retentionDays ?? 90} ngày. Không dọn đơn hàng hoặc sổ ví.</p>
    {summary.data?.enabled === false && <p>Chưa bật thống kê UTM.</p>}
    {summary.error && <p role="alert">Không thể đọc thống kê.</p>}
    <div className="overflow-x-auto"><table className="min-w-full text-sm"><thead><tr className="border-b text-left"><th>Ngày UTC</th><th>Nguồn</th><th>Medium</th><th>Campaign</th><th>Lượt đồng ý</th></tr></thead><tbody>
      {summary.data?.rows.map(r=><tr key={`${r.day}:${r.source}:${r.medium}:${r.campaign}`} className="border-b"><td className="p-2">{r.day}</td><td>{r.source}</td><td>{r.medium}</td><td>{r.campaign}</td><td>{r.visits}</td></tr>)}
    </tbody></table></div>
  </main>
}
