"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { LayoutDashboard, Package, ClipboardList, Megaphone, Wallet, ChartNoAxesColumn, ChevronRight } from "lucide-react"
/** Navigation groups appear inside the EXISTING VNHost Dashboard shell. No second sidebar. */
const groups = [
  {
    label: "Tổng quan", href: "/seller/dashboard", Icon: LayoutDashboard,
    links: [{ label: "Tổng quan", href: "/seller/dashboard" }, { label: "Thiết lập gian hàng", href: "/seller/storefront" },
    { label: "Đánh giá & phản hồi", href: "/seller/reviews" }]
  },
  {
    label: "Sản phẩm & Kho", href: "/seller/products", Icon: Package,
    links: [{ label: "Sản phẩm", href: "/seller/products" }, { label: "Kho tài nguyên", href: "/seller/inventory" },
    { label: "Combo", href: "/seller/bundles" }, { label: "Công cụ", href: "/seller/tools" }, { label: "Sỉ · Lô · Tự động hóa", href: "/seller/advanced" }]
  },
  {
    label: "Đơn & Bảo hành", href: "/seller/orders", Icon: ClipboardList,
    links: [{ label: "Đơn bán", href: "/seller/orders" }, { label: "Tin nhắn shop", href: "/seller/messages" },
    { label: "Trung tâm tin nhắn", href: "/customer/marketplace/inbox" }, { label: "Bảo hành", href: "/seller/warranty" },
    { label: "Yêu cầu báo giá", href: "/seller/requests" }, { label: "Giải trình", href: "/seller/risk" }]
  },
  {
    label: "Marketing", href: "/seller/promotions", Icon: Megaphone,
    links: [{ label: "Quảng bá & Premium", href: "/seller/promotions" }, { label: "Voucher", href: "/seller/vouchers" }]
  },
  {
    label: "Tài chính", href: "/seller/finance", Icon: Wallet,
    links: [{ label: "Doanh thu & rút tiền", href: "/seller/finance" }]
  },
  {
    label: "Phân tích", href: "/seller/analytics", Icon: ChartNoAxesColumn,
    links: [{ label: "Analytics", href: "/seller/analytics" }]
  },
] as const
export function SellerWorkspaceNavigation() {
  const pathname = usePathname()
  if (pathname.startsWith("/seller/register") || pathname.startsWith("/seller/application"))
    return null
  const active = groups.find(g => g.links.some(l => pathname === l.href || pathname.startsWith(l.href + "/"))) ?? groups[0]
  return <nav aria-label="Trung tâm Seller" className="mb-6 min-w-0 space-y-3">
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <Link href="/dashboard" className="hover:text-primary">Dashboard VNHost</Link>
      <ChevronRight size={13} />
      <Link href="/seller/dashboard" className="hover:text-primary">Trung tâm gian hàng</Link>
      <ChevronRight size={13} />
      <span className="font-medium text-foreground">{active.label}</span>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {groups.map(g => <Link href={g.href} key={g.label} aria-current={active.label === g.label ? "page" : undefined} className={`flex min-h-12 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm ${active.label === g.label ? "border-primary bg-primary/5 text-primary" : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}>
        <g.Icon className="size-4 shrink-0" />{g.label}
      </Link>)}
    </div>
    {active.links.length > 1 && <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
      {active.links.map(l => <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined} className={`rounded-md px-3 py-2 text-xs transition-colors sm:text-sm ${pathname === l.href ? "bg-muted font-semibold text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{l.label}</Link>)}
    </div>}
  </nav>
}
