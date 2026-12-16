"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
} from "lucide-react";
import { saveManualCourseZaloGroup } from "@/actions/zalo-groups";
import { useToast } from "@/components/ui/toast";

export interface CourseZaloTarget {
  id: string;
  name?: string;
  hangXe?: string;
  trungTam?: string;
  zaloGroupLink?: string | null;
  zaloGroupName?: string | null;
}

export default function CourseZaloGroupModal({
  course,
  onClose,
  onSaved,
}: {
  course: CourseZaloTarget | null;
  onClose: () => void;
  onSaved: (maKhoa: string, groupLink: string, groupName: string) => void;
}) {
  const { toast } = useToast();
  const [groupLink, setGroupLink] = useState("");
  const [groupName, setGroupName] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!course) return;
    const isTT = (course.trungTam || "").toLowerCase().includes("tiến thành");
    const prefix = isTT ? "TT" : "ĐP";
    setGroupLink(course.zaloGroupLink || "");
    setGroupName(course.zaloGroupName || `${prefix} ${course.id}`.trim());
    setErrorMsg(null);
    setCopied(false);
  }, [course]);

  if (!course) return null;

  const existingLink = (course.zaloGroupLink || "").trim();

  const handleCopy = async () => {
    const target = existingLink || groupLink.trim();
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target);
      setCopied(true);
      toast({ title: "Đã sao chép link nhóm Zalo", type: "success" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Không sao chép được tự động", type: "error" });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    const res = await saveManualCourseZaloGroup({
      maKhoa: course.id,
      groupLink: groupLink.trim(),
      groupName: groupName.trim(),
    });
    setSaving(false);

    if (res.success && res.groupLink) {
      toast({
        title: `Đã gắn link nhóm Zalo cho khóa ${course.id}`,
        description: "Link & mã QR đã tự cập nhật lên trang chia sẻ khóa.",
        type: "success",
      });
      onSaved(course.id, res.groupLink, res.groupName || groupName.trim());
      onClose();
    } else {
      setErrorMsg(res.error || "Không lưu được link nhóm Zalo.");
    }
  };

  return (
    <Dialog open={Boolean(course)} onOpenChange={(v) => !v && !saving && onClose()}>
      <DialogContent className="max-w-md bg-white border border-slate-200 p-0 overflow-hidden">
        <DialogHeader className="px-5 py-4 bg-slate-50 border-b border-slate-200">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <MessageCircle className="w-4 h-4 text-sky-600 shrink-0" />
            <span>Nhóm Zalo lớp — {course.id}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            {course.name || course.id}
            {course.hangXe ? ` • Hạng ${course.hangXe}` : ""}
            {course.trungTam ? ` • ${course.trungTam}` : ""}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {existingLink ? (
            <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 flex items-center gap-3.5">
              <div className="p-2 rounded-lg bg-white border border-slate-200 shrink-0">
                <QRCodeSVG value={existingLink} size={100} level="M" />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="font-extrabold text-slate-900 truncate">
                  {course.zaloGroupName || course.id}
                </div>
                <div className="font-mono text-[11px] text-sky-700 truncate">
                  {existingLink}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700">Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Chép link</span>
                      </>
                    )}
                  </button>
                  <a
                    href={existingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-7 px-2.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-bold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Mở nhóm</span>
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 space-y-1">
              <div className="font-bold">Hướng dẫn gắn link nhóm (0đ):</div>
              <div>
                1. Trên Zalo Tuyển sinh, tạo nhóm <strong>{groupName}</strong> rồi sao chép{" "}
                <strong>Link tham gia nhóm</strong> (<code>https://zalo.me/g/...</code>).
              </div>
              <div>
                2. Dán link vào ô bên dưới → bấm Lưu để hiện QR & nút vào nhóm cho học viên/GV.
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">
              {existingLink ? "Cập nhật Link nhóm Zalo" : "Link tham gia nhóm Zalo *"}
            </label>
            <Input
              value={groupLink}
              onChange={(e) => setGroupLink(e.target.value)}
              placeholder="https://zalo.me/g/xxxxxx"
              className="h-9 font-mono text-xs"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">
              Tên nhóm hiển thị
            </label>
            <Input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="VD: ĐP 79106K26B001"
              className="h-9 text-xs font-semibold"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {errorMsg}
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={saving}
              className="cursor-pointer"
            >
              Đóng
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving || !groupLink.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Link2 className="w-3.5 h-3.5" />
              )}
              <span>{existingLink ? "Cập nhật link" : "Lưu link nhóm Zalo"}</span>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
