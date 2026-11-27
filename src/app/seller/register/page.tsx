"use client"
import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
export default function SellerRegisterPage() {
  const trpc = useTRPC()
  const router = useRouter()
  const { data, isLoading } = useQuery(trpc.marketplaceSeller.myApplication.queryOptions())
  const { data: flags } = useQuery(trpc.marketplaceConfig.public.queryOptions())
  const [form, setForm] = useState({ fullName: "", phone: "", contactEmail: "", shopName: "", shopSlug: "", category: "Tài nguyên MMO", description: "", sourceDeclaration: "", announcement: "", supportTimezone: "Asia/Ho_Chi_Minh", acceptTerms: false })
  const [error, setError] = useState("")
  const submit = useMutation(trpc.marketplaceSeller.submit.mutationOptions({ onSuccess: () => router.push("/seller/application"), onError: e => setError(e.message) }))
  const inputStyle = "mt-1 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-ring/20"
  if (isLoading)
    return <p className="text-muted-foreground">Đang tải hồ sơ...</p>
  if (flags && (!flags.marketplaceEnabled || !flags.sellerRegistrationEnabled) && !data?.application && !data?.store)
    return <section className="rounded-xl border border-border bg-card p-6">
      <MarketHeading title="Đăng ký Seller đang tạm ngừng" subtitle="VNHost hiện chưa tiếp nhận hồ sơ Seller mới." />
    </section>
  if (data?.store || data?.application?.status === "PENDING" || data?.application?.status === "APPROVED")
    return <section className="rounded-2xl border bg-card p-6">
      <MarketHeading title="Hồ sơ đã được gửi" subtitle="Bạn đã có hồ sơ hoặc gian hàng. Xem trạng thái để biết bước tiếp theo." />
      <Link className="text-primary underline" href="/seller/application">Xem hồ sơ của tôi</Link>
    </section>
  return <div className="mx-auto max-w-3xl space-y-6">
    <MarketHeading title="Đăng ký trở thành Seller" subtitle="Gửi hồ sơ để Admin VNHost xét duyệt. Sau khi được phê duyệt, bạn có thể tự đăng bán sản phẩm hợp lệ mà không cần duyệt từng sản phẩm." />
    {data?.application?.adminNote && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950">Phản hồi từ Admin: {data.application.adminNote}</div>}
    <form className="space-y-6 rounded-2xl border bg-card p-4 shadow-sm sm:p-7" onSubmit={e => { e.preventDefault(); setError(""); if (!form.acceptTerms) return; submit.mutate({ ...form, acceptTerms: true }) }}>
      <section className="space-y-4">
        <h2 className="text-lg font-bold">01 · Thông tin liên hệ</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {([['fullName', 'Họ tên'], ['phone', 'Số điện thoại'], ['contactEmail', 'Email']] as const).map(([key, label]) => <label className="block text-sm font-medium" key={key}>{label}<input required type={key === "contactEmail" ? "email" : "text"} value={form[key]} onChange={e => setForm(x => ({ ...x, [key]: e.target.value }))} className={inputStyle} />
          </label>)}
        </div>
      </section>
      <section className="space-y-4 border-t pt-5">
        <h2 className="text-lg font-bold">02 · Thông tin gian hàng</h2>
        <label className="block text-sm font-medium">Tên gian hàng<input required minLength={3} maxLength={100} value={form.shopName} onChange={e => setForm(x => ({ ...x, shopName: e.target.value }))} className={inputStyle} />
        </label>
        <label className="block text-sm font-medium">Đường dẫn gian hàng (chữ thường, số, gạch ngang)<div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">/shop/</div>
          <input required pattern="[a-z0-9][a-z0-9-]{1,58}[a-z0-9]" value={form.shopSlug} onChange={e => setForm(x => ({ ...x, shopSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }))} className={inputStyle} />
        </label>
        <label className="block text-sm font-medium">Ngành hàng dự kiến<input required value={form.category} maxLength={80} onChange={e => setForm(x => ({ ...x, category: e.target.value }))} className={inputStyle} />
        </label>
        <label className="block text-sm font-medium">Giới thiệu gian hàng (ít nhất 30 ký tự)<textarea required minLength={30} maxLength={2000} rows={4} value={form.description} onChange={e => setForm(x => ({ ...x, description: e.target.value }))} className={inputStyle} />
        </label>
        <label className="block text-sm font-medium">Thông báo công khai ban đầu (tùy chọn)<textarea maxLength={1200} rows={3} value={form.announcement} onChange={e => setForm(x => ({ ...x, announcement: e.target.value }))} className={inputStyle} placeholder="Có thể bổ sung/sửa trong Thiết lập gian hàng sau khi được duyệt" />
        </label>
        <label className="block text-sm font-medium">Múi giờ hỗ trợ<input maxLength={80} value={form.supportTimezone} onChange={e => setForm(x => ({ ...x, supportTimezone: e.target.value }))} className={inputStyle} />
        </label>
        <label className="block text-sm font-medium">Nguồn gốc sản phẩm / quyền kinh doanh (ít nhất 20 ký tự)<textarea required minLength={20} maxLength={2000} rows={4} value={form.sourceDeclaration} onChange={e => setForm(x => ({ ...x, sourceDeclaration: e.target.value }))} className={inputStyle} />
        </label>
      </section>
      <label className="flex items-start gap-3 border-t pt-5 text-sm">
        <input type="checkbox" required checked={form.acceptTerms} onChange={e => setForm(x => ({ ...x, acceptTerms: e.target.checked }))} className="mt-1" />
        <span>Tôi cam kết chỉ bán tài nguyên có nguồn gốc hợp pháp, được phép chuyển nhượng và đồng ý quy định của VNHost Marketplace.</span>
      </label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950">{error}</p>}
      <button disabled={submit.isPending || !form.acceptTerms} type="submit" className="w-full rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground transition hover:bg-primary disabled:opacity-50">{submit.isPending ? "Đang gửi..." : "Gửi hồ sơ để Admin duyệt"}</button>
    </form>
  </div>
}
