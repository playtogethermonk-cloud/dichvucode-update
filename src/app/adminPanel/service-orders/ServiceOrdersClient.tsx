"use client"

import { useEffect, useState } from "react"
import { useTRPC } from "@/trpc/client"
import { useQuery } from "@tanstack/react-query"
import { AdminProvisioningRecoveryClient } from "../provisioning-recovery/AdminProvisioningRecoveryClient"

const statusLabels: Record<string, string> = {
  pending: "Đang chờ",
  running: "Đang chạy",
  retry: "Đợi thử lại",
  done: "Hoàn tất",
  failed: "Thất bại",
}

function date(value: unknown) {
  if (!value) return "—"
  return new Date(String(value)).toLocaleString("vi-VN")
}

export function ServiceOrdersClient() {
  const api = useTRPC()
  const [tab, setTab] = useState<"orders" | "jobs" | "recovery">("orders")
  const [serviceType, setServiceType] = useState<"all" | "hosting" | "vps">("all")

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const requested = params.get("serviceType")
    if (requested === "hosting" || requested === "vps") setServiceType(requested)
    const requestedTab = params.get("tab")
    if (requestedTab === "recovery" || requestedTab === "jobs" || requestedTab === "orders") {
      setTab(requestedTab)
    }
  }, [])

  const [status, setStatus] = useState<"" | "pending" | "running" | "retry" | "done" | "failed">("")
  const summary = useQuery(api.adminServiceOrders.summary.queryOptions())
  const orders = useQuery(
    api.adminServiceOrders.listOrders.queryOptions({
      page: 1,
      limit: 100,
      serviceType: serviceType === "all" ? undefined : serviceType,
      status: status || undefined,
    })
  )
  const jobs = useQuery(
    api.adminServiceOrders.listJobs.queryOptions({ page: 1, limit: 100, status: status || undefined })
  )
  const unknownVps = useQuery(
    api.adminServiceOrders.listOrders.queryOptions({
      page: 1,
      limit: 100,
      serviceType: "vps",
      provisioningState: "reconciliation_required",
    })
  )
  const rows: any[] = tab === "orders" ? ((orders.data as any)?.items ?? []) : ((jobs.data as any)?.items ?? [])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Đơn Hosting / VPS</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Theo dõi thanh toán, hàng đợi và tiến trình khởi tạo nhà cung cấp.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="Đơn đang xếp hàng" value={summary.data?.queuedOrders ?? "—"} />
        <div
          onClick={() => setTab("recovery")}
          className="cursor-pointer transition-transform hover:scale-[1.01]"
        >
          <Metric label="Cần recovery" value={summary.data?.recoveryRequired ?? "—"} danger />
        </div>
        <Metric label="Job đang chạy" value={summary.data?.byStatus?.running ?? "—"} />
        <Metric label="Job thất bại" value={summary.data?.byStatus?.failed ?? "—"} danger />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
        <button className={tab === "orders" ? active : button} onClick={() => setTab("orders")}>
          Đơn hàng
        </button>
        <button className={tab === "jobs" ? active : button} onClick={() => setTab("jobs")}>
          Provision jobs
        </button>
        <button
          className={tab === "recovery" ? active : button}
          onClick={() => setTab("recovery")}
        >
          Đồng bộ lỗi (Recovery)
          {Number(summary.data?.recoveryRequired || 0) > 0 && (
            <span className="ml-2 rounded-full bg-rose-500 px-1.5 py-0.5 text-[11px] text-white">
              {summary.data?.recoveryRequired}
            </span>
          )}
        </button>

        {tab === "orders" && (
          <select
            className="rounded-md border bg-background px-3 py-2 text-sm"
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value as typeof serviceType)}
          >
            <option value="all">Tất cả dịch vụ</option>
            <option value="hosting">Hosting</option>
            <option value="vps">VPS</option>
          </select>
        )}

        {tab !== "recovery" && (
          <select
            className="rounded-md border bg-background px-3 py-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="pending">Đang chờ</option>
            <option value="running">Đang chạy</option>
            <option value="retry">Đợi thử lại</option>
            <option value="done">Hoàn tất</option>
            <option value="failed">Thất bại</option>
          </select>
        )}
      </div>

      {tab === "recovery" ? (
        <div className="space-y-5">
          <section className="rounded-lg border bg-card p-4">
            <div className="mb-3">
              <h2 className="font-semibold">VPS cần xác minh kết quả nhà cung cấp</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Các request timeout hoặc HTTP 5xx sau khi gửi lệnh tạo VPS được giữ trạng thái đối soát và giữ khoản thanh toán. Không chạy lại lệnh tạo VPS hoặc hoàn tiền trước khi kiểm tra trực tiếp ở nhà cung cấp.
              </p>
            </div>
            {unknownVps.isLoading ? (
              <p className="text-sm text-muted-foreground">Đang tải...</p>
            ) : ((unknownVps.data as any)?.items ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">Không có VPS đang chờ xác minh.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b bg-muted/40">
                    <tr>
                      {["Order ID", "Khách hàng", "Nhà cung cấp", "Remote ID", "Số tiền", "Cập nhật"].map((x) => (
                        <th key={x} className="px-3 py-2 font-medium">{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {((unknownVps.data as any)?.items ?? []).map((row: any) => (
                      <tr key={row.id} className="border-b last:border-0">
                        <td className="px-3 py-2 font-mono text-xs">{row.id}</td>
                        <td className="px-3 py-2">{row.username || row.email || row.userId}</td>
                        <td className="px-3 py-2">{row.provider || "—"}</td>
                        <td className="px-3 py-2">{row.remoteId || "Chưa xác định"}</td>
                        <td className="px-3 py-2">{Number(row.total || 0).toLocaleString("vi-VN")} đ</td>
                        <td className="px-3 py-2 text-muted-foreground">{date(row.updatedAt || row.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <AdminProvisioningRecoveryClient />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          {tab === "orders" ? (
            orders.isLoading ? (
              <p className="p-6 text-sm text-muted-foreground">Đang tải dữ liệu...</p>
            ) : rows.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">Chưa có dữ liệu.</p>
            ) : (
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="border-b bg-muted/40">
                  <tr>
                    {["Dịch vụ", "Khách hàng", "Sản phẩm / site", "Thanh toán", "Provision", "Cập nhật"].map((x) => (
                      <th key={x} className="px-4 py-3 font-medium">
                        {x}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row: any) => (
                    <tr key={row.id} className="border-b last:border-0">
                      <td className="px-4 py-3 font-medium uppercase">{row.serviceType}</td>
                      <td className="px-4 py-3">{row.username || row.email || row.userId}</td>
                      <td className="px-4 py-3">{row.domainName || row.provider || row.productId || "—"}</td>
                      <td className="px-4 py-3">
                        {row.paymentStatus || row.status}
                        <br />
                        <span className="text-xs text-muted-foreground">
                          {row.total ? `${Number(row.total).toLocaleString("vi-VN")} đ` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3">{row.provisioningState || "—"}</td>
                      <td className="px-4 py-3 text-muted-foreground">{date(row.updatedAt || row.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : jobs.isLoading ? (
            <p className="p-6 text-sm text-muted-foreground">Đang tải dữ liệu...</p>
          ) : rows.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">Chưa có dữ liệu.</p>
          ) : (
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  {["Dịch vụ", "Order ID", "Trạng thái", "Bước cuối", "Lần thử", "Cập nhật"].map((x) => (
                    <th key={x} className="px-4 py-3 font-medium">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row: any) => (
                  <tr key={row.id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium uppercase">{row.serviceType}</td>
                    <td className="px-4 py-3 font-mono text-xs">{row.orderId}</td>
                    <td className="px-4 py-3">{statusLabels[row.status] || row.status}</td>
                    <td className="px-4 py-3">
                      {row.lastStep || "—"}
                      {row.error && <p className="max-w-xs truncate text-xs text-destructive">{row.error}</p>}
                    </td>
                    <td className="px-4 py-3">{row.attempt ?? 0}</td>
                    <td className="px-4 py-3 text-muted-foreground">{date(row.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}

const button = "rounded-md border px-3 py-2 text-sm hover:bg-muted"
const active = "rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground"
function Metric({ label, value, danger = false }: { label: string; value: unknown; danger?: boolean }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${danger ? "text-destructive" : ""}`}>{String(value)}</p>
    </div>
  )
}
