"use client"
import Link from "next/link"
import { useEffect, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { SMM_MENU_ITEMS, defaultSmmMenu, type SmmMenuPreferences } from "@/lib/smm/menu"
export default function SmmMenuConfigPage() {
  const trpc = useTRPC()
  const config = useQuery(trpc.adminSmm.menuConfig.queryOptions())
  const [form, setForm] = useState<SmmMenuPreferences>(defaultSmmMenu())
  useEffect(() => { if (config.data) setForm(config.data) }, [config.data])
  const save = useMutation(trpc.adminSmm.saveMenuConfig.mutationOptions({ onSuccess: () => config.refetch() }))
  function move(index: number, delta: number) {
    setForm(prev => { const next = [...prev.entries]; const to = index + delta; if (to < 0 || to >= next.length) return prev;
      [next[index], next[to]] = [next[to], next[index]]; return { ...prev, entries: next } })
  }
  return <main className="mx-auto max-w-3xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Menu và màu giao diện SMM</h1>
    <Link href="/adminPanel/smm" className="underline">Về SMM</Link>
    <p className="text-sm text-muted-foreground">Chỉ sắp xếp và ẩn/hiện đường dẫn SMM trong danh sách được phép. Danh mục luôn hiển thị. Không can thiệp menu quản trị, theme hoặc đường dẫn các dịch vụ VNHOST khác.</p>
    {config.error && <p role="alert">Không thể tải cấu hình.</p>}
    <label className="block">Màu nhấn SMM<select className="ml-2 rounded border p-2" value={form.accent} onChange={e=>setForm(p=>({ ...p, accent: e.target.value as SmmMenuPreferences["accent"] }))}>
      <option value="neutral">Trung tính</option><option value="indigo">Indigo</option><option value="teal">Teal</option></select></label>
    <div className="space-y-2">{form.entries.map((entry, i) => <div key={entry.key} className="flex items-center justify-between gap-2 rounded border p-3 text-sm">
      <label className="flex gap-3"><input type="checkbox" checked={entry.enabled} disabled={entry.key === "catalog"} onChange={e=>setForm(p=>({ ...p, entries: p.entries.map(x=>x.key===entry.key?{ ...x, enabled:e.target.checked }:x) }))}/>
        {SMM_MENU_ITEMS.find(x => x.key===entry.key)?.label}</label>
      <div className="flex gap-2"><button disabled={i===0} className="rounded border px-2 py-1 disabled:opacity-30" onClick={()=>move(i,-1)} aria-label={`Đưa ${entry.key} lên`}>Lên</button>
        <button disabled={i===form.entries.length-1} className="rounded border px-2 py-1 disabled:opacity-30" onClick={()=>move(i,1)} aria-label={`Đưa ${entry.key} xuống`}>Xuống</button></div>
    </div>)}</div>
    <button disabled={save.isPending} className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" onClick={()=>save.mutate(form)}>Lưu menu SMM</button>
    {save.isSuccess && <p role="status">Đã lưu menu.</p>}{save.error && <p role="alert" className="text-destructive">Không thể lưu cấu hình; có thể công tắc đang tắt hoặc không đủ quyền.</p>}
  </main>
}
