import { notFound, redirect } from "next/navigation"
import { isValidObjectId } from "mongoose"
import { getSession } from "@/lib/session"
import { connectDB } from "@/lib/db"
import { HostingOrder, VpsOrder } from "@/models/service-order.model"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function ServiceRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const session = await getSession()

  if (!session) {
    redirect(`/authentication/login?redirect=${encodeURIComponent(`/service/${id}`)}`)
  }

  await connectDB()

  const idStr = String(id).trim()
  const legacyNum = Number(idStr)
  const ownershipFilter: Record<string, any> =
    session.admin === 1 ? {} : { userId: session._id }

  // 1. Kiểm tra đơn hàng VPS
  const vpsConditions: any[] = [
    { orderId: idStr },
    { legacyId: idStr },
    { remoteId: idStr },
    { vpsId: idStr },
  ]
  if (isValidObjectId(idStr)) {
    vpsConditions.unshift({ _id: idStr })
  }
  if (!Number.isNaN(legacyNum) && legacyNum > 0) {
    vpsConditions.push(
      { id: legacyNum },
      { legacyId: legacyNum },
      { remoteId: String(legacyNum) },
      { vpsId: legacyNum }
    )
  }

  const vps = await VpsOrder.findOne({
    $or: vpsConditions,
    ...ownershipFilter,
  }).lean()

  if (vps) {
    const site = String((vps as any).site || "").toUpperCase()
    const targetId = (vps as any)._id ? String((vps as any)._id) : idStr
    if (site === "CLOUDNEST") {
      redirect(`/customer/history/vps/platinum/dashboard/${targetId}`)
    } else if (site === "H2CLOUD") {
      redirect(`/customer/history/vps/vip/dashboard/${targetId}`)
    } else {
      redirect(`/customer/history/vps/dashboard/${targetId}`)
    }
  }

  // 2. Kiểm tra đơn hàng Hosting
  const hostingConditions: any[] = [
    { orderId: idStr },
    { legacyId: idStr },
    { domain: idStr },
    { domainName: idStr },
  ]
  if (isValidObjectId(idStr)) {
    hostingConditions.unshift({ _id: idStr })
  }
  if (!Number.isNaN(legacyNum) && legacyNum > 0) {
    hostingConditions.push({ id: legacyNum }, { legacyId: legacyNum })
  }

  const hosting = await HostingOrder.findOne({
    $or: hostingConditions,
    ...ownershipFilter,
  }).lean()

  if (hosting) {
    const targetId = (hosting as any)._id ? String((hosting as any)._id) : idStr
    redirect(`/customer/history/hosting/dashboard/${targetId}`)
  }

  notFound()
}
