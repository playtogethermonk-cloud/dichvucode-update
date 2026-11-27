import { TRPCReactProvider } from "@/trpc/client"
import { AuthSessionProvider } from "@/components/auth-session-provider"
import { SidebarProvider } from "@/components/sidebar-context"
import { getSession } from "@/lib/session"

/**
 * /proxy is a top-level App Router segment, so it does not inherit
 * src/app/customer/layout.tsx. Mount the same client contexts required by
 * CustomerShell and ProxyStoreClient at this segment.
 */
export default async function ProxyLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession()

  return (
    <TRPCReactProvider>
      <AuthSessionProvider session={session}>
        <SidebarProvider>{children}</SidebarProvider>
      </AuthSessionProvider>
    </TRPCReactProvider>
  )
}
