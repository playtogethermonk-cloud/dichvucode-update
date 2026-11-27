import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { isSetupComplete } from "@/services/setup.service"
import { getCachedGeneralSettings } from "@/services/settings.service"
import { getLandingStats } from "@/services/landing.service"
import { getCachedSiteNotifications } from "@/services/site-notification.service"
import { getServicesMaintenance } from "@/services/services-maintenance.service"
import { LandingPage } from "@/components/landing/LandingPage"
import { getPageSeo } from "@/lib/seo-config"
import { connectDB } from "@/lib/db"
import { getMarketplaceFlags } from "@/features/marketplace/visibility"

/** Homepage always stays the original VNHost service landing page.
 * Marketplace is only an optional service section inside the original layout.
 */
export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const homeSeo = await getPageSeo("home")
  const site = await getCachedGeneralSettings().catch(() => null)
  const title = (typeof homeSeo.title === "string" ? homeSeo.title : undefined)
    || site?.siteTitle || "VNHOST.IO.VN — Nền Tảng Cloud VPS, Hosting & Tên Miền Uy Tín"
  const description = homeSeo.description || site?.siteDescription
    || "Cung cấp Cloud VPS NVMe, Proxy IPv4, Hosting, tên miền, mã nguồn và các giải pháp hạ tầng số tại Việt Nam."
  return { ...homeSeo, title: { absolute: title }, description,
    keywords: homeSeo.keywords || site?.siteKeywords || undefined }
}

export default async function HomePage() {
  if (!await isSetupComplete()) redirect("/setup")
  const [site, stats, notifications, servicesMaintenance, flags] = await Promise.all([
    getCachedGeneralSettings(),
    getLandingStats(),
    getCachedSiteNotifications().catch(() => null),
    getServicesMaintenance().catch(() => []),
    connectDB().then(() => getMarketplaceFlags()).catch(() => null),
  ])
  return <LandingPage site={site} stats={stats} notifications={notifications}
    servicesMaintenance={servicesMaintenance}
    marketplaceNavigation={{
      official: !!(flags?.marketplaceEnabled && flags.officialSalesEnabled),
      sellers: !!(flags?.marketplaceEnabled && flags.sellerDiscoveryEnabled),
    }} />
}
