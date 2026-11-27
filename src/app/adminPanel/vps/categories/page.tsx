export const dynamic = "force-dynamic"
// Requires live admin configuration; never prerender with build-time database credentials.
import { getSiteOptions } from "@/models/setting.model"
import { connectDB } from "@/lib/db"
import AdminVpsCategoriesForm from "./AdminVpsCategoriesForm"

export const metadata = {
  title: "Quản lý danh mục VPS - Quản trị VPS",
}

export default async function AdminVpsCategoriesPage() {
  await connectDB()
  const keys = [
    "name_vncloud",
    "status_name_vncloud",
    "name_cloudnest",
    "status_name_cloudnest",
    "name_h2cloud",
    "status_name_h2cloud",
  ]
  const values = await getSiteOptions(keys)
  return <AdminVpsCategoriesForm initialValues={values} />
}
