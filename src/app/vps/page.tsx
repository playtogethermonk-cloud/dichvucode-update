import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { getPageSeo } from "@/lib/seo-config"
import { VpsClient } from "./VpsClient"

export const generateMetadata = () => getPageSeo("vps")

export default async function VpsPage() {
  try {
    await prefetch(trpc.hosting.packages.queryOptions({ type: "vps" }))
  } catch {
    // Ignore prefetch error, client has static fallback
  }

  return (
    <HydrateClient>
      <VpsClient />
    </HydrateClient>
  )
}
