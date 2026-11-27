import { trpc, getQueryClient, HydrateClient } from "@/trpc/server"
import ProductDetailClient from "./ProductDetailClient"
export default async function Page({ params }: {
  params: Promise<{
    slug: string
  }>
}) { const { slug } = await params; await getQueryClient().prefetchQuery(trpc.marketplace.detail.queryOptions({ slug })); return <HydrateClient><ProductDetailClient /></HydrateClient> }
