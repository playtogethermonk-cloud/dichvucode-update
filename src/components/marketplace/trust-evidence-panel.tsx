"use client"
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTRPC } from '@/trpc/client'
/** Private image is only fetched on demand through the order-scoped, authenticated API. */
function EvidenceImage({ orderId, attachmentId }: { orderId: string; attachmentId: string }) {
  const trpc = useTRPC()
  const [visible, setVisible] = useState(false)
  const { data, isLoading, error } = useQuery({
    ...trpc.marketplaceExtensions.attachment.queryOptions({ orderId, attachmentId }), enabled: visible
  })
  const src = data && ['image/png','image/jpeg','image/webp'].includes(data.mimeType)
    ? `data:${data.mimeType};base64,${data.base64}` : undefined
  return <div className="mt-2 space-y-2">
    <button type="button" className="rounded-md border px-2 py-1 text-xs" onClick={() => setVisible(v => !v)}>
      {visible ? 'Ẩn ảnh bằng chứng' : 'Xem ảnh bằng chứng'}
    </button>
    {visible && (isLoading ? <p className="text-xs">Đang tải ảnh an toàn...</p>
      : error ? <p role="alert" className="text-xs text-destructive">{error.message}</p>
      : src ? <img src={src} alt="Ảnh bằng chứng của đơn hàng" loading="lazy" className="max-h-64 max-w-full rounded-md border object-contain" />
      : <p className="text-xs text-muted-foreground">Không có ảnh phù hợp.</p>)}
  </div>
}

/** Evidence images are stored through the existing encrypted, order-scoped chat attachment API. */
export function TrustEvidencePanel({ orderId }: { orderId: string }) {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data, error } = useQuery(trpc.marketplaceSafety.myEvidence.queryOptions({ orderId }))
  const { data: files } = useQuery(trpc.marketplaceSafety.evidenceAttachmentOptions.queryOptions({ orderId }))
  const { data: quote } = useQuery(trpc.marketplaceSafety.refundQuote.queryOptions({ orderId }))
  const { data: flags } = useQuery(trpc.marketplaceExtensions.featureFlags.queryOptions())
  const [note, setNote] = useState(''), [attachmentId, setAttachmentId] = useState(''),
    [image, setImage] = useState<File | null>(null), [imageCaption, setImageCaption] = useState(''),
    [kind, setKind] = useState<'SCREENSHOT' | 'DELIVERY' | 'CONVERSATION' | 'OTHER'>('SCREENSHOT'), [status, setStatus] = useState('')
  const upload = useMutation(trpc.marketplaceExtensions.sendAttachment.mutationOptions({
    onSuccess: async () => { setImage(null); setImageCaption(''); setStatus('Đã tải ảnh lên. Chọn ảnh vừa gửi bên dưới để lưu vào hồ sơ bằng chứng.');
      await qc.invalidateQueries({ queryKey: trpc.marketplaceSafety.evidenceAttachmentOptions.queryKey({ orderId }) }) },
    onError: e => setStatus(e.message)
  }))
  const submit = useMutation(trpc.marketplaceSafety.submitEvidence.mutationOptions({
    onSuccess: async () => { setNote(''); setAttachmentId(''); setStatus('Đã lưu thông tin chứng cứ.'); await qc.invalidateQueries({ queryKey: trpc.marketplaceSafety.myEvidence.queryKey({ orderId }) }) },
    onError: e => setStatus(e.message)
  }))
  async function uploadImage(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!image) return
    if (!['image/png','image/jpeg','image/webp'].includes(image.type) || image.size < 1 || image.size > 512*1024) {
      setStatus('Chỉ nhận ảnh PNG, JPEG, WebP từ 1 byte đến 512KB.')
      return
    }
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
        reader.onerror = () => reject(new Error('Không thể đọc ảnh'))
        reader.readAsDataURL(image)
      })
      upload.mutate({ orderId, fileName: image.name, mimeType: image.type as 'image/png'|'image/jpeg'|'image/webp', base64: data, caption: imageCaption })
    } catch { setStatus('Không thể đọc ảnh đã chọn.') }
  }
  return <section className="space-y-3 rounded-xl border p-4">
    <h3 className="font-semibold">Hồ sơ bằng chứng giao dịch V4.5</h3>
    <p className="text-xs text-muted-foreground">Có thể tải ảnh trực tiếp tại đây hoặc chọn ảnh đã gửi trong chat đơn. Không gửi mật khẩu, OTP, tài khoản ngân hàng hoặc khóa API. Hệ thống chỉ hỗ trợ ảnh, không nhận video hay đường dẫn video; bằng chứng được kiểm tra khi giải quyết tranh chấp. Lưu chứng cứ không đồng nghĩa mở khiếu nại.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {!data?.length ? <p className="text-xs text-muted-foreground">Chưa có bằng chứng được đánh dấu.</p> :
      <ol className="space-y-2">{data.map(item => <li key={item.id} className="rounded-md bg-muted p-2 text-xs">
        <strong>{item.kind}</strong> · {item.actor} · {new Date(item.createdAt).toLocaleString('vi-VN')}
        <p className="mt-1 whitespace-pre-wrap break-words">{item.note}</p>
        {item.attachmentId && <span className="text-muted-foreground">Đã liên kết ảnh trong chat đơn · ID: {item.attachmentId.slice(-8)}</span>}
        {item.attachmentId && <EvidenceImage orderId={orderId} attachmentId={item.attachmentId} />}
      </li>)}</ol>}
    {flags?.orderChat && flags.chatAttachments ? <form className="space-y-2 rounded-md border p-3" onSubmit={uploadImage}>
      <label className="block text-sm font-medium">Gửi ảnh làm bằng chứng (PNG, JPEG, WebP; tối đa 512KB)
        <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-2 block w-full text-xs" onChange={(e: ChangeEvent<HTMLInputElement>) => { setImage(e.target.files?.[0] || null); setStatus('') }} />
      </label>
      <input aria-label="Ghi chú ảnh" value={imageCaption} maxLength={500} onChange={e=>setImageCaption(e.target.value)} className="w-full rounded-md border bg-background p-2 text-sm" placeholder="Chú thích ảnh (không bắt buộc)" />
      <p className="text-xs text-muted-foreground">Ảnh được quét virus, mã hóa và lưu theo đơn. Nếu tính năng ảnh hoặc máy quét bị tắt, hệ thống sẽ từ chối tải lên.</p>
      <button type="submit" disabled={!image || upload.isPending} className="rounded-md border px-3 py-2 text-sm disabled:opacity-40">{upload.isPending ? 'Đang gửi ảnh...' : 'Tải ảnh lên'}</button>
    </form> : <p className="text-xs text-muted-foreground">Tải ảnh đang tắt theo cấu hình của quản trị viên; ảnh đã có trong hồ sơ vẫn được lưu.</p>}
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); submit.mutate({ orderId, kind, note, ...(attachmentId ? { attachmentId } : {}) }) }}>
      <select aria-label="Loại bằng chứng" className="w-full rounded-md border bg-background p-2 text-sm" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
        <option value="SCREENSHOT">Ảnh màn hình</option><option value="DELIVERY">Bàn giao hàng</option><option value="CONVERSATION">Trao đổi hỗ trợ</option><option value="OTHER">Khác</option>
      </select>
      <select aria-label="Ảnh đã gửi trong chat" className="w-full rounded-md border bg-background p-2 text-sm" value={attachmentId} onChange={e => setAttachmentId(e.target.value)}>
        <option value="">Không chọn ảnh — chỉ lưu ghi chú</option>
        {files?.map(f => <option key={f.id} value={f.id}>{f.fileName} · {new Date(f.createdAt).toLocaleString('vi-VN')}</option>)}
      </select>
      {attachmentId && <EvidenceImage orderId={orderId} attachmentId={attachmentId} />}
      <textarea aria-label="Mô tả bằng chứng" className="w-full rounded-md border bg-background p-2 text-sm" minLength={12} maxLength={1500} rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Nêu sự kiện, thời gian và tình trạng hàng (không nhập bí mật)..." />
      <button type="submit" disabled={submit.isPending || note.trim().length < 12} className="rounded-md border px-3 py-2 text-sm disabled:opacity-40">Lưu vào hồ sơ bằng chứng</button>
    </form>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    {quote?.eligible && <p className="rounded-md bg-muted p-3 text-xs">Đề xuất hoàn tiền dịch vụ theo thời gian chưa sử dụng: <strong>{quote.suggestedVnd.toLocaleString('vi-VN')}đ</strong>. Đây không phải lệnh hoàn tiền; cần xác minh lỗi và Admin duyệt theo quy trình hiện tại.</p>}
  </section>
}
