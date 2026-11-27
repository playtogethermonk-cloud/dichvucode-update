"use client"
import { useState, type FormEvent } from "react"
import Link from "next/link"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { useSmmLocale } from "@/components/smm/SmmLocaleProvider"
import { MarketAppFrame, MarketHeading } from "@/components/marketplace/market-app-frame"

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(value) + "đ"
interface PreviewInput {
  serviceId: string
  links: string[]
  quantityPerLink: number
  runs: number
  intervalMinutes: number
  startAt: string
}
export default function SmmBatchPlanPage() {
  const trpc = useTRPC()
  const { t } = useSmmLocale()
  const info = useQuery(trpc.smm.info.queryOptions())
  const catalog = useQuery({ ...trpc.smm.catalog.queryOptions(), enabled: info.data?.mode !== "disabled" && Boolean(info.data) })
  const [serviceId, setServiceId] = useState("")
  const [rawLinks, setRawLinks] = useState("")
  const [quantityPerLink, setQuantityPerLink] = useState(1000)
  const [runs, setRuns] = useState(1)
  const [intervalMinutes, setIntervalMinutes] = useState(60)
  const [startLocal, setStartLocal] = useState("")
  const [submitted, setSubmitted] = useState<PreviewInput | null>(null)
  const [formError, setFormError] = useState("")
  const [clientBatchKey, setClientBatchKey] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [placed, setPlaced] = useState<{ batchId: string; lineCount: number; reservedVnd: number; idempotent: boolean } | null>(null)
  const live = useQuery(trpc.smmLive.status.queryOptions())
  const batches = useQuery({ ...trpc.smmLive.batches.queryOptions(), enabled: live.data?.checkoutEnabled === true })
  const place = useMutation(trpc.smmLive.placeBatch.mutationOptions({
    onSuccess: result => { setPlaced(result); setConfirmed(false); void batches.refetch() },
  }))
  const cancel = useMutation(trpc.smmLive.cancelBatch.mutationOptions({
    onSuccess: () => { void batches.refetch() },
  }))
  const resetQuote = () => { setSubmitted(null); setClientBatchKey(""); setConfirmed(false); setPlaced(null) }
  const preview = useQuery({
    ...trpc.smm.previewBatch.queryOptions(submitted ?? {
      serviceId: "000000000000000000000000", links: ["https://example.com/"],
      quantityPerLink: 1000, runs: 1, intervalMinutes: 0, startAt: "2026-11-21T00:00:00.000Z",
    }),
    enabled: Boolean(submitted && info.data?.mode !== "disabled"),
  })
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    resetQuote()
    setFormError("")
    try {
      const date = new Date(startLocal)
      if (!startLocal || !Number.isFinite(date.getTime())) throw new Error("Vui lòng chọn ngày giờ chạy hợp lệ")
      setSubmitted({ serviceId, links: rawLinks.split(/\r?\n/).map(s => s.trim()).filter(Boolean), quantityPerLink, runs, intervalMinutes, startAt: date.toISOString() })
      // Keep this key unchanged on retries/ambiguous HTTP results: an accidental
      // second click may never reserve a second batch.
      setClientBatchKey(crypto.randomUUID().replaceAll("-", ""))
    } catch (error) { setFormError(error instanceof Error ? error.message : "Dữ liệu chưa hợp lệ") }
  }
  return <MarketAppFrame>
    <main className="mx-auto max-w-5xl space-y-6 p-4">
      <MarketHeading title={t("plan.title")} subtitle={t("plan.subtitle")} />
      <Link href="/smm" className="text-sm underline">{t("plan.back")}</Link>
      {info.data?.mode === "disabled" ? <p role="alert" className="rounded-lg border p-4">{t("plan.noMode")}</p> : <>
        <p className="rounded-lg border p-3 text-sm">Tối đa 20 link, 20 đợt và 200 đơn con; chỉ hỗ trợ dịch vụ <strong>Default</strong>. Khi xác nhận, hệ thống giữ trước tổng số tiền của tất cả đơn con trong ví VNHOST. NCC chỉ được nhận từng đơn khi tới giờ chạy và worker đang hoạt động.</p>
        <form onSubmit={onSubmit} className="grid gap-4 rounded-xl border p-4 md:grid-cols-2">
          <label className="space-y-1 text-sm md:col-span-2">{t("plan.service")}
            <select required value={serviceId} onChange={e => { setServiceId(e.target.value); resetQuote() }} className="block w-full rounded border bg-background p-2">
              <option value="">Chọn dịch vụ Default</option>
              {catalog.data?.filter(s => s.type === "Default").map(s => <option key={s.id} value={s.id}>{s.name} · {s.min}–{s.max}/đợt</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm md:col-span-2">{t("plan.links")}
            <textarea required rows={4} maxLength={41000} value={rawLinks} onChange={e => { setRawLinks(e.target.value); resetQuote() }} placeholder="https://social.example/post/123" className="block w-full rounded border bg-background p-2" />
          </label>
          <label className="space-y-1 text-sm">{t("plan.totalQuantity")}
            <input required type="number" min={1} max={1000000000} step={1} value={quantityPerLink} onChange={e => { setQuantityPerLink(Number(e.target.value)); resetQuote() }} className="block w-full rounded border bg-background p-2" />
          </label>
          <label className="space-y-1 text-sm">{t("plan.runs")}
            <input required type="number" min={1} max={20} step={1} value={runs} onChange={e => { setRuns(Number(e.target.value)); resetQuote() }} className="block w-full rounded border bg-background p-2" />
          </label>
          <label className="space-y-1 text-sm">{t("plan.interval")}
            <input required type="number" min={runs === 1 ? 0 : 5} max={43200} step={1} value={intervalMinutes} onChange={e => { setIntervalMinutes(Number(e.target.value)); resetQuote() }} className="block w-full rounded border bg-background p-2" />
          </label>
          <label className="space-y-1 text-sm">{t("plan.start")}
            <input required type="datetime-local" value={startLocal} onChange={e => { setStartLocal(e.target.value); resetQuote() }} className="block w-full rounded border bg-background p-2" />
          </label>
          <button type="submit" disabled={info.isLoading || !serviceId || preview.isFetching} className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50 md:col-span-2">{t("plan.preview")}</button>
        </form>
        {(formError || preview.error) && <p role="alert" className="rounded border border-destructive p-3 text-destructive">{formError || preview.error?.message}</p>}
        {preview.isFetching && <p role="status">Đang kiểm tra kế hoạch…</p>}
        {submitted && preview.data && <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">{t("plan.result")}</h2>
          <p>{preview.data.orderCount} đơn con · {preview.data.totalQuantity.toLocaleString("vi-VN")} đơn vị · <strong>{money(preview.data.totalVnd)}</strong> · Hạng {preview.data.pricingTier}</p>
          <p className="text-xs text-muted-foreground">{preview.data.note} Hiển thị tối đa 50 dòng đầu.</p>
          <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr><th className="p-2">Đợt</th><th className="p-2">Link</th><th className="p-2">Số lượng</th><th className="p-2">Ngày giờ UTC</th><th className="p-2">Tiền VND</th></tr></thead><tbody>
            {preview.data.lines.slice(0, 50).map(line => <tr key={line.sequence} className="border-t"><td className="p-2">{line.run}</td><td className="max-w-44 break-all p-2">{line.link}</td><td className="p-2">{line.quantity}</td><td className="p-2">{line.dueAt}</td><td className="p-2">{money(line.priceVnd)}</td></tr>)}
          </tbody></table></div>
          {live.data?.checkoutEnabled === true ? <div className="space-y-3 rounded-lg border p-3">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={place.isPending || Boolean(placed)} />Tôi xác nhận giữ trước {money(preview.data.totalVnd)} cho toàn bộ {preview.data.orderCount} đơn. Chỉ hủy trọn batch trước khi bất kỳ đơn con nào được gửi tới NCC.</label>
            <button type="button" disabled={!confirmed || !clientBatchKey || place.isPending || Boolean(placed)} onClick={() => {
              place.mutate({ ...submitted, expectedTotalVnd: preview.data.totalVnd, clientBatchKey })
            }} className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">{place.isPending ? "Đang giữ tiền và tạo đơn…" : "Xác nhận đặt batch thật"}</button>
            {placed && <p role="status" className="text-sm">Đã tạo batch <code>{placed.batchId}</code> · {placed.lineCount} đơn con · giữ {money(placed.reservedVnd)}. {placed.idempotent ? "Yêu cầu lặp an toàn." : "Đợi worker xử lý đúng lịch."}</p>}
            {place.error && <p role="alert" className="text-sm text-destructive">{place.error.message}. Nếu không rõ trạng thái mạng, kiểm tra danh sách batch bên dưới trước khi thử lại với cùng khóa.</p>}
          </div> : <p className="rounded border p-3 text-sm">Đặt đơn thật đang tắt theo cấu hình production. Bạn có thể xem báo giá nhưng không giữ tiền.</p>}
        </section>}
        {live.data?.checkoutEnabled === true && <section className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">Batch đã đặt của tôi</h2>
          <p className="text-xs text-muted-foreground">Chỉ được hủy nếu tất cả đơn con chưa được worker nhận. Nếu có đơn đã gửi, hủy sẽ bị từ chối và không thay đổi ví.</p>
          {batches.data?.length === 0 && <p className="text-sm">Chưa có batch nào.</p>}
          {batches.data?.map(b => <div key={b.batchId} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm">
            <div><p className="font-mono text-xs">{b.batchId}</p><p>{b.lineCount} đơn · giữ {money(b.reservedVnd)} · {b.status}</p></div>
            {b.status === "RESERVED" && <button type="button" className="rounded border px-3 py-2 disabled:opacity-50" disabled={cancel.isPending} onClick={() => {
              if (window.confirm("Chỉ hủy nếu toàn bộ đơn vẫn chưa được gửi NCC. Tiếp tục?")) cancel.mutate({ batchId: b.batchId })
            }}>Hủy nếu chưa gửi</button>}
          </div>)}
          {cancel.error && <p role="alert" className="text-sm text-destructive">{cancel.error.message}</p>}
        </section>}
      </>}
    </main>
  </MarketAppFrame>
}
