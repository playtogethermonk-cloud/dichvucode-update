import { Suspense } from "react"
import { AdminHostingDurationClient } from "./AdminHostingDurationClient"

export const metadata = {
  title: "Thời hạn gói Hosting - Quản trị Hosting",
}

export default async function AdminHostingDurationPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-muted-foreground text-sm">
          Đang tải thông tin thời hạn gói...
        </div>
      }
    >
      <AdminHostingDurationClient packageId={id} />
    </Suspense>
  )
}
