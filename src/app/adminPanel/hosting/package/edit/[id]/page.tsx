import { Suspense } from "react"
import { AdminHostingPackageEditClient } from "./AdminHostingPackageEditClient"

export const metadata = {
  title: "Chỉnh sửa gói Hosting - Quản trị Hosting",
}

export default async function AdminHostingPackageEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground text-sm">
          Đang tải thông tin gói Hosting...
        </div>
      }
    >
      <AdminHostingPackageEditClient id={id} />
    </Suspense>
  )
}
