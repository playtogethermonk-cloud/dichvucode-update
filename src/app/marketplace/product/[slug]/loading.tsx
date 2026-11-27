export default function Loading() {
  return <div className="grid gap-6 lg:grid-cols-2" aria-label="Đang tải sản phẩm">
    <div className="aspect-[5/3] animate-pulse rounded-2xl bg-muted" />
    <div className="space-y-4">
      <div className="h-10 animate-pulse rounded-lg bg-muted" />
      <div className="h-6 w-2/3 animate-pulse rounded-lg bg-muted" />
      <div className="h-32 animate-pulse rounded-lg bg-muted" />
    </div>
  </div>
}
