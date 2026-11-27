"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Send, CheckCircle, Clock, AlertCircle, User, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { useTRPC } from "@/trpc/client"
import { useSocket } from "@/components/realtime/SocketProvider"
import { AdminTicketHelpers } from "@/components/tickets/AdminTicketHelpers"

const STATUS_LABELS: Record<string, string> = {
  open: "Đang mở",
  pending: "Chờ xử lý",
  replied: "Đã trả lời",
  closed: "Đã đóng",
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "--"
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? "--" : d.toLocaleString("vi-VN")
}

export function AdminTicketDetailClient() {
  const params = useParams()
  const router = useRouter()
  const code = String(params?.code || "")
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const socket = useSocket()
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  const [reply, setReply] = useState("")

  const detailQuery = useQuery({
    ...trpc.adminTicket.getById.queryOptions({ id: code }),
    enabled: Boolean(code),
    staleTime: 5_000,
  })

  const ticket = detailQuery.data?.ticket
  const messages = detailQuery.data?.messages ?? []

  // Socket listener
  useEffect(() => {
    if (!socket || !ticket) return

    const roomId = ticket.ticketId || ticket.id
    socket.emit("ticket:join", { ticketId: roomId })
    socket.emit("ticket:join", { ticketId: ticket.id })

    const handleReply = () => {
      void queryClient.invalidateQueries({
        queryKey: trpc.adminTicket.getById.queryKey({ id: code }),
      })
    }

    const handleStatus = () => {
      void queryClient.invalidateQueries({
        queryKey: trpc.adminTicket.getById.queryKey({ id: code }),
      })
    }

    socket.on("ticket:reply", handleReply)
    socket.on("ticket:status", handleStatus)

    return () => {
      socket.emit("ticket:leave", { ticketId: roomId })
      socket.emit("ticket:leave", { ticketId: ticket.id })
      socket.off("ticket:reply", handleReply)
      socket.off("ticket:status", handleStatus)
    }
  }, [socket, ticket?.id, ticket?.ticketId, code, queryClient, trpc.adminTicket.getById])

  // Scroll to bottom on new messages
  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
    }
  }, [messages.length])

  const replyMutation = useMutation(
    trpc.adminTicket.reply.mutationOptions({
      onSuccess: () => {
        setReply("")
        void queryClient.invalidateQueries({
          queryKey: trpc.adminTicket.getById.queryKey({ id: code }),
        })
        toast.success("Đã gửi phản hồi thành công")
      },
      onError: (err) => {
        toast.error(err.message || "Gửi phản hồi thất bại")
      },
    })
  )

  const closeMutation = useMutation(
    trpc.adminTicket.close.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({
          queryKey: trpc.adminTicket.getById.queryKey({ id: code }),
        })
        toast.success("Đã đóng ticket thành công")
      },
      onError: (err) => {
        toast.error(err.message || "Đóng ticket thất bại")
      },
    })
  )

  const isMobileDevice = () => {
    if (typeof window === "undefined") return false
    return (
      window.matchMedia("(pointer: coarse)").matches ||
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
      window.innerWidth < 768
    )
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isMobile = isMobileDevice()
    if (isMobile) {
      // Mobile: Enter xuống dòng bình thường
      return
    }
    // PC: Enter gửi, Shift + Enter xuống dòng
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      if (reply.trim() && !replyMutation.isPending && ticket?.id) {
        replyMutation.mutate({ ticketId: ticket.id, content: reply.trim() })
      }
    }
  }

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (reply.trim() && !replyMutation.isPending && ticket?.id) {
      replyMutation.mutate({ ticketId: ticket.id, content: reply.trim() })
    }
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4 max-w-4xl mx-auto p-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }

  if (!ticket) {
    return (
      <div className="max-w-4xl mx-auto p-6 text-center space-y-4">
        <AlertCircle className="mx-auto size-12 text-rose-500" />
        <h2 className="text-xl font-bold">Không tìm thấy vé hỗ trợ #{code}</h2>
        <p className="text-sm text-muted-foreground">Vé này có thể không tồn tại hoặc đã bị xóa.</p>
        <Button asChild variant="outline">
          <Link href="/adminPanel/tickets">
            <ArrowLeft className="size-4 mr-2" /> Quay lại danh sách vé
          </Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4 p-2 sm:p-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm" className="h-8 gap-1.5 px-2">
            <Link href="/adminPanel/tickets">
              <ArrowLeft className="size-4" /> Danh sách vé
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-bold text-primary">#{ticket.ticketId || ticket.id}</span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  ticket.status === "closed"
                    ? "bg-rose-500/15 text-rose-600 border border-rose-500/20"
                    : ticket.status === "replied"
                    ? "bg-blue-500/15 text-blue-600 border border-blue-500/20"
                    : ticket.status === "pending"
                    ? "bg-amber-500/15 text-amber-600 border border-amber-500/20"
                    : "bg-emerald-500/15 text-emerald-600 border border-emerald-500/20"
                }`}
              >
                {STATUS_LABELS[ticket.status] ?? ticket.status}
              </span>
            </div>
            <h1 className="text-base sm:text-lg font-bold">{ticket.title}</h1>
            <p className="text-xs text-muted-foreground">
              Khách hàng: <strong className="text-foreground">{ticket.username}</strong> • Tạo lúc: {formatDate(ticket.createdAt)}
            </p>
          </div>
        </div>

        {ticket.status !== "closed" && (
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
        )}
      </div>

      <AdminTicketHelpers ticketId={ticket.id} draft={reply} onDraftChange={setReply} />

      {/* Chat Messages Card */}
      <div className="rounded-xl border bg-card shadow-sm flex flex-col h-[650px] max-h-[calc(100vh-200px)]">
        {/* Messages List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg: any) => {
            const isAdmin = msg.senderRole === "admin"
            return (
              <div
                key={msg.id}
                className={`flex gap-3 max-w-[85%] ${isAdmin ? "ml-auto flex-row-reverse" : "mr-auto"}`}
              >
                <div
                  className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isAdmin
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {isAdmin ? <ShieldCheck className="size-4" /> : <User className="size-4" />}
                </div>
                <div className={`space-y-1 ${isAdmin ? "items-end text-right" : "items-start text-left"}`}>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {isAdmin ? "Admin (Bạn)" : msg.senderName || ticket.username}
                    </span>
                    <span>{formatDate(msg.createdAt)}</span>
                  </div>
                  <div
                    className={`rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap break-words leading-relaxed ${
                      isAdmin
                        ? "bg-primary text-primary-foreground rounded-tr-none text-left"
                        : "bg-muted text-foreground rounded-tl-none text-left"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              </div>
            )
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Form */}
        {ticket.status !== "closed" ? (
          <form onSubmit={handleSend} className="border-t p-3 sm:p-4 bg-background/50 space-y-2">
            <textarea
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={3}
              maxLength={2000}
              placeholder="Nhập nội dung phản hồi cho khách (PC: Enter gửi, Shift+Enter xuống dòng; Điện thoại: Enter xuống dòng)..."
              className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[2px] focus-visible:ring-ring/40"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground hidden sm:inline">
                Nhấn <kbd className="rounded border bg-muted px-1 font-mono text-[10px]">Enter</kbd> để gửi nhanh (PC)
              </span>
              <Button
                type="submit"
                size="sm"
                disabled={replyMutation.isPending || !reply.trim()}
                className="gap-1.5 ml-auto"
              >
                <Send className="size-3.5" />
                {replyMutation.isPending ? "Đang gửi..." : "Gửi phản hồi"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="border-t bg-muted/30 p-4 text-center text-xs font-medium text-muted-foreground">
            Ticket này đã đóng. Không thể gửi thêm phản hồi.
          </div>
        )}
      </div>
    </div>
  )
}
