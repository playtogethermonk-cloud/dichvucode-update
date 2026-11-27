import Link from "next/link"

export function AdminInfrastructureNotice({
  title,
  description,
  kind,
  related,
}: {
  title: string
  description: string
  kind: "hosting" | "vps"
  related: Array<{ href: string; label: string }>
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="rounded-lg border bg-card p-6">
        <h2 className="font-semibold">Trạng thái cấu hình</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Module quản trị đã được đăng ký route. Dữ liệu nghiệp vụ chưa được khởi tạo tự động và không có dữ liệu giả.
          Hãy cấu hình provider/catalog tương ứng trước khi bật provisioning.
        </p>
        <div className="mt-4 rounded-md bg-muted p-4 text-sm">
          {kind === "hosting"
            ? "Hosting sử dụng catalog package hiện có; thông tin provider/credential phải được bổ sung qua backend quản trị được mã hóa."
            : "VPS sử dụng plan/provider lifecycle hiện có; OS, addon và category chưa được seed để tránh gửi payload sai provider."}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {related.map((item) => (
          <Link key={item.href} href={item.href} className="rounded-md border px-3 py-2 text-sm hover:bg-muted">
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  )
}
