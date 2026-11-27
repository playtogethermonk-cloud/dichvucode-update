import { CommunityHome } from "@/components/community/community-client"
export default async function Page({params}:{params:Promise<{slug:string}>}){const {slug}=await params;return <CommunityHome categorySlug={slug}/>}
