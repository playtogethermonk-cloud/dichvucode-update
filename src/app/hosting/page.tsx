import { getPageSeo } from "@/lib/seo-config"
import { HostingClient } from "./HostingClient"

export const generateMetadata = () => getPageSeo("hosting")

export default function HostingPage() {
  return <HostingClient />
}
