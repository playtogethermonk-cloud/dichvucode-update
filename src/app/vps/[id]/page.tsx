import { HydrateClient } from "@/trpc/server"
import { CloudVpsConfigureClient } from "../../cloudvps/[id]/CloudVpsConfigureClient"
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await params
  return {
    title: "Cấu hình Cloud VPS - VNHOST",
    description: "Tùy biến cấu hình CPU, RAM, Ổ cứng NVMe SSD và chu kỳ thanh toán cho Cloud VPS chất lượng cao.",
  }
}

export default async function VpsDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  return (
    <HydrateClient>
      <CloudVpsConfigureClient id={id} />
    </HydrateClient>
  )
}
