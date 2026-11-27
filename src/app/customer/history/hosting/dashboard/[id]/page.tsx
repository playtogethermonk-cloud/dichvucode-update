import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { HostingDetailClient } from "./HostingDetailClient"

export default async function HostingDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    await Promise.allSettled([
      prefetch(trpc.hosting.dashboardDetail.queryOptions({ id })),
      prefetch(trpc.hosting.orderById.queryOptions({ type: "hosting", id })),
    ])
  } catch {
    // The client query renders a scoped not-found message without failing the whole route.
  }
  return <HydrateClient><HostingDetailClient id={id} /></HydrateClient>
}
