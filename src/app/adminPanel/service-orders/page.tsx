import type { Metadata } from "next"
import { ServiceOrdersClient } from "./ServiceOrdersClient"

export const metadata: Metadata = {
  title: "Đơn Hosting/VPS | Admin Panel",
  description: "Theo dõi đơn hàng và tiến trình khởi tạo dịch vụ Hosting, VPS.",
  robots: { index: false, follow: false },
}

export default function AdminServiceOrdersPage() {
  return <ServiceOrdersClient />
}
