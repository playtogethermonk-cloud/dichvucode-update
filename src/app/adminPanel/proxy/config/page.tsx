export const dynamic = "force-dynamic"
// Requires live admin configuration; never prerender with build-time database credentials.
import { connectDB } from "@/lib/db"
import { ServiceProviderConfig } from "@/models/service-provider-config.model"
import { decryptValue } from "@/lib/encryption"
import AdminProxyConfigClient from "./AdminProxyConfigClient"

export const metadata = { title: "Cấu hình API Key Proxy CloudNest | Admin Panel" }

export default async function AdminProxyConfigPage() {
  await connectDB()
  const config = await ServiceProviderConfig.findOne({ kind: "proxy_agency", site: "CLOUDNEST" }).lean() as any

  return (
    <AdminProxyConfigClient
      initialValues={{
        hasApiKey: Boolean(decryptValue(config?.apiKeyEnc)),
        apiKeyHeader: config?.apiKeyHeader || "api-key",
        enabled: Boolean(config?.enabled),
        updatedAt: config?.updatedAt ? new Date(config.updatedAt).toISOString() : null,
      }}
    />
  )
}
