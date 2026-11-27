import { CustomerShell } from "@/components/customer/customer-shell"
import { ProxyStoreClient } from "./ProxyStoreClient"

export const metadata = {
  title: "Mua Proxy IPv4 | VNHOST",
  description: "Thuê Proxy IPv4 tĩnh theo ngày tại VNHOST.",
}

export default function ProxyPage() {
  return (
    <CustomerShell>
      <ProxyStoreClient />
    </CustomerShell>
  )
}
