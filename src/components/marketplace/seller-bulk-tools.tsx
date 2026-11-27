"use client"
import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { decodeMarketProductImport } from "@/lib/marketplace-import.mjs"
export function SellerBulkTools() {
  const trpc = useTRPC(), qc = useQueryClient()
  const { data: products } = useQuery(trpc.marketplaceSellerProducts.myProducts.queryOptions())
  const [text, setText] = useState(""), [excelProducts, setExcelProducts] = useState<ReturnType<typeof decodeMarketProductImport>>([]),
    [separator, setSeparator] = useState<"," | "\t">(","), [selected, setSelected] = useState<string[]>([]), [note, setNote] = useState("")
  const [saleProduct, setSaleProduct] = useState(""), [salePrice, setSalePrice] = useState(""), [start, setStart] = useState(""), [end, setEnd] = useState("")
  const excelPreview = useMutation(trpc.marketplaceSellerProducts.previewExcel.mutationOptions({ onSuccess: r => { setText(""); setExcelProducts(r.products); setNote(`Đã đọc ${r.products.length} sản phẩm từ XLSX. Kiểm tra trước khi đăng.`) }, onError: e => { setExcelProducts([]); setNote(e.message) } }))
  const importMutation = useMutation(trpc.marketplaceSellerProducts.bulkCreate.mutationOptions({ onSuccess: async (r) => { setNote(`Đã tạo ${r.created} sản phẩm.`); setText(""); setExcelProducts([]); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myProducts.queryKey() }) }, onError: e => setNote(e.message) }))
  const bulkStatus = useMutation(trpc.marketplaceSellerProducts.bulkStatus.mutationOptions({ onSuccess: async (r) => { setNote(`Đã cập nhật ${r.updated} sản phẩm.`); setSelected([]); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myProducts.queryKey() }) }, onError: e => setNote(e.message) }))
  const duplicate = useMutation(trpc.marketplaceSellerProducts.duplicateProduct.mutationOptions({ onSuccess: async () => { setNote("Đã tạo bản sao ở trạng thái tạm ngừng."); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myProducts.queryKey() }) }, onError: e => setNote(e.message) }))
  const schedule = useMutation(trpc.marketplaceSellerProducts.scheduleSale.mutationOptions({ onSuccess: async () => { setNote("Đã cập nhật lịch giảm giá."); await qc.invalidateQueries({ queryKey: trpc.marketplaceSellerProducts.myProducts.queryKey() }) }, onError: e => setNote(e.message) }))
  let parsed: ReturnType<typeof decodeMarketProductImport> = []
  let parseError = ""
  try {
    parsed = excelProducts.length ? excelProducts : (text.trim() ? decodeMarketProductImport(text, separator) : [])
  }
  catch (e) {
    parseError = (e as Error).message
  }
  return <div className="space-y-4">
    {note && <p role="status" className="rounded-lg border bg-muted p-3 text-sm">{note}</p>}
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Nhập hàng loạt sản phẩm CSV / TSV / Excel XLSX</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Tối đa 30 sản phẩm/lần. Các cột: name, category, price, deliveryMode, description, warrantyHours, variationGroup, variationLabel. DeliveryMode chỉ nhận INSTANT_STOCK hoặc MANUAL. Chức năng này không có API.</p>
        <div className="flex flex-wrap gap-3">
          <label className="text-sm">Định dạng<select className="ml-2 rounded-lg border bg-background p-2" value={separator} onChange={e => setSeparator(e.target.value as typeof separator)}>
            <option value=",">CSV (dấu phẩy)</option>
            <option value={"\t"}>TSV (tab)</option>
          </select>
          </label>
          <label className="text-sm">Đọc file CSV/TSV<input className="block max-w-full text-xs" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file)
              return
            if (file.size > 250000) {
              setNote("File quá lớn, tối đa 250 KB")
              return
            }
            setExcelProducts([])
            setText(await file.text())
            setSeparator(file.name.toLowerCase().endsWith(".tsv") ? "\t" : ",")
          }} />
          </label>
          <label className="text-sm">Đọc Excel (.xlsx)<input className="block max-w-full text-xs" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e => {
            const file = e.target.files?.[0]
            if (!file)
              return
            if (file.size > 524288) {
              setNote("File Excel tối đa 512 KB")
              return
            }
            const reader = new FileReader()
            reader.onload = () => {
              const b64 = String(reader.result).split(",")[1]
              if (b64)
                excelPreview.mutate({ base64: b64 })
            }
            reader.onerror = () => setNote("Không đọc được tệp Excel")
            reader.readAsDataURL(file)
          }} />
          </label>
        </div>
        <textarea rows={5} value={text} onChange={e => { setExcelProducts([]); setText(e.target.value) }} className="w-full rounded-lg border bg-background p-3 font-mono text-xs" placeholder="Dán dữ liệu CSV hoặc chọn tệp. Không cần nhập sản phẩm demo." />
        {excelPreview.isPending && <p role="status" className="text-sm text-muted-foreground">Đang đọc Excel...</p>}{parseError && <p role="alert" className="text-sm text-destructive">Dữ liệu không hợp lệ: {parseError}</p>}
        <p className="text-xs text-muted-foreground">{parsed.length} sản phẩm hợp lệ trong bản xem trước. Kiểm tra lại giá và mô tả trước khi đăng.</p>
        {parsed.length > 0 && <div className="max-h-40 overflow-y-auto rounded-lg border p-2 text-xs">{parsed.map((p, i) => <p key={i} className="border-b p-1">{p.name} · {p.price.toLocaleString("vi-VN")}đ · {p.deliveryMode}</p>)}</div>}
        <Button disabled={!parsed.length || !!parseError || excelPreview.isPending || importMutation.isPending} onClick={() => {
          if (window.confirm(`Đăng ${parsed.length} sản phẩm hợp lệ lên gian hàng?`))
            importMutation.mutate({ products: parsed as Parameters<typeof importMutation.mutate>[0]["products"] })
        }}>Đăng hàng loạt</Button>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sao chép và chỉnh sửa hàng loạt</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {!products?.length ? <p className="text-sm text-muted-foreground">Chưa có sản phẩm.</p> : <div className="max-h-60 space-y-2 overflow-y-auto">{products.map(p => <div key={p.id} className="flex flex-wrap items-center gap-2 border-b p-1 text-xs">
          <input type="checkbox" checked={selected.includes(p.id)} onChange={e => setSelected(a => e.target.checked ? [...a, p.id] : a.filter(id => id !== p.id))} />
          <span className="min-w-0 flex-1">{p.name} · {p.status}</span>
          <Button size="sm" variant="outline" disabled={duplicate.isPending} onClick={() => duplicate.mutate({ productId: p.id })}>Tạo bản sao</Button>
        </div>)}</div>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!selected.length || bulkStatus.isPending} onClick={() => bulkStatus.mutate({ productIds: selected, status: "PAUSED" })}>Tạm ngừng {selected.length} sản phẩm</Button>
          <Button disabled={!selected.length || bulkStatus.isPending} onClick={() => bulkStatus.mutate({ productIds: selected, status: "ACTIVE" })}>Mở bán sản phẩm đã chọn</Button>
        </div>
      </CardContent>
    </Card>
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Lên lịch giảm giá thật</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Giá giảm có hiệu lực theo giờ server. Checkout tính lại giá trên backend tại thời điểm tạo đơn. Không dùng giá giả ở frontend.</p>
        <label className="block text-sm">Sản phẩm<select value={saleProduct} onChange={e => setSaleProduct(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2">
          <option value="">Chọn sản phẩm</option>{products?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </label>
        <label className="block text-sm">Giá giảm (VNĐ)<input type="number" min={1000} value={salePrice} onChange={e => setSalePrice(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">Bắt đầu<input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
          </label>
          <label className="block text-sm">Kết thúc<input type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2" />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button disabled={!saleProduct || !salePrice || !start || !end || schedule.isPending} onClick={() => schedule.mutate({ productId: saleProduct, salePrice: Number(salePrice), startsAt: new Date(start), endsAt: new Date(end) })}>Lưu chương trình giảm giá</Button>
          <Button disabled={!saleProduct || schedule.isPending} variant="outline" onClick={() => schedule.mutate({ productId: saleProduct, salePrice: null })}>Xóa lịch giảm giá</Button>
        </div>
      </CardContent>
    </Card>
  </div>
}
