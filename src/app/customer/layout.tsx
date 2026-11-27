import { TRPCReactProvider } from "@/trpc/client"
import { AuthSessionProvider } from "@/components/auth-session-provider"
import { SidebarProvider } from "@/components/sidebar-context"
import { ServiceMaintenanceGuard } from "@/components/service-maintenance-guard"
import { requireSession } from "@/lib/session"

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await requireSession()

  return (
    <TRPCReactProvider>
      <AuthSessionProvider session={session}>
        <SidebarProvider>
          <ServiceMaintenanceGuard>
            {children}
          </ServiceMaintenanceGuard>
        </SidebarProvider>
      </AuthSessionProvider>
    </TRPCReactProvider>
  )
}
