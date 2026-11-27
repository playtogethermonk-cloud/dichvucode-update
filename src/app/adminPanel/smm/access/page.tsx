"use client"
import { useState } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"

export default function SmmAccessPage() {
  const trpc = useTRPC()
  const assignments = useQuery(trpc.adminSmm.smmAccessAssignments.queryOptions())
  const [userId, setUserId] = useState("")
  const [role, setRole] = useState<"AUDITOR" | "SUPPORT" | "OPERATIONS" | "MANAGER">("AUDITOR")
  const assign = useMutation(trpc.adminSmm.assignSmmAccess.mutationOptions({
    onSuccess: async () => { setUserId(""); await assignments.refetch() },
  }))
  return <main className="mx-auto max-w-4xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Quyền quản trị SMM</h1>
    <Link href="/adminPanel/smm" className="underline">Về quản trị SMM</Link>
    <p className="text-sm text-muted-foreground">Chỉ phân quyền các quản trị viên VNHOST đã có quyền admin. Vai trò mặc định của admin chưa được gán là OWNER để bảo toàn hệ thống cũ. Chỉ OWNER có thể thay vai trò của admin khác; không thể tự thay quyền.</p>
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); assign.mutate({ userId, role }) }}>
      <label className="text-sm">ID quản trị viên VNHOST<input className="mt-1 block w-64 rounded border bg-background p-2" value={userId} onChange={e=>setUserId(e.target.value)} pattern="[a-fA-F0-9]{24}" required /></label>
      <label className="text-sm">Vai trò<select className="mt-1 block rounded border bg-background p-2" value={role} onChange={e=>setRole(e.target.value as typeof role)}>
        <option value="AUDITOR">Kiểm toán (chỉ đọc)</option><option value="SUPPORT">Hỗ trợ</option><option value="OPERATIONS">Vận hành</option><option value="MANAGER">Quản lý SMM</option>
      </select></label>
      <button type="submit" className="rounded border px-4 py-2 disabled:opacity-50" disabled={assign.isPending}>Gán vai trò</button>
    </form>
    {(assign.error || assignments.error) && <p role="alert" className="text-destructive">{(assign.error || assignments.error)?.message}</p>}
    <section className="space-y-2"><h2 className="font-semibold">Vai trò đã gán (tối đa 100)</h2>
      {assignments.data?.map(a=><div key={a.userId} className="rounded border p-3 text-sm"><strong>{a.role}</strong> · {a.userId}</div>)}
      {!assignments.data?.length && <p className="text-sm text-muted-foreground">Chưa có phân quyền riêng.</p>}
    </section>
  </main>
}
