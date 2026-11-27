import { Suspense } from "react"
import { AdminAddonEditClient } from "./AdminAddonEditClient"

export const metadata = {
  title: "Chỉnh sửa Addon VPS - Admin Panel",
  description: "Quản lý giá và cấu hình addon Cloud VPS",
}

export default async function AdminVpsAddonEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense
      fallback={
        <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
          Đang tải thông tin Addon VPS...
        </div>
      }
    >
      <AdminAddonEditClient id={id} />
    </Suspense>
  )
}
