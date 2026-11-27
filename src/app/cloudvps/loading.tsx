import { Skeleton } from "@/components/ui/skeleton"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"

export default function CloudVpsCatalogLoading() {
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
          {/* Breadcrumb & Title */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-16" />
              <span className="text-muted-foreground/40">/</span>
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>

          {/* Cards grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="shadow-sm border flex flex-col justify-between">
                <CardHeader className="space-y-3">
                  <Skeleton className="h-6 w-32" />
                  <Skeleton className="h-8 w-28" />
                  <Skeleton className="h-4 w-full" />
                </CardHeader>
                <CardContent className="space-y-2 pt-2">
                  {Array.from({ length: 5 }).map((_, j) => (
                    <div key={j} className="flex items-center gap-2">
                      <Skeleton className="size-4 rounded-full shrink-0" />
                      <Skeleton className="h-4 w-full" />
                    </div>
                  ))}
                </CardContent>
                <CardFooter className="pt-4">
                  <Skeleton className="h-10 w-full rounded-lg" />
                </CardFooter>
              </Card>
            ))}
          </div>
        </main>
      </div>
    </div>
  )
}
