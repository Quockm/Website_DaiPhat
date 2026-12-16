"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Save,
  X,
  Loader2,
  Car,
  AlertTriangle,
  GraduationCap,
} from "lucide-react";
import { DateInput } from "@/components/ui/date-input";
import { updateCourseScheduleAndInfo } from "@/actions/courses";
import { useToast } from "@/components/ui/toast";

export interface EditableCourseValues {
  id: string;
  name: string;
  hangXe?: string;
  hv: number;
  trungTam: string;
  rawStatus?: string;
  khaiGiang: string;
  beGiang: string;
  totNghiep?: string;
  satHach: string;
  tongNgay?: string;
  ghiChu?: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb?: { bd: string; kt: string };
  dat?: { bd: string; kt: string };
}

function parseDmyOrIso(raw?: string | null): Date | null {
  if (!raw || raw === "-") return null;
  const clean = raw.trim().split(" ")[0];
  const parts = clean.split(/[-/]/);
  if (parts.length !== 3) return null;
  let y: number;
  let m: number;
  let d: number;
  if (parts[0].length === 4) {
    y = Number(parts[0]);
    m = Number(parts[1]);
    d = Number(parts[2]);
  } else {
    d = Number(parts[0]);
    m = Number(parts[1]);
    y = Number(parts[2]);
  }
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  return isNaN(dt.getTime()) ? null : dt;
}

export default function EditCourseModal({
  course,
  onClose,
  onSaved,
  isTienThanhOtoOnly = false,
}: {
  course: EditableCourseValues | null;
  onClose: () => void;
  onSaved?: (updated: EditableCourseValues) => void;
  isTienThanhOtoOnly?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    TenKhoa: "",
    Hang: "B-SS",
    TrungTam: "Đại Phát",
    LuuLuong: 0,
    TinhTrang: "Đang đào tạo",
    NgayKhaiGiang: "",
    NgayBeGiang: "",
    NgayTotNghiep: "",
    NgaySatHach: "",
    LtBD: "",
    LtKT: "",
    ShBD: "",
    ShKT: "",
    CbBD: "",
    CbKT: "",
    DatBD: "",
    DatKT: "",
    GhiChu: "",
  });

  useEffect(() => {
    if (!course) return;
    setErrorMsg(null);
    setForm({
      TenKhoa: course.name || course.id,
      Hang: course.hangXe || "B-SS",
      TrungTam: isTienThanhOtoOnly ? "Tiến Thành" : course.trungTam || "Đại Phát",
      LuuLuong: Number(course.hv) || 0,
      TinhTrang: course.rawStatus || "Đang đào tạo",
      NgayKhaiGiang: course.khaiGiang || "",
      NgayBeGiang: course.beGiang || "",
      NgayTotNghiep: course.totNghiep || "",
      NgaySatHach: course.satHach || "",
      LtBD: course.lt?.bd || "",
      LtKT: course.lt?.kt || "",
      ShBD: course.sh?.bd || "",
      ShKT: course.sh?.kt || "",
      CbBD: course.cb?.bd || "",
      CbKT: course.cb?.kt || "",
      DatBD: course.dat?.bd || "",
      DatKT: course.dat?.kt || "",
      GhiChu: course.ghiChu || "",
    });
  }, [course]);

  const computedTotalDays = useMemo(() => {
    const start = parseDmyOrIso(form.NgayKhaiGiang);
    const end = parseDmyOrIso(form.NgayBeGiang);
    if (!start || !end || end < start) return "";
    const diff = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    return String(diff);
  }, [form.NgayKhaiGiang, form.NgayBeGiang]);

  if (!course) return null;

  const isMoto =
    form.Hang.toUpperCase() === "A1" ||
    form.Hang.toUpperCase() === "A" ||
    form.Hang.toUpperCase() === "A2";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.TenKhoa.trim()) {
      setErrorMsg("Vui lòng nhập Tên khóa đào tạo.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    const res = await updateCourseScheduleAndInfo({
      MaKhoa: course.id,
      TenKhoa: form.TenKhoa.trim(),
      Hang: form.Hang,
      TrungTam: form.TrungTam,
      LuuLuong: Number(form.LuuLuong) || 0,
      TinhTrang: form.TinhTrang,
      NgayKhaiGiang: form.NgayKhaiGiang,
      NgayBeGiang: form.NgayBeGiang,
      NgayTotNghiep: form.NgayTotNghiep,
      NgaySatHach: form.NgaySatHach,
      TongNgay: computedTotalDays || course.tongNgay || "",
      LtBD: form.LtBD,
      LtKT: form.LtKT,
      ShBD: form.ShBD,
      ShKT: form.ShKT,
      CbBD: isMoto ? "" : form.CbBD,
      CbKT: isMoto ? "" : form.CbKT,
      DatBD: isMoto ? "" : form.DatBD,
      DatKT: isMoto ? "" : form.DatKT,
      GhiChu: form.GhiChu,
    });

    setSaving(false);

    if (!res.success) {
      setErrorMsg(res.error || "Không thể lưu cập nhật khóa đào tạo.");
      return;
    }

    const updatedObj: EditableCourseValues = {
      ...course,
      name: form.TenKhoa.trim(),
      hangXe: form.Hang,
      trungTam: form.TrungTam,
      hv: Number(form.LuuLuong) || 0,
      rawStatus: form.TinhTrang,
      khaiGiang: form.NgayKhaiGiang,
      beGiang: form.NgayBeGiang,
      totNghiep: form.NgayTotNghiep,
      satHach: form.NgaySatHach,
      tongNgay: computedTotalDays || course.tongNgay || "",
      ghiChu: form.GhiChu,
      lt: { bd: form.LtBD, kt: form.LtKT },
      sh: { bd: form.ShBD, kt: form.ShKT },
      cb: { bd: isMoto ? "" : form.CbBD, kt: isMoto ? "" : form.CbKT },
      dat: { bd: isMoto ? "" : form.DatBD, kt: isMoto ? "" : form.DatKT },
    };

    toast({
      type: "success",
      title: `Đã cập nhật lịch ngày khóa ${form.TenKhoa.trim()}`,
      description: "Toàn bộ các mốc ngày khai giảng, bế giảng, thi và giai đoạn học đã được lưu.",
    });

    onSaved?.(updatedObj);
    router.refresh();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden animate-ui-in"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 border border-indigo-400/30 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Chỉnh Sửa Lịch Ngày &amp; Thông Tin Khóa Đào Tạo
              </h3>
              <p className="text-xs text-slate-300 font-mono truncate">
                Mã khóa: {course.id} • Định dạng chuẩn dd-mm-yyyy
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Nhóm 1: Thông tin cơ bản */}
          <div className="space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4" />
              1. Thông tin chung của khóa
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên khóa đào tạo <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.TenKhoa}
                  onChange={(e) => setForm({ ...form, TenKhoa: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200/90 text-sm font-semibold text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Hạng đào tạo
                </label>
                <select
                  value={form.Hang}
                  onChange={(e) => setForm({ ...form, Hang: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200/90 bg-white text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                >
                  {(isTienThanhOtoOnly
                    ? ["B-SS", "B-TD", "C1", "C", "D2", "D"]
                    : ["B-SS", "B-TD", "C1", "C", "D2", "D", "A1", "A"]
                  ).map((h) => (
                    <option key={h} value={h}>
                      Hạng {h}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cơ sở đào tạo
                </label>
                {isTienThanhOtoOnly ? (
                  <div className="w-full h-9 px-3 rounded-lg border border-cyan-200 bg-cyan-50/70 flex items-center text-sm font-extrabold text-cyan-800">
                    Tiến Thành
                  </div>
                ) : (
                  <select
                    value={form.TrungTam}
                    onChange={(e) => setForm({ ...form, TrungTam: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200/90 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="Đại Phát">Đại Phát</option>
                    <option value="Tiến Thành">Tiến Thành</option>
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Lưu lượng kế hoạch (HV)
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.LuuLuong}
                  onChange={(e) =>
                    setForm({ ...form, LuuLuong: parseInt(e.target.value, 10) || 0 })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200/90 text-sm font-semibold text-slate-900 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Trạng thái quản lý
                </label>
                <select
                  value={form.TinhTrang}
                  onChange={(e) => setForm({ ...form, TinhTrang: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200/90 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                >
                  <option value="Chờ duyệt">Chờ duyệt</option>
                  <option value="Đang tuyển sinh">Đang tuyển sinh</option>
                  <option value="Đang đào tạo">Đang đào tạo</option>
                  <option value="Đang hoạt động">Đang hoạt động</option>
                  <option value="Đã bế giảng">Đã bế giảng</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tổng số ngày khóa
                </label>
                <div className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center text-sm font-bold text-indigo-700 tabular-nums">
                  {computedTotalDays ? `${computedTotalDays} ngày` : "Tự tính theo KG-BG"}
                </div>
              </div>
            </div>
          </div>

          {/* Nhóm 2: Các mốc ngày chính */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              2. Các mốc ngày chính (Khai giảng • Bế giảng • Tốt nghiệp • Sát hạch)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày Khai Giảng
                </label>
                <DateInput
                  outputFormat="dmy-dash"
                  value={form.NgayKhaiGiang}
                  onValueChange={(val) => setForm((p) => ({ ...p, NgayKhaiGiang: val }))}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày Bế Giảng
                </label>
                <DateInput
                  outputFormat="dmy-dash"
                  value={form.NgayBeGiang}
                  onValueChange={(val) => setForm((p) => ({ ...p, NgayBeGiang: val }))}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ngày Thi Tốt Nghiệp
                </label>
                <DateInput
                  outputFormat="dmy-dash"
                  value={form.NgayTotNghiep}
                  onValueChange={(val) => setForm((p) => ({ ...p, NgayTotNghiep: val }))}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-rose-700 mb-1">
                  Ngày Thi Sát Hạch
                </label>
                <DateInput
                  outputFormat="dmy-dash"
                  value={form.NgaySatHach}
                  onValueChange={(val) => setForm((p) => ({ ...p, NgaySatHach: val }))}
                />
              </div>
            </div>
          </div>

          {/* Nhóm 3: Lịch các giai đoạn đào tạo */}
          <div className="space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              3. Thời gian chi tiết từng giai đoạn học (Biểu đồ tiến độ)
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {/* Lý thuyết */}
              <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/80 space-y-2">
                <p className="text-xs font-extrabold text-emerald-900">
                  Giai đoạn Lý thuyết
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-800 mb-1">
                      Bắt đầu (BĐ)
                    </label>
                    <DateInput
                      outputFormat="dmy-dash"
                      value={form.LtBD}
                      onValueChange={(val) => setForm((p) => ({ ...p, LtBD: val }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-emerald-800 mb-1">
                      Kết thúc (KT)
                    </label>
                    <DateInput
                      outputFormat="dmy-dash"
                      value={form.LtKT}
                      onValueChange={(val) => setForm((p) => ({ ...p, LtKT: val }))}
                    />
                  </div>
                </div>
              </div>

              {/* Thực hành / Sa hình */}
              <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/80 space-y-2">
                <p className="text-xs font-extrabold text-amber-900">
                  Giai đoạn Thực hành (Sa hình)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                      Bắt đầu (BĐ)
                    </label>
                    <DateInput
                      outputFormat="dmy-dash"
                      value={form.ShBD}
                      onValueChange={(val) => setForm((p) => ({ ...p, ShBD: val }))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                      Kết thúc (KT)
                    </label>
                    <DateInput
                      outputFormat="dmy-dash"
                      value={form.ShKT}
                      onValueChange={(val) => setForm((p) => ({ ...p, ShKT: val }))}
                    />
                  </div>
                </div>
              </div>

              {!isMoto && (
                <>
                  {/* Cabin */}
                  <div className="p-3.5 rounded-xl bg-orange-50/50 border border-orange-200/80 space-y-2">
                    <p className="text-xs font-extrabold text-orange-900">
                      Giai đoạn Cabin điện tử
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-orange-800 mb-1">
                          Bắt đầu (BĐ)
                        </label>
                        <DateInput
                          outputFormat="dmy-dash"
                          value={form.CbBD}
                          onValueChange={(val) => setForm((p) => ({ ...p, CbBD: val }))}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-orange-800 mb-1">
                          Kết thúc (KT)
                        </label>
                        <DateInput
                          outputFormat="dmy-dash"
                          value={form.CbKT}
                          onValueChange={(val) => setForm((p) => ({ ...p, CbKT: val }))}
                        />
                      </div>
                    </div>
                  </div>

                  {/* DAT */}
                  <div className="p-3.5 rounded-xl bg-sky-50/50 border border-sky-200/80 space-y-2">
                    <p className="text-xs font-extrabold text-sky-900">
                      Giai đoạn Đường trường (DAT)
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-sky-800 mb-1">
                          Bắt đầu (BĐ)
                        </label>
                        <DateInput
                          outputFormat="dmy-dash"
                          value={form.DatBD}
                          onValueChange={(val) => setForm((p) => ({ ...p, DatBD: val }))}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-sky-800 mb-1">
                          Kết thúc (KT)
                        </label>
                        <DateInput
                          outputFormat="dmy-dash"
                          value={form.DatKT}
                          onValueChange={(val) => setForm((p) => ({ ...p, DatKT: val }))}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ghi chú khóa học
            </label>
            <input
              type="text"
              value={form.GhiChu}
              onChange={(e) => setForm({ ...form, GhiChu: e.target.value })}
              placeholder="Ghi chú nội bộ (nếu có)..."
              className="w-full h-9 px-3 rounded-lg border border-slate-200/90 text-sm text-slate-800 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Footer — Tách rõ Lưu Ngày Khóa vs Chuyển sang Phân công Xe/GV */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {!isTienThanhOtoOnly && (
            <Link
              href={`/allocations?courseId=${encodeURIComponent(course.id)}`}
              onClick={onClose}
              className="text-xs font-bold text-slate-600 hover:text-indigo-700 inline-flex items-center gap-1.5"
            >
              <Car className="w-4 h-4 text-indigo-600" />
              <span>Chuyển sang Phân công Xe &amp; Giáo viên &rarr;</span>
            </Link>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? "Đang lưu..." : "Lưu Chỉnh Sửa Ngày"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
