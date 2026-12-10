"use client";

import { useState, useEffect, useMemo } from "react";
import { getStudents } from "@/actions/students";
import { getTeachers } from "@/actions/teachers";
import { getLessonPlanCourseMeta } from "@/actions/records";
import { DateInput } from "@/components/ui/date-input";
import { toDmyDash } from "@/lib/date-utils";
import {
  Download,
  Search,
  FileText,
  Archive,
  CheckCircle2,
  Loader2,
  Eye,
} from "lucide-react";
import MotoLessonPlanPreviewModal, {
  type MotoPreviewTabMode,
} from "@/components/lesson-plans/MotoLessonPlanPreviewModal";

function dmyToIso(dmy: string): string {
  if (!dmy) return "";
  const s = dmy.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parts = s.replace(/-/g, "/").split("/");
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
  }
  return "";
}

function isoToDmy(iso: string): string {
  if (!iso) return "";
  const parts = iso.trim().split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[0]}`;
  }
  return iso.replace(/\//g, "-");
}

export default function MotoLessonPlansClient({
  courses,
  initialCourse = "",
}: {
  courses: { MaKhoa: string; Hang: string }[];
  initialCourse?: string;
}) {
  const [category, setCategory] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selectedCourse, setSelectedCourse] = useState(initialCourse);
  const [activeViewTab, setActiveViewTab] = useState<"STUDENTS" | "TKB">(
    "STUDENTS"
  );

  const [students, setStudents] = useState<any[]>([]);
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [quyetDinh, setQuyetDinh] = useState("");
  const [savedZipUrl, setSavedZipUrl] = useState<string | null>(null);

  const [gvLT, setGvLT] = useState("");
  const [gvTH, setGvTH] = useState("");
  const [className, setClassName] = useState("");
  const [khaiGiangIso, setKhaiGiangIso] = useState("");
  const [beGiangIso, setBeGiangIso] = useState("");
  const [ngayThiIso, setNgayThiIso] = useState("");

  const [exportingWord, setExportingWord] = useState(false);
  const [exportingBia, setExportingBia] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [previewModal, setPreviewModal] = useState<{
    open: boolean;
    mode: MotoPreviewTabMode;
  }>({ open: false, mode: "GA_DOCX" });

  const [allTeachers, setAllTeachers] = useState<any[]>([]);
  const [onlyMotoTeachers, setOnlyMotoTeachers] = useState(true);

  useEffect(() => {
    getTeachers(1, 1000, "", "all")
      .then((res) => {
        if (res?.data) setAllTeachers(res.data);
      })
      .catch(() => {});
  }, []);

  const motoCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses
      .filter((c) => {
        const h = (c.Hang || "").toUpperCase();
        const isMoto =
          h === "A1" ||
          h === "A1M" ||
          h === "A.03" ||
          h === "A" ||
          h === "A2" ||
          h === "AM" ||
          /\bA1?\b/i.test(c.MaKhoa);
        if (!isMoto) return false;
        if (category === "A1" && !(h.includes("A1") || c.MaKhoa.toUpperCase().includes("A1")))
          return false;
        if (
          category === "A" &&
          (h.includes("A1") || c.MaKhoa.toUpperCase().includes("A1"))
        )
          return false;
        if (q && !c.MaKhoa.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [courses, category, search]);

  const selectedCourseObj = useMemo(
    () => courses.find((c) => c.MaKhoa === selectedCourse) || null,
    [courses, selectedCourse]
  );

  const effectiveHang = useMemo(() => {
    const h = (selectedCourseObj?.Hang || "").toUpperCase();
    if (h.includes("A1") || selectedCourse.toUpperCase().includes("A1"))
      return "A1";
    return "A";
  }, [selectedCourseObj, selectedCourse]);

  const wordTemplate = effectiveHang === "A1" ? "GA A1m.docx" : "GA Am.docx";
  const biaTemplate = effectiveHang === "A1" ? "BIA A1m.docx" : "BIA Am.docx";
  const excelTemplate = effectiveHang === "A1" ? "SLL A1m.xlsx" : "SLL Am.xlsx";

  const teacherNames = useMemo(() => {
    const list = onlyMotoTeachers
      ? allTeachers.filter((t) => {
          const gvth = (t.HangGVTH || "").toUpperCase();
          const gplx = (t.HangGPLX || "").toUpperCase();
          return gvth.includes("A") || gplx.includes("A");
        })
      : allTeachers;
    return Array.from(new Set(list.map((t) => t.HoTen).filter(Boolean))).sort(
      (a, b) => String(a).localeCompare(String(b), "vi")
    ) as string[];
  }, [allTeachers, onlyMotoTeachers]);

  useEffect(() => {
    if (!selectedCourse) {
      setStudents([]);
      setSavedZipUrl(null);
      return;
    }

    let cancelled = false;
    setLoadingCourse(true);
    Promise.all([
      getStudents(1, 1000, selectedCourse),
      getLessonPlanCourseMeta(selectedCourse, "MOTO"),
    ])
      .then(([stdRes, meta]) => {
        if (cancelled) return;
        setStudents(stdRes?.data || []);
        setClassName(selectedCourse);
        if (meta) {
          setKhaiGiangIso(dmyToIso(meta.khaiGiang));
          setBeGiangIso(dmyToIso(meta.beGiang));
          setNgayThiIso(dmyToIso(meta.ngayThi));
          setQuyetDinh(meta.quyetDinh || selectedCourse);
          setSavedZipUrl(meta.savedZipUrl);
          if (meta.assignedTeachers?.length) {
            setGvLT((prev) => prev || meta.assignedTeachers[0] || "");
            setGvTH((prev) => prev || meta.assignedTeachers[0] || "");
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCourse(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCourse]);

  const scheduleRows = useMemo(() => {
    if (!khaiGiangIso) return [];
    const [y, m, d] = khaiGiangIso.split("-").map(Number);
    if (!y || !m || !d) return [];

    const nextWorkDay = (dt: Date) => {
      const next = new Date(dt);
      next.setDate(next.getDate() + 1);
      if (next.getDay() === 0) next.setDate(next.getDate() + 1);
      return next;
    };
    const fmt = (dt: Date) =>
      `${String(dt.getDate()).padStart(2, "0")}-${String(
        dt.getMonth() + 1
      ).padStart(2, "0")}-${dt.getFullYear()}`;

    const isA1 = effectiveHang === "A1";
    const ltDays = isA1 ? 1 : 2;
    const thDays = isA1 ? 1 : 8;

    let cur = new Date(y, m - 1, d);
    if (cur.getDay() === 0) cur = nextWorkDay(cur);

    const rows: Array<{ date: string; type: "LT" | "TH"; label: string }> = [];
    for (let i = 0; i < ltDays; i++) {
      rows.push({
        date: fmt(cur),
        type: "LT",
        label: `Buổi Lý thuyết ${i + 1}`,
      });
      if (i < ltDays - 1 || thDays > 0) cur = nextWorkDay(cur);
    }
    for (let j = 0; j < thDays; j++) {
      rows.push({
        date: fmt(cur),
        type: "TH",
        label: `Buổi Thực hành lái xe ${j + 1}`,
      });
      if (j < thDays - 1) cur = nextWorkDay(cur);
    }
    return rows;
  }, [khaiGiangIso, effectiveHang]);

  const buildPayload = () => {
    const khaiGiangDmy = isoToDmy(khaiGiangIso);
    const beGiangDmy = isoToDmy(beGiangIso);
    const ngayThiDmy = isoToDmy(ngayThiIso);

    const thRows = scheduleRows.filter((r) => r.type === "TH");
    const tuNgay = thRows[0]?.date || khaiGiangDmy;
    const denNgay = thRows[thRows.length - 1]?.date || beGiangDmy;

    let ngayKyFull = "";
    if (khaiGiangIso) {
      const [y, m, d] = khaiGiangIso.split("-");
      ngayKyFull = `Ngày ${d} tháng ${m} năm ${y}`;
    }

    return {
      khoa: {
        ma_khoa: selectedCourse,
        sl_hv: students.length,
        quyet_dinh: quyetDinh || selectedCourse,
        khai_giang: khaiGiangDmy,
      },
      hang: effectiveHang,
      template: wordTemplate,
      biaTemplate,
      excelTemplate,
      ngay_thi: ngayThiDmy,
      tu_ngay: tuNgay,
      den_ngay: denNgay,
      khai_giang: khaiGiangDmy,
      be_giang: beGiangDmy,
      ngay_ky_full: ngayKyFull,
      lop: className || selectedCourse,
      giao_vien: gvLT || gvTH,
      gv_lt: gvLT,
      gv_th: gvTH,
      dates: scheduleRows.map((r) => r.date),
      students,
    };
  };

  const downloadFromApi = async (
    url: string,
    payload: any,
    downloadName: string
  ) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Lỗi xuất file từ máy chủ");
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = downloadName;
    a.click();
    URL.revokeObjectURL(objUrl);
  };

  const handleExportWord = async () => {
    if (!selectedCourse) return;
    setExportingWord(true);
    try {
      await downloadFromApi(
        "/api/export/moto/docx",
        buildPayload(),
        `GiaoAn_Moto_${selectedCourse}.docx`
      );
    } catch {
      alert("Lỗi xuất Giáo án Word.");
    }
    setExportingWord(false);
  };

  const handleExportBia = async () => {
    if (!selectedCourse) return;
    setExportingBia(true);
    try {
      const p = buildPayload();
      p.template = biaTemplate;
      await downloadFromApi(
        "/api/export/moto/docx",
        p,
        `Bia_Moto_${selectedCourse}.docx`
      );
    } catch {
      alert("Lỗi xuất Bìa Word.");
    }
    setExportingBia(false);
  };

  const handleExportExcel = async () => {
    if (!selectedCourse) return;
    setExportingExcel(true);
    try {
      await downloadFromApi(
        "/api/export/moto/xlsx",
        buildPayload(),
        `SoLenLop_Moto_${selectedCourse}.xlsx`
      );
    } catch {
      alert("Lỗi xuất Sổ lên lớp Excel.");
    }
    setExportingExcel(false);
  };

  const handleExportZip = async () => {
    if (!selectedCourse) return;
    setExportingZip(true);
    try {
      await downloadFromApi(
        "/api/export/moto/zip",
        buildPayload(),
        `${selectedCourse}.zip`
      );
      const safe = selectedCourse.replace(/[^a-zA-Z0-9.\-_]/g, "_");
      setSavedZipUrl(
        `/api/files/Luu_Tru_Giao_an/Giao_an_Moto/${encodeURIComponent(
          safe
        )}/${encodeURIComponent(`${safe}.zip`)}`
      );
    } catch {
      alert("Lỗi đóng gói trọn bộ ZIP.");
    }
    setExportingZip(false);
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* KHỐI 1: CHỌN KHÓA, THÔNG SỐ & XUẤT FILE */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
            >
              <option value="ALL">Tất cả Mô tô</option>
              <option value="A1">Hạng A1</option>
              <option value="A">Hạng A</option>
            </select>

            <div className="relative w-40 sm:w-48">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm mã khóa..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium"
              />
            </div>

            <select
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              className="h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs sm:text-sm font-semibold text-slate-900 min-w-[190px] max-w-[260px]"
            >
              <option value="">-- Chọn khóa ({motoCourses.length}) --</option>
              {motoCourses.map((c) => (
                <option key={c.MaKhoa} value={c.MaKhoa}>
                  {c.MaKhoa} ({c.Hang})
                </option>
              ))}
            </select>

            {savedZipUrl && (
              <a
                href={savedZipUrl}
                download
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap shrink-0"
                title="Tải lại bản ZIP đã lưu trên NAS"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                Đã lưu NAS (.ZIP)
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewModal({ open: true, mode: "GA_DOCX" })}
              className="h-8 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              Nhập liệu &amp; Xem Preview
            </button>

            <button
              type="button"
              disabled={!selectedCourse || exportingWord}
              onClick={() => setPreviewModal({ open: true, mode: "GA_DOCX" })}
              className="h-8 px-3 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              Giáo án Word
            </button>

            <button
              type="button"
              disabled={!selectedCourse || exportingBia}
              onClick={() => setPreviewModal({ open: true, mode: "BIA_DOCX" })}
              className="h-8 px-3 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              Bìa Word
            </button>

            <button
              type="button"
              disabled={!selectedCourse || exportingExcel}
              onClick={() => setPreviewModal({ open: true, mode: "SLL_XLSX" })}
              className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              Sổ lên lớp
            </button>

            <button
              type="button"
              disabled={!selectedCourse || exportingZip}
              onClick={handleExportZip}
              className="h-8 px-3.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Archive className="w-3.5 h-3.5 shrink-0" />
              {exportingZip ? "Đang nén..." : "Trọn bộ ZIP"}
            </button>
          </div>
        </div>

        {/* Lưới thông số khóa học */}
        {selectedCourse && (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center justify-between gap-1">
                <label className="text-xs font-medium text-slate-600 truncate">
                  GV Lý thuyết
                </label>
                <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={onlyMotoTeachers}
                    onChange={(e) => setOnlyMotoTeachers(e.target.checked)}
                    className="rounded w-3 h-3 text-indigo-600"
                  />
                  GV A
                </label>
              </div>
              <select
                value={gvLT}
                onChange={(e) => setGvLT(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-medium bg-white"
              >
                <option value="">-- Chọn GV --</option>
                {teacherNames.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                GV Thực hành
              </label>
              <select
                value={gvTH}
                onChange={(e) => setGvTH(e.target.value)}
                className="w-full h-9 px-2.5 border border-slate-200 rounded-lg text-xs font-medium bg-white"
              >
                <option value="">-- Chọn GV --</option>
                {teacherNames.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Tên lớp
              </label>
              <input
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs sm:text-sm font-semibold"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Ngày khai giảng
              </label>
              <DateInput
                value={khaiGiangIso}
                onChange={(e) => setKhaiGiangIso(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Ngày bế giảng
              </label>
              <DateInput
                value={beGiangIso}
                onChange={(e) => setBeGiangIso(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Ngày thi dự kiến
              </label>
              <DateInput
                value={ngayThiIso}
                onChange={(e) => setNgayThiIso(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* KHỐI 2: BẢNG HỌC VIÊN & THỜI KHÓA BIỂU */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1 bg-slate-200/60 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveViewTab("STUDENTS")}
              className={`h-7 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeViewTab === "STUDENTS"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Danh sách học viên ({students.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveViewTab("TKB")}
              className={`h-7 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeViewTab === "TKB"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Thời khóa biểu ({scheduleRows.length} buổi)
            </button>
          </div>

          {selectedCourse && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span>
                Hạng: <b className="text-slate-900">{effectiveHang}</b>
              </span>
              <span>
                Lộ trình:{" "}
                <b className="text-indigo-700">
                  {effectiveHang === "A1" ? "2 ngày" : "10 ngày"}
                </b>
              </span>
              <span>
                Mẫu: <b className="font-mono text-slate-700">{wordTemplate}</b>
              </span>
            </div>
          )}
        </div>

        {!selectedCourse ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            Chọn khóa học Mô tô ở thanh phía trên để xem danh sách học viên và xuất giáo án.
          </div>
        ) : loadingCourse ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : activeViewTab === "STUDENTS" ? (
          <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 w-14 text-center">STT</th>
                  <th className="px-4 py-2.5">Họ và tên</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Ngày sinh</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">CCCD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((hv, idx) => (
                  <tr
                    key={hv.MaDK || idx}
                    className="hover:bg-slate-50/80 transition-colors bg-white"
                  >
                    <td className="px-4 py-2 text-center font-medium text-slate-400 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-2 font-semibold text-slate-900">
                      {hv.HoTen}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap tabular-nums">
                      {toDmyDash(hv.NgaySinh, true) || hv.NgaySinh || "—"}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs whitespace-nowrap">
                      {hv.CCCD || "—"}
                    </td>
                  </tr>
                ))}
                {students.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="p-10 text-center text-slate-400 text-sm"
                    >
                      Khóa học chưa có học viên.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {scheduleRows.length === 0 ? (
              <div className="col-span-full py-8 text-center text-slate-400 text-sm">
                Chọn Ngày khai giảng để tính tự động Thời khóa biểu.
              </div>
            ) : (
              scheduleRows.map((row, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 flex flex-col gap-1 ${
                    row.type === "LT"
                      ? "bg-indigo-50/40 border-indigo-200"
                      : "bg-emerald-50/40 border-emerald-200"
                  }`}
                >
                  <span className="text-xs font-bold text-slate-900 tabular-nums">
                    {row.date}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      row.type === "LT" ? "text-indigo-700" : "text-emerald-700"
                    }`}
                  >
                    {row.label}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <MotoLessonPlanPreviewModal
        open={previewModal.open}
        initialMode={previewModal.mode}
        initialValues={{
          maKhoa: selectedCourse,
          hang: effectiveHang,
          lop: className || selectedCourse,
          quyetDinh: quyetDinh || selectedCourse,
          gvLT,
          gvTH,
          khaiGiangDmy: isoToDmy(khaiGiangIso),
          beGiangDmy: isoToDmy(beGiangIso),
          ngayThiDmy: isoToDmy(ngayThiIso),
          tuNgay:
            scheduleRows.filter((r) => r.type === "TH")[0]?.date ||
            isoToDmy(khaiGiangIso),
          denNgay:
            scheduleRows.filter((r) => r.type === "TH").slice(-1)[0]?.date ||
            isoToDmy(beGiangIso),
          dates: scheduleRows.map((r) => r.date),
          students,
          teacherNames,
        }}
        onClose={() => setPreviewModal((p) => ({ ...p, open: false }))}
        onZipSaved={(zipUrl) => setSavedZipUrl(zipUrl)}
      />
    </div>
  );
}
