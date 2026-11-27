"use client"

import { useState, useTransition, type FormEvent } from "react"
import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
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
  Trash2,
  Pencil,
  RotateCcw,
  Server,
  Loader2,
} from "lucide-react"

export function AdminHostingServerClient() {
  const api = useTRPC()
  const queryClient = useQueryClient()
  const [, startTransition] = useTransition()

  // Collapsible add server card state
  const [open, setOpen] = useState(false)
  const [createForm, setCreateForm] = useState({
    ip: "",
    username: "",
    password: "",
  })

  // Filter & Pagination state
  const [ipFilter, setIpFilter] = useState("")
  const [usernameFilter, setUsernameFilter] = useState("")
  const [createGettime, setCreateGettime] = useState("")
  const [appliedFilters, setAppliedFilters] = useState<{
    ip?: string
    username?: string
    createGettime?: string
  }>({})

  const [limit, setLimit] = useState(10)
  const [page, setPage] = useState(1)
  const [shortByDate, setShortByDate] = useState("")

  // Fetch servers query
  const serversQuery = useQuery({
    ...api.adminProviderConfig.listHostingServers.queryOptions({
      ip: appliedFilters.ip || undefined,
      username: appliedFilters.username || undefined,
      createGettime: appliedFilters.createGettime || undefined,
      shortByDate: shortByDate || undefined,
      page,
      limit,
    }),
    refetchOnWindowFocus: false,
  })

  // Mutations
  const createMutation = useMutation(
    api.adminProviderConfig.createHostingServer.mutationOptions({
      onSuccess: (data) => {
        toast.success(data.msg || "Đã thêm máy chủ")
        setCreateForm({ ip: "", username: "", password: "" })
        setOpen(false)
        void queryClient.invalidateQueries({
          queryKey: api.adminProviderConfig.listHostingServers.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Thêm thất bại")
      },
    })
  )

  const toggleMutation = useMutation(
    api.adminProviderConfig.toggleHostingServerStatus.mutationOptions({
      onSuccess: (data) => {
        toast.success(data.msg)
        void queryClient.invalidateQueries({
          queryKey: api.adminProviderConfig.listHostingServers.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Cập nhật trạng thái thất bại")
      },
    })
  )

  const deleteMutation = useMutation(
    api.adminProviderConfig.deleteHostingServer.mutationOptions({
      onSuccess: (data) => {
        toast.success(data.msg || "Đã xóa máy chủ")
        void queryClient.invalidateQueries({
          queryKey: api.adminProviderConfig.listHostingServers.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Xóa thất bại")
      },
    })
  )

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!createForm.ip.trim() || !createForm.username.trim() || !createForm.password.trim()) {
      toast.error("Vui lòng nhập đủ IP máy chủ, tài khoản và mật khẩu")
      return
    }
    createMutation.mutate({
      ip: createForm.ip.trim(),
      username: createForm.username.trim(),
      password: createForm.password.trim(),
      status: 1, // mặc định bật hoặc tuân theo quy tắc
    })
  }

  const handleFilterSubmit = (e: FormEvent) => {
    e.preventDefault()
    setPage(1)
    setAppliedFilters({
      ip: ipFilter.trim() || undefined,
      username: usernameFilter.trim() || undefined,
      createGettime: createGettime.trim() || undefined,
    })
  }

  const handleResetFilter = () => {
    setIpFilter("")
    setUsernameFilter("")
    setCreateGettime("")
    setShortByDate("")
    setPage(1)
    setAppliedFilters({})
  }

  const handleToggleStatus = (id: string, nextStatus: number) => {
    toggleMutation.mutate({ id, status: nextStatus })
  }

  const handleDelete = (id: string) => {
    const confirmed = window.confirm(`Bạn có đồng ý xóa mục ID ${id} này không ?`)
    if (!confirmed) return
    deleteMutation.mutate({ id })
  }

  const items = serversQuery.data?.items ?? []
  const total = serversQuery.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / limit))

  return (
    <div className="space-y-6">
      {/* Page Header matching vnhost.vn */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2.5 text-foreground">
          <Layers className="h-6 w-6 text-primary" />
          Danh sách máy chủ
        </h1>
        <div className="text-right">
          <Button
            type="button"
            id="open-card-hide"
            size="sm"
            onClick={() => setOpen(!open)}
            className="gap-2 font-medium"
          >
            <Plus className="h-4 w-4" />
            Thêm máy chủ mới
          </Button>
        </div>
      </div>

      {/* Collapsible Card "Thêm máy chủ mới" */}
      {open && (
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
          <div className="p-6">
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold">
                    IP máy chủ:<span className="text-destructive ml-1">*</span>
                  </label>
                  <Input
                    type="text"
                    name="ip"
                    placeholder="IP máy chủ"
                    required
                    value={createForm.ip}
                    onChange={(e) => setCreateForm((f) => ({ ...f, ip: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold">
                    Tài khoản:<span className="text-destructive ml-1">*</span>
                  </label>
                  <Input
                    type="text"
                    name="username"
                    placeholder="Tài khoản"
                    required
                    value={createForm.username}
                    onChange={(e) => setCreateForm((f) => ({ ...f, username: e.target.value }))}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold">
                    Mật khẩu:<span className="text-destructive ml-1">*</span>
                  </label>
                  <Input
                    type="password"
                    name="password"
                    placeholder="Mật khẩu"
                    required
                    value={createForm.password}
                    onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                  />
                </div>
              </div>

              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="gap-2 font-medium"
                >
                  {createMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  Thêm ngay
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Card "DANH SÁCH MÁY CHỦ" */}
      <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
        <div className="border-b px-6 py-4 flex items-center justify-between">
          <h2 className="text-base font-bold uppercase tracking-wider text-foreground">
            DANH SÁCH MÁY CHỦ
          </h2>
        </div>

        <div className="p-6 space-y-5">
          {/* Filter form */}
          <form onSubmit={handleFilterSubmit} className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-full sm:w-48">
                <Input
                  className="h-9 text-sm"
                  name="ip"
                  placeholder="IP máy chủ"
                  value={ipFilter}
                  onChange={(e) => setIpFilter(e.target.value)}
                />
              </div>
              <div className="w-full sm:w-48">
                <Input
                  className="h-9 text-sm"
                  name="username"
                  placeholder="Tài khoản"
                  value={usernameFilter}
                  onChange={(e) => setUsernameFilter(e.target.value)}
                />
              </div>
              <div className="w-full sm:w-56">
                <Input
                  className="h-9 text-sm"
                  id="daterange"
                  name="create_gettime"
                  placeholder="Chọn thời gian"
                  value={createGettime}
                  onChange={(e) => setCreateGettime(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" className="h-9 gap-1.5 font-medium">
                  <Search className="h-3.5 w-3.5" />
                  Tìm kiếm
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleResetFilter}
                  className="h-9 gap-1.5 font-medium"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Bỏ lọc
                </Button>
              </div>
            </div>

            {/* Top filter: Show & Short by Date */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-muted-foreground whitespace-nowrap">
                  Show :
                </label>
                <select
                  className="h-8 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value))
                    setPage(1)
                  }}
                >
                  {[5, 10, 20, 50, 100, 500, 1000].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-muted-foreground whitespace-nowrap">
                  Short by Date:
                </label>
                <select
                  className="h-8 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  value={shortByDate}
                  onChange={(e) => {
                    setShortByDate(e.target.value)
                    setPage(1)
                  }}
                >
                  <option value="">Tất cả</option>
                  <option value="1">Hôm nay</option>
                  <option value="2">Tuần này</option>
                  <option value="3">Tháng này</option>
                </select>
              </div>
            </div>
          </form>

          {/* Table */}
          <div className="rounded-lg border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="font-bold">IP máy chủ</TableHead>
                  <TableHead className="font-bold">Tài khoản</TableHead>
                  <TableHead className="font-bold text-center w-28">Trạng thái</TableHead>
                  <TableHead className="font-bold text-right w-44">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {serversQuery.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                      <div className="flex items-center justify-center gap-2">
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>Đang tải danh sách máy chủ...</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="h-32 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Server className="h-8 w-8 text-muted-foreground/40" />
                        <span>Chưa có máy chủ nào. Bấm &quot;Thêm máy chủ mới&quot; để thiết lập.</span>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((r) => (
                    <TableRow key={r.id} className="hover:bg-muted/40 transition-colors">
                      <TableCell className="font-mono font-medium text-sm">
                        {r.ip}
                      </TableCell>
                      <TableCell className="font-medium text-sm">
                        {r.username}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="inline-flex items-center justify-center">
                          <Switch
                            checked={r.status === 1}
                            disabled={toggleMutation.isPending}
                            onCheckedChange={(checked) =>
                              handleToggleStatus(r.id, checked ? 1 : 0)
                            }
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Link href={`/adminPanel/hosting/server/edit/${r.id}`}>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2.5 gap-1 text-cyan-600 hover:text-cyan-700 hover:bg-cyan-50 dark:hover:bg-cyan-950/30"
                              title="Chỉnh sửa"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                          </Link>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={deleteMutation.isPending}
                            onClick={() => handleDelete(r.id)}
                            className="h-8 px-2.5 gap-1 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            title="Xóa"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination info and buttons matching vnhost.vn */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <p className="text-sm text-muted-foreground">
              Showing {Math.min(items.length, limit)} of {new Intl.NumberFormat("vi-VN").format(total)} Results
            </p>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ‹
              </Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                <Button
                  key={n}
                  variant={n === page ? "default" : "outline"}
                  size="sm"
                  className="h-8 min-w-[2rem] px-2"
                  onClick={() => setPage(n)}
                >
                  {n}
                </Button>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-8 p-0"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                ›
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
