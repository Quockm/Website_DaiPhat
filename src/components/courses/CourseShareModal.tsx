"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  MessageSquareShare,
  Share2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  getCourseShareSettingsAction,
  updateCourseShareBaseCodeAction,
} from "@/actions/course-share";
import { useToast } from "@/components/ui/toast";

export interface ShareableCourseOption {
  id: string;
  name: string;
  hangXe?: string;
  trungTam?: string;
  khaiGiang?: string;
  beGiang?: string;
  totNghiep?: string;
  satHach?: string;
  lt?: { bd: string; kt: string };
  sh?: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
}

export default function CourseShareModal({
  open,
  initialCourseSuffix = "",
  courses = [],
  canManageBaseCode = false,
  onClose,
}: {
  open: boolean;
  initialCourseSuffix?: string;
  courses?: ShareableCourseOption[];
  canManageBaseCode?: boolean;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [baseCode, setBaseCode] = useState("tiendo");
  const [suffixInput, setSuffixInput] = useState(initialCourseSuffix);
  const [editingBase, setEditingBase] = useState(false);
  const [customBaseInput, setCustomBaseInput] = useState("");
  const [savingBase, setSavingBase] = useState(false);
  const [copiedType, setCopiedType] = useState<"pattern" | "course" | "zalo" | null>(
    null
  );
  const { toast } = useToast();

  useEffect(() => {
    if (!open) {
      setEditingBase(false);
      setCopiedType(null);
      return;
    }
    setSuffixInput(initialCourseSuffix || "");
    let cancelled = false;
    setLoading(true);
    getCourseShareSettingsAction().then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.success && res.baseCode) {
        setBaseCode(res.baseCode);
        setCustomBaseInput(res.baseCode);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, initialCourseSuffix]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const basePrefixUrl = `${origin}/s/${baseCode}`;
  const cleanSuffix = suffixInput.trim().replace(/^\/+|\/+$/g, "");
  const finalShareUrl = cleanSuffix
    ? `${basePrefixUrl}/${encodeURIComponent(cleanSuffix)}`
    : basePrefixUrl;

  const matchedCourse = useMemo(() => {
    if (!cleanSuffix) return null;
    const lower = cleanSuffix.toLowerCase();
    return (
      courses.find((c) => c.id.toLowerCase() === lower) ||
      courses.find((c) => (c.name || "").trim().toLowerCase() === lower) ||
      null
    );
  }, [courses, cleanSuffix]);

  const buildZaloText = () => {
    if (!matchedCourse && !cleanSuffix) {
      return [
        "📅 CỔNG TRA CỨU TIẾN ĐỘ KHÓA HỌC DÀNH CHO GIÁO VIÊN",
        `• Đường dẫn chung: ${basePrefixUrl}/<Mã_Khóa>`,
        `• Hoặc mở trực tiếp ${basePrefixUrl} và nhập Mã khóa để xem thời gian chi tiết từng phần (Lý thuyết, Sa hình, Cabin, DAT, Bế giảng, Sát hạch).`,
      ].join("\n");
    }

    const c = matchedCourse;
    const isMoto = ["A1", "A", "A2"].includes((c?.hangXe || "").toUpperCase());
    const lines = [
      `📅 TIẾN ĐỘ ĐÀO TẠO KHÓA ${c?.name || cleanSuffix} (${c?.id || cleanSuffix})`,
      ...(c
        ? [
            `• Cơ sở: ${c.trungTam || "Đại Phát"}${c.hangXe ? ` — Hạng ${c.hangXe}` : ""}`,
            `• Khai giảng: ${c.khaiGiang || "Chưa xếp"}`,
            `• Lý thuyết: ${c.lt?.bd || "—"} → ${c.lt?.kt || "—"}`,
            `• Thực hành Sa hình: ${c.sh?.bd || "—"} → ${c.sh?.kt || "—"}`,
            ...(!isMoto
              ? [
                  `• Học Cabin: ${c.cb?.bd || "—"} → ${c.cb?.kt || "—"}`,
                  `• Chạy DAT: ${c.dat?.bd || "—"} → ${c.dat?.kt || "—"}`,
                ]
              : []),
            `• Bế giảng: ${c.beGiang || "Chưa xếp"}`,
            `• Thi Sát hạch: ${c.satHach || "Đang cập nhật"}`,
          ]
        : []),
      `👉 Link theo dõi trực tuyến: ${finalShareUrl}`,
    ];
    return lines.join("\n");
  };

  const handleCopy = async (mode: "pattern" | "course" | "zalo") => {
    const text =
      mode === "pattern"
        ? basePrefixUrl
        : mode === "course"
          ? finalShareUrl
          : buildZaloText();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(mode);
      toast({
        type: "success",
        title:
          mode === "zalo"
            ? "Đã sao chép tin nhắn Zalo!"
            : "Đã sao chép đường link!",
        description: mode === "zalo" ? "Dán trực tiếp vào Zalo gửi cho Giáo viên." : text,
      });
      setTimeout(() => setCopiedType(null), 2400);
    } catch {
      toast({
        type: "error",
        title: "Không thể tự sao chép",
        description: "Vui lòng bôi đen đường dẫn và nhấn Ctrl + C.",
      });
    }
  };

  const handleSaveBaseCode = async () => {
    setSavingBase(true);
    const res = await updateCourseShareBaseCodeAction(customBaseInput);
    setSavingBase(false);
    if (res.success && res.baseCode) {
      setBaseCode(res.baseCode);
      setCustomBaseInput(res.baseCode);
      setEditingBase(false);
      toast({
        type: "success",
        title: "Đã cập nhật mã đường dẫn gốc",
        description: `Đường dẫn mới: ${origin}/s/${res.baseCode}/<Mã_Khóa>`,
      });
    } else {
      toast({
        type: "error",
        title: "Mã đường dẫn không hợp lệ",
        description: res.error,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg p-0 overflow-hidden rounded-2xl border border-slate-200 shadow-2xl">
        <div className="bg-slate-900 text-white px-5 py-4">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Link chung theo dõi Tiến độ Khóa học cho Giáo viên</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-300 leading-relaxed">
              Dùng <b>1 đường dẫn gốc duy nhất</b> cho toàn hệ thống — chỉ cần gắn hậu tố{" "}
              <code className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-mono font-bold">
                /&lt;Mã_Khóa&gt;
              </code>{" "}
              ở cuối là ra đúng tiến độ từng phần của khóa đó.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="p-5 bg-white space-y-4">
          {loading ? (
            <div className="py-8 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
            </div>
          ) : (
            <>
              {/* 1. Công thức đường dẫn chung dễ nhớ */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                    Cấu trúc Link chung toàn hệ thống
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy("pattern")}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedType === "pattern" ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700">Đã chép cổng gốc</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Chép cổng tra cứu gốc</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="font-mono text-xs sm:text-[13px] font-bold bg-white border border-slate-200/90 rounded-lg px-3 py-2 text-slate-700 break-all">
                  <span>{basePrefixUrl}/</span>
                  <span className="text-indigo-600 bg-indigo-50 px-1 py-0.5 rounded">
                    {cleanSuffix || "<Mã_Khóa>"}
                  </span>
                </div>
              </div>

              {/* 2. Nhập hoặc chọn nhanh hậu tố Mã khóa để lấy link khóa cụ thể */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Nhập hoặc chọn hậu tố Mã khóa để tạo nhanh link gửi GV:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={suffixInput}
                    onChange={(e) => setSuffixInput(e.target.value)}
                    list="share-course-suffix-datalist"
                    placeholder="Nhập hậu tố Mã khóa (VD: 79106K260039)..."
                    className="flex-1 h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600"
                  />
                  {courses.length > 0 && (
                    <select
                      value={matchedCourse?.id || ""}
                      onChange={(e) => setSuffixInput(e.target.value)}
                      aria-label="Chọn nhanh khóa học"
                      className="h-10 max-w-[175px] px-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none"
                    >
                      <option value="">Chọn khóa...</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name && c.name !== c.id ? `${c.name} (${c.id})` : c.id}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <datalist id="share-course-suffix-datalist">
                  {courses.map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      label={c.name && c.name !== c.id ? `${c.name} — Hạng ${c.hangXe || ""}` : c.id}
                    />
                  ))}
                </datalist>
              </div>

              {/* 3. Kết quả Link đầy đủ + Nút Copy / Gửi Zalo / Mở xem */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={finalShareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 h-10 px-3 rounded-xl border border-indigo-200 bg-indigo-50/50 font-mono text-xs sm:text-sm font-bold text-indigo-800 focus:outline-none"
                  />
                  <Button
                    type="button"
                    onClick={() => handleCopy("course")}
                    className="h-10 px-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedType === "course" ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Đã copy</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </Button>
                </div>

                {matchedCourse && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Khớp khóa: <b>{matchedCourse.name}</b> ({matchedCourse.trungTam || "Đại Phát"} • Hạng{" "}
                      {matchedCourse.hangXe})
                    </span>
                    <span className="font-mono text-[11px] font-bold text-emerald-800">
                      KG: {matchedCourse.khaiGiang || "—"} → BG: {matchedCourse.beGiang || "—"}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button
                    type="button"
                    onClick={() => handleCopy("zalo")}
                    className="h-10 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs rounded-xl gap-1.5 cursor-pointer"
                  >
                    {copiedType === "zalo" ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Đã copy tin nhắn Zalo!</span>
                      </>
                    ) : (
                      <>
                        <MessageSquareShare className="w-4 h-4" />
                        <span>Copy tin nhắn gửi Zalo GV</span>
                      </>
                    )}
                  </Button>

                  <a
                    href={finalShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 text-indigo-600" />
                    <span>Mở xem thử</span>
                  </a>
                </div>
              </div>

              {/* 4. Đổi mã gốc (tùy chọn cho Admin / Phòng Đào tạo) */}
              {canManageBaseCode && (
                <div className="pt-2.5 border-t border-slate-100">
                  {!editingBase ? (
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Tự động cập nhật khi Phòng Đào tạo sửa lịch ngày.</span>
                      <button
                        type="button"
                        onClick={() => setEditingBase(true)}
                        className="text-slate-600 hover:text-indigo-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>Đổi mã gốc ({baseCode})</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500 shrink-0">/s/</span>
                      <input
                        type="text"
                        value={customBaseInput}
                        onChange={(e) => setCustomBaseInput(e.target.value.toLowerCase())}
                        placeholder="VD: tiendo, td2026..."
                        className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-xs font-bold text-slate-900"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={savingBase}
                        onClick={handleSaveBaseCode}
                        className="h-8 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                      >
                        {savingBase ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Lưu mã"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingBase(false);
                          setCustomBaseInput(baseCode);
                        }}
                        className="h-8 text-xs cursor-pointer"
                      >
                        Hủy
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
