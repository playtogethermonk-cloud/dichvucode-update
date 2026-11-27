import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { VpsDetailClient } from "@/app/customer/history/vps/dashboard/[id]/VpsDetailClient"

export const metadata = { title: "Quản lý Cloud VPS Pro" }

export default async function PlatinumVpsDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  prefetch(trpc.hosting.orderById.queryOptions({ type: "vps", id }))
  return (
    <HydrateClient>
      <VpsDetailClient
        id={id}
        backUrl="/customer/history/vps/platinum"
        backLabel="Quay lại danh sách Cloud VPS Pro"
        dashboardBaseUrl="/customer/history/vps/platinum/dashboard"
      />
    </HydrateClient>
  )
}
