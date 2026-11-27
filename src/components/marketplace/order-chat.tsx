"use client"
import { useState, type ChangeEvent, type FormEvent } from "react"
import { useSocketEvent } from "@/hooks/use-realtime"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
/** Order-scoped chat; no independent social inbox or off-platform payment workflow. */
function MarketMessageAttachment({ orderId, attachmentId, fileName, mimeType }: {
  orderId: string
  attachmentId: string
  fileName: string
  mimeType: string
}) {
  const trpc = useTRPC(), [opened, setOpened] = useState(false)
  const { data, isLoading, error } = useQuery({ ...trpc.marketplaceExtensions.attachment.queryOptions({ orderId, attachmentId }), enabled: opened })
  const uri = data && ["image/png", "image/jpeg", "image/webp"].includes(data.mimeType) ? `data:${data.mimeType};base64,${data.base64}` : ""
  return <div className="mt-2 space-y-2">
    <button type="button" className="rounded-lg border px-2 py-1 text-xs hover:bg-accent" onClick={() => setOpened(v => !v)}>{opened ? "Ẩn ảnh" : "Xem ảnh được bảo vệ"}: {fileName}</button>
    {opened && (isLoading ? <p className="text-xs text-muted-foreground">Đang giải mã tệp...</p> : error ? <p role="alert" className="text-xs text-destructive">{error.message}</p> : uri ? <div className="space-y-2">{<img src={uri} alt={`Ảnh đính kèm ${fileName}`} className="max-h-60 max-w-full rounded border object-contain" />}<a download={data!.fileName} href={uri} className="block text-xs text-primary underline">Lưu tệp về máy</a>
    </div> : null)}
  </div>
}
export function MarketOrderChat({ orderId }: {
  orderId: string
}) {
  const trpc = useTRPC(), qc = useQueryClient()
  const [body, setBody] = useState(""), [notice, setNotice] = useState(""), [attachment, setAttachment] = useState<File | null>(null), [caption, setCaption] = useState("")
  const { data: flags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const { data: messages, isLoading, error } = useQuery({
    ...trpc.marketplaceExtensions.messages.queryOptions({ orderId }),
    refetchInterval: 15000, // Fallback when Socket.IO is disconnected or deployed in another process.
  })
  useSocketEvent<{
    orderId: string
  }>("market:order-message", (payload) => {
    if (payload?.orderId === orderId) {
      void qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.messages.queryKey({ orderId }) })
    }
  })
  const send = useMutation(trpc.marketplaceExtensions.sendMessage.mutationOptions({
    onSuccess: async () => { setBody(""); setNotice(""); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.messages.queryKey({ orderId }) }) },
    onError: e => setNotice(e.message),
  }))
  const sendFile = useMutation(trpc.marketplaceExtensions.sendAttachment.mutationOptions({
    onSuccess: async () => { setNotice("Đã lưu và mã hóa tệp theo đơn."); setAttachment(null); setCaption(""); await qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.messages.queryKey({ orderId }) }) },
    onError: e => setNotice(e.message),
  }))
  async function uploadAttachment(e: FormEvent) {
    e.preventDefault()
    if (!attachment)
      return
    const max = 512 * 1024
    if (attachment.size > max || !["image/png", "image/jpeg", "image/webp"].includes(attachment.type)) {
      setNotice("Tệp không hỗ trợ hoặc vượt dung lượng.")
      return
    }
    const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1] || ""); reader.onerror = reject; reader.readAsDataURL(attachment) })
    sendFile.mutate({ orderId, fileName: attachment.name, mimeType: attachment.type as "image/png" | "image/jpeg" | "image/webp", base64: data, caption })
  }
  return <Card>
    <CardHeader>
      <CardTitle className="text-base">Trao đổi theo đơn hàng</CardTitle>
    </CardHeader>
    <CardContent className="space-y-4">
      <p className="text-xs text-muted-foreground">Tin nhắn lưu theo mã đơn để hỗ trợ giao hàng và xử lý khiếu nại. Không gửi mật khẩu, API Key hoặc giao dịch thanh toán ngoài VNHost.</p>
      {isLoading ? <p className="text-sm text-muted-foreground">Đang tải trao đổi...</p> : error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : !messages?.length ? <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Chưa có tin nhắn nào trong đơn.</p> :
        <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg border border-border p-3" aria-label="Lịch sử trao đổi">
          {messages.map(m => <article key={m.id} className={`max-w-[90%] rounded-lg border px-3 py-2 text-sm ${m.isMine ? "ml-auto bg-muted/80" : "bg-card"}`}>
            <div className="mb-1 text-xs text-muted-foreground">{m.isMine ? "Bạn" : "Người tham gia đơn"} · {new Date(m.createdAt).toLocaleString("vi-VN")}</div>
            <p className="whitespace-pre-wrap break-words">{m.body.startsWith("Video Google Drive (người gửi tự quản lý quyền xem): ") ? "[Tin nhắn liên kết video cũ: không còn hỗ trợ xem/gửi video]" : m.body}</p>
            {m.attachmentId && m.attachmentName && m.attachmentMime && m.attachmentMime.startsWith("image/") && <MarketMessageAttachment orderId={orderId} attachmentId={m.attachmentId} fileName={m.attachmentName} mimeType={m.attachmentMime} />}
            {m.attachmentId && m.attachmentMime?.startsWith("video/") && <p className="text-xs text-muted-foreground">Video gửi trong phiên bản cũ không còn được phát/tải trong chat.</p>}
          </article>)}
        </div>}
      {flags?.orderChat ? <form className="space-y-2" onSubmit={e => {
        e.preventDefault()
        setNotice("")
        if (body.trim().length >= 2)
          send.mutate({ orderId, body: body.trim() })
      }}>
        <label className="text-sm font-medium" htmlFor={`order-chat-${orderId}`}>Nội dung tin nhắn</label>
        <textarea id={`order-chat-${orderId}`} value={body} onChange={e => setBody(e.target.value)} maxLength={1500} rows={3} placeholder="Nhập tin nhắn về đơn hàng..." className="w-full rounded-lg border border-input bg-background p-3 text-sm" />
        {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
        <Button disabled={send.isPending || body.trim().length < 2} type="submit">{send.isPending ? "Đang gửi..." : "Gửi tin nhắn"}</Button>
        <Button type="button" variant="outline" onClick={() => qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.messages.queryKey({ orderId }) })}>Làm mới</Button>
      </form> : <p className="text-xs text-muted-foreground">Chức năng gửi tin nhắn đang tạm tắt; lịch sử trao đổi vẫn được lưu.</p>}
      {flags?.orderChat && flags?.chatAttachments && <form className="space-y-2 rounded-lg border p-3" onSubmit={uploadAttachment}>
        <label className="block text-sm font-medium">Đính kèm ảnh vào đơn
          <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-2 block w-full text-xs" onChange={(e: ChangeEvent<HTMLInputElement>) => { setAttachment(e.target.files?.[0] || null); setNotice("") }} />
        </label>
        <input value={caption} onChange={e => setCaption(e.target.value)} placeholder="Ghi chú tệp (nếu có)" maxLength={500} className="w-full rounded-lg border bg-background p-2 text-sm" />
        <p className="text-xs text-muted-foreground">Chỉ hỗ trợ ảnh PNG/JPEG/WebP tối đa 512KB. Ảnh được quét mã độc bằng ClamAV, mã hóa trong database và chỉ người có quyền với đơn mới xem được. Nếu máy quét chưa hoạt động, hệ thống sẽ từ chối upload.</p>
        <Button type="submit" disabled={!attachment || sendFile.isPending}>{sendFile.isPending ? "Đang gửi tệp..." : "Gửi tệp bảo mật"}</Button>
      </form>}
    </CardContent>
  </Card>
}
