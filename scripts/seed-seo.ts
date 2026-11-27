import dotenv from "dotenv"
dotenv.config()

import { connectDB } from "../src/lib/db"
import { saveSeoEntry } from "../src/services/admin-seo.service"

const ENTRIES = [
  {
    key: "home",
    title: "VNHOST.IO.VN — Nền Tảng Cloud VPS, Hosting & Tên Miền Uy Tín",
    description: "Cung cấp Cloud VPS NVMe tốc độ cao, Cloud Hosting LiteSpeed, đăng ký tên miền giá rẻ, kho mã nguồn chuẩn SEO và hạ tầng số chuyên nghiệp tại Việt Nam.",
    keywords: ["vnhost", "cloud vps", "vps gia re", "hosting nvme", "ten mien gia re", "mua domain", "kho ma nguon", "thiet ke web"],
    ogImage: "https://vnhost.io.vn/images/seo/og-home.png",
  },
  {
    key: "source-code",
    title: "Kho Mã Nguồn Website & Ứng Dụng Chuẩn SEO — VNHOST",
    description: "Kho mã nguồn website bán hàng, tin tức, landing page chuẩn SEO, tối ưu tốc độ, bảo mật cao, cập nhật liên tục và dễ dàng tùy biến giao diện.",
    keywords: ["kho ma nguon", "source code web", "mua source code", "code web ban hang", "ma nguon chuan seo", "vnhost source code"],
    ogImage: "https://vnhost.io.vn/images/seo/og-source-code.png",
  },
  {
    key: "domain",
    title: "Tra Cứu & Đăng Ký Tên Miền Giá Tốt Nhất — VNHOST",
    description: "Kiểm tra và đăng ký tên miền .VN, .COM, .NET giá tốt nhất thị trường. Kích hoạt tức thì trong 60s, miễn phí quản lý DNS Anycast, bảo mật DNSSEC.",
    keywords: ["dang ky ten mien", "tra cuu domain", "mua domain", "ten mien vn", "ten mien com", "whois domain", "domain vnhost"],
    ogImage: "https://vnhost.io.vn/images/seo/og-domain.png",
  },
  {
    key: "cronjob",
    title: "Dịch Vụ CronJob Online Tự Động Định Kỳ — VNHOST",
    description: "Hệ thống thiết lập CronJob online chạy URL tự động theo chu kỳ phút, giờ, ngày. Hạ tầng multi-server mạnh mẽ, sai số < 1s, lưu log 30 ngày.",
    keywords: ["cronjob online", "tao cronjob", "chay url tu dong", "cronjob vnhost", "cronjob dinh ky", "hen gio chay link"],
    ogImage: "https://vnhost.io.vn/images/seo/og-cronjob.png",
  },
  {
    key: "create-website",
    title: "Tạo Website Tự Động Trong 3 Phút — Kho Mẫu Chuẩn SEO — VNHOST",
    description: "Tạo website bán hàng, giới thiệu công ty, tin tức tự động chỉ trong 3 phút. Kho mẫu hiện đại, 100% chuẩn mobile, miễn phí chứng chỉ SSL và tối ưu SEO.",
    keywords: ["tao website tu dong", "thiet ke web", "web ban hang", "lam website nhanh", "mau website dep", "tao web vnhost"],
    ogImage: "https://vnhost.io.vn/images/seo/og-create-website.png",
  },
  {
    key: "create-logo",
    title: "Thiết Kế Logo Doanh Nghiệp Chuyên Nghiệp Theo Yêu Cầu — VNHOST",
    description: "Dịch vụ thiết kế logo theo nhận diện thương hiệu độc quyền. Designer hoàn thành trong 24h, bàn giao đầy đủ file gốc vector (AI, SVG, PNG) và quyền sở hữu trọn đời.",
    keywords: ["thiet ke logo", "tao logo", "lam logo dep", "logo doanh nghiep", "logo shop", "thiet ke logo vnhost"],
    ogImage: "https://vnhost.io.vn/images/seo/og-create-logo.png",
  },
  {
    key: "blogs",
    title: "Blog Tin Tức & Kiến Thức Công Nghệ, Máy Chủ, SEO — VNHOST Blog",
    description: "Chuyên trang chia sẻ kiến thức quản trị máy chủ Cloud VPS, tối ưu hóa WordPress, bảo mật hệ thống Linux, phòng chống tấn công DDoS và kinh nghiệm SEO thực chiến.",
    keywords: ["blog cong nghe", "huong dan vps", "quan tri hosting", "toi uu web", "kien thuc server", "vnhost blog"],
    ogImage: "https://vnhost.io.vn/images/seo/og-blogs.png",
  },
  {
    key: "contact",
    title: "Trung Tâm Hỗ Trợ Kỹ Thuật & Tư Vấn Khách Hàng 24/7 — VNHOST",
    description: "Liên hệ bộ phận chăm sóc khách hàng và chuyên viên kỹ thuật VNHOST. Phản hồi nhanh trong 15 phút, hỗ trợ kỹ thuật 24/7 qua Livechat, Ticket và Hotline.",
    keywords: ["lien he vnhost", "ho tro ky thuat", "ticket ho tro", "cham soc khach hang vnhost"],
    ogImage: "https://vnhost.io.vn/images/seo/og-contact.png",
  },
  {
    key: "document-api",
    title: "Tài Liệu REST API Tích Hợp Đại Lý & Reseller — VNHOST API",
    description: "Tài liệu RESTful API đầy đủ dành cho đối tác Reseller. Tự động hóa đăng ký tên miền, kích hoạt Cloud VPS, gia hạn hosting và nạp tiền tự động qua API.",
    keywords: ["tai lieu api", "vnhost api", "reseller api", "tich hop domain api", "rest api vps", "agency api"],
    ogImage: "https://vnhost.io.vn/images/seo/og-document-api.png",
  },
  {
    key: "vps",
    title: "Thuê Cloud VPS NVMe Tốc Độ Cao — Anti-DDoS 2Tbps Chuyên Dụng — VNHOST",
    description: "Dịch vụ Cloud VPS NVMe tốc độ cao, CPU Intel Xeon / AMD EPYC mạnh mẽ, băng thông không giới hạn, kích hoạt tự động sau 60s, bảo vệ Anti-DDoS 2Tbps.",
    keywords: ["cloud vps", "thue vps", "vps nvme", "vps gia re", "vps toc do cao", "vps anti ddos", "vps viet nam", "vnhost vps"],
    ogImage: "https://vnhost.io.vn/images/seo/og-vps.png",
  },
  {
    key: "hosting",
    title: "Cloud Hosting LiteSpeed NVMe Tốc Độ Cao — Web Hosting Giá Rẻ — VNHOST",
    description: "Thuê Cloud Hosting LiteSpeed Enterprise ổ cứng NVMe U.2 siêu nhanh. Miễn phí chứng chỉ SSL, bảng điều khiển cPanel/DirectAdmin, tự động sao lưu hàng ngày.",
    keywords: ["cloud hosting", "hosting gia re", "hosting nvme", "hosting litespeed", "mua hosting", "web hosting vnhost"],
    ogImage: "https://vnhost.io.vn/images/seo/og-hosting.png",
  },
  {
    key: "cloud-vps-platinum",
    title: "Cloud VPS Platinum Doanh Nghiệp — CPU AMD EPYC & NVMe RAID-10 — VNHOST",
    description: "Máy chủ ảo Cloud VPS Platinum phân khúc cao cấp dành cho doanh nghiệp và dự án tải lớn. CPU AMD EPYC xung cao, RAM ECC, cam kết SLA Uptime 99.99%.",
    keywords: ["cloud vps platinum", "vps doanh nghiep", "vps amd epyc", "vps platinum", "vps chuyen dung", "vnhost platinum"],
    ogImage: "https://vnhost.io.vn/images/seo/og-cloud-vps-platinum.png",
  },
]

async function run() {
  await connectDB()
  console.log("Connected to MongoDB successfully.")
  for (const entry of ENTRIES) {
    await saveSeoEntry(entry)
    console.log(`Saved SEO for [${entry.key}]: ${entry.title}`)
  }
  console.log("All SEO catalog entries saved and cache invalidated!")
  process.exit(0)
}

run().catch((err) => {
  console.error("Failed to seed SEO:", err)
  process.exit(1)
})
