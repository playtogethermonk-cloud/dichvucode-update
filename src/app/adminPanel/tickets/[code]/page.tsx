import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { AdminTicketDetailClient } from "./AdminTicketDetailClient"

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  return {
    title: `Chi tiết vé #${code} | Admin`,
  }
}

export default async function AdminTicketDetailPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  void prefetch(trpc.adminTicket.getById.queryOptions({ id: code }))

  return (
    <HydrateClient>
      <AdminTicketDetailClient />
    </HydrateClient>
  )
}
