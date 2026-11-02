"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Share2, Copy, Check, RotateCcw, Loader2, AlertTriangle } from "lucide-react";
import { getOrCreateShareToken, regenerateShareToken } from "@/actions/testing/practice-share.actions";

export default function ShareScheduleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchToken = async () => {
    setLoading(true);
    const res = await getOrCreateShareToken();
    if (res.success && res.token) setToken(res.token);
    setLoading(false);
  };

  useEffect(() => {
    if (open) {
      setCopied(false);
      fetchToken();
    }
  }, [open]);

  const shareUrl = token && typeof window !== "undefined" ? `${window.location.origin}/share/practice?token=${token}` : "";

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Không thể sao chép tự động, vui lòng chọn và sao chép liên kết thủ công.");
    }
  };

  const handleRegenerate = async () => {
    if (!confirm("Tạo lại liên kết mới? Liên kết cũ đã gửi cho giáo viên sẽ không còn dùng được nữa.")) return;
    setRegenerating(true);
    const res = await regenerateShareToken();
    if (res.success && res.token) setToken(res.token);
    else alert("Lỗi: " + res.error);
    setRegenerating(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-0 overflow-hidden border-0 shadow-2xl rounded-2xl">
        <div className="bg-gradient-to-r from-sky-600 to-cyan-600 p-6 text-white shrink-0">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <Share2 className="w-6 h-6 text-sky-100" />
              Chia sẻ lịch tập xe
            </DialogTitle>
            <DialogDescription className="text-sky-100/80 text-sm mt-1">
              Gửi liên kết này cho giáo viên để họ tự xem lịch và đăng ký khung giờ tập.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex flex-col gap-4 p-6 bg-slate-50/50">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Liên kết chia sẻ</label>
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
                  className="w-full h-10 border border-slate-200 rounded-md px-3 text-sm text-slate-900 bg-slate-50 truncate"
                />
                <Button
                  onClick={handleCopy}
                  className={`h-10 px-4 shrink-0 ${copied ? "bg-emerald-600 hover:bg-emerald-700" : "bg-sky-600 hover:bg-sky-700"} text-white`}
                >
                  {copied ? <Check className="w-4 h-4 mr-1.5" /> : <Copy className="w-4 h-4 mr-1.5" />}
                  {copied ? "Đã chép" : "Sao chép"}
                </Button>
              </div>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleRegenerate}
              disabled={regenerating || loading}
              className="text-amber-700 border-amber-200 hover:bg-amber-50"
            >
              {regenerating ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-1.5" />}
              Tạo lại liên kết
            </Button>
          </div>

          <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Bất kỳ ai có liên kết này đều có thể xem lịch và tự đăng ký khung giờ (tự nhập tên). Trang chia sẻ chỉ cho phép xem lịch và
              đăng ký — không truy cập được các chức năng quản trị khác của hệ thống.
            </span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
