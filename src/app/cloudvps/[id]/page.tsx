import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { CloudVpsConfigureClient } from "./CloudVpsConfigureClient"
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

export default async function CloudVpsConfigurePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  try {
    await Promise.allSettled([
      prefetch(trpc.hosting.vpsPlanById.queryOptions({ id })),
      prefetch(trpc.hosting.vpsAddons.queryOptions({ site: "CLOUDNEST" })),
      prefetch(trpc.hosting.vpsOsList.queryOptions()),
    ])
  } catch {
    // If error, client fallback handles gracefully
  }

  return (
    <HydrateClient>
      <CloudVpsConfigureClient id={id} />
    </HydrateClient>
  )
}
