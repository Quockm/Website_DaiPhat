"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Share2, Copy, Check, RotateCcw, Loader2, AlertTriangle, ExternalLink, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { getOrCreateYardShareToken, regenerateYardShareToken } from "@/actions/yard-practice/yard-share.actions";

export default function YardShareDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [shortCode, setShortCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const fetchToken = async () => {
    setLoading(true);
    const res = await getOrCreateYardShareToken();
    if (res.success && res.shortCode) setShortCode(res.shortCode);
    setLoading(false);
  };

  useEffect(() => {
    if (open) {
      setCopied(false);
      fetchToken();
    }
  }, [open]);

  const shareUrl = shortCode && typeof window !== "undefined" ? `${window.location.origin}/s/${shortCode}` : "";

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Vui lòng chọn và sao chép liên kết thủ công.");
    }
  };

  const handleRegenerate = async () => {
    if (!confirm("Tạo lại mã liên kết rút gọn mới? Liên kết cũ đã gửi cho giáo viên sẽ bị vô hiệu hóa.")) return;
    setRegenerating(true);
    const res = await regenerateYardShareToken();
    if (res.success && res.shortCode) setShortCode(res.shortCode);
    else alert("Lỗi: " + res.error);
    setRegenerating(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-0 overflow-hidden rounded-xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-sky-50 text-sky-600 border border-sky-100 shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold text-slate-800">
                  Chia sẻ Lịch Thuê Xe Tập Sân (Link rút gọn)
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-0.5">
                  Giáo viên mở link này từ xa để xem xe nào đang trống / đang tập và đặt giữ chỗ trước cho mọi ngày.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="p-6 bg-white space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                Liên kết rút gọn công khai
              </label>
              {shortCode && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Mã ngắn: {shortCode}
                </span>
              )}
            </div>

            {loading ? (
              <div className="h-10 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full h-10 border border-slate-300 rounded-lg px-3 text-sm text-slate-900 bg-slate-50 truncate font-bold tracking-tight"
                />
                <Button
                  onClick={handleCopy}
                  className={`shrink-0 ${
                    copied ? "bg-emerald-600 hover:bg-emerald-700" : "bg-indigo-600 hover:bg-indigo-700"
                  } text-white`}
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? "Đã chép" : "Sao chép"}</span>
                </Button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {shareUrl && (
                <>
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Mở thử trang
                  </a>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowQr((v) => !v)}
                    className="text-slate-700 border-slate-200 text-xs"
                  >
                    <QrCode className="w-3.5 h-3.5 text-slate-600" />
                    <span>{showQr ? "Ẩn mã QR" : "Hiện mã QR"}</span>
                  </Button>
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={handleRegenerate}
                disabled={regenerating || loading}
                className="text-amber-700 border-amber-200 hover:bg-amber-50 text-xs"
              >
                {regenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                <span>Đổi mã rút gọn mới</span>
              </Button>
            </div>
          </div>

          {showQr && shareUrl && (
            <div className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
                <QRCodeSVG value={shareUrl} size={156} level="M" />
              </div>
              <span className="text-xs text-slate-500 font-medium">
                Quét mã QR này để xem toàn bộ lịch xe tập trong sân (khác với tem QR dán riêng trên từng xe)
              </span>
            </div>
          )}

          <div className="flex items-start gap-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-3">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Link này giúp Giáo viên xem lịch toàn sân &amp; đặt giữ chỗ trước; khi đến sân nhận xe, Giáo viên quét <b>tem QR dán trên xe</b> để ghi nhận giờ Check-in / Check-out thực tế.
            </span>
          </div>
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
