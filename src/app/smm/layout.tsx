import type { ReactNode } from "react"
import { SmmLocaleProvider, SmmLanguageSwitcher } from "@/components/smm/SmmLocaleProvider"
import { SmmNavigation } from "@/components/smm/SmmNavigation"
import { TRPCReactProvider } from "@/trpc/client"
export default function SmmLayout({ children }: { children: ReactNode }) {
  return <TRPCReactProvider><SmmLocaleProvider><SmmLanguageSwitcher /><SmmNavigation />{children}</SmmLocaleProvider></TRPCReactProvider>
}
