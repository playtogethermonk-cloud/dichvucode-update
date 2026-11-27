"use client"

import { useEffect, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { useTRPC } from "@/trpc/client"
import { Save, Clock, ExternalLink } from "lucide-react"

export function AdminHostingRetentionConfig() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const configQuery = useQuery(trpc.adminHosting.getDeleteConfig.queryOptions())

  const [days, setDays] = useState("3")
  const [cpanelLink, setCpanelLink] = useState("")
  const [ns1, setNs1] = useState("ns1.vnhost.vn")
  const [ns2, setNs2] = useState("ns2.vnhost.vn")

  useEffect(() => {
    if (configQuery.data) {
      setDays(String(configQuery.data.hostingDeleteAfterDays ?? 3))
      setCpanelLink(configQuery.data.hostingCpanelLink ?? "")
      setNs1((configQuery.data as any).hostingNs1 || "ns1.vnhost.vn")
      setNs2((configQuery.data as any).hostingNs2 || "ns2.vnhost.vn")
    }
  }, [configQuery.data])

  const saveMutation = useMutation(
    trpc.adminHosting.updateDeleteConfig.mutationOptions({
      onSuccess: async (res) => {
        toast.success(res.message || "Đã lưu cấu hình Hosting")
        await queryClient.invalidateQueries({
          queryKey: trpc.adminHosting.getDeleteConfig.queryKey(),
        })
      },
      onError: (err) => {
        toast.error(err.message || "Không thể lưu cấu hình")
      },
    })
  )

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = Math.trunc(Number(days))
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 3650) {
      toast.error("Số ngày phải là số nguyên từ 0 đến 3650")
      return
    }

    const link = cpanelLink.trim()
    if (link && !/^https?:\/\//i.test(link)) {
      toast.error("Link cPanel phải bắt đầu bằng http:// hoặc https://")
      return
    }

    saveMutation.mutate({
      hostingDeleteAfterDays: parsed,
      hostingCpanelLink: link,
      hostingNs1: ns1.trim(),
      hostingNs2: ns2.trim(),
    })
  }

  return (
    <div className="rounded-xl border bg-card p-6 shadow-sm">
      <div className="border-b pb-4 mb-5">
        <h2 className="text-lg font-bold uppercase tracking-wider text-primary">
          Xoá Hosting hết hạn & Link cPanel
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Thiết lập thời gian lưu giữ dịch vụ quá hạn trước khi dọn dẹp và địa chỉ liên kết cổng đăng nhập cPanel.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
        <div className="space-y-2">
          <Label htmlFor="hosting-delete-days" className="font-medium flex items-center gap-2">
            <Clock className="h-4 w-4 text-muted-foreground" />
            Số ngày sẽ xoá sau khi Hosting hết hạn
          </Label>
          <div className="flex items-center gap-2">
            <Input
              id="hosting-delete-days"
              type="number"
              min={0}
              max={3650}
              step={1}
              required
              className="max-w-xs"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              disabled={configQuery.isLoading || saveMutation.isPending}
            />
            <span className="text-sm text-muted-foreground font-medium">ngày</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Ví dụ <strong>3</strong>: Hosting hết hạn sẽ được giữ thêm 3 ngày trước khi cron xoá tài khoản trên WHM/cPanel.
            Nhập <strong>0</strong> để cho phép xoá ngay sau khi dịch vụ chuyển trạng thái hết hạn.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="hosting-cpanel-link" className="font-medium flex items-center gap-2">
            <ExternalLink className="h-4 w-4 text-muted-foreground" />
            Link cPanel mặc định
          </Label>
          <Input
            id="hosting-cpanel-link"
            type="url"
            placeholder="https://cpanel.example.com:2083"
            value={cpanelLink}
            onChange={(e) => setCpanelLink(e.target.value)}
            disabled={configQuery.isLoading || saveMutation.isPending}
          />
          <p className="text-xs text-muted-foreground leading-relaxed">
            Link này sẽ hiển thị trực tiếp trong trang quản lý Hosting của khách hàng (ngay vị trí liên kết cPanel).
            Nếu để trống, hệ thống sẽ tự động dùng địa chỉ IP máy chủ: <code>http://[server_ip]:2082</code>.
          </p>
        </div>

        <div className="space-y-4 pt-2 border-t">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Cấu hình Nameservers mặc định cho Hosting</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Địa chỉ Nameservers để khách hàng trỏ domain về hosting của hệ thống (hiển thị trên trang quản lý Hosting khách hàng).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="hosting-ns1" className="font-medium">Nameserver 1 (NS1)</Label>
              <Input
                id="hosting-ns1"
                placeholder="ns1.vnhost.vn"
                value={ns1}
                onChange={(e) => setNs1(e.target.value)}
                disabled={configQuery.isLoading || saveMutation.isPending}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="hosting-ns2" className="font-medium">Nameserver 2 (NS2)</Label>
              <Input
                id="hosting-ns2"
                placeholder="ns2.vnhost.vn"
                value={ns2}
                onChange={(e) => setNs2(e.target.value)}
                disabled={configQuery.isLoading || saveMutation.isPending}
              />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <Button
            type="submit"
            className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={configQuery.isLoading || saveMutation.isPending}
          >
            <Save className="h-4 w-4" />
            {saveMutation.isPending ? "Đang lưu…" : "Lưu cấu hình"}
          </Button>
        </div>
      </form>
    </div>
  )
}
