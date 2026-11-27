export const dynamic = "force-dynamic"
// Requires live admin configuration; never prerender with build-time database credentials.
import { getSiteOptions } from "@/models/setting.model"
import { connectDB } from "@/lib/db"
import AdminVpsConfigForm from "./AdminVpsConfigForm"
export const metadata = {
  title: "Cấu hình thông tin API Cloud - Quản trị VPS",
}
const keys = [
"status_name_vncloud", "name_vncloud", "api_username", "api_app", "api_secret", "ck_vncloud", "price_ck_vncloud", "addon_ck_vncloud",
    "addon_price_ck_vncloud",
"status_name_cloudnest", "name_cloudnest", "api_username_cloudnest", "api_app_cloudnest", "api_secret_cloudnest", "ck_cloudnest",
    "price_ck_cloudnest", "addon_ck_cloudnest", "addon_price_ck_cloudnest",
"status_name_h2cloud", "name_h2cloud", "api_username_h2cloud", "api_app_h2cloud", "api_secret_h2cloud", "ck_h2cloud",
    "price_ck_h2cloud", "addon_ck_h2cloud", "addon_price_ck_h2cloud",
  "vps_api_error_max_attempts", "vps_api_error_block_seconds",
]
export default async function AdminVpsConfigPage() {
  await connectDB()
  const values = await getSiteOptions(keys)
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://vnhost.io.vn"
  const initialValues: Record<string, string> = {}
  for (const k of keys) {
initialValues[k] = values[k] || (k === "vps_api_error_max_attempts" ? "5" : k === "vps_api_error_block_seconds" ? "300" : k.startsWith("status_") ? "1" : "")
  }
  return <AdminVpsConfigForm initialValues={initialValues} siteUrl={siteUrl} />
}
