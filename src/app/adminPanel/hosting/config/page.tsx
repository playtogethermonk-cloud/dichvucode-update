import Link from "next/link"
import { AdminHostingRetentionConfig } from "./AdminHostingRetentionConfig"
import { ChevronRight } from "lucide-react"

export default function AdminHostingConfigPage() {
  return (
    <div className="space-y-6">
      {/* Header & Breadcrumbs matching vnhost.vn */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Cấu hình Hosting</h1>
          <p className="text-sm text-muted-foreground">
            Thiết lập thời gian giữ Hosting sau khi hết hạn trước khi xoá khỏi máy chủ.
          </p>
        </div>
        <nav className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Link
            href="/adminPanel/hosting/history"
            className="hover:text-foreground transition-colors"
          >
            Hosting
          </Link>
          <ChevronRight className="h-4 w-4" />
          <span className="font-medium text-foreground">Cấu hình</span>
        </nav>
      </div>

      {/* Retention & cPanel Link Config */}
      <AdminHostingRetentionConfig />
    </div>
  )
}
