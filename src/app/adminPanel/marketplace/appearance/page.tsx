"use client"
import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Palette, ExternalLink } from "lucide-react"
import Link from "next/link"

const fields = [
  { key: "officialTitle", label: "Tiêu đề trang Mua tài nguyên", max: 100 },
  { key: "officialSubtitle", label: "Mô tả trang Mua tài nguyên", max: 240 },
  { key: "shopsTitle", label: "Tiêu đề danh sách gian hàng", max: 100 },
  { key: "shopsSubtitle", label: "Mô tả danh sách gian hàng", max: 240 },
] as const
const empty = { officialTitle: "", officialSubtitle: "", shopsTitle: "", shopsSubtitle: "" }
export default function AdminMarketplaceAppearance() {
  const trpc = useTRPC()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery(trpc.marketplacePresentation.adminGet.queryOptions())
  const [draft, setDraft] = useState(empty)
  const [dirty, setDirty] = useState(false)
  const [notice, setNotice] = useState("")
  useEffect(() => { if (data && !dirty) setDraft(data) }, [data, dirty])
  const save = useMutation(trpc.marketplacePresentation.save.mutationOptions({
    onSuccess: async () => { setDirty(false); setNotice("Đã lưu nội dung hiển thị và ghi nhật ký."); await qc.invalidateQueries({ queryKey: trpc.marketplacePresentation.adminGet.queryKey() }) },
    onError: e => setNotice(e.message),
  }))
  return <div className="mx-auto max-w-5xl space-y-6 p-3 sm:p-5">
    <header className="space-y-2"><div className="flex items-center gap-2 text-primary"><Palette size={20}/><span className="text-xs font-bold uppercase tracking-widest">Marketplace Admin</span></div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Nội dung giao diện công khai</h1>
      <p className="text-sm leading-6 text-muted-foreground">Các tiêu đề và lời giới thiệu hiển thị trên /marketplace, /shops được quản lý trong MongoDB, không cố định trong JSX. Thay đổi nội dung không thay đổi chính sách bảo vệ giao dịch.</p>
    </header>
    <form className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6" onSubmit={e => { e.preventDefault(); setNotice(""); save.mutate(draft) }}>
      {fields.map(f => <label key={f.key} className="block space-y-2"><span className="text-sm font-semibold">{f.label}</span>
        {f.max > 100 ? <textarea rows={3} required minLength={5} maxLength={f.max} value={draft[f.key]} onChange={e => { setDirty(true); setDraft(v => ({ ...v, [f.key]: e.target.value })) }} className="w-full rounded-xl border bg-background p-3 text-sm"/> :
          <input required minLength={3} maxLength={f.max} value={draft[f.key]} onChange={e => { setDirty(true); setDraft(v => ({ ...v, [f.key]: e.target.value })) }} className="w-full rounded-xl border bg-background p-3 text-sm"/>}
        <span className="block text-right text-xs text-muted-foreground">{draft[f.key].length}/{f.max}</span>
      </label>)}
      {error && <p role="alert" className="text-sm text-destructive">Không tải được cấu hình: {error.message}</p>}
      {notice && <p role="status" className="text-sm text-primary">{notice}</p>}
      <div className="flex flex-wrap items-center gap-3"><Button disabled={isLoading || save.isPending || !dirty} type="submit">{save.isPending ? "Đang lưu..." : "Lưu cấu hình"}</Button>
        <Button type="button" variant="outline" onClick={() => { if(data){setDraft(data);setDirty(false)} }} disabled={!dirty}>Hoàn tác</Button>
        <Link href="/marketplace" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">Xem trang công khai <ExternalLink size={14}/></Link>
      </div>
    </form>
  </div>
}
