"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"

export default function SmmPricingAdminPage() {
  const trpc = useTRPC()
  const providers = useQuery(trpc.adminSmm.providers.queryOptions())
  const [selectedProvider, setSelectedProvider] = useState("")
  const [vip, setVip] = useState(0)
  const [ctv, setCtv] = useState(0)
  const [agency, setAgency] = useState(0)
  const [userId, setUserId] = useState("")
  const [tier, setTier] = useState<"STANDARD"|"VIP"|"CTV"|"AGENCY">("STANDARD")
  const [message, setMessage] = useState("")
  const tierPrice = useMutation(trpc.adminSmm.setTierDiscounts.mutationOptions({ onSuccess: async () => { setMessage("Đã lưu chính sách giá"); await providers.refetch() } }))
  const assign = useMutation(trpc.adminSmm.assignCustomerTier.mutationOptions({ onSuccess: () => { setMessage("Đã gán hạng SMM"); setUserId("") } }))
  const error = providers.error || tierPrice.error || assign.error
  return <main className="mx-auto max-w-4xl space-y-6 p-5">
    <h1 className="text-2xl font-semibold">SMM · Bảng giá theo cấp khách</h1>
    <p className="text-sm text-muted-foreground">Giảm trên markup của NCC, không giảm giá xuống dưới giá vốn. Không thay đổi điểm thưởng và hạng VNHOST hiện có.</p>
    <Link href="/adminPanel/smm" className="underline text-sm">Quay lại quản trị SMM</Link>
    {error && <p role="alert" className="text-destructive">{error.message}</p>}{message && <p role="status">{message}</p>}
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Giảm markup theo nhà cung cấp</h2>
      <label className="block text-sm">Nhà cung cấp
        <select className="mt-1 w-full rounded border bg-background p-2" value={selectedProvider} onChange={e => {
          const p = providers.data?.find(x => x.id === e.target.value)
          setSelectedProvider(e.target.value);setVip(p?.vipDiscountBps ?? 0);setCtv(p?.ctvDiscountBps ?? 0);setAgency(p?.agencyDiscountBps ?? 0)
        }}><option value="">Chọn NCC</option>{providers.data?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </label>
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={e => { e.preventDefault(); if (selectedProvider) tierPrice.mutate({ id: selectedProvider, vipDiscountBps: vip, ctvDiscountBps: ctv, agencyDiscountBps: agency }) }}>
        {([{ label: "VIP", value: vip, setter: setVip }, { label: "CTV", value: ctv, setter: setCtv }, { label: "AGENCY", value: agency, setter: setAgency }] as const).map(f => <label key={f.label} className="text-sm">Giảm markup {f.label} (bps)<input className="mt-1 w-full rounded border bg-background p-2" type="number" min={0} max={1000000} required value={f.value} onChange={e => f.setter(Number(e.target.value))} /></label>)}
        <button className="rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50 sm:col-span-3" disabled={!selectedProvider || tierPrice.isPending}>Lưu chính sách</button>
      </form>
      <p className="text-xs text-muted-foreground">Ví dụ markup 2.000 bps và giảm 500 bps cho VIP → giá bán gồm 15% markup. Mức giảm cần tăng dần VIP ≤ CTV ≤ AGENCY.</p>
    </section>
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">Gán hạng SMM cho khách</h2>
      <form className="flex flex-col gap-3 sm:flex-row" onSubmit={e=> {e.preventDefault();assign.mutate({userId, tier})}}>
        <label className="flex-1 text-sm">ID MongoDB của khách
          <input className="mt-1 w-full rounded border bg-background p-2" required pattern="[a-fA-F0-9]{24}" maxLength={24} value={userId} onChange={e => setUserId(e.target.value)} placeholder="24 ký tự hex" /></label>
        <label className="text-sm">Hạng
          <select className="mt-1 w-full rounded border bg-background p-2" value={tier} onChange={e => setTier(e.target.value as typeof tier)}>
            {(["STANDARD","VIP","CTV","AGENCY"] as const).map(x=><option key={x} value={x}>{x}</option>)}
          </select></label>
        <button className="self-end rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" disabled={assign.isPending}>Gán hạng</button>
      </form>
    </section>
  </main>
}
