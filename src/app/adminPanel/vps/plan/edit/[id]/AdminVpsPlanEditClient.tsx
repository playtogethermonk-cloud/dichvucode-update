"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { toast } from "@/components/ui/toast"
import { Layers, Loader2, AlertCircle } from "lucide-react"

interface Props {
  id: string
}

function dateTime(value: unknown): string {
  if (!value) return ""
  try {
    const d = new Date(value as any)
    if (Number.isNaN(d.getTime())) return String(value)
    return new Intl.DateTimeFormat("vi-VN", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(d)
  } catch {
    return String(value)
  }
}

export function AdminVpsPlanEditClient({ id }: Props) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const trpc = useTRPC()

  const { data, isLoading, isError, error } = useQuery({
    ...trpc.adminServiceCatalog.getVpsPlan.queryOptions({ id }),
    retry: 1,
  })

  const [values, setValues] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<string>("1")
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    if (data && !initialized) {
      const initialPrices: Record<string, string> = {}
      if (data.sale && typeof data.sale === "object") {
        for (const [cycle, item] of Object.entries(data.sale as Record<string, any>)) {
          initialPrices[cycle] = String(item?.amount ?? "")
        }
      }
      setValues(initialPrices)
      setStatus(String(data.status ?? "1"))
      setInitialized(true)
    }
  }, [data, initialized])

  const updateMutation = useMutation({
    ...trpc.adminServiceCatalog.updateVpsPlanPricing.mutationOptions(),
    onSuccess: () => {
      toast.success("Lưu thành công !")
      queryClient.invalidateQueries({
        queryKey: trpc.adminServiceCatalog.listVpsPlans.queryKey(),
      })
      queryClient.invalidateQueries({
        queryKey: trpc.adminServiceCatalog.getVpsPlan.queryKey({ id }),
      })
      router.push("/adminPanel/vps/plan")
    },
    onError: (err: any) => {
      toast.error(err?.message || "Cập nhật gói VPS thất bại")
    },
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    updateMutation.mutate({
      id,
      status,
      prices: values,
    })
  }

  if (isLoading) {
    return (
      <div className="container-fluid py-12 flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Đang tải thông tin gói VPS #{id}...</p>
      </div>
    )
  }

  if (isError || !data) {
    return (
      <div className="container-fluid py-8">
        <div className="card custom-card rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
          <AlertCircle className="h-10 w-10 text-destructive mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-destructive">Không thể tải thông tin gói VPS</h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
            {error?.message || `Không tìm thấy gói VPS với ID: ${id}`}
          </p>
          <div className="mt-4">
            <Link
              href="/adminPanel/vps/plan"
              className="btn btn-danger inline-flex items-center justify-center px-4 py-2 rounded-md bg-red-600 text-white font-medium text-sm"
            >
              Quay lại danh sách
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const pricing = (data.pricing || {}) as Record<string, any>
  const sale = (data.sale || {}) as Record<string, any>
  const row = (data.row || {}) as Record<string, any>
  const busy = updateMutation.isPending

  return (
    <div className="container-fluid w-full px-0 sm:px-2">
<div className="d-md-flex d-block align-items-center justify-content-between my-4 page-header-breadcrumb flex flex-wrap items-center justify-between gap-2">
        <h1 className="page-name fw-semibold fs-18 mb-0 text-lg font-semibold text-foreground flex items-center gap-2">
          <Layers className="h-5 w-5 text-primary" />
          Chỉnh sửa gói VPS
        </h1>
      </div>
      <div className="row">
        <div className="col-lg-12 w-full">
          <div className="card custom-card rounded-lg border border-border bg-card text-card-foreground shadow-sm mb-6">
            <div className="card-header d-flex align-items-center flex items-center border-b border-border px-5 py-4">
              <h5 className="card-title mb-0 flex-grow-1 text-sm md:text-base font-bold tracking-wide uppercase text-foreground">
                CHỈNH SỬA GÓI VPS - #{String(row.legacyId || row.id || id)}
              </h5>
            </div>
            <form onSubmit={submit} encType="multipart/form-data">
              <div className="card-body p-5">
                <div className="row clearfix">
                  <b className="text-danger text-red-600 dark:text-red-500 font-bold block mb-3 text-sm">Giá gốc</b>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                    {Object.entries(pricing).map(([key, item]) => (
                      <div className="col-sm-3 mb-2" key={key}>
                        <label htmlFor={`base-${key}`} className="block text-xs font-semibold text-muted-foreground mb-1.5">
                          {item.billing_cycle || key}
                        </label>
                        <div className="form-group">
                          <div className="form-line">
                            <input
                              id={`base-${key}`}
                              type="text"
className="form-control w-full h-10 px-3 text-sm rounded-md border border-input bg-muted/60 text-muted-foreground font-medium cursor-not-allowed"
                              value={String(item.amount ?? "")}
                              disabled
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <b className="text-primary text-blue-600 dark:text-blue-400 font-bold block mb-3 text-sm">Giá bán</b>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                    {Object.entries(sale).map(([key, item]) => (
                      <div className="col-sm-3 mb-2" key={key}>
                        <label htmlFor={`sale-${key}`} className="block text-xs font-semibold text-foreground mb-1.5">
                          {item.billing_cycle || key}
                        </label>
                        <div className="form-group">
                          <div className="form-line">
                            <input
                              id={`sale-${key}`}
                              type="text"
className="form-control w-full h-10 px-3 text-sm rounded-md border border-input bg-background text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary/50"
                              name={key}
                              value={values[key] ?? ""}
                              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="row grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-border">
                  <div className="col-sm-4 mb-2">
                    <label htmlFor="status" className="block text-xs font-semibold text-foreground mb-1.5">
                      Trạng thái:
                    </label>
                    <select
                      id="status"
                      name="status"
className="form-control w-full h-10 px-3 text-sm rounded-md border border-input bg-background text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary/50"
                      required
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="1">Hoạt động</option>
                      <option value="0">Tạm dừng</option>
                    </select>
                  </div>

                  <div className="col-sm-4 mb-2">
                    <label className="block text-xs font-semibold text-foreground mb-1.5">Ngày tạo:</label>
                    <div className="form-group">
                      <div className="form-line">
                        <input
                          name="start_date"
                          type="text"
className="form-control w-full h-10 px-3 text-sm rounded-md border border-input bg-muted/60 text-muted-foreground font-medium cursor-not-allowed"
                          value={dateTime(row.created_at || data.created_at)}
                          disabled
                        />
                      </div>
                    </div>
                  </div>

                  <div className="col-sm-4 mb-2">
                    <label className="block text-xs font-semibold text-foreground mb-1.5">Cập nhật:</label>
                    <div className="form-group">
                      <div className="form-line">
                        <input
                          name="end_date"
                          type="text"
className="form-control w-full h-10 px-3 text-sm rounded-md border border-input bg-muted/60 text-muted-foreground font-medium cursor-not-allowed"
                          value={dateTime(row.updated_at || data.updated_at)}
                          disabled
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card-footer flex items-center justify-between border-t border-border bg-muted/20 px-5 py-4">
                <Link
                  href="/adminPanel/vps/plan"
className="btn btn-danger waves-effect inline-flex items-center justify-center rounded-md bg-red-600 hover:bg-red-700 text-white font-bold text-xs uppercase px-5 py-2.5 transition-colors shadow-sm"
                >
                  QUAY LẠI
                </Link>
                <button
                  type="submit"
                  name="updatePlan"
className="btn btn-success inline-flex items-center justify-center rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase px-6 py-2.5 transition-colors shadow-sm disabled:opacity-50"
                  disabled={busy}
                >
                  {busy ? "ĐANG LƯU…" : "LƯU NGAY"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
