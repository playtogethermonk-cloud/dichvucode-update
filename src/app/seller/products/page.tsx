"use client"
import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { SellerBulkTools } from "@/components/marketplace/seller-bulk-tools"
import { MARKETPLACE_CATEGORY_SUGGESTIONS } from "@/features/marketplace/category-suggestions"
import { MarketHeading } from "@/components/marketplace/market-app-frame"
const money = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ"
export default function SellerProductsPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: store } = useQuery(trpc.marketplaceSellerProducts.myStore.queryOptions())
  const [page, setPage] = useState(1), [searchText, setSearchText] = useState(""), [term, setTerm] = useState("")
  const { data: catalog, isLoading } = useQuery(trpc.marketplaceSellerProducts.myProductsPage.queryOptions({ page, search: term }))
  const products = catalog?.items
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState(""), [description, setDescription] = useState(""), [category,
    setCategory] = useState("Tài nguyên MMO"), [price, setPrice] = useState(""), [mode,
      setMode] = useState<"INSTANT_STOCK" | "MANUAL">("INSTANT_STOCK"), [hours, setHours] = useState(24), [warrantyHours,
        setWarrantyHours] = useState(24), [serviceDays, setServiceDays] = useState(""), [group, setGroup] = useState(""), [label, setLabel] = useState(""), [imageUrl,
          setImageUrl] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState("")
  const create = useMutation(trpc.marketplaceSellerProducts.createProduct.mutationOptions({
    onSuccess: async () => { setName(""); setDescription(""); setPrice(""); setError(""); setNotice("Đã tạo sản phẩm thành công"); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myProductsPage.queryKey() }) },
    onError: e => setError(e.message)
  }))
  const update = useMutation(trpc.marketplaceSellerProducts.updateProduct.mutationOptions({
    onSuccess: async () => { setEditing(null); setName(""); setDescription(""); setPrice(""); setNotice("Đã cập nhật sản phẩm"); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myProductsPage.queryKey() }) },
    onError: e => setError(e.message)
  }))
  const toggle = useMutation(trpc.marketplaceSellerProducts.setProductStatus.mutationOptions({
    onSuccess: async () => qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myProductsPage.queryKey() }),
    onError: e => setError(e.message)
  }))
  const cls = "w-full rounded-xl border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring"
  return <div className="space-y-6">
    <MarketHeading title="Sản phẩm gian hàng" subtitle="Seller tự đăng sản phẩm hợp lệ, không phải chờ Admin duyệt từng sản phẩm. Hàng nhập từ API chỉ dành cho Admin." />
    <p className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">VNHost bảo vệ giao dịch với thời gian giữ tiền mặc định 7 ngày kể từ khi giao hàng hoàn tất. Seller cần giao đúng mô tả, lưu chứng cứ và xử lý khiếu nại trước khi doanh thu trở thành số dư khả dụng.</p>
    {store?.status === "ACTIVE" ? <form onSubmit={e => {
      e.preventDefault()
      setNotice("")
      setError("")
      editing ? update.mutate({
        productId: editing,
        name, description, category, price: Number(price), manualHours: hours, warrantyHours, serviceDurationDays: serviceDays ? Number(serviceDays) : null, variationGroup: group, variationLabel: label,
        imageUrl
      }) : create.mutate({
        name, description, category, price: Number(price), deliveryMode: mode, manualHours: hours, warrantyHours,
        ...(serviceDays ? { serviceDurationDays: Number(serviceDays) } : {}), variationGroup: group, variationLabel: label, imageUrl
      })
    }} className="grid gap-4 rounded-2xl border bg-card p-4 sm:p-6 lg:grid-cols-2">
      <h2 className="text-lg font-semibold lg:col-span-2">{editing ? "Chỉnh sửa sản phẩm" : "Thêm sản phẩm mới"}</h2>
      <label className="text-sm font-medium">Tên sản phẩm<input required minLength={5} maxLength={160} className={`${cls} mt-2`} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <label className="text-sm font-medium">Danh mục
        <input required minLength={2} maxLength={80} list="marketplace-category-v43" className={`${cls} mt-2`} value={category} onChange={e => setCategory(e.target.value)} />
        <datalist id="marketplace-category-v43">{MARKETPLACE_CATEGORY_SUGGESTIONS.map(x => <option key={x} value={x} />)}</datalist>
        <span className="mt-1 block text-xs font-normal text-muted-foreground">Chọn danh mục gợi ý hoặc giữ danh mục hiện có. Không đăng key không rõ nguồn gốc, tài khoản chiếm đoạt hoặc dữ liệu cá nhân trái phép.</span>
      </label>
      <label className="text-sm font-medium">Giá bán (VNĐ)<input required min={1000} step={1} type="number" className={`${cls} mt-2`} value={price} onChange={e => setPrice(e.target.value)} />
      </label>
      <label className="text-sm font-medium">Hình thức giao hàng<select disabled={!!editing} className={`${cls} mt-2`} value={mode} onChange={e => setMode(e.target.value as typeof mode)}>
        <option value="INSTANT_STOCK">Giao ngay từ kho</option>
        <option value="MANUAL">Seller giao thủ công</option>
      </select>
      </label>
      {mode === "MANUAL" && <label className="text-sm font-medium">Thời hạn giao (giờ)<input type="number" min={1} max={168} className={`${cls} mt-2`} value={hours} onChange={e => setHours(Number(e.target.value))} />
      </label>}
      <label className="text-sm font-medium">Bảo hành (giờ; 0 = không bảo hành)<input type="number" min={0} max={2160} className={`${cls} mt-2`} value={warrantyHours} onChange={e => setWarrantyHours(Number(e.target.value))} />
      </label>
      <label className="text-sm font-medium">Số ngày cung cấp dịch vụ (tùy chọn, dùng cho đề xuất hoàn tiền theo thời gian)<input type="number" min={1} max={3660} step={1} className={`${cls} mt-2`} value={serviceDays} onChange={e => setServiceDays(e.target.value)} placeholder="Ví dụ: 30" /><span className="mt-1 block text-xs font-normal text-muted-foreground">Chỉ dùng nếu sản phẩm thực sự là dịch vụ theo thời hạn; không áp dụng cho key/mã tải về.</span></label>
      <label className="text-sm font-medium">Nhóm phiên bản (tùy chọn)<input maxLength={80} className={`${cls} mt-2`} value={group} onChange={e => setGroup(e.target.value)} placeholder="Mã nhóm chung cho các phiên bản" />
      </label>
      <label className="text-sm font-medium">Nhãn phiên bản (tùy chọn)<input maxLength={100} className={`${cls} mt-2`} value={label} onChange={e => setLabel(e.target.value)} placeholder="Ví dụ: Gói 1 tháng" />
      </label>
      <label className="text-sm font-medium lg:col-span-2">URL ảnh sản phẩm (HTTPS hoặc đường dẫn ảnh VNHost)<input className={`${cls} mt-2`} maxLength={1024} value={imageUrl} onChange={e => setImageUrl(e.target.value)} placeholder="https://.../hinhanh.png" />
      </label>
      {imageUrl && <div className="lg:col-span-2">
        <img src={imageUrl} alt="Xem trước ảnh sản phẩm" className="h-36 w-full rounded-lg border bg-muted object-contain" />
      </div>}
      <label className="text-sm font-medium lg:col-span-2">Mô tả sản phẩm<textarea required minLength={20} maxLength={5000} rows={4} className={`${cls} mt-2`} value={description} onChange={e => setDescription(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm text-destructive lg:col-span-2">{error}</p>}{notice && <p className="text-sm text-primary lg:col-span-2">{notice}</p>}
      <button disabled={create.isPending || update.isPending} type="submit" className="rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50 lg:col-span-2">{create.isPending || update.isPending ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Đăng sản phẩm"}</button>
      {editing && <button type="button" onClick={() => { setEditing(null); setName(""); setDescription(""); setPrice("") }} className="rounded-lg border px-3 py-2 text-sm lg:col-span-2">Hủy chỉnh sửa</button>}
    </form> : <Link href="/seller/application" className="text-primary underline">Cần gian hàng đang hoạt động để đăng bán · Xem hồ sơ Seller</Link>}
    <div className="rounded-2xl border bg-card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">Sản phẩm đã đăng {catalog ? `(${catalog.total})` : ""}</h2>
        <form className="flex w-full gap-2 sm:w-auto" onSubmit={e => { e.preventDefault(); setTerm(searchText.trim()); setPage(1) }}>
          <input value={searchText} onChange={e => setSearchText(e.target.value)} placeholder="Tìm sản phẩm trong shop" maxLength={80} className="min-w-0 flex-1 rounded-lg border bg-background p-2 text-sm sm:w-64" />
          <button type="submit" className="rounded-lg border px-3 py-2 text-sm">Tìm</button>
        </form>
      </div>
      {isLoading ? <p>Đang tải...</p> : !products?.length ? <p className="text-sm text-muted-foreground">Không có sản phẩm phù hợp.</p> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{products.map(p => <div key={p.id} className="min-w-0 rounded-xl border p-4">
        <Link className="font-semibold text-primary hover:underline" href={`/marketplace/product/${p.slug}`}>{p.name}</Link>
        <p className="mt-2 text-sm font-semibold">{money(p.price)}</p>
        <p className="mt-1 text-xs text-muted-foreground">{p.deliveryMode === "MANUAL" ? "Giao thủ công" : `Kho khả dụng: ${p.available}`}</p>
        <p className="my-2 text-xs">{p.status}</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => { setEditing(p.id); setName(p.name); setDescription(p.description); setCategory(p.category); setPrice(String(p.price)); setMode(p.deliveryMode as typeof mode); setWarrantyHours(p.warrantyHours); setServiceDays(p.serviceDurationDays ? String(p.serviceDurationDays) : ""); setGroup(p.variationGroup); setLabel(p.variationLabel); setImageUrl(p.imageUrl || ""); window.scrollTo({ top: 0, behavior: "smooth" }) }} className="rounded-lg border px-3 py-2 text-xs">Sửa</button>{p.deliveryMode === "INSTANT_STOCK" && <Link className="rounded-lg border px-3 py-2 text-xs" href="/seller/inventory">Nhập kho</Link>}<button disabled={toggle.isPending || p.status === "RESTRICTED"} className="rounded-lg border px-3 py-2 text-xs" onClick={() => toggle.mutate({ productId: p.id, status: p.status === "ACTIVE" ? "PAUSED" : "ACTIVE" })}>{p.status === "ACTIVE" ? "Tạm ngừng" : "Mở bán"}</button>
        </div>
      </div>)}</div>}
      {catalog && catalog.total > 40 && <div className="mt-4 flex items-center justify-between gap-3 text-sm">
        <button type="button" className="rounded-lg border px-3 py-2 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Trang trước</button>
        <span>Trang {page} / {Math.ceil(catalog.total / catalog.pageSize)}</span>
        <button type="button" className="rounded-lg border px-3 py-2 disabled:opacity-40" disabled={page >= Math.ceil(catalog.total / catalog.pageSize)} onClick={() => setPage(p => p + 1)}>Trang sau</button>
      </div>}
    </div>
    <SellerBulkTools />
  </div>
}
