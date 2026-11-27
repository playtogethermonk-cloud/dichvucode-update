"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
type Settings = {
  enabled: boolean
  postingEnabled: boolean
  approvalForNewUsers: boolean
  minimumAccountAgeHours: number
  maxTopicsPerDay: number
  maxRepliesPerDay: number
  allowImages: boolean
  allowMarketplaceLinks: boolean
}
const initial: Settings = { enabled: false, postingEnabled: false, approvalForNewUsers: true, minimumAccountAgeHours: 24, maxTopicsPerDay: 5, maxRepliesPerDay: 30, allowImages: false, allowMarketplaceLinks: true }
const field = "w-full rounded-lg border bg-background p-2.5 text-sm"
export default function AdminCommunity() {
  const trpc = useTRPC(), qc = useQueryClient(), [settings, setSettings] = useState<Settings>(initial), [ready, setReady] = useState(false), [notice, setNotice] = useState("")
  const [name, setName] = useState(""), [description, setDescription] = useState(""), [order, setOrder] = useState("0"), [access, setAccess] = useState<"MEMBER" | "MODERATOR" | "ADMIN">("MEMBER"), [categoryId, setCategoryId] = useState(""), [categoryEnabled, setCategoryEnabled] = useState(true)
  const [moderatorName, setModeratorName] = useState(""), [moderatorEnabled, setModeratorEnabled] = useState(true), [moderatorCategories, setModeratorCategories] = useState<string[]>([])
  const { data } = useQuery(trpc.adminCommunity.settings.queryOptions()), { data: categories } = useQuery(trpc.adminCommunity.categories.queryOptions()), { data: moderators } = useQuery(trpc.adminCommunity.moderators.queryOptions()), { data: audit } = useQuery(trpc.adminCommunity.audit.queryOptions({ page: 1, limit: 20 }))
  useEffect(() => {
    if (data && !ready) {
      setSettings(data)
      setReady(true)
    }
  }, [data, ready])
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: trpc.adminCommunity.settings.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminCommunity.categories.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminCommunity.moderators.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminCommunity.audit.queryKey() })]) }
  const config = useMutation(trpc.adminCommunity.saveSettings.mutationOptions({ onSuccess: async () => { setNotice("Đã lưu cấu hình cộng đồng."); await refresh() }, onError: e => setNotice(e.message) }))
  const saveCategory = useMutation(trpc.adminCommunity.saveCategory.mutationOptions({ onSuccess: async () => { setNotice("Đã lưu chuyên mục."); setCategoryId(""); setName(""); setDescription(""); await refresh() }, onError: e => setNotice(e.message) }))
  const role = useMutation(trpc.adminCommunity.grantModerator.mutationOptions({ onSuccess: async () => { setNotice("Đã lưu quyền Moderator."); await refresh() }, onError: e => setNotice(e.message) }))
  const set = <K extends keyof Settings>(key: K, val: Settings[K]) => setSettings(s => ({ ...s, [key]: val }))
  return <div className="mx-auto max-w-6xl space-y-6 p-3 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">VNHost Community — Quản trị</h1>
        <p className="text-sm text-muted-foreground">Diễn đàn tích hợp tài khoản, thông báo và giao diện VNHost; không liên quan quyền ví/API ShopClone7.</p>
      </div>
      <Button asChild variant="outline">
        <Link href="/community">Xem cộng đồng</Link>
      </Button>
    </div>
    {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{notice}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Công tắc và quy tắc cộng đồng</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">{([['enabled', 'Bật diễn đàn'], ['postingEnabled', 'Cho phép đăng bài và trả lời'], ['approvalForNewUsers', 'Bài mới của tài khoản mới cần duyệt'], ['allowMarketplaceLinks', 'Cho phép liên kết sản phẩm Marketplace'], ['allowImages', 'Cho phép ảnh đính kèm (cần cấu hình bộ upload riêng)']] as const).map(([k, label]) => <label className="flex items-center justify-between gap-4 rounded-lg border p-3 text-sm" key={k}>{label}<Switch checked={settings[k]} onCheckedChange={v => set(k, v)} />
      </label>)}<div className="grid gap-3 sm:grid-cols-3">{([['minimumAccountAgeHours', 'Tài khoản mới (giờ)'], ['maxTopicsPerDay', 'Bài/ngày'], ['maxRepliesPerDay', 'Trả lời/ngày']] as const).map(([k, label]) => <label className="text-sm" key={k}>{label}<input className={field} type="number" min={k === 'minimumAccountAgeHours' ? 0 : 1} max={k === 'minimumAccountAgeHours' ? 720 : k === 'maxTopicsPerDay' ? 50 : 200} value={settings[k]} onChange={e => set(k, Number(e.target.value))} />
      </label>)}</div>
        <Button disabled={config.isPending || !ready} onClick={() => config.mutate(settings)}>Lưu cài đặt</Button>
        <p className="text-xs text-muted-foreground">Mặc định tắt. Không tự tạo chuyên mục, bài viết hoặc thông số giả. Bài chờ duyệt không hiển thị công khai.</p>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Chuyên mục</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Tên chuyên mục<Input value={name} onChange={e => setName(e.target.value)} maxLength={90} />
          </label>
          <label className="text-sm">Thứ tự<Input type="number" value={order} onChange={e => setOrder(e.target.value)} />
          </label>
          <label className="text-sm sm:col-span-2">Mô tả<Input value={description} maxLength={400} onChange={e => setDescription(e.target.value)} />
          </label>
          <label className="text-sm">Quyền đăng<select className={field} value={access} onChange={e => setAccess(e.target.value as typeof access)}>
            <option value="MEMBER">Thành viên</option>
            <option value="MODERATOR">Moderator</option>
            <option value="ADMIN">Chỉ Admin</option>
          </select>
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">Hiển thị chuyên mục<Switch checked={categoryEnabled} onCheckedChange={setCategoryEnabled} />
          </label>
        </div>
        <Button disabled={saveCategory.isPending || name.length < 2} onClick={() => saveCategory.mutate({ categoryId: categoryId || undefined, name, description, order: Number(order), writeAccess: access, enabled: categoryEnabled })}>{categoryId ? "Lưu thay đổi" : "Tạo chuyên mục"}</Button>
        <div className="space-y-2">{categories?.map(c => <button key={c.id} className="block w-full rounded-lg border p-3 text-left text-sm hover:bg-muted" onClick={() => { setCategoryId(c.id); setName(c.name); setDescription(c.description); setOrder(String(c.order)); setAccess(c.writeAccess); setCategoryEnabled(c.enabled) }}>
          <strong>{c.name}</strong> <span className="text-xs text-muted-foreground">/{c.slug} · {c.enabled ? "Hiển thị" : "Đang ẩn"} · {c.writeAccess}</span>
        </button>)}</div>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Phân quyền Moderator</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="block text-sm">Username<Input value={moderatorName} onChange={e => setModeratorName(e.target.value)} placeholder="Tên đăng nhập đã có trên VNHost" />
        </label>
        <div className="flex items-center gap-3">
          <span className="text-sm">Đang hoạt động</span>
          <Switch checked={moderatorEnabled} onCheckedChange={setModeratorEnabled} />
        </div>
        <p className="text-xs text-muted-foreground">Không chọn chuyên mục = kiểm duyệt toàn diễn đàn. Moderator không thể thay đổi tài chính, quyền Admin hoặc API.</p>
        <div className="flex flex-wrap gap-3">{categories?.map(c => <label key={c.id} className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" checked={moderatorCategories.includes(c.id)} onChange={e => setModeratorCategories(v => e.target.checked ? [...v, c.id] : v.filter(x => x !== c.id))} />{c.name}</label>)}</div>
        <Button disabled={!moderatorName || role.isPending} onClick={() => role.mutate({ username: moderatorName, active: moderatorEnabled, categoryIds: moderatorCategories })}>Lưu Moderator</Button>{moderators?.map(r => <button key={r.userId} className="block w-full rounded-lg border p-2 text-left text-sm" onClick={() => { setModeratorName(r.user?.username || ""); setModeratorEnabled(r.active); setModeratorCategories(r.categoryIds) }}>{r.user?.name || r.userId} · {r.active ? "Đang hoạt động" : "Vô hiệu"}</button>)}</CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Hàng đợi và nhật ký kiểm duyệt</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button asChild variant="outline">
          <Link href="/community/moderation">Mở hàng đợi kiểm duyệt</Link>
        </Button>
        <div className="space-y-2">{audit?.map(a => <p key={a.id} className="break-words border-b py-2 text-xs text-muted-foreground">{new Date(a.createdAt).toLocaleString("vi-VN")} · {a.action} · {a.targetType} · {a.actorId}</p>)}</div>
      </CardContent>
    </Card>
  </div>
}
