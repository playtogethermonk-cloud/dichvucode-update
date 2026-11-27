export const dynamic = "force-dynamic"
import type { Metadata } from "next"
import { connectDB } from "@/lib/db"
import { ForumTopic, ForumSettings } from "@/features/community/models"
import { CommunityTopic } from "@/components/community/community-client"
export async function generateMetadata({ params }: {
  params: Promise<{
    slug: string
  }>
}): Promise<Metadata> {
  const { slug } = await params
  await connectDB()
  const config = await ForumSettings.findOne({ key: "global" }).select("enabled").lean()
  if (!config?.enabled)
    return { title: "Cộng đồng VNHost", robots: { index: false, follow: false } }
  const topic = await ForumTopic.findOne({ slug, status: "PUBLISHED" }).select("title body").lean()
return topic ? { title: `${topic.title} | VNHost Community`, description: topic.body.slice(0, 155), alternates: { canonical: `/community/topic/${slug}` } } : { title: "Không tìm thấy bài viết", robots: { index: false, follow: false } }
}
export default async function Page({ params }: {
  params: Promise<{
    slug: string
  }>
}) { const { slug } = await params; return <CommunityTopic slug={slug} /> }
