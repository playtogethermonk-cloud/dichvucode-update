"use client"


import Link from "next/link"
import { useBulkSelect } from "@/hooks/use-bulk-select"
import { BulkActionBar, BulkSelectHead, BulkSelectCell } from "@/components/admin/bulk-action-bar"
import { useEffect, useState, useMemo } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectCustom } from "@/components/ui/select-custom"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { IconCreditCard, IconPlus, IconSearch, IconTrash } from "@/components/icons"
import { Check, X, Users, User, Clock, ShieldCheck, AlertCircle } from "lucide-react"

type CouponScope = "all" | "source-code" | "website" | "domain" | "logo" | "cronjob" | "hosting" | "vps" | "smm"
type UserAudience = "all" | "new_users" | "old_users"

interface TargetUserInfo {
  id: string
  username: string
  email: string
  fullname?: string
}

interface CouponItem {
  id: string
  code: string
  amount: number
  used: number
  discount: number
  min: number
  max: number
  scope: CouponScope
  applyType?: "all" | "new" | "renewal"
  vpsAllowAddons?: boolean
  userLimit?: number
  startDate?: string | null
  endDate?: string | null
  userScope?: "all" | "specific" | "multi"
  targetUserId?: string | null
  targetUser?: TargetUserInfo | null
  targetUserIds?: string[]
  targetUsers?: TargetUserInfo[]
  userAudience?: UserAudience
  isActive?: boolean
  applicableProducts?: string[]
  applicablePackages?: string[]
  applicableDurations?: number[]
  createdAt: string | null
  updatedAt: string | null
}

interface CouponFormState {
  code: string
  amount: string
  discount: string
  min: string
  max: string
  scope: CouponScope
  applyType: "all" | "new" | "renewal"
  vpsAllowAddons: boolean
  userLimit: string
  startDate: string
  endDate: string
  userScope: "all" | "specific" | "multi"
  targetUserId: string | null
  targetUser: TargetUserInfo | null
  targetUserIds: string[]
  selectedUsers: TargetUserInfo[]
  userAudience: UserAudience
  isActive: boolean
  applicableProducts: string[]
  applicablePackages: string[]
  applicableDurations: number[]
}

const SCOPE_OPTIONS: { value: CouponScope; label: string }[] = [
  { value: "all", label: "Tất cả dịch vụ" },
  { value: "hosting", label: "Web Hosting" },
  { value: "vps", label: "Cloud VPS" },
  { value: "smm", label: "SMM (chỉ dành cho SMM)" },
  { value: "source-code", label: "Mã nguồn" },
  { value: "website", label: "Website" },
  { value: "domain", label: "Tên miền" },
  { value: "logo", label: "Logo" },
  { value: "cronjob", label: "Cron Jobs" },
]

const APPLY_TYPE_OPTIONS: { value: "all" | "new" | "renewal"; label: string }[] = [
  { value: "all", label: "Cả hai (Đăng ký mới & Gia hạn)" },
  { value: "new", label: "Đăng ký mới" },
  { value: "renewal", label: "Gia hạn" },
]

const USER_AUDIENCE_OPTIONS: { value: UserAudience; label: string }[] = [
  { value: "all", label: "Toàn bộ người dùng" },
  { value: "new_users", label: "Chỉ người mới (Tạo tài khoản sau khi tạo mã)" },
  { value: "old_users", label: "Chỉ người cũ (Tạo tài khoản trước khi tạo mã)" },
]

function toInputDateTime(isoStr: string | null | undefined): string {
  if (!isoStr) return ""
  try {
    const d = new Date(isoStr)
    if (isNaN(d.getTime())) return ""
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  } catch {
    return ""
  }
}

function formatDateTimeDisplay(isoStr: string | null | undefined): string {
  if (!isoStr) return "—"
  try {
    const d = new Date(isoStr)
    if (isNaN(d.getTime())) return "—"
    return d.toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  } catch {
    return String(isoStr)
  }
}

const emptyForm: CouponFormState = {
  code: "",
  amount: "100",
  discount: "10",
  min: "0",
  max: "0",
  scope: "all",
  applyType: "all",
  vpsAllowAddons: true,
  userLimit: "0",
  startDate: "",
  endDate: "",
  userScope: "all",
  targetUserId: null,
  targetUser: null,
  targetUserIds: [],
  selectedUsers: [],
  userAudience: "all",
  isActive: true,
  applicableProducts: [],
  applicablePackages: [],
  applicableDurations: [],
}

function formatMoney(value: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(value)}đ`
}

function generateCouponCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  let code = "SALE"
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)]
  return code
}

function getScopeLabel(scope: CouponScope): string {
  return SCOPE_OPTIONS.find((item) => item.value === scope)?.label ?? scope
}

function getApplyTypeLabel(type?: string): string {
  if (type === "new") return "Đăng ký mới"
  if (type === "renewal") return "Gia hạn"
  return "Cả hai (ĐK & GH)"
}

function toPayload(form: CouponFormState) {
  const supportsApplyType = ["all", "hosting", "vps", "website", "domain", "cronjob"].includes(form.scope)
  const supportsAddons = form.scope === "vps" || form.scope === "all"

  return {
    code: form.code.trim().toUpperCase(),
    amount: Number(form.amount),
    discount: Number(form.discount),
    min: Number(form.min),
    max: Number(form.max),
    scope: form.scope,
    applyType: supportsApplyType ? form.applyType : ("all" as const),
    vpsAllowAddons: supportsAddons ? form.vpsAllowAddons : true,
    userLimit: Math.max(0, Number(form.userLimit) || 0),
    startDate: form.startDate ? new Date(form.startDate).toISOString() : null,
    endDate: form.endDate ? new Date(form.endDate).toISOString() : null,
    userScope: form.userScope,
    targetUserId: form.userScope === "specific" && form.targetUserId ? form.targetUserId : null,
    targetUserIds: form.userScope === "multi" ? form.targetUserIds : [],
    userAudience: form.userAudience,
    isActive: form.isActive,
    applicableProducts: form.scope === "source-code" || form.scope === "all" ? form.applicableProducts : [],
    applicablePackages: ["hosting", "vps", "all"].includes(form.scope) ? form.applicablePackages : [],
    applicableDurations: ["hosting", "vps", "all"].includes(form.scope) ? form.applicableDurations : [],
  }
}

export function CouponClient() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const [searchInput, setSearchInput] = useState("")
  const [keyword, setKeyword] = useState("")
  const [scope, setScope] = useState<CouponScope | "all-filter">("all-filter")
  const [applyTypeFilter, setApplyTypeFilter] = useState<"all-filter" | "all" | "new" | "renewal">("all-filter")
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [editing, setEditing] = useState<CouponItem | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [deleting, setDeleting] = useState<CouponItem | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setKeyword(searchInput.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  const queryInput = {
    page,
    limit,
    keyword: keyword || undefined,
    scope: scope === "all-filter" ? undefined : scope,
    applyType: applyTypeFilter === "all-filter" ? undefined : applyTypeFilter,
  }
  const { data, isLoading, isFetching } = useQuery(trpc.adminCoupon.list.queryOptions(queryInput))
  const items = (data?.items ?? []) as CouponItem[]
  const total = data?.total ?? 0
  const totalPages = data?.totalPages ?? 1
  const startRow = (page - 1) * limit + 1
  const endRow = Math.min(page * limit, total)

  const invalidateList = () => queryClient.invalidateQueries({ queryKey: trpc.adminCoupon.list.queryKey() })

  const createMutation = useMutation(
    trpc.adminCoupon.create.mutationOptions({
      onSuccess: (result) => {
        toast.success(result.message)
        setIsCreating(false)
        invalidateList()
      },
      onError: (error) => toast.error(error.message),
    })
  )

  const updateMutation = useMutation(
    trpc.adminCoupon.update.mutationOptions({
      onSuccess: (result) => {
        toast.success(result.message)
        setEditing(null)
        invalidateList()
      },
      onError: (error) => toast.error(error.message),
    })
  )

  const bulk = useBulkSelect(items)
  const bulkDeleteMut = useMutation(
    trpc.adminCoupon.bulkDelete.mutationOptions({
      onSuccess: (result) => {
        toast.success(`Đã xóa ${result.deleted} mã`)
        bulk.clearAll()
        invalidateList()
      },
      onError: (error) => toast.error(error.message),
    })
  )

  const deleteMutation = useMutation(
    trpc.adminCoupon.delete.mutationOptions({
      onSuccess: (result) => {
        toast.success(result.message)
        setDeleting(null)
        invalidateList()
      },
      onError: (error) => toast.error(error.message),
    })
  )

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <nav className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Link href="/adminPanel/dashboard" className="transition-colors hover:text-foreground">
            Admin
          </Link>
          <ChevronRight />
          <span className="text-foreground">Mã giảm giá</span>
        </nav>
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-600">
            <IconCreditCard size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Mã giảm giá</h1>
            <p className="text-sm text-muted-foreground">
              Quản lý mã giảm giá theo dịch vụ, đối tượng sử dụng, thời gian và trạng thái kích hoạt.
            </p>
          </div>
        </div>
      </header>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative max-w-sm flex-1">
          <IconSearch size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Tìm mã giảm giá..."
            className="h-9 ps-9"
          />
          {isFetching && !isLoading && (
<span className="absolute right-3 top-1/2 inline-block h-3 w-3 -translate-y-1/2 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" />
          )}
        </div>
        <SelectCustom
          value={scope}
          onValueChange={(value) => {
            setScope(value as CouponScope | "all-filter")
            setPage(1)
          }}
          className="w-full sm:w-[170px]"
          options={[{ value: "all-filter", label: "Tất cả phạm vi" }, ...SCOPE_OPTIONS]}
        />
        <SelectCustom
          value={applyTypeFilter}
          onValueChange={(value) => {
            setApplyTypeFilter(value as any)
            setPage(1)
          }}
          className="w-full sm:w-[180px]"
          options={[
            { value: "all-filter", label: "Tất cả loại áp dụng" },
            { value: "all", label: "Cả hai (ĐK & GH)" },
            { value: "new", label: "Đăng ký mới" },
            { value: "renewal", label: "Gia hạn" },
          ]}
        />
        <Button onClick={() => setIsCreating(true)}>
          <IconPlus size={16} /> Thêm mã
        </Button>
      </div>

      <div className="hidden rounded-md border md:block overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <BulkSelectHead checked={bulk.isAllSelected} onChange={bulk.toggleAll} />
              <TableHead>#</TableHead>
              <TableHead>Mã</TableHead>
              <TableHead>Phạm vi / Áp dụng</TableHead>
              <TableHead>Đối tượng</TableHead>
              <TableHead className="text-right">Giảm</TableHead>
              <TableHead className="text-right">Hạn mức đơn</TableHead>
              <TableHead className="text-center">Đã dùng</TableHead>
              <TableHead className="text-center">Trạng thái</TableHead>
              <TableHead className="text-end">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, row) => (
                <TableRow key={row}>
                  {Array.from({ length: 10 }).map((__, cell) => (
                    <TableCell key={cell}>
                      <Skeleton className="h-4 w-20" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : items.length > 0 ? (
              items.map((item, index) => (
                <TableRow key={item.id} className={item.isActive === false ? "opacity-60 bg-muted/20" : ""}>
                  <BulkSelectCell checked={bulk.isSelected(item.id)} onChange={() => bulk.toggle(item.id)} />
                  <TableCell>
                    <span className="font-mono text-sm text-muted-foreground">{startRow + index}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-mono text-sm font-bold">{item.code}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {item.userLimit && item.userLimit > 0 ? `Tối đa ${item.userLimit} lần/người` : "K.giới hạn/người"}
                      </span>
                      {(item.startDate || item.endDate) && (
                        <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Clock className="size-3" />
                          {formatDateTimeDisplay(item.startDate)} - {formatDateTimeDisplay(item.endDate)}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex w-fit rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                          {getScopeLabel(item.scope)}
                        </span>
                        {["all", "hosting", "vps", "website", "domain", "cronjob"].includes(item.scope) && (
                          <span className="inline-flex w-fit rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 px-2 py-0.5 text-[11px] font-medium">
                            {getApplyTypeLabel(item.applyType)}
                          </span>
                        )}
                      </div>
                      {(item.scope === "vps" || item.scope === "all") && item.vpsAllowAddons === false && (
                        <span className="text-[10px] text-amber-600 font-medium">Ko kèm tài nguyên</span>
                      )}
                      {Array.isArray(item.applicablePackages) && item.applicablePackages.length > 0 && (
                        <span className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                          Gói: {item.applicablePackages.join(", ")}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1 text-xs">
                      {item.userScope === "specific" && (
<span className="inline-flex w-fit items-center rounded bg-purple-500/10 text-purple-700 dark:text-purple-400 px-1.5 py-0.5 text-[10px] font-semibold">
                          Gán 1 người: @{item.targetUser?.username || "user"}
                        </span>
                      )}
                      {item.userScope === "multi" && (
<span className="inline-flex w-fit items-center rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 px-1.5 py-0.5 text-[10px] font-semibold">
                          Gán {item.targetUserIds?.length ?? 0} người
                        </span>
                      )}
                      {(!item.userScope || item.userScope === "all") && (
                        <span className="text-muted-foreground text-[11px]">Toàn bộ user</span>
                      )}
                      {item.userAudience === "new_users" && (
<span className="inline-flex w-fit items-center rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 text-[10px] font-semibold">
                          Chỉ người mới
                        </span>
                      )}
                      {item.userAudience === "old_users" && (
<span className="inline-flex w-fit items-center rounded bg-amber-500/10 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 text-[10px] font-semibold">
                          Chỉ người cũ
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-semibold text-emerald-600">
                    {item.discount}%
                  </TableCell>
                  <TableCell className="text-right text-sm text-muted-foreground">
                    {item.min > 0 ? formatMoney(item.min) : "0"} -{" "}
                    {item.max > 0 ? formatMoney(item.max) : "Không giới hạn"}
                  </TableCell>
                  <TableCell className="text-center text-sm">
                    {item.used}/{item.amount}
                  </TableCell>
                  <TableCell className="text-center">
                    {item.isActive !== false ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-500/15 text-emerald-600 px-2.5 py-0.5 text-[11px] font-semibold">
                        Kích hoạt
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-rose-500/15 text-rose-600 px-2.5 py-0.5 text-[11px] font-semibold">
                        Tạm dừng
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-end">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setEditing(item)}>
                        Sửa
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => setDeleting(item)}>
                        <IconTrash size={14} />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={10} className="h-24 text-center text-muted-foreground">
                  Chưa có mã giảm giá.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="space-y-3 md:hidden">
        {isLoading
          ? Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)
          : items.map((item) => (
              <article key={item.id} className="space-y-3 rounded-xl border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono font-bold flex items-center gap-2">
                      {item.code}
                      {item.isActive === false && (
                        <span className="text-[10px] text-rose-600 bg-rose-500/10 px-1.5 py-0.5 rounded font-normal">
                          Tạm khóa
                        </span>
                      )}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                      <span className="text-xs text-muted-foreground">{getScopeLabel(item.scope)}</span>
                      {["all", "hosting", "vps", "website", "domain", "cronjob"].includes(item.scope) && (
                        <span className="text-xs text-cyan-600 dark:text-cyan-400 font-medium">
                          ({getApplyTypeLabel(item.applyType)})
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-bold text-emerald-600">-{item.discount}%</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs text-muted-foreground">
                  <span>Đơn min: {item.min > 0 ? formatMoney(item.min) : "0"}</span>
                  <span>Đơn max: {item.max > 0 ? formatMoney(item.max) : "Không giới hạn"}</span>
                  <span>
                    Đã dùng: {item.used}/{item.amount}
                  </span>
                  <span>
                    {item.userAudience === "new_users"
                      ? "Chỉ người mới"
                      : item.userAudience === "old_users"
                      ? "Chỉ người cũ"
                      : "Mọi user"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => setEditing(item)}>
                    Sửa
                  </Button>
                  <Button size="sm" variant="destructive" className="flex-1" onClick={() => setDeleting(item)}>
                    Xóa
                  </Button>
                </div>
              </article>
            ))}
        {!isLoading && items.length === 0 && (
          <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">
            Chưa có mã giảm giá.
          </div>
        )}
      </div>

      {!isLoading && total > 0 && (
        <Pagination
          page={page}
          setPage={setPage}
          limit={limit}
          setLimit={setLimit}
          total={total}
          totalPages={totalPages}
          startRow={startRow}
          endRow={endRow}
        />
      )}

      {(isCreating || editing) && (
        <CouponFormDialog
          coupon={editing}
          onClose={() => {
            setIsCreating(false)
            setEditing(null)
          }}
          onSubmit={(form) =>
            editing
              ? updateMutation.mutate({ id: editing.id, ...toPayload(form) })
              : createMutation.mutate(toPayload(form))
          }
          isPending={createMutation.isPending || updateMutation.isPending}
        />
      )}

      <BulkActionBar
        selectedCount={bulk.selectedCount}
        onClearAll={bulk.clearAll}
        onBulkDelete={() => bulkDeleteMut.mutate({ ids: bulk.getSelectedIds() })}
        isPending={bulkDeleteMut.isPending}
        entityLabel="mã giảm giá"
      />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xóa mã giảm giá?"
        description={deleting ? `Mã ${deleting.code} sẽ bị xóa nếu chưa có lịch sử sử dụng.` : undefined}
        variant="destructive"
        confirmText="Xóa"
        onConfirm={() => deleting && deleteMutation.mutate({ id: deleting.id })}
        isPending={deleteMutation.isPending}
      />
    </div>
  )
}

function CouponFormDialog({
  coupon,
  onClose,
  onSubmit,
  isPending,
}: {
  coupon: CouponItem | null
  onClose: () => void
  onSubmit: (form: CouponFormState) => void
  isPending: boolean
}) {
  const trpc = useTRPC()
  const [userSearchText, setUserSearchText] = useState("")

  const [form, setForm] = useState<CouponFormState>(() =>
    coupon
      ? {
          code: coupon.code,
          amount: String(coupon.amount),
          discount: String(coupon.discount),
          min: String(coupon.min),
          max: String(coupon.max),
          scope: coupon.scope,
          applyType: coupon.applyType || "all",
          vpsAllowAddons: coupon.vpsAllowAddons !== false,
          userLimit: String(coupon.userLimit ?? 0),
          startDate: toInputDateTime(coupon.startDate),
          endDate: toInputDateTime(coupon.endDate),
          userScope: coupon.userScope || "all",
          targetUserId: coupon.targetUserId || null,
          targetUser: coupon.targetUser || null,
          targetUserIds: coupon.targetUserIds || [],
          selectedUsers: coupon.targetUsers || [],
          userAudience: coupon.userAudience || "all",
          isActive: coupon.isActive !== false,
          applicableProducts: coupon.applicableProducts || [],
          applicablePackages: coupon.applicablePackages || [],
          applicableDurations: coupon.applicableDurations || [],
        }
      : emptyForm
  )

  const targetOptionsQuery = useQuery(trpc.adminCoupon.getTargetOptions.queryOptions())

  const userSearchQuery = useQuery({
    ...trpc.adminCoupon.searchUsers.queryOptions({ query: userSearchText.trim() }),
    enabled:
      (form.userScope === "specific" || form.userScope === "multi") &&
      userSearchText.trim().length >= 1,
  })

  function setField<K extends keyof CouponFormState>(key: K, value: CouponFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function handleToggleUser(u: TargetUserInfo) {
    if (form.targetUserIds.includes(u.id)) {
      setField(
        "targetUserIds",
        form.targetUserIds.filter((id) => id !== u.id)
      )
      setField(
        "selectedUsers",
        form.selectedUsers.filter((user) => user.id !== u.id)
      )
    } else {
      setField("targetUserIds", [...form.targetUserIds, u.id])
      setField("selectedUsers", [...form.selectedUsers, u])
    }
  }

  function handleTogglePackage(pkgId: string) {
    if (form.applicablePackages.includes(pkgId)) {
      setField(
        "applicablePackages",
        form.applicablePackages.filter((p) => p !== pkgId)
      )
    } else {
      setField("applicablePackages", [...form.applicablePackages, pkgId])
    }
  }

  function handleToggleDuration(dur: number) {
    if (form.applicableDurations.includes(dur)) {
      setField(
        "applicableDurations",
        form.applicableDurations.filter((d) => d !== dur)
      )
    } else {
      setField("applicableDurations", [...form.applicableDurations, dur])
    }
  }

  function handleToggleProduct(prodId: string) {
    if (form.applicableProducts.includes(prodId)) {
      setField(
        "applicableProducts",
        form.applicableProducts.filter((p) => p !== prodId)
      )
    } else {
      setField("applicableProducts", [...form.applicableProducts, prodId])
    }
  }

  function handleSubmit() {
    if (!form.code.trim()) return toast.error("Nhập mã giảm giá")
    if (Number(form.max) > 0 && Number(form.min) > Number(form.max)) {
      return toast.error("Min không được lớn hơn max")
    }
    if (form.userScope === "specific" && !form.targetUserId) {
      return toast.error("Vui lòng tìm và chọn 1 người dùng cụ thể")
    }
    if (form.userScope === "multi" && form.targetUserIds.length === 0) {
      return toast.error("Vui lòng chọn ít nhất 1 người dùng trong danh sách")
    }
    onSubmit(form)
  }

  const supportsApplyType = ["all", "hosting", "vps", "website", "domain", "cronjob"].includes(form.scope)
  const supportsAddons = form.scope === "vps" || form.scope === "all"

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent className="w-[calc(100%-2rem)] sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{coupon ? "Sửa mã giảm giá" : "Thêm mã giảm giá"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Active switch & Code */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border bg-muted/20">
            <div>
              <Label className="text-sm font-semibold">Trạng thái kích hoạt</Label>
              <p className="text-xs text-muted-foreground">
                {form.isActive
                  ? "Mã đang BẬT và sẵn sàng cho khách hàng sử dụng."
                  : "Mã đang TẮT. Khi nhập mã hệ thống sẽ thông báo: 'Mã giảm giá này chưa được phép sử dụng.'"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-xs font-semibold ${form.isActive ? "text-emerald-600" : "text-rose-500"}`}>
                {form.isActive ? "Đang bật" : "Đang tắt"}
              </span>
              <Switch checked={form.isActive} onCheckedChange={(val) => setField("isActive", val)} />
            </div>
          </div>

          <Field label="Mã giảm giá">
            <div className="flex gap-2">
              <Input
                value={form.code}
                onChange={(event) => setField("code", event.target.value.toUpperCase())}
                placeholder="VD: SALE2026"
              />
              <Button type="button" variant="outline" onClick={() => setField("code", generateCouponCode())}>
                Ngẫu nhiên
              </Button>
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tổng số lượt mã">
              <Input
                type="number"
                min="1"
                value={form.amount}
                onChange={(event) => setField("amount", event.target.value)}
              />
            </Field>
            <Field label="Giảm (%)">
              <Input
                type="number"
                min="0"
                max="100"
                value={form.discount}
                onChange={(event) => setField("discount", event.target.value)}
              />
            </Field>
            <Field label="Đơn tối thiểu">
              <Input
                type="number"
                min="0"
                value={form.min}
                onChange={(event) => setField("min", event.target.value)}
              />
            </Field>
            <Field label="Đơn tối đa">
              <Input
                type="number"
                min="0"
                value={form.max}
                onChange={(event) => setField("max", event.target.value)}
              />
            </Field>
          </div>

          {/* User limit & Scope & Audience */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Số lần 1 người được dùng">
              <Input
                type="number"
                min="0"
                value={form.userLimit}
                onChange={(event) => setField("userLimit", event.target.value)}
                placeholder="0 = Không giới hạn"
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                Nhập 0 để cho phép 1 người dùng không giới hạn số lần.
              </p>
            </Field>

            <Field label="Đối tượng áp dụng">
              <SelectCustom
                value={form.userScope}
                onValueChange={(val) => setField("userScope", val as "all" | "specific" | "multi")}
                options={[
                  { value: "all", label: "Toàn bộ người dùng" },
                  { value: "specific", label: "Chỉ định 1 người dùng cụ thể" },
                  { value: "multi", label: "Chọn hàng loạt người dùng (Tích chọn)" },
                ]}
              />
            </Field>
          </div>

          {/* User Audience: Ngay bên dưới Đối tượng áp dụng */}
          <Field label="Đối tượng sử dụng">
            <SelectCustom
              value={form.userAudience}
              onValueChange={(val) => setField("userAudience", val as UserAudience)}
              options={USER_AUDIENCE_OPTIONS}
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              {form.userAudience === "new_users"
? "Chỉ cho phép tài khoản đăng ký sau khi tạo mã. Người dùng cũ khi nhập sẽ báo: 'Mã giảm giá này chỉ dành cho người mới bạn không thể sử dụng'."
                : form.userAudience === "old_users"
? "Chỉ cho phép tài khoản đã đăng ký trước khi tạo mã. Người dùng mới khi nhập sẽ báo: 'Mã giảm giá này chỉ dành cho người cũ bạn không thể sử dụng'."
                : "Cho phép tất cả người dùng sử dụng mã (cả người mới lẫn người cũ)."}
            </p>
          </Field>

          {/* User selector for specific */}
          {form.userScope === "specific" && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-2.5">
              <Label className="text-xs font-semibold text-foreground">Người dùng được chỉ định</Label>
              {form.targetUser ? (
                <div className="flex items-center justify-between p-2.5 rounded-lg border bg-background">
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      {form.targetUser.fullname || form.targetUser.username}
                      <span className="text-xs text-muted-foreground font-normal ml-1">
                        (@{form.targetUser.username})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">{form.targetUser.email}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setField("targetUserId", null)
                      setField("targetUser", null)
                    }}
                  >
                    Đổi người khác
                  </Button>
                </div>
              ) : (
                <div className="relative">
                  <div className="relative">
                    <IconSearch size={14} className="absolute left-3 top-2.5 text-muted-foreground" />
                    <Input
                      value={userSearchText}
                      onChange={(e) => setUserSearchText(e.target.value)}
                      placeholder="Tìm theo username, email hoặc họ tên..."
                      className="h-9 pl-9 pr-8 text-xs bg-background"
                    />
                    {userSearchQuery.isFetching && (
<span className="absolute right-3 top-2.5 inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" />
                    )}
                  </div>

                  {userSearchText.trim().length >= 1 && (
<div className="absolute z-50 left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-popover border border-border rounded-md shadow-xl py-1 divide-y divide-border/50 text-xs">
                      {userSearchQuery.isLoading ? (
                        <div className="p-3 text-center text-muted-foreground">Đang tìm kiếm...</div>
                      ) : userSearchQuery.data && userSearchQuery.data.length > 0 ? (
                        userSearchQuery.data.map((u: any) => (
                          <div
                            key={u.id}
                            onClick={() => {
                              setField("targetUserId", u.id)
                              setField("targetUser", u)
                              setUserSearchText("")
                            }}
                            className="p-2.5 hover:bg-muted/80 cursor-pointer flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground truncate">
                                {u.fullname || u.username}
                                <span className="text-muted-foreground font-normal ml-1">(@{u.username})</span>
                              </p>
                              <p className="text-muted-foreground text-[11px] truncate">{u.email}</p>
                            </div>
                            <Button size="sm" variant="ghost" className="h-7 text-xs">
                              Chọn
                            </Button>
                          </div>
                        ))
                      ) : (
                        <div className="p-3 text-center text-muted-foreground">Không tìm thấy người dùng</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* User selector for MULTI (Chọn hàng loạt) */}
          {form.userScope === "multi" && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-foreground">
                  Chọn hàng loạt người dùng ({form.targetUserIds.length} đã chọn)
                </Label>
                {form.targetUserIds.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs text-rose-500"
                    onClick={() => {
                      setField("targetUserIds", [])
                      setField("selectedUsers", [])
                    }}
                  >
                    Xóa tất cả ({form.targetUserIds.length})
                  </Button>
                )}
              </div>

              {/* Selected chips */}
              {form.selectedUsers.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 bg-background rounded-lg border">
                  {form.selectedUsers.map((u) => (
                    <span
                      key={u.id}
                      className="inline-flex items-center gap-1 rounded-md bg-primary/10 text-primary px-2 py-0.5 text-xs font-medium"
                    >
                      @{u.username}
                      <button
                        type="button"
                        onClick={() => handleToggleUser(u)}
                        className="hover:text-rose-500"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Search box with checkboxes */}
              <div className="space-y-2">
                <div className="relative">
                  <IconSearch size={14} className="absolute left-3 top-2.5 text-muted-foreground" />
                  <Input
                    value={userSearchText}
                    onChange={(e) => setUserSearchText(e.target.value)}
                    placeholder="Tìm theo username hoặc email để tích chọn..."
                    className="h-9 pl-9 pr-8 text-xs bg-background"
                  />
                  {userSearchQuery.isFetching && (
<span className="absolute right-3 top-2.5 inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-primary" />
                  )}
                </div>

                {userSearchQuery.data && userSearchQuery.data.length > 0 && (
                  <div className="max-h-48 overflow-y-auto bg-background border rounded-lg divide-y text-xs">
                    {userSearchQuery.data.map((u: any) => {
                      const isChecked = form.targetUserIds.includes(u.id)
                      return (
                        <label
                          key={u.id}
                          className="flex items-center justify-between p-2.5 hover:bg-muted/50 cursor-pointer"
                        >
                          <div className="min-w-0 pr-2">
                            <p className="font-semibold text-foreground truncate">
                              {u.fullname || u.username}{" "}
                              <span className="text-muted-foreground font-normal">(@{u.username})</span>
                            </p>
                            <p className="text-muted-foreground text-[11px] truncate">{u.email}</p>
                          </div>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleUser(u)}
                            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                          />
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Ngày bắt đầu & kết thúc có thêm giờ (datetime-local) */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ngày và giờ bắt đầu (Tùy chọn)">
              <Input
                type="datetime-local"
                value={form.startDate}
                onChange={(event) => setField("startDate", event.target.value)}
              />
            </Field>
            <Field label="Ngày và giờ kết thúc (Tùy chọn)">
              <Input
                type="datetime-local"
                value={form.endDate}
                onChange={(event) => setField("endDate", event.target.value)}
              />
            </Field>
          </div>

          {/* Dịch vụ & Loại áp dụng */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Áp dụng cho dịch vụ">
              <SelectCustom
                value={form.scope}
                onValueChange={(value) => setField("scope", value as CouponScope)}
                options={SCOPE_OPTIONS}
              />
            </Field>

            {supportsApplyType ? (
              <Field label="Loại áp dụng">
                <SelectCustom
                  value={form.applyType}
                  onValueChange={(value) => setField("applyType", value as "all" | "new" | "renewal")}
                  options={APPLY_TYPE_OPTIONS}
                />
              </Field>
            ) : (
              <div className="flex items-center pt-6 text-xs text-muted-foreground italic">
                * Dịch vụ này chỉ áp dụng khi thanh toán mua mới.
              </div>
            )}
          </div>

          {/* Package & Duration selection for Hosting / VPS */}
          {["hosting", "vps", "all"].includes(form.scope) && (
            <div className="rounded-xl border p-3.5 bg-muted/20 space-y-3">
              <Label className="text-xs font-semibold text-foreground">
                Gói và thời hạn áp dụng (Hosting & VPS)
              </Label>
              <div className="space-y-2">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Gói dịch vụ cụ thể (để trống nếu muốn áp dụng cho tất cả các gói):
                </span>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 bg-background rounded-lg border">
                  {(form.scope === "hosting" || form.scope === "all") &&
                    targetOptionsQuery.data?.hostingPackages?.map((pkg) => {
                      const isSel = form.applicablePackages.includes(pkg.id)
                      return (
                        <button
                          type="button"
                          key={`hosting-${pkg.id}`}
                          onClick={() => handleTogglePackage(pkg.id)}
                          className={`rounded px-2 py-1 text-xs border transition-colors ${
                            isSel
                              ? "bg-primary text-primary-foreground border-primary font-medium"
                              : "bg-muted/40 hover:bg-muted text-muted-foreground"
                          }`}
                        >
                          Hosting: {pkg.name}
                        </button>
                      )
                    })}
                  {(form.scope === "vps" || form.scope === "all") &&
                    targetOptionsQuery.data?.vpsPlans?.map((plan) => {
                      const isSel = form.applicablePackages.includes(String(plan.id))
                      return (
                        <button
                          type="button"
                          key={`vps-${plan.id}`}
                          onClick={() => handleTogglePackage(String(plan.id))}
                          className={`rounded px-2 py-1 text-xs border transition-colors ${
                            isSel
                              ? "bg-primary text-primary-foreground border-primary font-medium"
                              : "bg-muted/40 hover:bg-muted text-muted-foreground"
                          }`}
                        >
                          VPS: {plan.name}
                        </button>
                      )
                    })}
                </div>
              </div>

              {/* Durations */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Thời hạn đăng ký/gia hạn (để trống nếu muốn áp dụng cho tất cả thời hạn):
                </span>
                <div className="flex flex-wrap gap-2">
                  {targetOptionsQuery.data?.durations?.map((dur) => {
                    const isSel = form.applicableDurations.includes(dur.value)
                    return (
                      <button
                        type="button"
                        key={dur.value}
                        onClick={() => handleToggleDuration(dur.value)}
                        className={`rounded px-2.5 py-1 text-xs border transition-colors ${
                          isSel
                            ? "bg-primary text-primary-foreground border-primary font-semibold"
                            : "bg-muted/40 hover:bg-muted text-muted-foreground"
                        }`}
                      >
                        {dur.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Product selection for source-code / all */}
          {(form.scope === "source-code" || form.scope === "all") && (
            <div className="rounded-xl border p-3.5 bg-muted/20 space-y-2">
              <Label className="text-xs font-semibold text-foreground">
                Chọn sản phẩm / mã nguồn (Để trống để áp dụng cho tất cả)
              </Label>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 bg-background rounded-lg border">
                {targetOptionsQuery.data?.products?.map((prod) => {
                  const isSel = form.applicableProducts.includes(prod.id)
                  return (
                    <button
                      type="button"
                      key={prod.id}
                      onClick={() => handleToggleProduct(prod.id)}
                      className={`rounded px-2 py-1 text-xs border transition-colors truncate max-w-[200px] ${
                        isSel
                          ? "bg-primary text-primary-foreground border-primary font-medium"
                          : "bg-muted/40 hover:bg-muted text-muted-foreground"
                      }`}
                      title={prod.name}
                    >
                      {prod.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* VPS allow addons: Shown when scope === 'vps' OR scope === 'all' */}
          {supportsAddons && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.vpsAllowAddons}
                  onChange={(e) => setField("vpsAllowAddons", e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                />
                <div className="space-y-0.5">
                  <span className="text-sm font-medium leading-none">
                    Cho phép áp dụng khi mua thêm &quot;Tài nguyên bổ sung&quot; (VPS)
                  </span>
                  <p className="text-xs text-muted-foreground">
                    Nếu bỏ chọn, mã giảm giá sẽ không được áp dụng khi khách hàng chọn mua thêm CPU, RAM hoặc ổ cứng tại trang cấu hình Cloud VPS.
                  </p>
                </div>
              </label>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Đơn tối đa = 0 nghĩa là không giới hạn. Chọn &quot;Tất cả dịch vụ&quot; để mã dùng ở mọi module hỗ trợ mã giảm giá.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Hủy
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending ? "Đang lưu..." : "Lưu"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>
}

function Pagination({
  page,
  setPage,
  limit,
  setLimit,
  total,
  totalPages,
  startRow,
  endRow,
}: {
  page: number
  setPage: (p: number | ((prev: number) => number)) => void
  limit: number
  setLimit: (n: number) => void
  total: number
  totalPages: number
  startRow: number
  endRow: number
}) {
  return (
    <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
      <p className="text-sm text-muted-foreground">
        Hiển thị {startRow}-{endRow} / {total} mã
      </p>
      <div className="flex items-center gap-3">
        <SelectCustom
          value={String(limit)}
          onValueChange={(v) => {
            setLimit(Number(v))
            setPage(1)
          }}
          size="sm"
          className="w-20"
          options={["10", "20", "50", "100"].map((v) => ({ value: v, label: v }))}
        />
        <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>
          Trước
        </Button>
        <span className="text-sm text-muted-foreground">
          {page} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          disabled={page === totalPages}
        >
          Sau
        </Button>
      </div>
    </div>
  )
}

function ChevronRight() {
  return <span className="text-muted-foreground/50">/</span>
}
