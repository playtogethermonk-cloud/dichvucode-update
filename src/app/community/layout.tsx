import type { ReactNode } from "react"
import { VnhostPublicShell } from "@/components/marketplace/vnhost-public-shell"

// VnhostPublicShell loads live MongoDB-backed settings, stats and channel flags.
// Keep those queries at request time, never during Next.js static generation.
export const dynamic = "force-dynamic"

export default function CommunityLayout({ children }: {
  children: ReactNode
}) { return <VnhostPublicShell>{children}</VnhostPublicShell> }
