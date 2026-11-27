"use client"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
export default function AdminSmmChildPage() {
  const trpc = useTRPC()
  const tenants = useQuery(trpc.adminSmm.childPanels.queryOptions())
  const suspend = useMutation(trpc.adminSmm.suspendChildPanel.mutationOptions({ onSuccess: () => tenants.refetch() }))
  return <main className="mx-auto max-w-5xl space-y-4 p-5">
    <h1 className="text-2xl font-semibold">Child Panel · Quản trị</h1>
    <Link className="underline" href="/adminPanel/smm">Về SMM Admin</Link>
    <p className="text-sm text-muted-foreground">Đọc cấu hình tenant và tạm dừng domain khi cần. Không có cấp SSL, định tuyến domain hay tạo website tự động.</p>
    {tenants.isLoading && <p>Đang tải...</p>}
    {tenants.error && <p role="alert" className="text-destructive">{tenants.error.message}</p>}
    {tenants.data?.map(row => <section key={row.id} className="flex flex-wrap justify-between gap-3 rounded-lg border p-4">
      <div className="text-sm"><strong>{row.brandName}</strong> · {row.state}<p className="break-all">{row.domain} · /{row.slug}</p><p className="text-muted-foreground">Chủ sở hữu: {row.ownerId}</p></div>
      {row.state !== "SUSPENDED" && <button disabled={suspend.isPending} className="rounded border px-3 py-2 disabled:opacity-50" onClick={() => suspend.mutate({ tenantId: row.id })}>Tạm dừng</button>}
    </section>)}
    {suspend.error && <p role="alert" className="text-destructive">{suspend.error.message}</p>}
  </main>
}
