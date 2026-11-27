import { AdminProxyClient } from "../AdminProxyClient"

export const metadata = { title: "Đơn hàng Proxy | Admin Panel" }

export default function AdminProxyOrdersPage() {
  return <AdminProxyClient section="orders" />
}
