"use client"
import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { MessageCircle, Search, BookOpen, Pin, CheckCircle, MessageSquare, Bookmark, Flag, Store, ArrowLeft, Send } from "lucide-react"
const when = (d: Date | string) => new Date(d).toLocaleString("vi-VN")
const cls = "w-full rounded-lg border border-input bg-background p-3 text-sm text-foreground"
function Banner({ title, desc }: {
  title: string
  desc: string
}) {
  return <div className="flex flex-wrap items-start justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
    </div>
    <div className="flex gap-2">
      <Button variant="outline" asChild>
        <Link href="/community/knowledge">
          <BookOpen className="size-4" /> Kiến thức</Link>
      </Button>
      <Button asChild>
        <Link href="/community/new">Viết bài</Link>
      </Button>
    </div>
  </div>
}
function Author({ u }: {
  u: {
    username: string
    name: string
    avatar: string | null
  } | null
}) {
  return u ? <Link href={`/community/member/${u.username}`} className="inline-flex items-center gap-1.5 hover:text-primary">
    <span className="size-5 overflow-hidden rounded-full bg-muted">{u.avatar ? <img src={u.avatar} alt="" className="size-5 object-cover" /> : null}</span>{u.name}</Link> : <span>Thành viên VNHost</span>
}
type FeedItem = {
  id: string
  slug: string
  title: string
  type: string
  pinned: boolean
  locked: boolean
  replyCount: number
  likeCount: number
  viewCount: number
  tags: string[]
  author: {
    username: string
    name: string
    avatar: string | null
  } | null
  createdAt: Date | string
  acceptedPostId?: string | null
}
function TopicList({ items }: {
  items: FeedItem[]
}) {
  return <div className="divide-y rounded-xl border bg-card">{items.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">Chưa có chủ đề phù hợp.</p> : items.map(t => <article className="flex min-w-0 gap-3 p-4 sm:p-5" key={t.id}>
    <div className="mt-1 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
      <MessageCircle className="size-5" />
    </div>
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex flex-wrap items-center gap-2">{t.pinned && <Badge variant="secondary">
        <Pin className="size-3" /> Ghim</Badge>}{t.type === "KNOWLEDGE" && <Badge>Kiến thức</Badge>}{t.type === "QUESTION" && <Badge variant="outline">{t.acceptedPostId ? "Đã giải đáp" : "Hỏi đáp"}</Badge>}{t.locked && <Badge variant="outline">Đã khóa</Badge>}</div>
      <Link href={`/community/topic/${t.slug}`} className="block break-words font-semibold hover:text-primary">{t.title}</Link>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <Author u={t.author} />
        <span>{when(t.createdAt)}</span>
        <span>{t.replyCount} trả lời</span>
        <span>{t.likeCount} thích</span>
      </div>{t.tags?.length > 0 && <div className="flex flex-wrap gap-1">{t.tags.map(tag => <Badge variant="outline" key={tag}>#{tag}</Badge>)}</div>}</div>
  </article>)}</div>
}
function Pager({ page, total, limit = 15, onChange }: {
  page: number
  total: number
  limit?: number
  onChange: (n: number) => void
}) {
  const max = Math.max(1, Math.ceil(total / limit)); return <div className="flex items-center justify-end gap-2 pt-3 text-sm">
    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Trước</Button>
    <span>{page} / {max}</span>
    <Button variant="outline" size="sm" disabled={page >= max} onClick={() => onChange(page + 1)}>Tiếp</Button>
  </div>
}
export function CommunityHome({ categorySlug, knowledge = false }: {
  categorySlug?: string
  knowledge?: boolean
}) {
  const [links, setLinks] = useState<{
    productId?: string
    storeId?: string
  }>({})
  useEffect(() => { const q = new URLSearchParams(window.location.search); const valid = (s: string | null) => s && /^[a-f0-9]{24}$/i.test(s) ? s : undefined; setLinks({ productId: valid(q.get("productId")), storeId: valid(q.get("storeId")) }) }, [])
  const trpc = useTRPC(), [page, setPage] = useState(1), [search, setSearch] = useState(""), [term, setTerm] = useState(""), [sort, setSort] = useState<"LATEST" | "POPULAR" | "NEWEST">("LATEST"), [kind, setKind] = useState<"ALL" | "DISCUSSION" | "QUESTION" | "KNOWLEDGE" | "UNANSWERED">(knowledge ? "KNOWLEDGE" : "ALL")
  const { data: cfg } = useQuery(trpc.communityPublic.config.queryOptions()), { data: categories } = useQuery(trpc.communityPublic.categories.queryOptions())
  const { data, isLoading, error } = useQuery({ ...trpc.communityPublic.list.queryOptions({ page, limit: 15, search: term, sort, type: knowledge ? "KNOWLEDGE" : kind, category: categorySlug, productId: links.productId, storeId: links.storeId }), enabled: cfg?.enabled === true })
  const category = categories?.find(x => x.slug === categorySlug)
  return <div className="mx-auto max-w-6xl space-y-5">
    <Banner title={knowledge ? "Kho kiến thức VNHost" : category?.name || "VNHost Community"} desc={knowledge ? "Các hướng dẫn được tuyển chọn bởi người kiểm duyệt" : "Hỏi đáp, thảo luận và chia sẻ kiến thức công nghệ, Marketplace và dịch vụ VNHost"} />
    {cfg && !cfg.enabled ? <Card>
      <CardContent className="p-8 text-sm text-muted-foreground">Cộng đồng chưa được Admin mở hoạt động.</CardContent>
    </Card> : <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_240px]">
      <main className="min-w-0 space-y-4">
        <form onSubmit={e => { e.preventDefault(); setTerm(search); setPage(1) }} className="flex items-center gap-2">
          <Input aria-label="Tìm chủ đề" placeholder="Tìm chủ đề, hướng dẫn..." value={search} maxLength={100} onChange={e => setSearch(e.target.value)} />
          <Button type="submit">
            <Search className="size-4" /> Tìm</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          <select className="rounded-lg border bg-background p-2 text-sm" value={kind} disabled={knowledge} onChange={e => { setKind(e.target.value as typeof kind); setPage(1) }}>
            <option value="ALL">Tất cả bài viết</option>
            <option value="DISCUSSION">Thảo luận</option>
            <option value="QUESTION">Hỏi đáp</option>
            <option value="UNANSWERED">Chưa giải đáp</option>
            <option value="KNOWLEDGE">Kiến thức</option>
          </select>
          <select className="rounded-lg border bg-background p-2 text-sm" value={sort} onChange={e => { setSort(e.target.value as typeof sort); setPage(1) }}>
            <option value="LATEST">Hoạt động mới</option>
            <option value="NEWEST">Bài mới nhất</option>
            <option value="POPULAR">Tương tác nhiều</option>
          </select>
        </div>{error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : isLoading ? <div className="h-52 animate-pulse rounded-xl bg-muted" /> : <>
          <TopicList items={data?.items || []} />
          <Pager page={page} total={data?.total || 0} onChange={setPage} /></>}</main>
      <aside className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Chuyên mục</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <Link href="/community" className="block rounded-md p-2 text-sm hover:bg-muted">Tất cả chuyên mục</Link>{categories?.map(c => <Link key={c.id} href={`/community/category/${c.slug}`} className="block rounded-md p-2 text-sm hover:bg-muted">{c.name}</Link>)}</CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4 text-sm">
            <Link href="/community/saved" className="block text-primary hover:underline">Bài đã lưu / đang theo dõi</Link>
            <Link href="/community/moderation" className="block text-muted-foreground hover:text-primary">Công cụ Moderator</Link>
          </CardContent>
        </Card>
      </aside>
    </div>}</div>
}
export function CommunityCreate() {
  const trpc = useTRPC(), router = useRouter()
  const { data: categories } = useQuery(trpc.communityPublic.categories.queryOptions())
  const [attachments, setAttachments] = useState<{
    id: string
    url: string
  }[]>([]), [uploadError, setUploadError] = useState(""), [categoryId, setCategoryId] = useState(""), [name, setName] = useState(""), [body, setBody] = useState(""), [tags, setTags] = useState(""), [type, setType] = useState<"QUESTION" | "DISCUSSION">("QUESTION"), [productId, setProductId] = useState(""), [notice, setNotice] = useState("")
  const create = useMutation(trpc.community.createTopic.mutationOptions({
    onSuccess: r => {
      if (r.status === "PENDING")
        setNotice("Bài đã gửi và đang chờ kiểm duyệt. Bài chưa hiển thị công khai.")
      else
        router.push(`/community/topic/${r.slug}`)
    }, onError: e => setNotice(e.message)
  }))
  return <div className="mx-auto max-w-3xl space-y-5">
    <Banner title="Đăng chủ đề mới" desc="Không công khai mật khẩu, khóa API, dữ liệu đơn hàng hoặc nội dung hàng số đã mua." />
    <form className="space-y-4 rounded-xl border bg-card p-5" onSubmit={e => { e.preventDefault(); create.mutate({ categoryId, title: name, body, attachmentIds: attachments.map(x => x.id), tags: tags.split(",").map(x => x.trim()).filter(Boolean).slice(0, 5), type, productId: productId || undefined }) }}>
      <label className="block space-y-1 text-sm font-medium">Chuyên mục<select required className={cls} value={categoryId} onChange={e => setCategoryId(e.target.value)}>
        <option value="">Chọn chuyên mục</option>{categories?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </label>
      <label className="block space-y-1 text-sm font-medium">Loại bài<select className={cls} value={type} onChange={e => setType(e.target.value as typeof type)}>
        <option value="QUESTION">Hỏi đáp</option>
        <option value="DISCUSSION">Thảo luận</option>
      </select>
      </label>
      <label className="block space-y-1 text-sm font-medium">Tiêu đề (8–180 ký tự)<Input value={name} minLength={8} maxLength={180} required onChange={e => setName(e.target.value)} />
      </label>
      <label className="block space-y-1 text-sm font-medium">Nội dung (20–15.000 ký tự)<textarea className={cls} minLength={20} maxLength={15000} required rows={12} value={body} onChange={e => setBody(e.target.value)} placeholder="Viết nội dung dạng văn bản; không nhập thông tin bí mật..." />
      </label>
      <label className="block space-y-1 text-sm font-medium">Tag (phân cách dấu phẩy, tối đa 5)<Input value={tags} maxLength={200} onChange={e => setTags(e.target.value)} placeholder="hosting, vps, marketplace" />
      </label>
      <label className="block space-y-1 text-sm font-medium">Product ID liên quan (không bắt buộc)<Input value={productId} onChange={e => setProductId(e.target.value.trim())} placeholder="24 ký tự hex, chỉ liên kết sản phẩm công khai" />
      </label>
      <label className="block space-y-1 text-sm font-medium">Ảnh đính kèm (PNG/JPEG/WebP tối đa 512KB, 3 ảnh)<input type="file" accept="image/png,image/jpeg,image/webp" disabled={attachments.length >= 3} onChange={async (e) => {
        const file = e.target.files?.[0]
        if (!file)
          return
        setUploadError("")
        try {
          const fd = new FormData()
          fd.append("image", file)
          const res = await fetch("/api/community/upload", { method: "POST", body: fd })
          const json = await res.json()
          if (!res.ok)
            throw new Error(json.error || "Lỗi upload")
          setAttachments(v => [...v, { id: json.id, url: json.url }])
        }
        catch (err) {
          setUploadError((err as Error).message)
        }
        finally {
          e.target.value = ""
        }
      }} />
      </label>{attachments.map(img => <img src={img.url} alt="Ảnh đính kèm chưa đăng" className="max-h-36 rounded-lg border object-contain" key={img.id} />)}{uploadError && <p role="alert" className="text-xs text-destructive">{uploadError}</p>}<p className="text-xs text-muted-foreground">Bài của tài khoản mới có thể cần Moderator kiểm tra trước khi công khai. Không được phép chèn HTML/script.</p>{notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}<Button disabled={create.isPending || !categoryId || name.length < 8 || body.length < 20}>
        <Send className="size-4" /> {create.isPending ? "Đang gửi..." : "Đăng bài"}</Button>
    </form>
  </div>
}
export function CommunityTopic({ slug }: {
  slug: string
}) {
  const trpc = useTRPC(), qc = useQueryClient()
  const [page, setPage] = useState(1), [replyAttachments, setReplyAttachments] = useState<{
    id: string
    url: string
  }[]>([]), [draft, setDraft] = useState(""), [notice, setNotice] = useState(""), [flag, setFlag] = useState<{
    type: "TOPIC" | "POST"
    id: string
  } | null>(null), [reason, setReason] = useState("")
  const { data: t, isLoading, error } = useQuery(trpc.communityPublic.topic.queryOptions({ slug }))
  const { data: replies } = useQuery({ ...trpc.communityPublic.replies.queryOptions({ topicSlug: slug, page, limit: 15 }), enabled: !!t })
  const refresh = async () => { await Promise.all([qc.invalidateQueries({ queryKey: trpc.communityPublic.topic.queryKey({ slug }) }), qc.invalidateQueries({ queryKey: trpc.communityPublic.replies.queryKey() })]) }
  const reply = useMutation(trpc.community.reply.mutationOptions({ onSuccess: async (r) => { setDraft(""); setReplyAttachments([]); setNotice(r.status === "PENDING" ? "Phản hồi đang chờ duyệt." : "Đã gửi phản hồi."); await refresh() }, onError: e => setNotice(e.message) }))
  const subscribe = useMutation(trpc.community.subscription.mutationOptions({ onSuccess: refresh, onError: e => setNotice(e.message) }))
  const accept = useMutation(trpc.community.acceptAnswer.mutationOptions({ onSuccess: refresh, onError: e => setNotice(e.message) }))
  const react = useMutation(trpc.community.toggleReaction.mutationOptions({ onSuccess: refresh, onError: e => setNotice(e.message) }))
  const report = useMutation(trpc.community.report.mutationOptions({ onSuccess: () => { setNotice("Đã gửi báo cáo để Moderator kiểm tra."); setFlag(null); setReason("") }, onError: e => setNotice(e.message) }))
  if (isLoading)
    return <div className="h-64 animate-pulse rounded-xl bg-muted" />
  if (error || !t)
    return <p className="rounded-xl border p-6 text-sm">Chủ đề không tồn tại, chưa công khai hoặc cộng đồng đang tắt.</p>
  return <div className="mx-auto max-w-4xl space-y-5">
    <Link href="/community" className="inline-flex items-center gap-2 text-sm text-primary">
      <ArrowLeft className="size-4" /> Cộng đồng</Link>
    <Card>
      <CardContent className="space-y-4 p-5 sm:p-7">
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">{t.category.name}</Badge>{t.type === "QUESTION" && <Badge>{t.acceptedPostId ? "Đã giải đáp" : "Đang hỏi đáp"}</Badge>}{t.type === "KNOWLEDGE" && <Badge>Kiến thức tuyển chọn</Badge>}</div>
        <h1 className="break-words text-2xl font-bold leading-relaxed">{t.title}</h1>
        <p className="text-xs text-muted-foreground">
          <Author u={t.author} /> · {when(t.createdAt)} · {t.viewCount} lượt xem</p>
        <div className="whitespace-pre-wrap break-words text-sm leading-7">{t.body}</div>{t.imageUrls?.length > 0 && <div className="flex flex-wrap gap-2">{t.imageUrls.map((src: string) => <a href={src} target="_blank" rel="noopener noreferrer" key={src}>
          <img src={src} alt="Ảnh đính kèm của bài viết" loading="lazy" className="max-h-56 max-w-full rounded-lg border object-contain" />
        </a>)}</div>}{t.productSlug && <Link href={`/marketplace/product/${t.productSlug}`} className="inline-flex gap-2 text-sm text-primary">
          <Store className="size-4" /> Sản phẩm được nhắc đến (liên kết tham khảo)</Link>}<div className="flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" variant="outline" onClick={() => react.mutate({ targetType: "TOPIC", targetId: t.id, enabled: true })}>Thích ({t.likeCount})</Button>
          <Button size="sm" variant="outline" onClick={() => subscribe.mutate({ topicId: t.id, following: !t.following })}>{t.following ? "Bỏ theo dõi" : "Theo dõi"}</Button>
          <Button size="sm" variant="outline" onClick={() => subscribe.mutate({ topicId: t.id, saved: !t.saved })}>
            <Bookmark className="size-4" />{t.saved ? "Đã lưu" : "Lưu bài"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setFlag({ type: "TOPIC", id: t.id })}>
            <Flag className="size-4" /> Báo cáo</Button>
        </div>
      </CardContent>
    </Card>
    {t.verifiedBuyer && <p className="inline-flex rounded-md border border-primary/30 bg-primary/5 px-2 py-1 text-xs text-primary">Đã mua sản phẩm liên quan (đã xác minh, tự nguyện hiển thị)</p>}
    {t.type === "QUESTION" && t.acceptedPostId && <p className="rounded-lg border border-primary/30 bg-muted p-3 text-sm">
      <CheckCircle className="mr-2 inline size-4 text-primary" /> Chủ đề đã có câu trả lời được tác giả chấp nhận.</p>}
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{replies?.total ?? 0} phản hồi</h2>{replies?.items.map(p => <Card key={p.id}>
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <Author u={p.author} />
            <time>{when(p.createdAt)}</time>
          </div>{t.acceptedPostId === p.id && <Badge>
            <CheckCircle className="size-3" /> Đã chấp nhận</Badge>}<div className="whitespace-pre-wrap break-words text-sm leading-6">{p.body}</div>{p.imageUrls?.length > 0 && <div className="flex flex-wrap gap-2">{p.imageUrls.map((src: string) => <img key={src} src={src} alt="Ảnh đính kèm phản hồi" className="max-h-40 rounded-lg border object-contain" />)}</div>}<div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => react.mutate({ targetType: "POST", targetId: p.id, enabled: true })}>Thích ({p.likeCount})</Button>{t.type === "QUESTION" && t.canAccept && !t.acceptedPostId && <Button variant="outline" size="sm" onClick={() => accept.mutate({ topicId: t.id, postId: p.id })}>Chọn câu trả lời</Button>}<Button variant="ghost" size="sm" onClick={() => setFlag({ type: "POST", id: p.id })}>Báo cáo</Button>
          </div>
        </CardContent>
      </Card>)}<Pager page={page} total={replies?.total || 0} onChange={setPage} />
    </section>
    {!t.locked && <form className="space-y-3 rounded-xl border bg-card p-5" onSubmit={e => { e.preventDefault(); reply.mutate({ topicId: t.id, body: draft, attachmentIds: replyAttachments.map(x => x.id) }) }}>
      <label className="text-sm font-semibold" htmlFor="forum-reply">Viết phản hồi</label>
      <textarea id="forum-reply" className={cls} rows={5} minLength={3} maxLength={7000} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Trao đổi lịch sự, không đăng dữ liệu bí mật" />
      <label className="block text-xs">Ảnh đính kèm ({replyAttachments.length}/3)<input type="file" accept="image/png,image/jpeg,image/webp" disabled={replyAttachments.length >= 3} onChange={async (e) => {
        const file = e.target.files?.[0]
        if (!file)
          return
        try {
          const form = new FormData()
          form.append("image", file)
          const res = await fetch("/api/community/upload", { method: "POST", body: form })
          const json = await res.json()
          if (!res.ok)
            throw new Error(json.error || "Lỗi tải ảnh")
          setReplyAttachments(x => [...x, { id: json.id, url: json.url }])
        }
        catch (error) {
          setNotice((error as Error).message)
        }
        finally {
          e.target.value = ""
        }
      }} />
      </label>{replyAttachments.map(x => <img key={x.id} src={x.url} alt="Ảnh chờ gửi" className="max-h-28 rounded-lg border" />)}<Button disabled={reply.isPending || draft.trim().length < 3}>Gửi trả lời</Button>
    </form>}
    {flag && <form className="space-y-2 rounded-xl border p-4" onSubmit={e => { e.preventDefault(); report.mutate({ targetType: flag.type, targetId: flag.id, reason }) }}>
      <h3 className="font-semibold">Báo cáo nội dung</h3>
      <textarea className={cls} minLength={12} maxLength={1000} rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder="Mô tả lý do (tối thiểu 12 ký tự)" />
      <div className="flex gap-2">
        <Button disabled={report.isPending || reason.trim().length < 12}>Gửi báo cáo</Button>
        <Button type="button" variant="outline" onClick={() => setFlag(null)}>Đóng</Button>
      </div>
    </form>}
    {notice && <p role="status" className="rounded-lg border p-3 text-sm">{notice}</p>}</div>
}
export function CommunitySaved() {
  const trpc = useTRPC(), qc = useQueryClient(); const { data: role } = useQuery(trpc.community.myRole.queryOptions()); const setBadge = useMutation(trpc.community.setPurchaseBadge.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.community.myRole.queryKey() }) })); const [page, setPage] = useState(1), [kind, setKind] = useState<"SAVED" | "FOLLOWING" | "MY_TOPICS">("SAVED"); const { data, error } = useQuery(trpc.community.myFeed.queryOptions({ page, limit: 15, kind })); return <div className="mx-auto max-w-4xl space-y-5">
    <Banner title="Bài viết của tôi" desc="Bài đã lưu, theo dõi và chủ đề do bạn đăng." />
    <label className="flex items-start gap-2 rounded-lg border bg-card p-3 text-sm">
      <input type="checkbox" className="mt-1" checked={role?.communityPurchaseBadge === true} onChange={e => setBadge.mutate({ enabled: e.target.checked })} disabled={!role || setBadge.isPending} />
      <span>
        <strong>Công khai nhãn Đã mua sản phẩm</strong>
        <br />
        <span className="text-muted-foreground">Chỉ khi bạn viết bài liên quan đến sản phẩm đã mua và đơn thực sự hoàn tất. Không hiển thị mã đơn, số tiền hoặc tài nguyên đã mua.</span>
      </span>
    </label>
    <div className="flex gap-2">{(["SAVED", "FOLLOWING", "MY_TOPICS"] as const).map(x => <Button key={x} variant={kind === x ? "default" : "outline"} onClick={() => { setKind(x); setPage(1) }}>{x === "SAVED" ? "Đã lưu" : x === "FOLLOWING" ? "Đang theo dõi" : "Bài của tôi"}</Button>)}</div>{error ? <p className="text-sm text-destructive">{error.message}</p> : <>
      <TopicList items={data?.items || []} />
      <Pager page={page} total={data?.total || 0} onChange={setPage} /></>}</div>
}
export function CommunityMember({ username }: {
  username: string
}) {
  const trpc = useTRPC()
  const { data: user, isLoading } = useQuery(trpc.communityPublic.profile.queryOptions({ username }))
  if (isLoading)
    return <div className="h-40 animate-pulse rounded-xl bg-muted" />
  if (!user)
    return <p>Không tìm thấy hồ sơ công khai.</p>
  return <Card className="mx-auto max-w-3xl overflow-hidden">
    <div className="h-36 bg-muted">{user.cover && <img src={user.cover} alt="" className="h-full w-full object-cover" />}</div>
    <CardContent className="space-y-3 p-6">
      <div className="flex items-center gap-3">{user.avatar ? <img src={user.avatar} alt="" className="size-16 rounded-full object-cover" /> : <span className="size-16 rounded-full bg-muted" />}<div>
        <h1 className="text-xl font-bold">{user.name}</h1>
        <p className="text-xs text-muted-foreground">@{user.username} · Tham gia {new Date(user.joined).toLocaleDateString("vi-VN")}</p>
      </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-lg border p-3">
          <strong>{user.topics}</strong>
          <p>Bài viết</p>
        </div>
        <div className="rounded-lg border p-3">
          <strong>{user.posts}</strong>
          <p>Trả lời</p>
        </div>
        <div className="rounded-lg border p-3">
          <strong>{user.accepted}</strong>
          <p>Được chấp nhận</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Điểm đóng góp không liên quan đến quyền Seller, ví hoặc thông tin tài chính.</p>
    </CardContent>
  </Card>
}
export function CommunityModeration() {
  const trpc = useTRPC(), qc = useQueryClient(), [kind, setKind] = useState<"REPORTS" | "PENDING_TOPICS" | "PENDING_REPLIES" | "PUBLISHED_TOPICS">("REPORTS"), [notice, setNotice] = useState(""); const { data: role } = useQuery(trpc.community.myRole.queryOptions()); const { data, error } = useQuery({ ...trpc.communityModeration.list.queryOptions({ kind, page: 1, limit: 30 }), enabled: !!role?.moderator }); const mutate = useMutation(trpc.communityModeration.moderate.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.communityModeration.list.queryKey() }), onError: e => setNotice(e.message) })); const resolve = useMutation(trpc.communityModeration.resolveReport.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.communityModeration.list.queryKey() }), onError: e => setNotice(e.message) })); return <div className="mx-auto max-w-5xl space-y-5">
    <Banner title="Kiểm duyệt cộng đồng" desc="Quyền Moderator chỉ dành cho nội dung diễn đàn, không có quyền tài chính." />{!role?.moderator ? <p className="rounded-xl border p-5 text-sm">Chỉ Moderator/Admin được truy cập.</p> : <>
      <div className="flex flex-wrap gap-2">{(["REPORTS", "PENDING_TOPICS", "PENDING_REPLIES", "PUBLISHED_TOPICS"] as const).map(x => <Button key={x} variant={kind === x ? "default" : "outline"} onClick={() => setKind(x)}>{x === "REPORTS" ? "Báo cáo" : x === "PENDING_TOPICS" ? "Bài cần duyệt" : x === "PUBLISHED_TOPICS" ? "Bài đã đăng" : "Trả lời cần duyệt"}</Button>)}</div>{error && <p role="alert">{error.message}</p>}{!data?.items.length ? <p className="rounded-xl border p-5 text-sm text-muted-foreground">Không có nội dung trong hàng đợi.</p> : data.items.map((item: any) => <Card key={item.id}>
        <CardContent className="space-y-2 p-4">
          <p className="break-words text-sm font-semibold">{item.title || item.reason || item.body || item.id}</p>{item.body && item.title && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{item.body}</p>}{kind === "REPORTS" ? <div className="flex gap-2">
            <Button size="sm" onClick={() => resolve.mutate({ reportId: item.id, action: "RESOLVED", note: "Đã kiểm tra nội dung theo quy định cộng đồng" })}>Đã xử lý</Button>
            <Button size="sm" variant="outline" onClick={() => resolve.mutate({ reportId: item.id, action: "DISMISSED", note: "Báo cáo không đủ căn cứ" })}>Bỏ qua</Button>
          </div> : <div className="flex gap-2">
            <Button size="sm" onClick={() => mutate.mutate({ targetType: kind === "PENDING_TOPICS" ? "TOPIC" : "POST", targetId: item.id, action: "PUBLISH", note: "Duyệt nội dung" })}>Công khai</Button>
            <Button size="sm" variant="destructive" onClick={() => mutate.mutate({ targetType: kind === "PENDING_TOPICS" || kind === "PUBLISHED_TOPICS" ? "TOPIC" : "POST", targetId: item.id, action: "REMOVE", note: "Vi phạm nội quy" })}>Từ chối</Button>{kind === "PUBLISHED_TOPICS" && <>
              <Button size="sm" variant="outline" onClick={() => mutate.mutate({ targetType: "TOPIC", targetId: item.id, action: item.pinned ? "UNPIN" : "PIN", note: "Chỉnh ghim" })}>{item.pinned ? "Bỏ ghim" : "Ghim"}</Button>
              <Button size="sm" variant="outline" onClick={() => mutate.mutate({ targetType: "TOPIC", targetId: item.id, action: item.locked ? "UNLOCK" : "LOCK", note: "Quản lý trả lời" })}>{item.locked ? "Mở trả lời" : "Khóa"}</Button>
              <Button size="sm" variant="outline" onClick={() => mutate.mutate({ targetType: "TOPIC", targetId: item.id, action: "PROMOTE_KNOWLEDGE", note: "Tuyển chọn kiến thức" })}>Đưa vào kho kiến thức</Button></>}</div>}</CardContent>
      </Card>)}{notice && <p role="status" className="text-sm">{notice}</p>}</>}</div>
}
