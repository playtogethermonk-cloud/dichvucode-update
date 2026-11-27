import { Suspense } from "react"
import { AdminHostingEditClient } from "./AdminHostingEditClient"

export const metadata = {
  title: "Chỉnh sửa Đơn hàng Hosting - Admin Panel",
}

export default async function AdminHostingEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground text-sm">
          Đang tải thông tin đơn hàng Hosting...
        </div>
      }
    >
      <AdminHostingEditClient id={id} />
    </Suspense>
  )
}
