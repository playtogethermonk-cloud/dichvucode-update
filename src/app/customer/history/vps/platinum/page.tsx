import { CustomerShell } from "@/components/customer/customer-shell"
import { VpsHistoryClient } from "../HistoryClient"

export const metadata = { title: "Lịch sử Cloud VPS Pro" }

export default function CloudnestHistoryPage() {
  return (
    <CustomerShell>
      <VpsHistoryClient site="CLOUDNEST" />
    </CustomerShell>
  )
}
