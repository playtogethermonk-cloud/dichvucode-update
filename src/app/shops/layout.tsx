import { VnhostPublicShell } from "@/components/marketplace/vnhost-public-shell"
import { getPageSeo } from "@/lib/seo-config"

// VnhostPublicShell loads live MongoDB-backed settings, stats and channel flags.
// Keep those queries at request time, never during Next.js static generation.
export const dynamic = "force-dynamic"

export const generateMetadata = () => getPageSeo("marketplace-shops")
export default function PublicLayout({children}:{children:React.ReactNode}) {
  return <VnhostPublicShell>{children}</VnhostPublicShell>
}
