"use client"

import * as React from "react"
import { useState, useMemo } from "react"
import Link from "next/link"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/components/ui/toast"
import { IconUsers } from "@/components/icons"

function formatMoney(n: number | null | undefined): string {
  const num = Number(n)
  return new Intl.NumberFormat("vi-VN").format(Number.isFinite(num) ? num : 0) + "đ"
}

export function AdminUsersClient() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [keyword, setKeyword] = useState("")
  const [bannedFilter, setBannedFilter] = useState<number | undefined>(undefined)
  const [adminFilter, setAdminFilter] = useState<number | undefined>(undefined)
  const [sortField, setSortField] = useState<"createdAt" | "money" | "totalMoney" | "username">("createdAt")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")

  // Selected user for balance dialog
  const [adjustingUser, setAdjustingUser] = useState<any | null>(null)
  const [resettingUser, setResettingUser] = useState<any | null>(null)
  const [newPassword, setNewPassword] = useState("")

  const { data: stats } = useQuery(trpc.adminUser.stats.queryOptions())
  const { data: listData, isLoading, refetch } = useQuery(
    trpc.adminUser.list.queryOptions({
      page,
      limit,
      keyword: keyword.trim() || undefined,
      banned: bannedFilter,
      admin: adminFilter,
      sortField,
      sortDir,
    })
  )

  const toggleBanMutation = useMutation({
    ...trpc.adminUser.setBanned.mutationOptions(),
    onSuccess: () => {
      toast.success("Đã cập nhật trạng thái người dùng")
      queryClient.invalidateQueries({ queryKey: trpc.adminUser.list.queryKey() })
      queryClient.invalidateQueries({ queryKey: trpc.adminUser.stats.queryKey() })
    },
    onError: (err: any) => toast.error(err.message || "Lỗi thao tác"),
  })

  const resetPasswordMutation = useMutation({
    ...trpc.adminUser.resetPassword.mutationOptions(),
    onSuccess: () => {
      toast.success("Đổi mật khẩu thành công")
      setResettingUser(null)
      setNewPassword("")
    },
    onError: (err: any) => toast.error(err.message || "Lỗi đổi mật khẩu"),
  })

  const statCards = [
    { label: "Tổng người dùng", value: stats?.totalAll ?? 0, color: "text-blue-500", bg: "bg-blue-500/10" },
    { label: "Đang hoạt động", value: stats?.totalActive ?? 0, color: "text-emerald-500", bg: "bg-emerald-500/10" },
    { label: "Bị khóa", value: stats?.totalBanned ?? 0, color: "text-rose-500", bg: "bg-rose-500/10" },
    { label: "Mới hôm nay", value: stats?.totalToday ?? 0, color: "text-amber-500", bg: "bg-amber-500/10" },
    { label: "Đang online", value: stats?.totalOnline ?? 0, color: "text-teal-500", bg: "bg-teal-500/10" },
    { label: "Quản trị viên", value: stats?.totalAdmin ?? 0, color: "text-purple-500", bg: "bg-purple-500/10" },
    { label: "Tổng số dư", value: formatMoney(stats?.totalBalance ?? 0), color: "text-indigo-500", bg: "bg-indigo-500/10" },
    { label: "Tổng đã chi", value: formatMoney(stats?.totalSpent ?? 0), color: "text-orange-500", bg: "bg-orange-500/10" },
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <nav className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Link href="/adminPanel/dashboard" className="hover:text-foreground transition-colors">Admin</Link>
          <ChevronRight />
          <span className="text-foreground">Khách hàng</span>
        </nav>
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-600">
            <IconUsers size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Khách hàng</h1>
            <p className="text-sm text-muted-foreground">
              Quản lý thành viên · cộng/trừ tiền · phân quyền · khóa tài khoản.
            </p>
          </div>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {statCards.map((s, i) => (
          <div key={i} className="rounded-lg border bg-card p-3.5 relative overflow-hidden">
            <div className="flex items-center gap-3">
              <div className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${s.bg} ${s.color} font-bold text-sm`}>
                #
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-muted-foreground text-[10px] truncate font-bold uppercase tracking-wider mb-0.5">{s.label}</p>
                <p className="text-foreground max-w-full truncate text-lg font-bold tabular-nums leading-tight">
                  {typeof s.value === "number" ? s.value.toLocaleString("vi-VN") : s.value}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Filter and search bar */}
      <div className="rounded-xl border bg-card p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <SearchIcon />
            <Input
              value={keyword}
              onChange={(e) => {
                setKeyword(e.target.value)
                setPage(1)
              }}
              placeholder="Tìm kiếm username, email, họ tên..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bannedFilter === undefined ? "all" : bannedFilter}
              onChange={(e) => {
                setBannedFilter(e.target.value === "all" ? undefined : Number(e.target.value))
                setPage(1)
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="0">Đang hoạt động</option>
              <option value="1">Bị khóa</option>
            </select>

            <select
              value={adminFilter === undefined ? "all" : adminFilter}
              onChange={(e) => {
                setAdminFilter(e.target.value === "all" ? undefined : Number(e.target.value))
                setPage(1)
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="all">Tất cả vai trò</option>
              <option value="0">Thành viên</option>
              <option value="1">Quản trị viên</option>
            </select>

            <select
              value={`${sortField}-${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split("-") as [any, any]
                setSortField(f)
                setSortDir(d)
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-xs"
            >
              <option value="createdAt-desc">Mới nhất</option>
              <option value="createdAt-asc">Cũ nhất</option>
              <option value="money-desc">Số dư cao nhất</option>
              <option value="totalMoney-desc">Tổng nạp cao nhất</option>
            </select>
          </div>
        </div>

        {/* User list table */}
        <div className="rounded-lg border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">#</TableHead>
                <TableHead>Thành viên</TableHead>
                <TableHead>Số dư</TableHead>
                <TableHead>Tổng nạp</TableHead>
                <TableHead>Vai trò</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Ngày tạo</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-32 text-center text-sm text-muted-foreground">
                    Đang tải danh sách người dùng...
                  </TableCell>
                </TableRow>
              ) : listData?.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="h-32 text-center text-sm text-muted-foreground">
                    Không tìm thấy người dùng phù hợp.
                  </TableCell>
                </TableRow>
              ) : (
                listData?.items.map((u, i) => (
                  <TableRow key={u.id}>
                    <TableCell className="text-xs text-muted-foreground font-mono">
                      {(page - 1) * limit + i + 1}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div className="size-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs uppercase shrink-0">
                          {u.username.slice(0, 2)}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/adminPanel/users/${u.id}`}
                            className="font-semibold text-sm hover:underline block truncate"
                          >
                            {u.username}
                          </Link>
                          <p className="text-xs text-muted-foreground truncate">{u.email || u.fullname || "Chưa có email"}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono font-semibold text-emerald-600 text-sm">
                      {formatMoney(u.money)}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {formatMoney(u.totalMoney)}
                    </TableCell>
                    <TableCell>
                      {u.admin === 1 ? (
                        <Badge variant="destructive" className="text-[10px]">Admin</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">Member</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {u.banned === 1 ? (
                        <Badge variant="outline" className="text-rose-500 border-rose-500/30 bg-rose-500/10 text-[10px]">Đã khóa</Badge>
                      ) : (
                        <Badge variant="outline" className="text-emerald-600 border-emerald-500/30 bg-emerald-500/10 text-[10px]">Hoạt động</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString("vi-VN") : "—"}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs font-medium gap-1"
                          onClick={() => setAdjustingUser(u)}
                        >
                          <CoinIcon />
                          Tiền
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs font-medium"
                          onClick={() => setResettingUser(u)}
                        >
                          Đổi pass
                        </Button>
                        <Button
                          size="sm"
                          variant={u.banned === 1 ? "default" : "destructive"}
                          className="h-7 text-xs font-medium"
                          disabled={toggleBanMutation.isPending}
                          onClick={() => toggleBanMutation.mutate({ id: u.id, banned: u.banned === 1 ? 0 : 1 })}
                        >
                          {u.banned === 1 ? "Mở khóa" : "Khóa"}
                        </Button>
                        <Link href={`/adminPanel/users/${u.id}`}>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="Chi tiết">
                            <EyeIcon />
                          </Button>
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {listData && listData.totalPages > 1 && (
          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-muted-foreground">
              Hiển thị {(page - 1) * limit + 1} - {Math.min(page * limit, listData.total)} trên tổng số {listData.total} người dùng
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Trước
              </Button>
              <span className="text-xs font-medium px-2">
                Trang {page} / {listData.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= listData.totalPages}
                onClick={() => setPage((p) => Math.min(listData.totalPages, p + 1))}
              >
                Sau
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Balance Dialog */}
      {adjustingUser && (
        <BalanceDialog
          user={adjustingUser}
          onClose={() => setAdjustingUser(null)}
          onSaved={() => {
            queryClient.invalidateQueries({ queryKey: trpc.adminUser.list.queryKey() })
            queryClient.invalidateQueries({ queryKey: trpc.adminUser.stats.queryKey() })
          }}
        />
      )}

      {/* Reset Password Dialog */}
      {resettingUser && (
        <Dialog open onOpenChange={(o) => !o && setResettingUser(null)}>
          <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Đổi mật khẩu người dùng</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <p className="text-xs text-muted-foreground">
                Tài khoản: <b className="text-foreground">{resettingUser.username}</b>
              </p>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Mật khẩu mới</label>
                <Input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Nhập mật khẩu mới (tối thiểu 6 ký tự)..."
                />
              </div>
            </div>
            <DialogFooter className="flex-row gap-2 sm:justify-end">
              <Button variant="outline" onClick={() => setResettingUser(null)} disabled={resetPasswordMutation.isPending}>
                Hủy
              </Button>
              <Button
                onClick={() => {
                  if (newPassword.trim().length < 6) {
                    return toast.error("Mật khẩu phải tối thiểu 6 ký tự")
                  }
                  resetPasswordMutation.mutate({ id: resettingUser.id, password: newPassword.trim() })
                }}
                disabled={resetPasswordMutation.isPending}
              >
                {resetPasswordMutation.isPending ? "Đang xử lý..." : "Cập nhật mật khẩu"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

export function BalanceDialog({
  user,
  onClose,
  onSaved,
}: {
  user: any
  onClose: () => void
  onSaved: () => void
}) {
  const trpc = useTRPC()
  const [mode, setMode] = useState<"add" | "subtract">("add")
  const [amount, setAmount] = useState<number>(0)
  const [content, setContent] = useState("")
  const [addToTotalDeposit, setAddToTotalDeposit] = useState(true)

  const mut = useMutation({
    ...trpc.adminUser.adjustBalance.mutationOptions(),
    onSuccess: (res: any) => {
      toast.success(`Số dư mới: ${new Intl.NumberFormat("vi-VN").format(res.moneyAfter)}đ`)
      onSaved()
      onClose()
    },
    onError: (err: any) => toast.error(err.message || "Thao tác thất bại"),
  })

  function handleSubmit() {
    if (!content.trim()) return toast.error("Vui lòng nhập lý do")
    if (amount <= 0) return toast.error("Số tiền phải > 0")
    mut.mutate({
      id: user.id,
      amount: mode === "add" ? amount : -amount,
      content: content.trim(),
      addToTotalDeposit: mode === "add" ? addToTotalDeposit : false,
    })
  }

  const QUICK = [10000, 50000, 100000, 500000, 1000000]

  return (
    <Dialog open onOpenChange={(o) => !o && !mut.isPending && onClose()}>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md">
        <DialogHeader className="min-w-0">
          <DialogTitle className="flex flex-col gap-1">
            <span className="text-base font-semibold">Điều chỉnh số dư</span>
            <span className="text-[13px] font-normal text-muted-foreground truncate">
              {user.username} · Hiện tại: <b className="font-mono text-foreground">{new Intl.NumberFormat("vi-VN").format(user.money ?? 0)}đ</b>
            </span>
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/30 p-1 h-10">
            <button
              type="button"
              onClick={() => setMode("add")}
              className={`rounded-sm text-sm font-bold transition-all ${mode === "add" ? "bg-emerald-500 text-white shadow-sm" : "text-muted-foreground"}`}
            >
              + Cộng
            </button>
            <button
              type="button"
              onClick={() => setMode("subtract")}
              className={`rounded-sm text-sm font-bold transition-all ${mode === "subtract" ? "bg-rose-500 text-white shadow-sm" : "text-muted-foreground"}`}
            >
              − Trừ
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Số tiền (đ) <span className="text-rose-500">*</span></label>
            <input
              type="number"
              min={0}
              value={amount === 0 ? "" : amount}
              onChange={(e) => setAmount(Number(e.target.value) || 0)}
              placeholder="Nhập số tiền..."
className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-bold tabular-nums outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK.map((q) => (
                <Button key={q} type="button" size="xs" variant="outline" onClick={() => setAmount((p) => p + q)}>
                  +{(q / 1000).toLocaleString("vi-VN")}k
                </Button>
              ))}
              <Button type="button" size="xs" variant="destructive" onClick={() => setAmount(0)}>
                Reset
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Lý do <span className="text-rose-500">*</span></label>
            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="VD: Hoàn tiền giao dịch lỗi #1234"
className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
            />
          </div>

          {mode === "add" && (
            <div className="flex items-center justify-between rounded-md border p-2.5 bg-muted/20">
              <label htmlFor="addToTotalDeposit" className="text-xs font-semibold cursor-pointer">
                Cộng vào tổng nạp (Total Deposit)
                <span className="block text-[11px] font-normal text-muted-foreground">Tính vào tổng nạp tích lũy thăng hạng VIP / Đại lý</span>
              </label>
              <input
                id="addToTotalDeposit"
                type="checkbox"
                checked={addToTotalDeposit}
                onChange={(e) => setAddToTotalDeposit(e.target.checked)}
                className="size-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
            </div>
          )}

          {amount > 0 && (
<div className={`rounded-md border-2 p-3 text-center ${mode === "add" ? "border-emerald-500/30 bg-emerald-500/5" : "border-rose-500/30 bg-rose-500/5"}`}>
              <p className="text-[11px] text-muted-foreground mb-1">Số dư sau khi {mode === "add" ? "cộng" : "trừ"}</p>
              <p className={`text-lg font-bold tabular-nums ${mode === "add" ? "text-emerald-600" : "text-rose-600"}`}>
                {new Intl.NumberFormat("vi-VN").format((user.money ?? 0) + (mode === "add" ? amount : -amount))}đ
              </p>
            </div>
          )}
        </div>
        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={mut.isPending}>Hủy</Button>
          <Button
            onClick={handleSubmit}
            disabled={mut.isPending || amount <= 0}
            className={`${mode === "add" ? "bg-emerald-500 hover:bg-emerald-600" : "bg-rose-500 hover:bg-rose-600"} text-white`}
          >
            {mut.isPending ? "Đang xử lý..." : "Xác nhận"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ChevronRight() {
  return (
<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted-foreground/50">
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}

function SearchIcon() {
  return (
<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.34-4.34" />
    </svg>
  )
}

function CoinIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" />
      <path d="M12 18V6" />
    </svg>
  )
}

function EyeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}
