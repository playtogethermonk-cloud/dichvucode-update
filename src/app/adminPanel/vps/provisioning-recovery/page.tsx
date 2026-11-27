import { AdminProvisioningRecoveryClient } from "../../provisioning-recovery/AdminProvisioningRecoveryClient"

export const metadata = {
  title: "Đồng bộ lỗi VPS (Provisioning Recovery) | Quản trị",
  description: "Xử lý khôi phục các đơn hàng dịch vụ VPS chưa đồng bộ với cơ sở dữ liệu nội bộ.",
}

export default function AdminVpsProvisioningRecoveryPage() {
  return (
    <div className="container mx-auto py-6">
      <AdminProvisioningRecoveryClient />
    </div>
  )
}
