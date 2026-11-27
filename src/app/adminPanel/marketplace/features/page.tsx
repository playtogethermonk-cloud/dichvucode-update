"use client"
import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
const options = [
  { key: "wholesale", title: "Giá sỉ và mua số lượng lớn", detail: "Áp dụng bậc giá tại checkout theo đúng lượng mua; mặc định tắt." },
  { key: "negotiations", title: "Thương lượng giá Buyer–Seller", detail: "Đề xuất và trả giá ngược, sử dụng checkout chung; mặc định tắt." },
  { key: "stockReservations", title: "Giữ kho khi checkout", detail: "Giữ tối đa 5 phút với hàng kho thực, giải phóng bằng worker; mặc định tắt." },
  { key: "recurringPurchases", title: "Lịch mua hàng định kỳ", detail: "Đến kỳ chỉ nhắc thanh toán, KHÔNG tự trừ ví." },
  { key: "milestoneContracts", title: "Giao dịch theo từng mốc", detail: "Từng mốc cần Buyer thanh toán xác nhận; không tự trừ tiền cho mốc sau." },
  { key: "stockBatches", title: "Kho theo lô, kiểm tra trùng", detail: "Nhập kho có mã lô; cách ly tài nguyên chưa giao." },
  { key: "sellerAutomation", title: "Quy tắc giá và nhật ký Seller", detail: "Chế độ gợi ý hoặc tự cập nhật giá trong giới hạn Seller đặt." },
  { key: "qualityPolicies", title: "Chính sách danh mục & quản trị chất lượng", detail: "Admin đặt ngưỡng bán và chính sách; không duyệt từng sản phẩm." },
  { key: "warranty", title: "Bảo hành và giao hàng thay thế", detail: "Buyer gửi yêu cầu theo đơn. Seller giao lại, Admin xử lý trường hợp vượt thẩm quyền." },
  { key: "orderChat", title: "Trao đổi Buyer–Seller theo đơn", detail: "Tin nhắn theo đơn đã mua, giữ lịch sử để hỗ trợ khiếu nại." },
  { key: "chatAttachments", title: "Đính kèm ảnh vào chat theo đơn", detail: "Tệp mã hóa, chỉ người tham gia đơn xem được. PNG/JPEG/WebP ≤512KB; không nhận video. Video chia sẻ bằng liên kết Google Drive trong chat. Cần dịch vụ ClamAV (quét mã độc) hoạt động; nếu thiếu, backend từ chối ảnh. Mặc định tắt." },
  { key: "favorites", title: "Yêu thích sản phẩm", detail: "Lưu danh sách sản phẩm quan tâm." },
  { key: "follows", title: "Theo dõi gian hàng", detail: "Theo dõi gian hàng Seller đang hoạt động." },
  { key: "savedSearches", title: "Lưu bộ tìm kiếm", detail: "Lưu từ khóa, danh mục và kênh tìm kiếm." },
  { key: "productQuestions", title: "Hỏi đáp công khai trên sản phẩm", detail: "Buyer hỏi, Seller được cấp quyền trả lời." },
  { key: "sellerVouchers", title: "Voucher của Seller", detail: "Seller tạo mã giảm giá riêng; backend tính lại khi thanh toán. Mặc định tắt cho tới khi kiểm thử tài chính." },
  { key: "flashSales", title: "Flash Sale từ giá giảm thật", detail: "Hiển thị các sản phẩm có lịch giảm giá hợp lệ; checkout vẫn kiểm tra giá tại server. Mặc định tắt." },
  { key: "marketplaceAffiliate", title: "Affiliate từ phí sàn", detail: "Chỉ chia một phần phí sàn sau khi quyết toán. Có nguy cơ trả hoa hồng kép với chương trình cũ; tắt mặc định." },
  { key: "sellerBundles", title: "Combo nhiều sản phẩm", detail: "Seller ghép 2–5 sản phẩm đang bán; đơn được xử lý qua giỏ hàng VNHost gốc. Không áp dụng giảm giá tự động." },
  { key: "sellerPromotions", title: "Quảng bá Seller và gói Premium", detail: "Seller gửi yêu cầu, Admin đối soát ngân hàng và duyệt thủ công. Có nhãn tài trợ, không tự trừ ví; mặc định tắt." },
  { key: "postSettlementRecovery", title: "Đối soát hoàn tiền sau quyết toán", detail: "Chỉ Admin mở yêu cầu; thu hồi từ số dư Seller và các khoản quyết toán về sau. Chỉ hoàn cho Buyer khi thu hồi đủ. Mặc định tắt, cần nghiệm thu sổ cái MongoDB." },
  { key: "buyerRequests", title: "Trung tâm yêu cầu tìm hàng và báo giá", detail: "Buyer đăng nhu cầu, Seller gửi báo giá; chưa tự thu tiền theo báo giá." },
] as const
export default function MarketplaceFeaturesAdmin() {
  const trpc = useTRPC(), qc = useQueryClient()
  const [filter, setFilter] = useState<"ALL" | "OPEN" | "ESCALATED">("ESCALATED"), [replacement, setReplacement] = useState(""), [replacementNote, setReplacementNote] = useState("")
  const { data, isLoading, error } = useQuery(trpc.adminMarketplaceExtensions.features.queryOptions())
  const { data: audits } = useQuery(trpc.adminMarketplaceExtensions.featureAudit.queryOptions())
  const { data: warranties } = useQuery(trpc.adminMarketplaceExtensions.warranties.queryOptions({ status: filter }))
  const [draft, setDraft] = useState<typeof data | null>(null), [notice, setNotice] = useState(""), [selected, setSelected] = useState<string | null>(null), [note, setNote] = useState("")
  useEffect(() => {
    if (data)
      setDraft(data)
  }, [data])
  const save = useMutation(trpc.adminMarketplaceExtensions.saveFeatures.mutationOptions({ onSuccess: async () => { setNotice("Đã lưu cấu hình tính năng."); await Promise.all([qc.invalidateQueries({ queryKey: trpc.adminMarketplaceExtensions.features.queryKey() }), qc.invalidateQueries({ queryKey: trpc.adminMarketplaceExtensions.featureAudit.queryKey() }), qc.invalidateQueries({ queryKey: trpc.marketplaceExtensions.featureFlags.queryKey() })]) }, onError: e => setNotice(e.message) }))
  const decide = useMutation(trpc.adminMarketplaceExtensions.decideWarranty.mutationOptions({ onSuccess: async () => { setNotice("Đã cập nhật phiếu bảo hành."); setSelected(null); setNote(""); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceExtensions.warranties.queryKey({ status: filter }) }) }, onError: e => setNotice(e.message) }))
  const officialReplace = useMutation(trpc.adminMarketplaceExtensions.replaceOfficialWarranty.mutationOptions({ onSuccess: async () => { setNotice("Đã giao tài nguyên thay thế từ gian hàng Official."); setReplacement(""); setReplacementNote(""); setSelected(null); await qc.invalidateQueries({ queryKey: trpc.adminMarketplaceExtensions.warranties.queryKey({ status: filter }) }) }, onError: e => setNotice(e.message) }))
  return <div className="mx-auto max-w-5xl space-y-6 p-3 sm:p-6">
    <div>
      <h1 className="text-2xl font-bold">Tính năng mở rộng Marketplace</h1>
      <p className="mt-1 text-sm text-muted-foreground">Sử dụng UI và cấu hình MongoDB của VNHost, không tạo giao diện riêng. Luồng an toàn tiền và phân quyền không thể tắt bằng công tắc.</p>
    </div>
    <Card>
      <CardHeader>
        <CardTitle>Tính năng Buyer / Seller</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading ? <p>Đang tải cấu hình...</p> : error ? <p role="alert" className="text-destructive">{error.message}</p> : draft && options.map(o => <label key={o.key} className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <span className="min-w-0 flex-1">
            <strong className="text-sm">{o.title}</strong>
            <span className="mt-1 block text-xs text-muted-foreground">{o.detail}</span>
          </span>
          <Switch checked={draft[o.key]} onCheckedChange={v => setDraft(old => old ? { ...old, [o.key]: v } : old)} aria-label={o.title} />
        </label>)}
        <p className="text-xs text-muted-foreground">Tắt một tính năng sẽ ngừng thao tác mới; các hồ sơ, tin nhắn và dữ liệu cũ vẫn được lưu để đối soát.</p>
        <Button disabled={!draft || save.isPending || JSON.stringify(draft) === JSON.stringify(data)} onClick={() => {
          if (draft && window.confirm("Lưu cấu hình tính năng Marketplace?"))
            save.mutate(draft)
        }}>Lưu cấu hình</Button>
        {notice && <p role="status" className="text-sm">{notice}</p>}
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Yêu cầu bảo hành cần Admin xem xét</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">{(["ESCALATED", "OPEN", "ALL"] as const).map(v => <Button key={v} size="sm" variant={filter === v ? "default" : "outline"} onClick={() => setFilter(v)}>{v}</Button>)}</div>
        {!warranties?.length ? <p className="text-sm text-muted-foreground">Không có yêu cầu bảo hành được chuyển cấp.</p> : warranties.map(w => <section key={w.id} className="rounded-lg border p-3">
          <p className="break-all text-sm font-medium">Đơn {w.orderId} · {w.status}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm">{w.reason}</p>{selected === w.id ? <div className="mt-3 space-y-2">
            <textarea className="w-full rounded-lg border bg-background p-2 text-sm" value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={3} placeholder="Ghi rõ kết quả xác minh, ít nhất 12 ký tự" />
            <div className="flex gap-2">
              <Button variant="outline" disabled={note.trim().length < 12 || decide.isPending} onClick={() => decide.mutate({ warrantyId: w.id, action: "REJECT", note })}>Từ chối theo căn cứ</Button>
              <Button variant="outline" disabled={note.trim().length < 12 || decide.isPending} onClick={() => decide.mutate({ warrantyId: w.id, action: "ESCALATE", note })}>Ghi nhận đang kiểm tra</Button>
            </div>
            {w.status === "OPEN" && <div className="mt-3 space-y-2 border-t pt-3">
              <p className="text-sm font-medium">Giao lại hàng Official (không áp dụng cho Seller)</p>
              <textarea rows={4} className="w-full rounded-lg border bg-background p-2 text-sm" placeholder="Mỗi dòng một tài nguyên thay thế" value={replacement} onChange={e => setReplacement(e.target.value)} />
              <input className="w-full rounded-lg border bg-background p-2 text-sm" placeholder="Ghi chú xử lý (ít nhất 10 ký tự)" value={replacementNote} onChange={e => setReplacementNote(e.target.value)} />
              <Button variant="outline" disabled={officialReplace.isPending || !replacement.trim() || replacementNote.trim().length < 10} onClick={() => officialReplace.mutate({ warrantyId: w.id, lines: replacement.split(/\r?\n/).map(x => x.trim()).filter(Boolean), note: replacementNote })}>Giao hàng Official thay thế</Button>
            </div>}
          </div> : <Button variant="outline" className="mt-2" size="sm" onClick={() => setSelected(w.id)}>Xử lý</Button>}</section>)}
        <p className="text-xs text-muted-foreground">Chức năng này không tự động hoàn tiền hoặc trừ doanh thu đã quyết toán; tranh chấp tài chính phải xử lý qua quy trình Admin đơn hàng.</p>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle>Nhật ký thay đổi</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{!audits?.length ? <p className="text-sm text-muted-foreground">Chưa có thay đổi.</p> : audits.map(a => <div key={a.id} className="rounded-lg border p-3 text-xs">
        <p>{new Date(a.createdAt).toLocaleString("vi-VN")} · Admin {a.adminId}</p>{options.filter(o => a.previous[o.key] !== a.next[o.key]).map(o => <p key={o.key}>{o.title}: {a.previous[o.key] ? "Bật" : "Tắt"} → {a.next[o.key] ? "Bật" : "Tắt"}</p>)}</div>)}</CardContent>
    </Card>
  </div>
}
