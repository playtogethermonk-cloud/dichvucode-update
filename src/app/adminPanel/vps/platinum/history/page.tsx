import AdminVpsHistoryClient from "../../history/AdminVpsHistoryClient"

export const metadata = {
  title: "Lịch sử Cloud VPS Platinum (CLOUDNEST) - Admin Panel",
  description: "Quản lý các đơn hàng Cloud VPS Platinum do nhà cung cấp CLOUDNEST cung cấp",
}

export default function CloudnestVpsHistoryPage() {
  return (
    <AdminVpsHistoryClient
      initialSite="CLOUDNEST"
      lockSite
      title="Lịch sử Cloud VPS Platinum (CLOUDNEST)"
      description="Theo dõi đơn hàng, cấu hình, trạng thái, thời hạn và chi phí của Cloud VPS Platinum từ CLOUDNEST"
    />
  )
}
