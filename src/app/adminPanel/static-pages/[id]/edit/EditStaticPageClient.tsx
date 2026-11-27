"use client"


import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Skeleton } from "@/components/ui/skeleton"
import { StaticPageForm, type StaticPageFormData } from "@/components/admin/static-page-form"

export function EditStaticPageClient({ id }: { id: string }) {
  const trpc = useTRPC()
  const { data, isLoading, isError, error } = useQuery(trpc.adminStaticPage.get.queryOptions({ id })) as {
    data: any
    isLoading: boolean
    isError: boolean
    error: any
  }

  if (isLoading) {
    return <Skeleton className="h-96 w-full rounded-xl" />
  }

  if (isError || !data) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3">
        <p className="text-sm font-medium text-destructive">
          {error?.message || "Không tìm thấy trang tĩnh hoặc ID không hợp lệ."}
        </p>
        <Link
          href="/adminPanel/static-pages"
          className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-4 text-xs font-semibold hover:bg-muted"
        >
          Quay lại danh sách
        </Link>
      </div>
    )
  }

  const initialData: StaticPageFormData = {
    slug: data.slug ?? "",
    title: data.title ?? "",
    description: data.description ?? "",
    keywords: data.keywords ?? [],
    content: data.content ?? "",
    requireLogin: !!data.requireLogin,
    status: data.status ?? 1,
  }

  return (
    <StaticPageForm
      key={data.updatedAt ? `${id}-${data.updatedAt}` : id}
      pageId={id}
      initialData={initialData}
    />
  )
}
