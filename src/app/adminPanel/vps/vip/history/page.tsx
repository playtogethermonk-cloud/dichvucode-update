import AdminVpsHistoryClient from "../../history/AdminVpsHistoryClient"

export const metadata = {
  title: "Đơn hàng VPS H2CLOUD (VIP) - Admin Panel",
  description: "Quản lý đơn hàng Cloud VPS hạ tầng H2CLOUD",
}

export default function H2CloudVpsHistoryPage() {
  return (
    <AdminVpsHistoryClient
      initialSite="H2CLOUD"
      title="Đơn hàng VPS H2CLOUD (VIP)"
      description="Quản lý danh sách VPS thuộc cụm máy chủ H2CLOUD, theo dõi trạng thái và điều khiển trực tiếp"
    />
  )
}
