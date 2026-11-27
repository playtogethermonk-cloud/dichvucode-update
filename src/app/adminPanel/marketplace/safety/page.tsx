"use client"
import Link from 'next/link'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTRPC } from '@/trpc/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
const cls = 'w-full rounded-lg border bg-background p-2 text-sm'
export default function AdminMarketplaceSafetyPage() {
  const trpc = useTRPC(), qc = useQueryClient()
  const [caseId, setCaseId] = useState(''), [level, setLevel] = useState(1), [reason, setReason] = useState(''),
    [days, setDays] = useState(''), [sanctionId, setSanctionId] = useState(''), [revokeReason, setRevokeReason] = useState(''),
    [delta, setDelta] = useState(-5), [scoreReason, setScoreReason] = useState(''), [orderId, setOrderId] = useState(''), [lookupId, setLookupId] = useState(''),
    [message, setMessage] = useState('')
  const { data: cases } = useQuery(trpc.adminMarketplaceRisk.cases.queryOptions({ status: 'RESOLVED' }))
  const { data: sanctions } = useQuery(trpc.adminMarketplaceSafety.sanctions.queryOptions({}))
  const { data: signals } = useQuery(trpc.adminMarketplaceSafety.integritySignals.queryOptions())
  const validId = (v: string) => /^[a-f\d]{24}$/i.test(v)
  const { data: evidence } = useQuery({ ...trpc.adminMarketplaceSafety.orderEvidence.queryOptions({ orderId: lookupId || '000000000000000000000000' }), enabled: validId(lookupId) })
  const { data: refundQuote } = useQuery({ ...trpc.adminMarketplaceSafety.refundQuote.queryOptions({ orderId: lookupId || '000000000000000000000000' }), enabled: validId(lookupId) })
  const refresh = async () => { await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceSafety.sanctions.queryKey() }) }
  const issue = useMutation(trpc.adminMarketplaceSafety.issueSanction.mutationOptions({ onSuccess: async () => { setMessage('Đã ban hành quyết định có nhật ký.'); await refresh() }, onError: e => setMessage(e.message) }))
  const revoke = useMutation(trpc.adminMarketplaceSafety.revokeSanction.mutationOptions({ onSuccess: async () => { setMessage('Đã thu hồi quyết định.'); await refresh() }, onError: e => setMessage(e.message) }))
  const adjust = useMutation(trpc.adminMarketplaceSafety.adjustReputation.mutationOptions({ onSuccess: () => setMessage('Đã ghi điều chỉnh điểm gắn với hồ sơ.'), onError: e => setMessage(e.message) }))
  return <div className="mx-auto max-w-6xl space-y-5 p-3 sm:p-6">
    <div><h1 className="text-2xl font-bold">Marketplace V4.4 · Trust & Safety</h1><p className="text-sm text-muted-foreground">Quyết định xử lý con người, không tự tịch thu tiền hoặc khóa liên đới từ IP. Mọi đề xuất hoàn tiền đều cần quy trình tài chính riêng.</p></div>
    <div className="flex gap-3 text-sm"><Link href="/adminPanel/marketplace/risk" className="text-primary underline">Hồ sơ rủi ro</Link><Link href="/adminPanel/marketplace/finance" className="text-primary underline">Tài chính Marketplace</Link></div>
    {message && <p role="status" className="rounded-lg border p-3 text-sm">{message}</p>}
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>Ban hành chế tài từ hồ sơ đã kết luận</CardTitle></CardHeader><CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Cấp 1: cảnh cáo; 2: tạm ngưng đăng/chỉnh sửa; 3–4: dừng đơn mới. Không ảnh hưởng xử lý đơn đã mua và không tự phong tỏa ví.</p>
        <form className="space-y-2" onSubmit={e => { e.preventDefault(); issue.mutate({ caseId, level, reason, ...(days ? { durationDays: Number(days) } : {}), acknowledgement: 'HUMAN_REVIEW_CONFIRMED' }) }}>
          <label className="block text-sm">Hồ sơ đã kết luận<select className={cls} value={caseId} onChange={e => setCaseId(e.target.value)} required>
            <option value="">Chọn hồ sơ</option>{cases?.map(c => <option key={c.id} value={c.id}>{c.storeId.slice(-8)} · {c.reason.slice(0,65)}</option>)}
          </select></label>
          <label className="block text-sm">Cấp chế tài<select className={cls} value={level} onChange={e => setLevel(Number(e.target.value))}>{[1,2,3,4].map(n => <option key={n} value={n}>Cấp {n}</option>)}</select></label>
          <label className="block text-sm">Hiệu lực (ngày; để trống dùng mặc định, cấp 4 không hết hạn)<input type="number" min={1} max={365} value={days} onChange={e => setDays(e.target.value)} className={cls} disabled={level === 4}/></label>
          <label className="block text-sm">Lý do dựa trên bằng chứng<textarea required rows={3} minLength={12} maxLength={1200} value={reason} onChange={e => setReason(e.target.value)} className={cls}/></label>
          <Button disabled={issue.isPending || !caseId || reason.trim().length < 12}>Ghi quyết định sau khi đã xem hồ sơ</Button>
        </form>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Điều chỉnh uy tín bằng quyết định có lý do</CardTitle></CardHeader><CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Tối đa ±25 điểm mỗi hồ sơ. Một hồ sơ chỉ được điều chỉnh một lần. Không tự khóa hoặc tăng hiển thị bằng điểm này.</p>
        <form className="space-y-2" onSubmit={e => { e.preventDefault(); adjust.mutate({ caseId, delta, reason: scoreReason }) }}>
          <p className="text-sm">Hồ sơ: {caseId || 'Chọn hồ sơ ở cột bên trái'}</p>
          <label className="block text-sm">Mức thay đổi<input type="number" min={-25} max={25} step={1} value={delta} onChange={e => setDelta(Number(e.target.value))} className={cls}/></label>
          <label className="block text-sm">Lý do<textarea minLength={12} maxLength={1200} rows={3} required value={scoreReason} onChange={e => setScoreReason(e.target.value)} className={cls}/></label>
          <Button variant="outline" disabled={adjust.isPending || !caseId || delta === 0 || scoreReason.trim().length < 12}>Điều chỉnh điểm</Button>
        </form>
      </CardContent></Card>
    </div>
    <Card><CardHeader><CardTitle>Danh sách quyết định và quyền thu hồi</CardTitle></CardHeader><CardContent className="space-y-3">
      {!sanctions?.length ? <p className="text-sm text-muted-foreground">Chưa có quyết định xử phạt.</p> : sanctions.map(s => <section key={s.id} className="rounded-lg border p-3 text-sm">
        <div className="flex flex-wrap justify-between gap-2"><strong>{s.storeId} · Cấp {s.level}</strong><span>{s.status} · {s.effect}</span></div>
        <p>{s.reason}</p><p className="text-xs text-muted-foreground">{new Date(s.createdAt).toLocaleString('vi-VN')}{s.expiresAt ? ` · Hết hạn: ${new Date(s.expiresAt).toLocaleString('vi-VN')}` : ''}</p>
        {s.status === 'ACTIVE' && <button className="mt-2 rounded-md border px-3 py-1 text-xs" onClick={() => { setSanctionId(s.id); setRevokeReason('') }}>Xem xét thu hồi</button>}
      </section>)}
      {sanctionId && <form className="space-y-2 border-t pt-3" onSubmit={e => { e.preventDefault(); revoke.mutate({ sanctionId, reason: revokeReason }) }}>
        <p className="text-sm">Thu hồi quyết định {sanctionId}</p><textarea className={cls} minLength={12} maxLength={1200} required rows={2} value={revokeReason} onChange={e => setRevokeReason(e.target.value)} placeholder="Lý do thu hồi..."/>
        <Button disabled={revoke.isPending || revokeReason.trim().length < 12} variant="outline">Xác nhận thu hồi</Button>
      </form>}
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Cảnh báo gian lận — chỉ đề nghị kiểm tra</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
      <p className="text-xs text-muted-foreground">Phát hiện hash kho giống nhau ở nhiều gian hàng và cụm đánh giá 5 sao dồn dập trong 30 ngày. Có thể là hàng dùng chung hợp pháp; không tự xử phạt hoặc truy xuất bí mật kho.</p>
      <div className="grid gap-3 sm:grid-cols-2"><section><h3 className="font-semibold">Trùng mã kho giữa các shop</h3>{!signals?.duplicateStock.length ? <p className="text-muted-foreground">Chưa có tín hiệu.</p> : signals.duplicateStock.map(x => <p key={x.storeId} className="break-all py-1 text-xs">{x.storeId} · {x.sharedHashGroups} nhóm hash cần kiểm tra</p>)}</section>
      <section><h3 className="font-semibold">Cụm đánh giá 5 sao cần đối chiếu</h3>{!signals?.reviewBursts.length ? <p className="text-muted-foreground">Chưa có tín hiệu.</p> : signals.reviewBursts.map(x => <p key={x.storeId} className="break-all py-1 text-xs">{x.storeId} · {x.suspiciousBuyerDays} cụm</p>)}</section></div>
    </CardContent></Card>
    <Card><CardHeader><CardTitle>Tra cứu chứng cứ & đề xuất hoàn tiền theo thời gian</CardTitle></CardHeader><CardContent className="space-y-3">
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setLookupId(orderId) }}><input className={cls} pattern="[0-9a-fA-F]{24}" required value={orderId} onChange={e => setOrderId(e.target.value)} placeholder="Mã đơn hàng"/><Button disabled={!validId(orderId)}>Tra cứu</Button></form>
      {evidence && <div className="space-y-2"><h3 className="text-sm font-semibold">Bằng chứng tham chiếu ({evidence.length})</h3>{evidence.map(e => <p key={e.id} className="rounded-lg bg-muted p-2 text-xs">{e.actor} · {e.kind} · {new Date(e.createdAt).toLocaleString('vi-VN')} · {e.note}</p>)}</div>}
      {refundQuote && <p className="rounded-md border p-3 text-sm">{refundQuote.eligible ? <>Đề xuất pro-rata: <strong>{refundQuote.suggestedVnd.toLocaleString('vi-VN')}đ</strong> — chỉ tham khảo; không tự hoàn tiền.</> : refundQuote.reason}</p>}
    </CardContent></Card>
  </div>
}
