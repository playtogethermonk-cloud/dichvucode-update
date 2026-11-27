import { Suspense } from "react"
import { AdminHostingServerClient } from "./AdminHostingServerClient"

export const metadata = {
  title: "Danh sách máy chủ - Quản trị Hosting",
}

export default function AdminHostingServerPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground text-sm">
          Đang tải dữ liệu máy chủ...
        </div>
      }
    >
      <AdminHostingServerClient />
    </Suspense>
  )
}
