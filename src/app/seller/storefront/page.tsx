"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
import { ExternalLink, Plus, Trash2, Image as ImageIcon } from "lucide-react"
type Policy = {
  id: string
  type: "WARRANTY" | "DELIVERY" | "REFUND" | "SUPPORT" | "OTHER"
  title: string
  content: string
}
type Faq = {
  id: string
  question: string
  answer: string
}
type Schedule = {
  dayOfWeek: number
  open: string
  close: string
}
type Collection = {
  id: string
  title: string
  productIds: string[]
}
type Editor = {
  name: string
  description: string
  logoUrl: string
  bannerUrl: string
  announcement: string
  supportTimezone: string
  supportSchedule: Schedule[]
  policies: Policy[]
  faqs: Faq[]
  featuredProductIds: string[]
  collections: Collection[]
}
const blank: Editor = {
  name: "", description: "", logoUrl: "", bannerUrl: "", announcement: "", supportTimezone: "Asia/Ho_Chi_Minh",
  supportSchedule: [], policies: [], faqs: [], featuredProductIds: [], collections: []
}
const days = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"]
const cls = "w-full rounded-lg border border-input bg-background p-2.5 text-sm"
export default function SellerStorefrontSettings() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data, isLoading, error } = useQuery(trpc.marketplaceStorefront.mySettings.queryOptions())
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.myProductsPage.queryOptions({ page: 1, search: "" }))
  const [form, setForm] = useState<Editor>(blank), [ready, setReady] = useState(false)
  const [files, setFiles] = useState<{
    logo: File | null
    banner: File | null
  }>({ logo: null, banner: null })
  const [logoPreview, setLogoPreview] = useState(""), [bannerPreview, setBannerPreview] = useState("")
  const [notice, setNotice] = useState(""), [saving, setSaving] = useState(false), [tab,
    setTab] = useState<"general" | "content" | "rules" | "featured" | "preview">("general")
  useEffect(() => {
    if (data && !ready) {
      setForm({
        name: data.name, description: data.description, logoUrl: data.logoUrl, bannerUrl: data.bannerUrl,
        announcement: data.announcement, supportTimezone: data.supportTimezone, supportSchedule: [...data.supportSchedule],
        policies: data.policies.map(p => ({ id: p.id, type: p.type as Policy["type"], title: p.title, content: p.content })),
        faqs: [...data.faqs], featuredProductIds: [...data.featuredProductIds], collections: (data.collections || []).map(c => ({
          id: c.id,
          title: c.title, productIds: [...c.productIds]
        }))
      })
      setReady(true)
    }
  }, [data, ready])
  useEffect(() => {
    if (!files.logo) {
      setLogoPreview("")
      return
    }
    const url = URL.createObjectURL(files.logo)
    setLogoPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [files.logo])
  useEffect(() => {
    if (!files.banner) {
      setBannerPreview("")
      return
    }
    const url = URL.createObjectURL(files.banner)
    setBannerPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [files.banner])
  const save = useMutation(trpc.marketplaceStorefront.saveSettings.mutationOptions({
    onSuccess: async () => {
      setNotice("Đã công khai cập nhật gian hàng.")
      setFiles({
        logo: null,
        banner: null
      })
      await qc.invalidateQueries({ queryKey: trpc.marketplaceStorefront.mySettings.queryKey() })
      setReady(false)
    },
    onError: e => setNotice(e.message)
  }))
  const change = <K extends keyof Editor>(key: K, value: Editor[K]) => setForm(v => ({ ...v, [key]: value }))
  const choose = (kind: "logo" | "banner", file: File | null) => {
    if (file && (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 4 * 1024 * 1024)) {
      setNotice("Chỉ hỗ trợ ảnh PNG/JPEG/WebP tối đa 4MB")
      return
    }
    setFiles(v => ({ ...v, [kind]: file }))
  }
  const upload = async (kind: "logo" | "banner", file: File) => {
    const payload = new FormData()
    payload.append("kind", kind)
    payload.append("image", file)
    const res = await fetch("/api/marketplace/store-media", { method: "POST", body: payload })
    const json = await res.json()
    if (!res.ok || !json.url)
      throw new Error(json.error || "Lỗi tải ảnh")
    return String(json.url)
  }
  const onSave = async () => {
    setSaving(true)
    setNotice("")
    try {
      const payload = { ...form }
      if (files.logo)
        payload.logoUrl = await upload("logo", files.logo)
      if (files.banner)
        payload.bannerUrl = await upload("banner", files.banner)
      await save.mutateAsync(payload)
    }
    catch (e) {
      setNotice((e as Error).message)
    }
    finally {
      setSaving(false)
    }
  }
  const cancel = () => {
    if (data) {
      setForm({
        name: data.name, description: data.description, logoUrl: data.logoUrl, bannerUrl: data.bannerUrl,
        announcement: data.announcement, supportTimezone: data.supportTimezone, supportSchedule: [...data.supportSchedule],
        policies: data.policies.map(p => ({ id: p.id, type: p.type as Policy["type"], title: p.title, content: p.content })),
        faqs: [...data.faqs], featuredProductIds: [...data.featuredProductIds], collections: (data.collections || []).map(c => ({
          id: c.id,
          title: c.title, productIds: [...c.productIds]
        }))
      })
    }
    setFiles({ logo: null, banner: null })
    setNotice("Đã hủy nội dung chưa lưu.")
  }
  if (error)
    return <p role="alert" className="text-sm text-destructive">{error.message}</p>
  if (isLoading || !ready)
    return <div className="h-44 animate-pulse rounded-xl bg-muted" aria-label="Đang tải thiết lập" />
  return <div className="min-w-0 space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <MarketHeading title="Thiết lập gian hàng" subtitle="Mọi thay đổi hiển thị trong trang công khai VNHost, không thay đổi header hoặc theme." />
      <Button asChild variant="outline">
        <Link href={`/shop/${data?.slug}`}>
          <ExternalLink className="size-4" /> Xem gian hàng</Link>
      </Button>
    </div>
    <div className="flex flex-wrap gap-2 border-b pb-3">{([["general", "Thông tin & ảnh"], ["content", "Thông báo & giờ hỗ trợ"], ["rules", "Chính sách & FAQ"], ["featured", "Ghim & bộ sưu tập"], ["preview", "Xem trước"]] as const).map(([key, label]) => <Button size="sm" key={key} variant={tab === key ? "default" : "outline"} onClick={() => setTab(key)}>{label}</Button>)}</div>
    {tab === "general" && <Card>
      <CardHeader>
        <CardTitle className="text-base">Thông tin cơ bản</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2 text-sm font-medium">Tên gian hàng<Input minLength={3} maxLength={100} value={form.name} onChange={e => change("name", e.target.value)} />
        </label>
        <div className="space-y-2 text-sm">
          <Label>Slug (không thay đổi)</Label>
          <Input value={data?.slug || ""} readOnly />
        </div>
        <label className="space-y-2 text-sm font-medium md:col-span-2">Mô tả gian hàng<textarea rows={4} maxLength={2000} className={cls} value={form.description} onChange={e => change("description", e.target.value)} />
        </label>
        {([["logo", "Logo", logoPreview || form.logoUrl], ["banner", "Ảnh bìa", bannerPreview || form.bannerUrl]] as const).map(([key, title, url]) => <div key={key} className="space-y-2">
          <Label>{title} (PNG/JPEG/WebP, tối đa 4MB)</Label>
          <div className={`${key === "banner" ? "aspect-[3/1]" : "h-32"} flex w-full items-center justify-center overflow-hidden rounded-lg border bg-muted`}>{url ? <img src={url} alt={`Xem trước ${title}`} className="h-full w-full object-contain" /> : <ImageIcon className="size-8 text-muted-foreground" />}</div>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="w-full text-xs" onChange={e => choose(key, e.target.files?.[0] || null)} />
          <Button size="sm" variant="outline" onClick={() => { change(key === "logo" ? "logoUrl" : "bannerUrl", ""); setFiles(v => ({ ...v, [key]: null })) }}>Bỏ ảnh</Button>
        </div>)}
      </CardContent>
    </Card>}
    {tab === "content" && <Card>
      <CardHeader>
        <CardTitle className="text-base">Thông báo & giờ hỗ trợ</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="block space-y-2 text-sm font-medium">Thông báo từ shop<textarea rows={4} maxLength={1200} className={cls} value={form.announcement} onChange={e => change("announcement", e.target.value)} placeholder="Chỉ hiển thị khi bạn nhập nội dung thực tế" />
        </label>
        <label className="block space-y-2 text-sm font-medium">Múi giờ<Input maxLength={80} value={form.supportTimezone} onChange={e => change("supportTimezone", e.target.value)} placeholder="Asia/Ho_Chi_Minh" />
        </label>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">Các khung giờ hỗ trợ</h3>
            <Button size="sm" variant="outline" disabled={form.supportSchedule.length >= 14} onClick={() => change("supportSchedule", [...form.supportSchedule, { dayOfWeek: 1, open: "08:00", close: "17:00" }])}>
              <Plus className="size-4" /> Thêm giờ</Button>
          </div>{form.supportSchedule.map((s, i) => <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_100px_100px_auto]">
            <select className={cls} value={s.dayOfWeek} onChange={e => change("supportSchedule", form.supportSchedule.map((v, j) => i === j ? { ...v, dayOfWeek: Number(e.target.value) } : v))}>{days.map((d, idx) => <option key={d} value={idx}>{d}</option>)}</select>
            <input type="time" className={cls} value={s.open} onChange={e => change("supportSchedule", form.supportSchedule.map((v, j) => i === j ? { ...v, open: e.target.value } : v))} />
            <input type="time" className={cls} value={s.close} onChange={e => change("supportSchedule", form.supportSchedule.map((v, j) => i === j ? { ...v, close: e.target.value } : v))} />
            <Button size="sm" variant="outline" onClick={() => change("supportSchedule", form.supportSchedule.filter((_, j) => i !== j))}>
              <Trash2 className="size-4" />
            </Button>
          </div>)}</div>
      </CardContent>
    </Card>}
    {tab === "rules" && <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2 text-base">Chính sách shop <Button size="sm" variant="outline" disabled={form.policies.length >= 8} onClick={() => change("policies", [...form.policies, { id: crypto.randomUUID(), type: "OTHER", title: "", content: "" }])}>
            <Plus className="size-4" /> Thêm</Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">{form.policies.map((p, i) => <div key={p.id} className="space-y-2 rounded-lg border p-3">
          <select className={cls} value={p.type} onChange={e => change("policies", form.policies.map((v, j) => i === j ? { ...v, type: e.target.value as Policy["type"] } : v))}>{[["WARRANTY", "Bảo hành"], ["DELIVERY", "Giao hàng"], ["REFUND", "Hoàn tiền"], ["SUPPORT", "Hỗ trợ"], ["OTHER", "Khác"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          <Input placeholder="Tiêu đề chính sách" minLength={2} maxLength={100} value={p.title} onChange={e => change("policies", form.policies.map((v, j) => i === j ? { ...v, title: e.target.value } : v))} />
          <textarea placeholder="Điều kiện áp dụng cụ thể" minLength={10} maxLength={3000} rows={4} className={cls} value={p.content} onChange={e => change("policies", form.policies.map((v, j) => i === j ? { ...v, content: e.target.value } : v))} />
          <Button size="sm" variant="outline" onClick={() => change("policies", form.policies.filter((_, j) => i !== j))}>
            <Trash2 className="size-4" /> Xóa</Button>
        </div>)}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2 text-base">Câu hỏi thường gặp <Button size="sm" variant="outline" disabled={form.faqs.length >= 12} onClick={() => change("faqs", [...form.faqs, { id: crypto.randomUUID(), question: "", answer: "" }])}>
            <Plus className="size-4" /> Thêm</Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">{form.faqs.map((f, i) => <div key={f.id} className="space-y-2 rounded-lg border p-3">
          <Input placeholder="Câu hỏi" minLength={5} maxLength={220} value={f.question} onChange={e => change("faqs", form.faqs.map((v, j) => i === j ? { ...v, question: e.target.value } : v))} />
          <textarea placeholder="Câu trả lời" className={cls} rows={4} minLength={5} maxLength={2000} value={f.answer} onChange={e => change("faqs", form.faqs.map((v, j) => i === j ? { ...v, answer: e.target.value } : v))} />
          <Button size="sm" variant="outline" onClick={() => change("faqs", form.faqs.filter((_, j) => i !== j))}>
            <Trash2 className="size-4" /> Xóa</Button>
        </div>)}</CardContent>
      </Card>
    </div>}
    {tab === "featured" && <Card>
      <CardHeader>
        <CardTitle className="text-base">Ghim sản phẩm nổi bật (tối đa 8)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Chọn sản phẩm đang hoạt động từ trang quản lý. Danh sách hiển thị dưới đây tải tối đa 40 sản phẩm mới nhất.</p>{products?.items.filter(p => p.status === "ACTIVE").map(p => <label key={p.id} className="flex items-center gap-3 rounded-md border p-3 text-sm">
          <input type="checkbox" checked={form.featuredProductIds.includes(p.id)} disabled={!form.featuredProductIds.includes(p.id) && form.featuredProductIds.length >= 8} onChange={e => change("featuredProductIds", e.target.checked ? [...form.featuredProductIds, p.id] : form.featuredProductIds.filter(id => id !== p.id))} />
          <span className="min-w-0 break-words">{p.name}</span>
        </label>)}</CardContent>
    </Card>}
    {tab === "featured" && <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">Bộ sưu tập sản phẩm <Button size="sm" variant="outline" disabled={form.collections.length >= 6} onClick={() => change("collections", [...form.collections, { id: crypto.randomUUID(), title: "", productIds: [] }])}>
          <Plus className="size-4" /> Thêm bộ sưu tập</Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Tối đa 6 bộ sưu tập, mỗi bộ gồm 20 sản phẩm đang hoạt động. Chỉ hiển thị nội dung đã lưu.</p>{form.collections.map((c, i) => <div key={c.id} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input className="min-w-0 flex-1" placeholder="Tên bộ sưu tập" minLength={2} maxLength={80} value={c.title} onChange={e => change("collections", form.collections.map((v, j) => j === i ? { ...v, title: e.target.value } : v))} />
            <Button size="sm" variant="outline" onClick={() => change("collections", form.collections.filter((_, j) => i !== j))}>
              <Trash2 className="size-4" /> Xóa</Button>
          </div>
          <div className="max-h-52 space-y-1 overflow-y-auto">{products?.items.filter(p => p.status === "ACTIVE").map(p => <label key={p.id} className="flex items-start gap-2 p-2 text-xs">
            <input type="checkbox" checked={c.productIds.includes(p.id)} disabled={!c.productIds.includes(p.id) && c.productIds.length >= 20} onChange={e => change("collections", form.collections.map((v, j) => j === i ? { ...v, productIds: e.target.checked ? [...v.productIds, p.id] : v.productIds.filter(x => x !== p.id) } : v))} />
            <span className="break-words">{p.name}</span>
          </label>)}</div>
        </div>)}</CardContent>
    </Card>}
    {tab === "preview" && <Card className="overflow-hidden">
      <div className="h-44 overflow-hidden bg-muted sm:h-60">{(bannerPreview || form.bannerUrl) && <img className="h-full w-full object-cover" src={bannerPreview || form.bannerUrl} alt="Ảnh bìa xem trước" />}</div>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center gap-3">
          <div className="size-16 shrink-0 overflow-hidden rounded-xl border bg-muted">{(logoPreview || form.logoUrl) && <img className="h-full w-full object-contain" src={logoPreview || form.logoUrl} alt="Logo xem trước" />}</div>
          <div>
            <h2 className="break-words font-bold">{form.name}</h2>
            <p className="text-xs text-muted-foreground">@{data?.slug}</p>
          </div>
        </div>
        <p className="whitespace-pre-wrap break-words text-sm">{form.description}</p>{form.announcement && <div className="rounded-lg bg-muted p-3 text-sm">
          <strong>Thông báo</strong>
          <p className="mt-1 whitespace-pre-wrap break-words">{form.announcement}</p>
        </div>}{form.policies.map(p => <div key={p.id}>
          <strong>{p.title || "Chính sách chưa có tiêu đề"}</strong>
          <p className="whitespace-pre-wrap text-sm">{p.content}</p>
        </div>)}{form.faqs.map(f => <div key={f.id}>
          <strong>{f.question || "FAQ chưa có câu hỏi"}</strong>
          <p className="whitespace-pre-wrap text-sm">{f.answer}</p>
        </div>)}</CardContent>
    </Card>}
    {notice && <p role="status" className="rounded-md border bg-muted p-3 text-sm">{notice}</p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={saving || save.isPending} onClick={onSave}>{saving ? "Đang lưu..." : "Lưu & công khai"}</Button>
      <Button disabled={saving} variant="outline" onClick={cancel}>Hủy thay đổi</Button>
    </div>
    <p className="text-xs leading-5 text-muted-foreground">Ảnh chỉ upload khi bạn chọn Lưu. Hủy chỉnh sửa sẽ xóa preview tạm trên trình duyệt. Nội dung chưa lưu không xuất hiện ở shop công khai.</p>
  </div>
}
