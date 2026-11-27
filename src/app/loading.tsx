import { Skeleton } from "@/components/ui/skeleton"

/**
 * Root loading skeleton for all pages across the application.
 * Matches standard DashboardLayout (Sidebar + Header + Main Area)
 * to prevent layout shift and eliminate any non-skeleton loader.
 */
export default function RootLoading() {
  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar placeholder */}
      <div className="hidden lg:block w-[260px] border-r bg-card/50 p-4 space-y-4 shrink-0">
        <Skeleton className="h-8 w-32" />
        <div className="space-y-2 pt-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full rounded-lg" />
          ))}
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="h-14 border-b flex items-center px-4 sm:px-6 gap-3 shrink-0">
          <Skeleton className="size-8 rounded-lg lg:hidden" />
          <Skeleton className="h-5 w-40" />
          <div className="ml-auto flex items-center gap-2">
            <Skeleton className="size-8 rounded-full" />
            <Skeleton className="size-8 rounded-full" />
          </div>
        </div>

        {/* Content area */}
        <main className="flex-1 p-4 sm:p-6 space-y-6">
          <div className="space-y-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-7 w-64" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>

          <Skeleton className="h-72 rounded-xl" />
        </main>
      </div>
    </div>
  )
}
