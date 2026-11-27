import { AdminVpsPlanEditClient } from "./AdminVpsPlanEditClient"

interface Props {
  params: Promise<{ id: string }>
}

export default async function AdminVpsPlanEditPage({ params }: Props) {
  const { id } = await params
  return <AdminVpsPlanEditClient id={id} />
}
