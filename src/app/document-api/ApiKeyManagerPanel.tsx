"use client"

import Link from "next/link"
import * as React from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { toast } from "@/components/ui/toast"
interface Props {
  isAuthenticated: boolean
}
export function ApiKeyManagerPanel({ isAuthenticated }: Props) {
  if (!isAuthenticated)
    return (<div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-6">
      <h3 className="text-base font-semibold mb-2">Đăng nhập để quản lý API credentials</h3>
      <p className="text-sm text-muted-foreground mb-4">Bạn cần đăng nhập để tạo Username / App / Secret.</p>
      <Link href="/authentication/login?redirectTo=/customer/profile" className="inline-flex px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold">Đăng nhập</Link>
    </div>)
  return <AuthenticatedCredentialPanel />
}
function AuthenticatedCredentialPanel() {
  const trpc = useTRPC()
  const query = useQuery(trpc.apiKey.list.queryOptions())
  const [username, setUsername] = React.useState("")
  const [app, setApp] = React.useState("production")
  const [secret, setSecret] = React.useState<string | null>(null)
  const create = useMutation(trpc.apiKey.create.mutationOptions({
    onSuccess: (result) => { setSecret(`api-username: ${result.apiUsername}\napi-app: ${result.apiApp}\napi-secret: ${result.apiSecret}`); void query.refetch() },
    onError: (error) => toast.error(error.message),
  }))
  const rotate = useMutation(trpc.apiKey.rotate.mutationOptions({
    onSuccess: (result) => setSecret(`api-username: ${result.apiUsername}\napi-app: ${result.apiApp}\napi-secret: ${result.apiSecret}`),
    onError: (error) => toast.error(error.message),
  }))
  const revoke = useMutation(trpc.apiKey.revoke.mutationOptions({ onSuccess: () => { toast.success("Đã thu hồi credential"); void query.refetch() }, onError: (error) => toast.error(error.message) }))
  const [copied, setCopied] = React.useState(false)
  return (<div className="rounded-xl border border-border/70 p-4 space-y-4">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="API Username" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
      <input value={app} onChange={(e) => setApp(e.target.value)} placeholder="API App (production)" className="rounded-lg border border-border bg-background px-3 py-2 text-sm" />
    </div>
    <button type="button" disabled={create.isPending || username.trim().length < 3 || app.trim().length < 2} onClick={() => create.mutate({ apiUsername: username.trim(), apiApp: app.trim(), scopes: ["*"], ipWhitelist: [], rateLimitPerMin: 60 })} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">{create.isPending ? "Đang tạo..." : "Tạo credential"}</button>
    <div className="divide-y divide-border rounded-lg border border-border">
      {(query.data ?? []).map((item) => (<div key={item.id} className="p-3 flex flex-wrap gap-2 items-center justify-between">
        <div>
          <code className="text-sm">{item.apiUsername}/{item.apiApp}</code>
          <div className="text-xs text-muted-foreground">{item.status} · {item.rateLimitPerMin} req/phút</div>
        </div>
        {item.status !== "revoked" && <div className="flex gap-2">
          <button type="button" onClick={() => rotate.mutate({ id: item.id })} className="text-xs border rounded px-2 py-1">Rotate secret</button>
          <button type="button" onClick={() => {
            if (confirm("Thu hồi credential này?"))
              revoke.mutate({ id: item.id })
          }} className="text-xs border rounded px-2 py-1 text-destructive">Thu hồi</button>
        </div>}
      </div>))}
      {!query.isLoading && (query.data ?? []).length === 0 && <div className="p-3 text-sm text-muted-foreground">Chưa có API credential.</div>}
    </div>
    {secret && <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
      <p className="text-xs text-amber-700 dark:text-amber-300">Secret chỉ hiển thị một lần; hãy lưu lại an toàn.</p>
      <pre className="text-xs whitespace-pre-wrap break-all">{secret}</pre>
      <button type="button" onClick={() => navigator.clipboard.writeText(secret).then(() => { setCopied(true); toast.success("Đã copy") })} className="text-xs px-3 py-1.5 rounded bg-primary text-primary-foreground">{copied ? "Đã copy" : "Copy credentials"}</button>
    </div>}
  </div>)
}
