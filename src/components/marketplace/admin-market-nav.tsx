"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { LayoutDashboard, Store, Wallet, Megaphone, Settings2, ChevronRight } from "lucide-react"
export const ADMIN_MARKET_GROUPS = [
  {
    title: "Tổng quan", href: "/adminPanel/marketplace", Icon: LayoutDashboard,
    links: [{ href: "/adminPanel/marketplace", label: "Tổng quan" }, { href: "/adminPanel/marketplace/analytics", label: "Analytics" }]
  },
  {
    title: "Hàng hóa & Seller", href: "/adminPanel/marketplace/seller-applications", Icon: Store,
    links: [
      { href: "/adminPanel/marketplace/seller-applications", label: "Duyệt Seller" },
      { href: "/adminPanel/marketplace/stores", label: "Gian hàng" },
      { href: "/adminPanel/marketplace/products", label: "Kiểm duyệt sản phẩm" },
      { href: "/adminPanel/marketplace/suppliers", label: "ShopClone7 Supplier" }
    ]
  },
  {
    title: "Tài chính", href: "/adminPanel/marketplace/orders", Icon: Wallet,
    links: [{ href: "/adminPanel/marketplace/orders", label: "Đơn & đối soát" }, { href: "/adminPanel/marketplace/finance", label: "Rút tiền & hoàn tiền" }]
  },
  {
    title: "Marketing", href: "/adminPanel/marketplace/promotions", Icon: Megaphone,
    links: [{ href: "/adminPanel/marketplace/promotions", label: "Quảng cáo & Premium" }, { href: "/adminPanel/marketplace/flash", label: "Flash Sale" }]
  },
  {
    title: "Cài đặt & An toàn", href: "/adminPanel/marketplace/settings", Icon: Settings2,
    links: [{ href: "/adminPanel/marketplace/settings", label: "Bật / tắt" }, { href: "/adminPanel/marketplace/appearance", label: "Nội dung công khai" },
    { href: "/adminPanel/marketplace/features", label: "Tính năng" },
    { href: "/adminPanel/marketplace/quality", label: "Chính sách danh mục" }, { href: "/adminPanel/marketplace/risk", label: "Rủi ro" },
    { href: "/adminPanel/marketplace/safety", label: "Chống gian lận" },
    { href: "/adminPanel/marketplace/reports", label: "Báo cáo vi phạm" }, { href: "/adminPanel/marketplace/review-flags", label: "Báo cáo đánh giá" },
    { href: "/adminPanel/marketplace/activity", label: "Nhật ký vận hành" }]
  },
] as const
export function AdminMarketplaceNavigation() {
  const pathname = usePathname()
  const active = ADMIN_MARKET_GROUPS.find(g => g.links.some(l => pathname === l.href || (l.href !== "/adminPanel/marketplace" && pathname.startsWith(l.href + "/")))) ?? ADMIN_MARKET_GROUPS[0]
  return <nav className="mb-6 space-y-3" aria-label="Điều hướng quản trị Marketplace">
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <Link href="/adminPanel/dashboard" className="hover:text-primary">Admin VNHost</Link>
      <ChevronRight size={13} />
      <Link href="/adminPanel/marketplace" className="hover:text-primary">Marketplace</Link>
      <ChevronRight size={13} />
      <span className="text-foreground">{active.title}</span>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      {ADMIN_MARKET_GROUPS.map(g => <Link key={g.title} href={g.href} aria-current={g.title === active.title ? "page" : undefined} className={`flex min-h-12 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm ${g.title === active.title ? "border-primary bg-primary/5 text-primary" : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}>
        <g.Icon className="size-4 shrink-0" />{g.title}</Link>)}
    </div>
    {active.links.length > 1 && <div className="flex flex-wrap gap-2 border-b pb-3">{active.links.map(l => <Link key={l.href} href={l.href} className={`rounded-md px-3 py-2 text-xs sm:text-sm ${pathname === l.href ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{l.label}</Link>)}</div>}
  </nav>
}
