"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { SMM_DISPLAY_CURRENCIES } from "@/lib/smm/currency"
export default function AdminSmmCurrencies() {
  const trpc = useTRPC()
  const rates = useQuery(trpc.adminSmm.displayRates.queryOptions())
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [state, setState] = useState("")
  const update = useMutation(trpc.adminSmm.setDisplayRate.mutationOptions({onSuccess: async result => {setState(`Đã lưu ${result.currency}`);await rates.refetch()}}))
  return <main className="mx-auto max-w-3xl space-y-5 p-5">
    <h1 className="text-2xl font-semibold">Tỷ giá hiển thị SMM</h1>
    <p className="text-sm text-muted-foreground">Giá gốc, số dư và thanh toán luôn bằng VND. Tỷ giá do quản trị viên nhập, không phải dữ liệu ngân hàng thời gian thực.</p>
    <Link href="/adminPanel/smm" className="underline text-sm">Quay lại quản trị SMM</Link>
    {state && <p role="status">{state}</p>}{update.error && <p role="alert" className="text-destructive">{update.error.message}</p>}
    <div className="space-y-3">{SMM_DISPLAY_CURRENCIES.map(currency=>{
      const row=rates.data?.find(r=>r.currency===currency)
      const current = drafts[currency] ?? row?.fxVndPerCurrency ?? ""
      return <form key={currency} className="flex flex-wrap items-end gap-3 rounded-xl border p-3" onSubmit={e=>{
        e.preventDefault();update.mutate({currency,fxVndPerCurrency:current,enabled:true})
      }}>
        <label className="min-w-48 flex-1 text-sm">VND / 1 {currency}
          <input required className="mt-1 w-full rounded border bg-background p-2" inputMode="decimal" value={current} onChange={e=>setDrafts(prev=>({...prev,[currency]:e.target.value}))} placeholder="25000" />
        </label><button className="rounded border px-4 py-2 disabled:opacity-50" disabled={update.isPending}>Bật và lưu</button>
        <button type="button" className="rounded border px-4 py-2 disabled:opacity-50" disabled={update.isPending || !row} onClick={()=>update.mutate({currency,fxVndPerCurrency:row?.fxVndPerCurrency??current,enabled:false})}>Tắt</button>
        <span className="text-xs text-muted-foreground">{row?.enabled ? "Đang bật" : "Đang tắt"}</span>
      </form>
    })}</div>
  </main>
}
