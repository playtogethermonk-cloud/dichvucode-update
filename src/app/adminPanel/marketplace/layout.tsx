import type { ReactNode } from "react"
import { AdminMarketplaceNavigation } from "@/components/marketplace/admin-market-nav"

/** AdminShell stays unchanged; this adds only an in-content workspace navigation. */
export default function AdminMarketplaceLayout({children}:{children:ReactNode}){
  return <div className="min-w-0"><AdminMarketplaceNavigation/>{children}</div>
}
