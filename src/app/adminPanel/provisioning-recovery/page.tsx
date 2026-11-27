import { AdminProvisioningRecoveryClient } from "./AdminProvisioningRecoveryClient"

export const metadata = {
  title: "Đồng bộ lỗi dịch vụ (Provisioning Recovery) | Quản trị",
  description: "Xử lý khôi phục các đơn hàng dịch vụ Hosting/VPS chưa đồng bộ với cơ sở dữ liệu nội bộ.",
}

export default function AdminProvisioningRecoveryPage() {
  return (
    <div className="container mx-auto py-6">
      <AdminProvisioningRecoveryClient />
    </div>
  )
}
