import type { ComponentType } from "react"
import {
  IconDashboard,
  IconClock,
  IconBracketsCurly,
  IconLink,
  IconBrush,
  IconMonitor,
  IconCloud,
  IconProxy,
  IconServer,
  IconUsers,
  IconWallet,
  IconCreditCard,
  IconDollarCircle,
  IconTicket,
  IconShield,
  IconDocument,
  IconBell,
} from "@/components/icons"

export interface AdminNavItem {
  href: string
  label: string
  exact?: boolean
}

export interface AdminNavSection {
  label: string
  href?: string
  icon?: ComponentType<{ size?: number; className?: string }>
  items?: AdminNavItem[]
  group?: string
}

export const adminNavSections: AdminNavSection[] = [
  // ─── MAIN ───────────────────────────────────────────────────────────
  {
    label: "Tổng quan",
    href: "/adminPanel/dashboard",
    icon: IconDashboard,
    group: "MAIN",
  },
  {
    label: "Lịch sử",
    icon: IconClock,
    group: "MAIN",
    items: [
      { href: "/adminPanel/logs/activity", label: "Nhật ký hoạt động" },
      { href: "/adminPanel/logs/balance", label: "Biến động số dư" },
    ],
  },

  // ─── MARKETPLACE: 5 nhóm nghiệp vụ, giữ nguyên các URL cũ ─────────
  { label: "Marketplace: Tổng quan", icon: IconDashboard, group: "MARKETPLACE",
    items: [
      { href: "/adminPanel/marketplace", label: "Tổng quan Marketplace", exact: true },
      { href: "/adminPanel/marketplace/analytics", label: "Phân tích & hiệu quả quảng cáo" },
      { href: "/adminPanel/marketplace/ranking", label: "Xếp hạng từ giao dịch thật" },
    ] },
  { label: "Marketplace: Hàng hóa & Seller", icon: IconUsers, group: "MARKETPLACE",
    items: [
      { href: "/adminPanel/marketplace/seller-applications", label: "Duyệt hồ sơ Seller" },
      { href: "/adminPanel/marketplace/stores", label: "Quản lý gian hàng" },
      { href: "/adminPanel/marketplace/products", label: "Kiểm duyệt sản phẩm" },
      { href: "/adminPanel/marketplace/suppliers", label: "Nhà cung cấp ShopClone7" },
    ] },
  { label: "Marketplace: Tài chính", icon: IconWallet, group: "MARKETPLACE",
    items: [
      { href: "/adminPanel/marketplace/orders", label: "Đơn hàng & đối soát" },
      { href: "/adminPanel/marketplace/finance", label: "Tài chính & rút tiền Seller" },
    ] },
  { label: "Marketplace: Marketing", icon: IconBell, group: "MARKETPLACE",
    items: [
      { href: "/adminPanel/marketplace/promotions", label: "Quảng cáo & Premium" },
      { href: "/adminPanel/marketplace/flash", label: "Chiến dịch Flash Sale" },
    ] },
  { label: "Marketplace: Cài đặt & An toàn", icon: IconShield, group: "MARKETPLACE",
    items: [
      { href: "/adminPanel/marketplace/settings", label: "Bật/tắt kênh kinh doanh" },
      { href: "/adminPanel/marketplace/appearance", label: "Nội dung giao diện" },
      { href: "/adminPanel/marketplace/features", label: "Tính năng mở rộng & bảo hành" },
      { href: "/adminPanel/marketplace/quality", label: "Chính sách danh mục & cảnh báo" },
      { href: "/adminPanel/marketplace/risk", label: "Giám sát rủi ro" },
      { href: "/adminPanel/marketplace/safety", label: "Chống gian lận" },
      { href: "/adminPanel/marketplace/reports", label: "Báo cáo vi phạm" },
      { href: "/adminPanel/marketplace/review-flags", label: "Báo cáo đánh giá" },
      { href: "/adminPanel/marketplace/activity", label: "Nhật ký Marketplace" },
    ] },

  { label: "Cộng đồng & Diễn đàn", icon: IconUsers, group: "COMMUNITY",
    items: [{ href: "/adminPanel/community", label: "Chuyên mục, Moderator & cài đặt" },
            { href: "/community/moderation", label: "Hàng đợi kiểm duyệt" }] },

  // ─── SMM (quản trị danh mục; checkout vẫn bị khóa trong P1) ──
  { label: "SMM: Nhà cung cấp & danh mục", href: "/adminPanel/smm", icon: IconServer, group: "DỊCH VỤ" },

  // ─── DỊCH VỤ ────────────────────────────────────────────────────────
  {
    label: "Mã nguồn",
    icon: IconBracketsCurly,
    group: "DỊCH VỤ",
    items: [
      { href: "/adminPanel/source-code/categories", label: "Danh mục" },
      { href: "/adminPanel/source-code/products", label: "Sản phẩm" },
      { href: "/adminPanel/source-code/orders", label: "Đơn hàng" },
    ],
  },
  {
    label: "Tên miền",
    icon: IconLink,
    group: "DỊCH VỤ",
    items: [
      { href: "/adminPanel/domains/pricing", label: "Bảng giá" },
      { href: "/adminPanel/domains/orders", label: "Đơn hàng" },
    ],
  },
  {
    label: "Cron Jobs",
    icon: IconClock,
    group: "DỊCH VỤ",
    items: [
      { href: "/adminPanel/cronjobs/servers", label: "Máy chủ" },
      { href: "/adminPanel/cronjobs/orders", label: "Đơn hàng" },
    ],
  },
  {
    label: "Logo",
    icon: IconBrush,
    group: "DỊCH VỤ",
    items: [
      { href: "/adminPanel/logos/categories", label: "Danh mục" },
      { href: "/adminPanel/logos/list", label: "Logo mẫu" },
      { href: "/adminPanel/logos/orders", label: "Đơn hàng" },
    ],
  },
  {
    label: "Hosting",
    icon: IconServer,
    group: "DỊCH VỤ",
    items: [
      { href: "/adminPanel/hosting/package", label: "Gói Hosting" },
      { href: "/adminPanel/hosting/history", label: "Lịch sử Hosting" },
      { href: "/adminPanel/hosting/server", label: "Máy chủ Hosting" },
      { href: "/adminPanel/hosting/config", label: "Cấu hình Hosting" },
    ],
  },
  {
    label: "VPS",
    icon: IconCloud,
    group: "DỊCH VỤ",
    items: [
      { href: "/adminPanel/vps/plan", label: "Gói VPS" },
      { href: "/adminPanel/vps/os", label: "OS VPS" },
      { href: "/adminPanel/vps/addon", label: "Addon VPS" },
      { href: "/adminPanel/vps/history", label: "Đơn hàng VPS" },
      { href: "/adminPanel/vps/platinum/history", label: "Đơn hàng CLOUDNEST" },
      { href: "/adminPanel/vps/vip/history", label: "Đơn hàng H2CLOUD" },
      { href: "/adminPanel/vps/config", label: "Cấu hình" },
      { href: "/adminPanel/vps/categories", label: "Danh Mục VPS" },
      { href: "/adminPanel/vps/provisioning-recovery", label: "Đồng bộ lỗi VPS" },
    ],
  },
  {
    label: "Proxy",
    icon: IconProxy,
    group: "DỊCH VỤ",
    items: [
      { href: "/adminPanel/proxy", label: "Catalog & giá bán" },
      { href: "/adminPanel/proxy/orders", label: "Đơn hàng" },
      { href: "/adminPanel/proxy/operations", label: "Đối soát thao tác" },
      { href: "/adminPanel/proxy/config", label: "Cấu hình API" },
    ],
  },
   {
     label: "Website",
     icon: IconMonitor,
     group: "DỊCH VỤ",

    items: [
      { href: "/adminPanel/websites/categories", label: "Danh mục website" },
      { href: "/adminPanel/websites/templates", label: "Danh sách website" },
      { href: "/adminPanel/websites/orders", label: "Đơn hàng website" },
      { href: "/adminPanel/websites/deploy-codes", label: "Code deploy" },
      { href: "/adminPanel/websites/aapanel", label: "Cấu hình aaPanel" },
      { href: "/adminPanel/websites/cloudflare", label: "Cấu hình Cloudflare" },
    ],
  },

  // ─── QUẢN LÝ ────────────────────────────────────────────────────────
  {
    label: "Khách hàng",
    href: "/adminPanel/users",
    icon: IconUsers,
    group: "QUẢN LÝ",
  },
  {
    label: "Tài chính",
    icon: IconWallet,
    group: "QUẢN LÝ",
    items: [
      { href: "/adminPanel/deposit/card", label: "Thẻ cào" },
      { href: "/adminPanel/deposit/bank", label: "Ngân hàng" },
    ],
  },
  {
    label: "Bài viết",
    icon: IconDocument,
    group: "QUẢN LÝ",
    items: [
      { href: "/adminPanel/posts/write", label: "Viết bài mới", exact: true },
      { href: "/adminPanel/posts", label: "Tất cả bài viết", exact: true },
      { href: "/adminPanel/posts/categories", label: "Chuyên mục" },
    ],
  },
  {
    label: "Tiếp thị liên kết",
    icon: IconDollarCircle,
    group: "QUẢN LÝ",
    items: [
      { href: "/adminPanel/affiliate/logs", label: "Nhật ký hoa hồng" },
      { href: "/adminPanel/affiliate/withdraw", label: "Yêu cầu rút" },
      { href: "/adminPanel/affiliate/config", label: "Cấu hình" },
    ],
  },
  {
    label: "Mã giảm giá",
    href: "/adminPanel/coupons",
    icon: IconCreditCard,
    group: "QUẢN LÝ",
  },
  {
    label: "Khuyến mãi nạp",
    href: "/adminPanel/promotions",
    icon: IconBell,
    group: "QUẢN LÝ",
  },

  // ─── HỖ TRỢ & MARKETING ──────────────────────────────────────────────
  {
    label: "Vé hỗ trợ",
    href: "/adminPanel/tickets",
    icon: IconTicket,
    group: "HỖ TRỢ & MARKETING",
  },
  {
    label: "Thông báo",
    href: "/adminPanel/notifications",
    icon: IconBell,
    group: "HỖ TRỢ & MARKETING",
  },
  {
    label: "Chiến dịch mail",
    href: "/adminPanel/mail-campaigns",
    icon: IconDocument,
    group: "HỖ TRỢ & MARKETING",
  },
  {
    label: "Chiến dịch Telegram",
    href: "/adminPanel/telegram-campaigns",
    icon: IconBell,
    group: "HỖ TRỢ & MARKETING",
  },

  // ─── HỆ THỐNG ───────────────────────────────────────────────────────
  {
    label: "Hệ thống",
    icon: IconShield,
    group: "HỆ THỐNG",
    items: [
      { href: "/adminPanel/settings", label: "Cài đặt chung" },
      { href: "/adminPanel/provisioning-recovery", label: "Đồng bộ lỗi dịch vụ" },
      { href: "/adminPanel/media", label: "Thư viện ảnh" },
      { href: "/adminPanel/system-status", label: "Trạng thái hệ thống" },
      { href: "/adminPanel/ip-block", label: "Chặn truy cập" },
      { href: "/adminPanel/extensions", label: "Gói mở rộng" },
      { href: "/adminPanel/static-pages", label: "Trang tĩnh" },
      { href: "/adminPanel/seo", label: "Cấu hình SEO" },
    ],
  },
]

export const adminNavGroups = ["MAIN", "MARKETPLACE", "COMMUNITY", "DỊCH VỤ", "QUẢN LÝ", "HỖ TRỢ & MARKETING", "HỆ THỐNG"] as const

export function getAdminGroupedSections() {
  return adminNavGroups
    .map((group) => ({
      group,
      items: adminNavSections.filter((s) => s.group === group),
    }))
    .filter((g) => g.items.length > 0)
}

/**
 * Check active state cho admin nav.
 * - exact=false: prefix match (e.g. /adminPanel/users matches /adminPanel/users/123)
 * - exact=true: exact match
 */
export function adminActivePath(
  pathname: string,
  href: string,
  exact = false,
  search = ""
): boolean {
  // Next's usePathname() excludes query parameters, so compare the query
  // separately when a menu item uses one to select a service type.
  const [pathOnly, queryString] = href.split("?", 2)
  if (pathname !== pathOnly && (exact || !pathname.startsWith(pathOnly + "/"))) {
    return false
  }

  if (queryString) {
    const expected = new URLSearchParams(queryString)
    const actual = new URLSearchParams(search)
    for (const [key, value] of expected) {
      if (actual.get(key) !== value) return false
    }
  }

  return true
}
