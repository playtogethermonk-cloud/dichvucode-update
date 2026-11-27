import { CustomerShell } from "@/components/customer/customer-shell"
import { VpsHistoryClient } from "./HistoryClient"

export const metadata = { title: "Lịch sử Cloud VPS" }

export default function VpsHistoryPage() {
  return (
    <CustomerShell>
      <VpsHistoryClient site="CLOUDNEST" />
    </CustomerShell>
  )
}
