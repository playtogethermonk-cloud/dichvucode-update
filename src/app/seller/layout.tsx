import { TRPCReactProvider } from "@/trpc/client"
import { AuthSessionProvider } from "@/components/auth-session-provider"
import { SidebarProvider } from "@/components/sidebar-context"
import { requireSession } from "@/lib/session"
import { MarketAppFrame } from "@/components/marketplace/market-app-frame"
import { SellerWorkspaceNavigation } from "@/components/marketplace/seller-workspace-nav"
export default async function SellerLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession()
  return <TRPCReactProvider><AuthSessionProvider session={session}><SidebarProvider>
    <MarketAppFrame><SellerWorkspaceNavigation />{children}</MarketAppFrame>
  </SidebarProvider></AuthSessionProvider></TRPCReactProvider>
}
