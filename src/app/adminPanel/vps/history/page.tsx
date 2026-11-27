import AdminVpsHistoryClient from "./AdminVpsHistoryClient"

export const metadata = {
  title: "Quản lý Đơn hàng Cloud VPS - Admin Panel",
  description: "Theo dõi doanh thu, chi phí, đồng bộ máy chủ và điều khiển VPS",
}

export default function AdminVpsHistoryPage() {
  return (
    <AdminVpsHistoryClient
      initialSite="all"
      title="Quản lý Đơn hàng Cloud VPS"
      description="Quản lý toàn bộ danh sách VPS máy chủ, kiểm soát trạng thái, đồng bộ từ nhà cung cấp và điều khiển VPS"
    />
  )
}
