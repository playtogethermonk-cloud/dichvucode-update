"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { ConfirmDialog } from "@/components/confirm-dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Layers,
  Plus,
  Search,
  RotateCcw,
  CalendarDays,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronUp,
  Server,
  Globe,
} from "lucide-react"

type HostingPackageItem = {
  id: string
  legacyId: number
  name: string
  packageName: string
  description?: string
  price?: number
  billingCycle?: string
  diskQuota: number
  diskMb: number
  bandwidthLimit: string
  bandwidthGb: number
  maxSubdomains: string
  maxParkedDomains: string
  maxAddonDomains: string
  language: string
  cpanelModule: string
  ssl?: boolean
  antiDdos?: boolean
  terminal?: boolean
  whmPackage?: string
  whmServerId?: string
  active: boolean
  status: number
  durationCount: number
  usageCount?: number
  usage_count?: number
}

const defaultCreateForm = {
  name: "",
  package_name: "",
  disk_quota: 1024,
  bandwidth_limit: "999999999999990",
  max_subdomains: "unlimited",
  max_parked_domains: "unlimited",
  max_addon_domains: "unlimited",
  language: "vi",
  cpanel_module: "jupiter",
  description: "",
  whm_server_id: "",
  whm_package: "",
  status: 1,
}

export function AdminHostingPackageClient() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  const [showCreate, setShowCreate] = useState(false)
  const [createForm, setCreateForm] = useState(defaultCreateForm)
  const [nameInput, setNameInput] = useState("")
  const [codeInput, setCodeInput] = useState("")
  const [filterName, setFilterName] = useState("")
  const [filterCode, setFilterCode] = useState("")
  const [limit, setLimit] = useState(20)
  const [page, setPage] = useState(1)

  const [deletingPkg, setDeletingPkg] = useState<HostingPackageItem | null>(null)

  // Fetch servers for WHM dropdown
  const serversQuery = useQuery(
    trpc.adminProviderConfig.listHostingServers.queryOptions()
  )
  const servers = (serversQuery.data as any)?.items ?? []

  // Fetch package list
  const listQuery = useQuery(
    trpc.adminServiceCatalog.listHostingPackages.queryOptions({
      keyword: filterName || undefined,
      package_name: filterCode || undefined,
      page,
      limit,
    })
  )

  const packages = ((listQuery.data as any)?.items as HostingPackageItem[] | undefined) ?? []
  const pagination = (listQuery.data as any) ?? {
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
  }

  // Create mutation
  const createMutation = useMutation(
    trpc.adminServiceCatalog.createHostingPackage.mutationOptions({
      onSuccess: () => {
        toast.success("Thêm gói Hosting thành công!")
        setCreateForm(defaultCreateForm)
        setShowCreate(false)
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingPackages.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Thêm gói thất bại")
      },
    })
  )

  // Toggle status mutation
  const toggleMutation = useMutation(
    trpc.adminServiceCatalog.toggleHostingPackageStatus.mutationOptions({
      onSuccess: () => {
        toast.success("Cập nhật trạng thái thành công")
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingPackages.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật trạng thái thất bại")
      },
    })
  )

  // Delete mutation
  const deleteMutation = useMutation(
    trpc.adminServiceCatalog.deleteHostingPackage.mutationOptions({
      onSuccess: () => {
        toast.success("Đã xóa gói Hosting thành công")
        setDeletingPkg(null)
        void queryClient.invalidateQueries({
          queryKey: trpc.adminServiceCatalog.listHostingPackages.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Xóa gói thất bại")
      },
    })
  )

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!createForm.name.trim()) {
      toast.error("Vui lòng nhập tên gói")
      return
    }

    createMutation.mutate({
      name: createForm.name.trim(),
      packageName: createForm.package_name.trim() || undefined,
      diskQuota: Number(createForm.disk_quota) || 1024,
      bandwidthLimit: createForm.bandwidth_limit || "999999999999990",
      maxSubdomains: createForm.max_subdomains || "unlimited",
      maxParkedDomains: createForm.max_parked_domains || "unlimited",
      maxAddonDomains: createForm.max_addon_domains || "unlimited",
      language: createForm.language || "vi",
      cpanelModule: createForm.cpanel_module || "jupiter",
      description: createForm.description.trim() || undefined,
      whmServerId: createForm.whm_server_id || undefined,
      whmPackage: createForm.whm_package.trim() || undefined,
      status: createForm.status,
      active: createForm.status === 1,
    })
  }

  const handleSearch = (e: FormEvent) => {
    e.preventDefault()
    setFilterName(nameInput.trim())
    setFilterCode(codeInput.trim())
    setPage(1)
  }

  const handleResetFilter = () => {
    setNameInput("")
    setCodeInput("")
    setFilterName("")
    setFilterCode("")
    setPage(1)
  }

  const formatQuota = (mb: number) => {
    if (!mb || mb <= 0) return "Không giới hạn"
    if (mb >= 1024) {
      const gb = mb / 1024
      return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`
    }
    return `${mb.toLocaleString("vi-VN")} MB`
  }

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Top Header & Breadcrumb */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
            <Link href="/adminPanel" className="hover:text-foreground">
              Admin
            </Link>
            <span>/</span>
            <span>Hosting</span>
            <span>/</span>
            <span className="text-foreground font-medium">Gói hosting</span>
          </div>
          <h1 className="mt-1 flex items-center gap-2 text-xl sm:text-2xl font-bold tracking-tight">
            <Layers className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" />
            <span>Danh sách gói Hosting</span>
          </h1>
        </div>

        <Button
          onClick={() => setShowCreate((prev) => !prev)}
          className="gap-2 self-start sm:self-auto shrink-0"
        >
          {showCreate ? (
            <>
              <ChevronUp className="h-4 w-4" />
              Đóng form
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Thêm gói
            </>
          )}
        </Button>
      </div>

      {/* Collapsible Create Form */}
      {showCreate && (
        <div className="rounded-lg border bg-card p-5 text-card-foreground shadow-sm">
          <div className="mb-4 border-b pb-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <Plus className="h-5 w-5 text-primary" />
              Thêm gói Hosting cPanel mới
            </h2>
            <p className="text-xs text-muted-foreground">
              Thiết lập thông số gói dịch vụ Hosting đồng bộ với chuẩn cPanel và hệ thống billing
            </p>
          </div>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Tên gói <span className="text-destructive">*</span>
                </label>
                <Input
                  className="mt-1"
                  placeholder="Ví dụ: HOSTING CHEAP 1"
                  required
                  value={createForm.name}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, name: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Mã gói (Package Name cPanel) <span className="text-destructive">*</span>
                </label>
                <Input
                  className="mt-1"
                  placeholder="Ví dụ: cheap1"
                  required
                  value={createForm.package_name}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, package_name: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Dung lượng (MB) <span className="text-destructive">*</span>
                </label>
                <Input
                  type="number"
                  min={100}
                  step={100}
                  className="mt-1"
                  placeholder="1024"
                  required
                  value={createForm.disk_quota}
                  onChange={(e) =>
                    setCreateForm((f) => ({
                      ...f,
                      disk_quota: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Giới hạn băng thông (MB)
                </label>
                <Input
                  className="mt-1"
                  placeholder="999999999999990"
                  value={createForm.bandwidth_limit}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, bandwidth_limit: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Miền phụ tối đa
                </label>
                <Input
                  className="mt-1"
                  placeholder="unlimited hoặc số lượng"
                  value={createForm.max_subdomains}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, max_subdomains: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Tên miền trỏ hướng tối đa
                </label>
                <Input
                  className="mt-1"
                  placeholder="unlimited hoặc số lượng"
                  value={createForm.max_parked_domains}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, max_parked_domains: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Tên miền bổ sung (Addon) tối đa
                </label>
                <Input
                  className="mt-1"
                  placeholder="unlimited hoặc số lượng"
                  value={createForm.max_addon_domains}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, max_addon_domains: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Ngôn ngữ mặc định
                </label>
                <select
className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={createForm.language}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, language: e.target.value }))
                  }
                >
                  <option value="vi">Tiếng Việt (vi)</option>
                  <option value="en">English (en)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Giao diện cPanel Theme
                </label>
                <Input
                  className="mt-1"
                  placeholder="jupiter"
                  value={createForm.cpanel_module}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, cpanel_module: e.target.value }))
                  }
                />
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Máy chủ WHM phụ trách
                </label>
                <select
className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={createForm.whm_server_id}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, whm_server_id: e.target.value }))
                  }
                >
                  <option value="">Máy chủ mặc định (Server đang bật)</option>
                  {servers.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.ip || s.host}) {s.isDefault ? "— Mặc định" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  Trạng thái
                </label>
                <select
className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={createForm.status}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, status: Number(e.target.value) }))
                  }
                >
                  <option value={1}>Hiển thị (Hoạt động)</option>
                  <option value={0}>Tạm ngưng (Ẩn)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Mô tả chi tiết
              </label>
              <textarea
className="mt-1 flex min-h-[70px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="Thông tin thêm về gói, ghi chú cấu hình..."
                value={createForm.description}
                onChange={(e) =>
                  setCreateForm((f) => ({ ...f, description: e.target.value }))
                }
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreate(false)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Đang xử lý..." : "Lưu gói mới"}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Filter and Search Card */}
      <div className="rounded-lg border bg-card p-4 text-card-foreground shadow-sm">
        <div className="mb-3 border-b pb-2">
          <h2 className="text-sm font-semibold tracking-wide uppercase text-muted-foreground">
            Bộ lọc danh sách gói
          </h2>
        </div>

        <form
          onSubmit={handleSearch}
          className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"
        >
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Tên gói
              </label>
              <Input
                className="mt-1"
                placeholder="Tìm theo tên gói..."
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
              />
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground">
                Mã gói
              </label>
              <Input
                className="mt-1"
                placeholder="Tìm theo mã gói..."
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
              />
            </div>

            <div className="flex items-end gap-2">
              <Button type="submit" className="gap-1.5 flex-1">
                <Search className="h-4 w-4" />
                Tìm kiếm
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleResetFilter}
                className="gap-1.5"
              >
                <RotateCcw className="h-4 w-4" />
                Bỏ lọc
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end text-xs text-muted-foreground">
            <span>Hiển thị:</span>
            <select
              className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value))
                setPage(1)
              }}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
        </form>
      </div>

      {/* Packages Table Card */}
      <div className="rounded-lg border bg-card text-card-foreground shadow-sm overflow-hidden w-full max-w-full min-w-0">
        <div className="p-4 border-b">
          <h2 className="text-base font-semibold">DANH SÁCH GÓI HOSTING</h2>
        </div>

        <div className="w-full overflow-x-auto">
          <Table className="min-w-[700px]">
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="w-[200px]">Tên gói</TableHead>
                <TableHead>Mã gói</TableHead>
                <TableHead>Dung lượng</TableHead>
                <TableHead>Thống kê</TableHead>
                <TableHead className="text-center">Trạng thái</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listQuery.isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                    Đang tải danh sách gói...
                  </TableCell>
                </TableRow>
              ) : packages.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                    Không tìm thấy gói Hosting nào phù hợp.
                  </TableCell>
                </TableRow>
              ) : (
                packages.map((pkg) => {
                  const isActive = (pkg.status ?? (pkg.active ? 1 : 0)) === 1
                  const targetId = pkg.legacyId || pkg.id

                  return (
                    <TableRow key={pkg.id}>
                      <TableCell className="font-medium">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-foreground">
                            {pkg.name}
                          </span>
                          {pkg.whmPackage && (
                            <span className="text-xs text-muted-foreground">
                              WHM: {pkg.whmPackage}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
<span className="inline-flex items-center rounded-md bg-secondary/80 px-2 py-0.5 text-xs font-mono font-medium text-secondary-foreground">
                          {pkg.packageName || "—"}
                        </span>
                      </TableCell>

                      <TableCell className="text-sm font-medium">
                        {formatQuota(pkg.diskQuota || pkg.diskMb)}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-foreground">
                            {pkg.usageCount ?? pkg.usage_count ?? 0}
                          </span>
                          <span className="text-xs text-muted-foreground">khách hàng</span>
                        </div>
                      </TableCell>

                      <TableCell className="text-center">
                        <div className="flex items-center justify-center">
                          <Switch
                            checked={isActive}
                            disabled={toggleMutation.isPending}
                            onCheckedChange={(checked) =>
                              toggleMutation.mutate({
                                id: pkg.id,
                                status: checked ? 1 : 0,
                              })
                            }
                          />
                        </div>
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Button Thời hạn */}
                          <Link href={`/adminPanel/hosting/package/duration/${targetId}`}>
                            <Button
                              variant="outline"
                              size="sm"
className="h-8 gap-1 border-blue-500/30 text-blue-600 hover:bg-blue-50 hover:text-blue-700 dark:text-blue-400 dark:hover:bg-blue-950/50"
                            >
                              <CalendarDays className="h-3.5 w-3.5" />
                              Thời hạn
                            </Button>
                          </Link>

                          {/* Button Edit */}
                          <Link href={`/adminPanel/hosting/package/edit/${targetId}`}>
                            <Button
                              variant="outline"
                              size="sm"
className="h-8 gap-1 border-amber-500/30 text-amber-600 hover:bg-amber-50 hover:text-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Sửa
                            </Button>
                          </Link>

                          {/* Button Delete */}
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-destructive/30 text-destructive hover:bg-destructive/10"
                            onClick={() => setDeletingPkg(pkg)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Xóa
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Footer */}
        {pagination.total > 0 && (
          <div className="flex flex-col gap-2 p-4 border-t sm:flex-row sm:items-center sm:justify-between text-xs text-muted-foreground">
            <div>
              Hiển thị {(pagination.page - 1) * pagination.limit + 1} -{" "}
              {Math.min(pagination.page * pagination.limit, pagination.total)} trong tổng số{" "}
              <strong className="text-foreground">{pagination.total}</strong> kết quả
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Trước
              </Button>

              <span className="px-2">
                Trang {pagination.page} / {pagination.totalPages || 1}
              </span>

              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Sau
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        open={!!deletingPkg}
        onOpenChange={(open) => !open && setDeletingPkg(null)}
        title="Xác nhận xóa gói Hosting"
description={`Bạn có chắc chắn muốn xóa gói "${deletingPkg?.name}" (${deletingPkg?.packageName})? Hành động này sẽ đồng thời xóa toàn bộ các thời hạn giá liên quan.`}
        confirmText="Xác nhận xóa"
        variant="destructive"
        onConfirm={() => {
          if (deletingPkg) {
            deleteMutation.mutate({ id: deletingPkg.id })
          }
        }}
      />
    </div>
  )
}
