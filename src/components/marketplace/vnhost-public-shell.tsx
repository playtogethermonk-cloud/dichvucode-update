import type { ReactNode } from "react"
import { TRPCReactProvider } from "@/trpc/client"
import { getSession } from "@/lib/session"
import { AuthSessionProvider } from "@/components/auth-session-provider"
import { DashboardHeader } from "@/components/dashboard/dashboard-header"

/** Reuse the real VNHost account header (including avatar utilities).
 * Public routes do not render the landing header, footer or a second sidebar.
 * The session is optional: visitors can browse and log in from the same header.
 */
export async function VnhostPublicShell({ children }: { children: ReactNode }) {
  const session = await getSession()
  return (
    <TRPCReactProvider>
      <AuthSessionProvider session={session}>
        <div className="min-h-screen min-w-0 bg-background text-foreground">
          <DashboardHeader publicMode />
          <main id="main-content" className="mx-auto w-full max-w-[1440px] min-w-0 px-3 pb-16 pt-7 sm:px-6 sm:pt-9 lg:px-8">
            {children}
          </main>
        </div>
      </AuthSessionProvider>
    </TRPCReactProvider>
  )
}
