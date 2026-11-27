import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import { HostingPackageClient } from "./HostingPackageClient"

export const metadata = { title: "Cấu hình & Đăng ký Hosting" }

export default async function HostingPackagePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  try {
    await prefetch(trpc.hosting.packageById.queryOptions({ id }))
  } catch {
    // If not found, client handles gracefully
  }

  return (
    <HydrateClient>
      <HostingPackageClient id={id} />
    </HydrateClient>
  )
}

