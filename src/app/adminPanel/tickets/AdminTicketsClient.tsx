"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Send } from "lucide-react"

import { CKEditor } from "@/components/admin/ckeditor"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SelectCustom } from "@/components/ui/select-custom"
import { Skeleton } from "@/components/ui/skeleton"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { toast } from "@/components/ui/toast"
import { IconSearch, IconTicket } from "@/components/icons"
import { useTRPC } from "@/trpc/client"
import { useSocket } from "@/components/realtime/SocketProvider"

interface TicketItem {
  id: string
  ticketId: string
  username: string
  title: string
  subject: string
  status: string
  createdAt: string | null
  updatedAt: string | null
}

interface TicketMessage {
  id: string
  senderName: string
  senderRole: "user" | "admin"
  content: string
  createdAt: string | null
}

const SUBJECT_OPTIONS = [
  { value: "all", label: "Tất cả chủ đề" },
  { value: "deposit", label: "Nạp tiền" },
  { value: "account", label: "Tài khoản" },
  { value: "order", label: "Đơn hàng" },
  { value: "other", label: "Khác" },
]

const STATUS_OPTIONS = [
  { value: "all", label: "Tất cả trạng thái" },
  { value: "open", label: "Đang mở" },
  { value: "pending", label: "Chờ xử lý" },
  { value: "replied", label: "Đã trả lời" },
  { value: "closed", label: "Đã đóng" },
]

const SUBJECT_LABELS: Record<string, string> = {
  deposit: "Nạp tiền",
  account: "Tài khoản",
  order: "Đơn hàng",
  other: "Khác",
}

const STATUS_LABELS: Record<string, string> = {
  open: "Đang mở",
  pending: "Chờ xử lý",
  replied: "Đã trả lời",
  closed: "Đã đóng",
}

function formatDate(value: string | null): string {
  if (!value) return "--"
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? "--" : d.toLocaleString("vi-VN")
}

export function AdminTicketsClient() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const socket = useSocket()
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [subject, setSubject] = useState("all")
  const [status, setStatus] = useState("all")
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileView, setMobileView] = useState<"list" | "detail">("list")
  const [reply, setReply] = useState("")
  const [configOpen, setConfigOpen] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInput])

  const listInput = useMemo(
    () => ({
      page,
      limit: 20,
      search: search || undefined,
      subject: subject === "all" ? undefined : (subject as "deposit" | "account" | "order" | "other"),
      status: status === "all" ? undefined : (status as "open" | "pending" | "replied" | "closed"),
    }),
    [page, search, subject, status]
  )

  const listQuery = useQuery(trpc.adminTicket.list.queryOptions(listInput, { staleTime: 30_000 }))
  const items = (listQuery.data?.items ?? []) as TicketItem[]
  const selectedTicketId = selectedId ?? items[0]?.id ?? null

  const detailQuery = useQuery({
    ...trpc.adminTicket.getById.queryOptions({ id: selectedTicketId ?? "000000000000000000000000" }),
    enabled: Boolean(selectedTicketId),
    refetchInterval: (query) => (query.state.data?.ticket?.status === "closed" ? false : 30_000),
    refetchIntervalInBackground: false,
    staleTime: 1_000,
  })

  // Real-time: admin nghe ticket mới + reply
  useEffect(() => {
    if (!socket) return
    const refreshList = () => {
      void queryClient.invalidateQueries({ queryKey: trpc.adminTicket.list.queryKey(listInput) })
    }
    const refreshDetail = () => {
      if (selectedTicketId) {
        void queryClient.invalidateQueries({ queryKey: trpc.adminTicket.getById.queryKey({ id: selectedTicketId }) })
      }
    }
    const onActivity = () => {
      refreshList()
      refreshDetail()
    }
    socket.on("admin:newTicket", refreshList)
    socket.on("ticket:reply", onActivity)
    socket.on("ticket:status", onActivity)
    return () => {
      socket.off("admin:newTicket", refreshList)
      socket.off("ticket:reply", onActivity)
      socket.off("ticket:status", onActivity)
    }
  }, [socket, queryClient, trpc, listInput, selectedTicketId])

  // Join phòng ticket đang xem
  useEffect(() => {
    if (!socket || !selectedTicketId) return
    const join = () => socket.emit("join_ticket", selectedTicketId)
    join()
    socket.on("connect", join)
    return () => {
      socket.emit("leave_ticket", selectedTicketId)
      socket.off("connect", join)
    }
  }, [socket, selectedTicketId])

  const ticket = detailQuery.data?.ticket as TicketItem | undefined
  const messages = (detailQuery.data?.messages ?? []) as TicketMessage[]

  // Auto scroll messages to bottom on change
  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages.length])

  const replyMutation = useMutation(
    trpc.adminTicket.reply.mutationOptions({
      onSuccess: async () => {
        setReply("")
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.adminTicket.list.queryKey(listInput) }),
          selectedTicketId
            ? queryClient.invalidateQueries({ queryKey: trpc.adminTicket.getById.queryKey({ id: selectedTicketId }) })
            : Promise.resolve(),
        ])
      },
      onError: (error) => toast.error(error.message),
    })
  )

  const closeMutation = useMutation(
    trpc.adminTicket.close.mutationOptions({
      onSuccess: async (result) => {
        toast.success(result.message)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.adminTicket.list.queryKey(listInput) }),
          selectedTicketId
            ? queryClient.invalidateQueries({ queryKey: trpc.adminTicket.getById.queryKey({ id: selectedTicketId }) })
            : Promise.resolve(),
        ])
      },
      onError: (error) => toast.error(error.message),
    })
  )

  function sendReply() {
    const content = reply.trim()
    if (!content || !selectedTicketId) return
    replyMutation.mutate({ ticketId: selectedTicketId, content })
  }

  function handleSelectTicket(id: string) {
    setSelectedId(id)
    setMobileView("detail")
  }

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full">
      {/* Header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Admin / Hỗ trợ</p>
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 shadow-sm">
              <IconTicket size={22} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Quản lý vé hỗ trợ</h1>
              <p className="text-xs text-muted-foreground sm:text-sm">Theo dõi, phản hồi và đóng ticket của khách hàng.</p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" variant="outline" size="sm" onClick={() => setConfigOpen(true)}>
            Cấu hình
          </Button>
          <div className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-initial">
            <IconSearch size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm mã vé, user, tiêu đề..."
              className="h-9 ps-8 text-xs sm:text-sm"
            />
          </div>
          <SelectCustom
            value={subject}
            onValueChange={(v) => {
              setSubject(v)
              setPage(1)
            }}
            className="w-36 text-xs sm:text-sm"
            options={SUBJECT_OPTIONS}
          />
          <SelectCustom
            value={status}
            onValueChange={(v) => {
              setStatus(v)
              setPage(1)
            }}
            className="w-36 text-xs sm:text-sm"
            options={STATUS_OPTIONS}
          />
        </div>
      </header>

      {/* Main Content: Responsive layout */}
      <section className="grid w-full min-w-0 max-w-full gap-5 xl:grid-cols-[minmax(0,1fr)_440px] 2xl:grid-cols-[minmax(0,1fr)_480px]">
        {/* Table List Column - Shown on desktop always; on mobile shown when mobileView === 'list' */}
        <div className={`w-full min-w-0 max-w-full space-y-4 ${mobileView === "detail" ? "hidden xl:block" : "block"}`}>
          <div className="w-full min-w-0 overflow-x-auto touch-pan-x rounded-xl border bg-card shadow-sm [-webkit-overflow-scrolling:touch]">
            <Table className="min-w-[620px] w-full">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[100px] whitespace-nowrap">Mã vé</TableHead>
                  <TableHead className="w-[130px] whitespace-nowrap">Khách hàng</TableHead>
                  <TableHead className="min-w-[180px]">Tiêu đề</TableHead>
                  <TableHead className="w-[110px] whitespace-nowrap">Chủ đề</TableHead>
                  <TableHead className="w-[110px] whitespace-nowrap">Trạng thái</TableHead>
                  <TableHead className="w-[140px] whitespace-nowrap">Cập nhật</TableHead>
                  <TableHead className="w-[100px] text-center whitespace-nowrap">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listQuery.isLoading ? (
                  Array.from({ length: 6 }).map((_, r) => (
                    <TableRow key={r}>
                      {Array.from({ length: 6 }).map((__, c) => (
                        <TableCell key={c}>
                          <Skeleton className="h-4 w-20" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : items.length > 0 ? (
                  items.map((item) => (
                    <TableRow
                      key={item.id}
                      onClick={() => handleSelectTicket(item.id)}
                      className={`cursor-pointer transition-colors hover:bg-muted/50 ${
                        selectedTicketId === item.id ? "bg-muted/70 font-medium" : ""
                      }`}
                    >
                      <TableCell className="font-mono text-xs font-semibold text-primary">
                        #{item.ticketId}
                      </TableCell>
                      <TableCell className="font-medium">
                        <span className="block max-w-[120px] truncate" title={item.username}>
                          {item.username}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="line-clamp-1 max-w-[260px]" title={item.title}>
                          {item.title}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {SUBJECT_LABELS[item.subject] ?? item.subject}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <StatusBadge status={item.status} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDate(item.updatedAt)}
                      </TableCell>
                      <TableCell className="text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs px-2.5 font-medium border-primary/30 text-primary hover:bg-primary hover:text-primary-foreground"
                          onClick={() => window.open(`/adminPanel/tickets/${item.ticketId || item.id}`, "_blank")}
                        >
                          Hỗ trợ
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                      Không tìm thấy ticket nào phù hợp.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {!listQuery.isLoading && (listQuery.data?.total ?? 0) > 0 && (
            <Pagination
              page={page}
              setPage={setPage}
              totalPages={listQuery.data?.totalPages ?? 1}
              total={listQuery.data?.total ?? 0}
            />
          )}
        </div>

        {/* Chat / Detail Column - Shown on desktop always; on mobile shown when mobileView === 'detail' */}
        <aside
          className={`flex h-[calc(100vh-220px)] min-h-[580px] max-h-[820px] flex-col rounded-xl border bg-card shadow-sm ${
            mobileView === "list" ? "hidden xl:flex" : "flex"
          }`}
        >
          {/* Mobile Back Button */}
          <div className="border-b p-3 xl:hidden">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMobileView("list")}
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" /> Quay lại danh sách vé
            </Button>
          </div>

          {!ticket ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-sm text-muted-foreground">
              <IconTicket size={40} className="mb-2 text-muted-foreground/40" />
              <p>Chọn một ticket từ danh sách để xem chi tiết và phản hồi.</p>
            </div>
          ) : (
            <>
              {/* Ticket Detail Header */}
              <div className="border-b bg-card/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary">#{ticket.ticketId}</span>
                      <span className="text-xs text-muted-foreground">· {SUBJECT_LABELS[ticket.subject] ?? ticket.subject}</span>
                    </div>
                    <h2 className="mt-1 line-clamp-2 text-base font-semibold leading-snug" title={ticket.title}>
                      {ticket.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Khách hàng: <span className="font-medium text-foreground">{ticket.username}</span>
                    </p>
                  </div>
                  <StatusBadge status={ticket.status} />
                </div>
              </div>

              {/* Messages Body */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {detailQuery.isLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-16 w-3/4 rounded-xl" />
                    <Skeleton className="ml-auto h-16 w-3/4 rounded-xl" />
                    <Skeleton className="h-20 w-4/5 rounded-xl" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    Chưa có tin nhắn nào trong ticket này.
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.senderRole === "admin" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                          m.senderRole === "admin"
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted border border-border/50 text-foreground"
                        }`}
                      >
                        <p className={`mb-1 text-[11px] font-medium ${m.senderRole === "admin" ? "opacity-80" : "text-muted-foreground"}`}>
                          {m.senderName} · {formatDate(m.createdAt)}
                        </p>
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply Box Footer */}
              {ticket.status !== "closed" ? (
                <form
                  className="space-y-3 border-t bg-card/60 p-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    sendReply()
                  }}
                >
                  <textarea
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    onKeyDown={(e) => {
                      const isMobile = typeof window !== "undefined" && (
                        window.matchMedia("(pointer: coarse)").matches ||
                        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
                        window.innerWidth < 768
                      )
                      if (!isMobile && e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault()
                        if (reply.trim() && !replyMutation.isPending) {
                          sendReply()
                        }
                      }
                    }}
                    rows={3}
                    maxLength={2000}
                    placeholder="Nhập nội dung phản hồi cho khách (Enter để gửi, Shift + Enter để xuống dòng)..."
                    className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs text-rose-600 hover:bg-rose-500/10 hover:text-rose-700"
                      onClick={() => closeMutation.mutate({ ticketId: ticket.id })}
                      disabled={closeMutation.isPending}
                    >
                      {closeMutation.isPending ? "Đang đóng..." : "Đóng ticket"}
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={replyMutation.isPending || !reply.trim()}
                      className="gap-1.5"
                    >
                      <Send className="size-3.5" />
                      {replyMutation.isPending ? "Đang gửi..." : "Gửi phản hồi"}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="border-t bg-muted/30 p-4 text-center text-xs font-medium text-muted-foreground">
                  Ticket này đã đóng. Khách hàng hoặc admin không thể gửi thêm phản hồi.
                </div>
              )}
            </>
          )}
        </aside>
      </section>

      <TicketGuideConfigDialog open={configOpen} onOpenChange={setConfigOpen} />
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "closed"
      ? "bg-rose-500/15 text-rose-600 border border-rose-500/20"
      : status === "replied"
      ? "bg-blue-500/15 text-blue-600 border border-blue-500/20"
      : status === "pending"
      ? "bg-amber-500/15 text-amber-600 border border-amber-500/20"
      : "bg-emerald-500/15 text-emerald-600 border border-emerald-500/20"
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${color}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}

function Pagination({
  page,
  setPage,
  totalPages,
  total,
}: {
  page: number
  setPage: (p: number | ((prev: number) => number)) => void
  totalPages: number
  total: number
}) {
  return (
    <div className="flex flex-col gap-2 py-1 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-muted-foreground">
        Tổng <span className="font-semibold text-foreground">{total}</span> ticket
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={page === 1}
        >
          Trước
        </Button>
        <span className="px-2 text-xs font-medium text-muted-foreground">
          {page} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          disabled={page === totalPages}
        >
          Sau
        </Button>
      </div>
    </div>
  )
}

function TicketGuideConfigDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const [noteHtml, setNoteHtml] = useState("")
  const [processHtml, setProcessHtml] = useState("")
  const configQuery = useQuery({ ...trpc.adminTicket.getCreateGuideConfig.queryOptions(), enabled: open })

  useEffect(() => {
    if (!configQuery.data) return
    setNoteHtml(configQuery.data.noteHtml)
    setProcessHtml(configQuery.data.processHtml)
  }, [configQuery.data])

  const saveMutation = useMutation(
    trpc.adminTicket.updateCreateGuideConfig.mutationOptions({
      onSuccess: async (data) => {
        toast.success("Đã lưu cấu hình")
        setNoteHtml(data.noteHtml)
        setProcessHtml(data.processHtml)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.adminTicket.getCreateGuideConfig.queryKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.ticket.createGuideConfig.queryKey() }),
        ])
        onOpenChange(false)
      },
      onError: (error) => toast.error(error.message),
    })
  )

  return (
    <Dialog open={open} onOpenChange={(next) => !saveMutation.isPending && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] w-[95vw] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Cấu hình nội dung tạo ticket</DialogTitle>
        </DialogHeader>
        {configQuery.isLoading ? (
          <Skeleton className="h-96 w-full rounded-xl" />
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-sm font-medium">Lưu ý</p>
              <CKEditor value={noteHtml} onChange={setNoteHtml} height={260} />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Quy trình xử lý</p>
              <CKEditor value={processHtml} onChange={setProcessHtml} height={260} />
            </div>
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saveMutation.isPending}>
            Hủy
          </Button>
          <Button
            type="button"
            onClick={() => saveMutation.mutate({ noteHtml, processHtml })}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? "Đang lưu" : "Lưu cấu hình"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
