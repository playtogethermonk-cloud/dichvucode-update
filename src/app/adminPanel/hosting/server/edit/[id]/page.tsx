import { Suspense } from "react"
import { AdminHostingServerEditClient } from "./AdminHostingServerEditClient"

export const metadata = {
  title: "Chỉnh sửa máy chủ - Quản trị Hosting",
}

export default async function AdminHostingServerEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground text-sm">
          Đang tải thông tin máy chủ...
        </div>
      }
    >
      <AdminHostingServerEditClient id={id} />
    </Suspense>
  )
}
