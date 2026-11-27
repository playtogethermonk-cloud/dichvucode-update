import { CustomerShell } from "@/components/customer/customer-shell"
import { ProxyHistoryClient } from "./ProxyHistoryClient"

export const metadata = { title: "Proxy đã mua | VNHOST" }

export default function ProxyHistoryPage() {
  return <CustomerShell><ProxyHistoryClient /></CustomerShell>
}
