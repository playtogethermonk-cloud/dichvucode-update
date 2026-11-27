import { CustomerShell } from "@/components/customer/customer-shell"
import { VpsHistoryClient } from "../HistoryClient"

export const metadata = { title: "Lịch sử Cloud VPS V2" }

export default function H2CloudHistoryPage() {
  return (
    <CustomerShell>
      <VpsHistoryClient site="H2CLOUD" />
    </CustomerShell>
  )
}
