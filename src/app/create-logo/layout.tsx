import { TRPCReactProvider } from "@/trpc/client"
import { AuthSessionProvider } from "@/components/auth-session-provider"
import { SidebarProvider } from "@/components/sidebar-context"
import { ServiceMaintenanceGuard } from "@/components/service-maintenance-guard"
import { getSession } from "@/lib/session"

export default async function CreateLogoLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()
  return (
    <TRPCReactProvider>
      <AuthSessionProvider session={session}>
        <SidebarProvider>
          <ServiceMaintenanceGuard serviceId="create_logo">
            {children}
          </ServiceMaintenanceGuard>
        </SidebarProvider>
      </AuthSessionProvider>
    </TRPCReactProvider>
  )
}
