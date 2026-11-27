import { Skeleton } from "@/components/ui/skeleton"

export default function CloudVpsConfigureLoading() {
  return (
    <div className="min-h-screen bg-muted/30 py-6 sm:py-10">
      <div className="container max-w-7xl mx-auto px-4">
        {/* Breadcrumb & Header Skeleton */}
        <div className="mb-6 space-y-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>

        {/* 2-column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Main Column */}
          <div className="lg:col-span-2 space-y-6">
            {/* Section 1: Addons Skeleton */}
            <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm space-y-4">
              <Skeleton className="h-6 w-48" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Skeleton className="h-28 rounded-xl" />
                <Skeleton className="h-28 rounded-xl" />
                <Skeleton className="h-28 rounded-xl" />
              </div>
            </div>

            {/* Section 2: Billing Cycle Skeleton */}
            <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm space-y-4">
              <Skeleton className="h-6 w-44" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Skeleton className="h-20 rounded-xl" />
                <Skeleton className="h-20 rounded-xl" />
                <Skeleton className="h-20 rounded-xl" />
                <Skeleton className="h-20 rounded-xl" />
              </div>
            </div>

            {/* Section 3: OS Grid Skeleton */}
            <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm space-y-4">
              <Skeleton className="h-6 w-40" />
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 gap-3">
                {Array.from({ length: 9 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 rounded-xl" />
                ))}
              </div>
            </div>
          </div>

          {/* Sidebar / Summary Skeleton */}
          <div className="lg:col-span-1">
            <div className="rounded-2xl border border-border/80 bg-card p-6 shadow-sm space-y-4 sticky top-20">
              <Skeleton className="h-6 w-36" />
              <div className="space-y-3 pt-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-px w-full my-3" />
                <Skeleton className="h-8 w-1/2" />
                <Skeleton className="h-11 w-full rounded-xl" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
