"use client"
import { useParams } from "next/navigation"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent } from "@/components/ui/card"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
export default function PublicBuyerProfile() {
  const trpc = useTRPC(), { username } = useParams<{ username: string }>()
  const { data, isLoading, error } = useQuery(trpc.marketplaceStorefront.publicUser.queryOptions({ username }))
  if (isLoading) return <div className="h-48 animate-pulse rounded-lg bg-muted" />
  if (error || !data) return <Card>
    <CardContent className="p-6 text-sm text-muted-foreground">Hồ sơ không công khai hoặc không tồn tại. <Link href="/shops" className="text-primary underline">Về gian hàng</Link>
    </CardContent>
  </Card>
  return <Card className="overflow-hidden">
    <div className="h-44 bg-muted sm:h-60">{data.coverUrl && <img src={data.coverUrl} alt="Ảnh bìa hồ sơ" className="h-full w-full object-cover" />}</div>
    <CardContent className="flex items-end gap-4 p-5">
      <Avatar className="size-20 border-4 border-card">
        <AvatarImage src={data.avatar || undefined} />
        <AvatarFallback>{data.name.slice(0, 1)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <h1 className="break-words text-xl font-semibold">{data.name}</h1>
        <p className="text-xs text-muted-foreground">@{data.username}</p>
        <p className="mt-1 text-xs text-muted-foreground">Tham gia {new Date(data.createdAt).toLocaleDateString("vi-VN")}</p>
      </div>
    </CardContent>
  </Card>
}
