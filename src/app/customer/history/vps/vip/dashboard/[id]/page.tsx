import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { VpsDetailClient } from "@/app/customer/history/vps/dashboard/[id]/VpsDetailClient"

export const metadata = { title: "Quản lý Cloud VPS V2" }

export default async function VipVpsDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  prefetch(trpc.hosting.orderById.queryOptions({ type: "vps", id }))
  return (
    <HydrateClient>
      <VpsDetailClient
        id={id}
        backUrl="/customer/history/vps/vip"
        backLabel="Quay lại danh sách Cloud VPS V2"
        dashboardBaseUrl="/customer/history/vps/vip/dashboard"
      />
    </HydrateClient>
  )
}
