import { Suspense } from "react"
import { AdminVpsEditClient } from "./AdminVpsEditClient"

export const metadata = {
  title: "Chi tiết & Chỉnh sửa Đơn hàng VPS - Admin Panel",
  description: "Quản trị thông số, điều khiển máy chủ và đồng bộ VPS với nhà cung cấp",
}

export default async function AdminVpsEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground text-sm">
          Đang tải thông tin đơn hàng VPS...
        </div>
      }
    >
      <AdminVpsEditClient id={id} />
    </Suspense>
  )
}
