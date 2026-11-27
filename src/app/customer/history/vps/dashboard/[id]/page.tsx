import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { VpsDetailClient } from "./VpsDetailClient"

export const metadata = { title: "Quản lý Cloud VPS" }

export default async function VpsDashboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  prefetch(trpc.hosting.orderById.queryOptions({ type: "vps", id }))
  return <HydrateClient><VpsDetailClient id={id} /></HydrateClient>
}
