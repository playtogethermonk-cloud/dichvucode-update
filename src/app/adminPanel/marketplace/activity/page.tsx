"use client"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { ClipboardList } from "lucide-react"
export default function MarketplaceActivityPage() {
  const trpc = useTRPC()
  const { data, isLoading, error, refetch } = useQuery(trpc.adminMarketplaceV4.activity.queryOptions())
  return <div className="mx-auto max-w-7xl space-y-5 p-3 sm:p-5">
    <header className="space-y-1"><div className="flex items-center gap-2 text-primary"><ClipboardList size={20}/><span className="text-xs font-bold uppercase tracking-widest">Marketplace Admin</span></div><h1 className="text-2xl font-bold sm:text-3xl">Nhật ký vận hành</h1><p className="text-sm text-muted-foreground">100 sự kiện Marketplace gần nhất từ MongoDB. Nhật ký chỉ đọc; không có nút xóa.</p></header>
    <button type="button" className="rounded-lg border px-4 py-2 text-sm hover:bg-muted" onClick={() => void refetch()}>Làm mới</button>
    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {isLoading ? <p className="text-sm text-muted-foreground">Đang tải...</p> : !data?.length ? <p className="rounded-xl border p-6 text-sm text-muted-foreground">Chưa có sự kiện phù hợp.</p> :
      <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[630px] text-left text-sm"><thead className="bg-muted/50"><tr><th className="p-3">Thời gian</th><th className="p-3">Hành động</th><th className="p-3">Đối tượng</th><th className="p-3">Admin</th></tr></thead><tbody className="divide-y">{data.map(item => <tr key={item.id}><td className="p-3 whitespace-nowrap">{new Date(item.createdAt).toLocaleString("vi-VN")}</td><td className="break-all p-3 font-medium">{item.action}</td><td className="p-3">{item.entityType}</td><td className="break-all p-3 text-xs text-muted-foreground">{item.actorId}</td></tr>)}</tbody></table></div>}
  </div>
}
