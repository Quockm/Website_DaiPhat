"use client";

import { useState, useEffect, useMemo } from "react";
import {
  getStudentsByCourse,
  updateContractStudentInfo,
} from "@/actions/contracts";
import {
  FileDown,
  Loader2,
  Bike,
  Car,
  Search,
  Save,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileSignature,
} from "lucide-react";
import Link from "next/link";
import ContractPreviewExportModal from "@/components/contracts/ContractPreviewExportModal";

interface Course {
  MaKhoa: string;
  HangXe: string;
  KhaiGiang: string | null;
  BeGiang?: string | null;
  SiSo?: number;
}

interface Student {
  MaDK: string;
  HoTen: string;
  NgaySinh: string;
  CCCD: string;
  SDT: string;
  DiaChi: string;
  HocPhi: number;
  HoSoDaThu: string;
  MaKhoa: string;
  printedDocs?: string[];
}

const TEMPLATES_HOPDONG_MOTO = [
  { file: "1.1 HĐĐT_Phụ lục 01 (A1).docx", label: "Hợp đồng & Phụ lục Hạng A1" },
  { file: "1.2 HĐĐT_Phụ lục 01 (A).docx", label: "Hợp đồng & Phụ lục Hạng A" },
];

const TEMPLATES_HOPDONG_OTO = [
  { file: "1.1 HĐĐT_Phụ Lục (BSS).docx", label: "Hợp đồng & Phụ lục B (Số sàn)" },
  { file: "1.2 HĐĐT_Phụ Lục (B01).docx", label: "Hợp đồng & Phụ lục B01 / B-TD (STĐ)" },
  { file: "1.3 HĐĐT_Phụ Lục ((C1).docx", label: "Hợp đồng & Phụ lục Hạng C1" },
];

const TEMPLATES_PHIEUTHU_OTO = [
  { file: "2.1 Phiếu thu (BSS).docx", label: "Phiếu thu B (Số sàn)" },
  { file: "2.2 Phiếu thu (B01).docx", label: "Phiếu thu B01 / B-TD (STĐ)" },
  { file: "2.2 Phiếu thu (C1).docx", label: "Phiếu thu Hạng C1" },
];

function isMotoCourse(c: Course) {
  const h = (c.HangXe || "").toUpperCase();
  return h === "A" || h === "A1" || h.startsWith("A") || /\bA1?\b/i.test(c.MaKhoa);
}

export default function ContractsClient({
  courses,
  initialCourse = "",
}: {
  courses: Course[];
  initialCourse?: string;
}) {
  const initialCourseObj = courses.find((c) => c.MaKhoa === initialCourse);
  const [activeTab, setActiveTab] = useState<"MOTO" | "OTO">(
    initialCourseObj ? (isMotoCourse(initialCourseObj) ? "MOTO" : "OTO") : "OTO"
  );

  const [selectedCourse, setSelectedCourse] = useState<string>(initialCourse);
  const [students, setStudents] = useState<Student[]>([]);
  const [dirtyMap, setDirtyMap] = useState<Record<string, boolean>>({});
  const [savingMaDk, setSavingMaDk] = useState<string | null>(null);

  const [loadingStudents, setLoadingStudents] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  const [courseSearch, setCourseSearch] = useState("");
  const [hangXeFilter, setHangXeFilter] = useState("");
  const [studentSearch, setStudentSearch] = useState("");

  const [motoHdTemplate, setMotoHdTemplate] = useState(
    TEMPLATES_HOPDONG_MOTO[0].file
  );
  const [otoHdTemplate, setOtoHdTemplate] = useState(
    TEMPLATES_HOPDONG_OTO[0].file
  );
  const [otoPtTemplate, setOtoPtTemplate] = useState(
    TEMPLATES_PHIEUTHU_OTO[0].file
  );

  // Hộp thoại Nhập liệu & Xem Preview trước khi xuất
  const [previewModalState, setPreviewModalState] = useState<{
    open: boolean;
    template: string;
    student: Student | null;
    studentIdx: number;
  }>({
    open: false,
    template: "",
    student: null,
    studentIdx: 0,
  });

  const openPreviewForStudent = (
    student: Student | null,
    templateFile: string,
    idx = 0
  ) => {
    setPreviewModalState({
      open: true,
      template: templateFile,
      student,
      studentIdx: idx,
    });
  };

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => {
      const moto = isMotoCourse(c);
      if (activeTab === "MOTO" ? !moto : moto) return false;
      if (hangXeFilter && c.HangXe !== hangXeFilter) return false;
      if (q && !c.MaKhoa.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [courses, activeTab, hangXeFilter, courseSearch]);

  const availableHangXe = useMemo(() => {
    return Array.from(
      new Set(
        courses
          .filter((c) => (activeTab === "MOTO" ? isMotoCourse(c) : !isMotoCourse(c)))
          .map((c) => c.HangXe)
          .filter(Boolean)
      )
    );
  }, [courses, activeTab]);

  const loadCourseStudents = async (courseCode: string) => {
    if (!courseCode) {
      setStudents([]);
      return;
    }
    setLoadingStudents(true);
    const data = await getStudentsByCourse(courseCode);
    setStudents(data || []);
    setDirtyMap({});
    setLoadingStudents(false);
  };

  // Tự động chọn đúng mẫu theo hạng của khóa học
  useEffect(() => {
    if (!selectedCourse) {
      setStudents([]);
      return;
    }
    const cObj = courses.find((c) => c.MaKhoa === selectedCourse);
    const h = (cObj?.HangXe || "").toUpperCase();
    const code = selectedCourse.toUpperCase();

    if (activeTab === "MOTO") {
      if (h.includes("A1") || code.includes("A1")) {
        setMotoHdTemplate(TEMPLATES_HOPDONG_MOTO[0].file);
      } else {
        setMotoHdTemplate(TEMPLATES_HOPDONG_MOTO[1].file);
      }
    } else {
      if (h.includes("C") || code.includes("C1")) {
        setOtoHdTemplate(TEMPLATES_HOPDONG_OTO[2].file);
        setOtoPtTemplate(TEMPLATES_PHIEUTHU_OTO[2].file);
      } else if (
        h.includes("TD") ||
        h.includes("B1") ||
        h.includes("B01") ||
        code.includes("B01") ||
        code.includes("TD")
      ) {
        setOtoHdTemplate(TEMPLATES_HOPDONG_OTO[1].file);
        setOtoPtTemplate(TEMPLATES_PHIEUTHU_OTO[1].file);
      } else {
        setOtoHdTemplate(TEMPLATES_HOPDONG_OTO[0].file);
        setOtoPtTemplate(TEMPLATES_PHIEUTHU_OTO[0].file);
      }
    }

    loadCourseStudents(selectedCourse);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCourse]);

  const handleFieldChange = (
    maDK: string,
    field: "SDT" | "DiaChi" | "HocPhi",
    val: string
  ) => {
    setStudents((prev) =>
      prev.map((s) =>
        s.MaDK === maDK
          ? {
              ...s,
              [field]: field === "HocPhi" ? Number(val.replace(/[^\d]/g, "")) || 0 : val,
            }
          : s
      )
    );
    setDirtyMap((prev) => ({ ...prev, [maDK]: true }));
  };

  const handleSaveStudent = async (s: Student) => {
    setSavingMaDk(s.MaDK);
    const res = await updateContractStudentInfo({
      maDK: s.MaDK,
      sdt: s.SDT,
      diaChi: s.DiaChi,
      hocPhi: s.HocPhi,
    });
    setSavingMaDk(null);
    if (res.success) {
      setDirtyMap((prev) => ({ ...prev, [s.MaDK]: false }));
    } else {
      alert("Lỗi lưu thông tin: " + res.error);
    }
  };

  const handleExportSingle = async (student: Student, templateName: string) => {
    if (!selectedCourse || !templateName) return;

    // Nếu người dùng vừa sửa Địa chỉ / SĐT / Học phí chưa bấm lưu thì tự động lưu trước khi in
    if (dirtyMap[student.MaDK]) {
      await updateContractStudentInfo({
        maDK: student.MaDK,
        sdt: student.SDT,
        diaChi: student.DiaChi,
        hocPhi: student.HocPhi,
      });
      setDirtyMap((prev) => ({ ...prev, [student.MaDK]: false }));
    }

    const key = `${student.MaDK}-${templateName}`;
    setExportingKey(key);
    try {
      const res = await fetch("/api/export/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: templateName,
          student,
          bulk: false,
          courseName: selectedCourse,
          hangXe:
            courses.find((c) => c.MaKhoa === selectedCourse)?.HangXe || "",
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        alert(errJson.error || "Không thể xuất file hợp đồng.");
        setExportingKey(null);
        return;
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${student.HoTen}_${templateName}`;
      a.click();
      window.URL.revokeObjectURL(url);

      await loadCourseStudents(selectedCourse);
    } catch {
      alert("Lỗi kết nối khi in biểu mẫu cá nhân.");
    } finally {
      setExportingKey(null);
    }
  };

  const handleExportBulk = async (templateName: string) => {
    if (!selectedCourse || students.length === 0 || !templateName) return;

    const key = `bulk-${templateName}`;
    setExportingKey(key);
    try {
      const res = await fetch("/api/export/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template: templateName,
          students,
          bulk: true,
          courseName: selectedCourse,
          hangXe:
            courses.find((c) => c.MaKhoa === selectedCourse)?.HangXe || "",
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        alert(errJson.error || "Không thể xuất hàng loạt.");
        setExportingKey(null);
        return;
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selectedCourse}_${templateName.replace(".docx", "")}.zip`;
      a.click();
      window.URL.revokeObjectURL(url);

      const summaryHeader = res.headers.get("X-Print-Summary");
      await loadCourseStudents(selectedCourse);
      if (summaryHeader) {
        alert(decodeURIComponent(summaryHeader));
      }
    } catch {
      alert("Lỗi kết nối khi xuất hàng loạt.");
    } finally {
      setExportingKey(null);
    }
  };

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        (s.HoTen || "").toLowerCase().includes(q) ||
        (s.CCCD || "").toLowerCase().includes(q) ||
        (s.SDT || "").toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const activeHdTemplate =
    activeTab === "MOTO" ? motoHdTemplate : otoHdTemplate;
  const activeTlTemplate =
    activeTab === "MOTO" ? "2. BBTL MÔ TÔ.docx" : "3. Biên bản thanh lý.docx";

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* KHỐI 1: CHỌN HỆ, KHÓA HỌC, BIỂU MẪU & IN HÀNG LOẠT */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Chuyển hệ Ô tô / Mô tô */}
            <div className="inline-flex items-center gap-1 bg-slate-200/60 p-1 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("OTO");
                  setSelectedCourse("");
                  setHangXeFilter("");
                }}
                className={`h-7 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === "OTO"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Car className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                Ô tô (B, C)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("MOTO");
                  setSelectedCourse("");
                  setHangXeFilter("");
                }}
                className={`h-7 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeTab === "MOTO"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Bike className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                Mô tô (A1, A)
              </button>
            </div>

            <select
              value={hangXeFilter}
              onChange={(e) => setHangXeFilter(e.target.value)}
              className="h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
            >
              <option value="">Mọi hạng</option>
              {availableHangXe.map((h) => (
                <option key={h} value={h}>
                  Hạng {h}
                </option>
              ))}
            </select>

            <div className="relative w-36 sm:w-44">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm mã khóa..."
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs font-medium"
              />
            </div>

            <select
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              className="h-9 px-3 bg-white border border-indigo-200 rounded-lg text-xs sm:text-sm font-semibold text-slate-900 min-w-[190px] max-w-[270px]"
            >
              <option value="">-- Chọn khóa ({filteredCourses.length}) --</option>
              {filteredCourses.map((c) => (
                <option key={c.MaKhoa} value={c.MaKhoa}>
                  {c.MaKhoa} ({c.HangXe}) — {c.SiSo ?? 0} HV
                </option>
              ))}
            </select>
          </div>

          {/* Nút Nhập liệu & Xem Preview + tải hàng loạt cả khóa */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                openPreviewForStudent(
                  filteredStudents[0] || students[0] || null,
                  activeHdTemplate,
                  0
                )
              }
              className="h-8 px-3 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              Nhập liệu &amp; Xem Preview
            </button>

            <button
              type="button"
              disabled={students.length === 0 || exportingKey !== null}
              onClick={() => handleExportBulk(activeHdTemplate)}
              className="h-8 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              {exportingKey === `bulk-${activeHdTemplate}` ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <FileDown className="w-3.5 h-3.5 shrink-0" />
              )}
              Hàng loạt HĐ (.ZIP)
            </button>

            {activeTab === "OTO" && (
              <button
                type="button"
                disabled={students.length === 0 || exportingKey !== null}
                onClick={() => handleExportBulk(otoPtTemplate)}
                className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {exportingKey === `bulk-${otoPtTemplate}` ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                )}
                Hàng loạt Phiếu thu
              </button>
            )}

            <button
              type="button"
              disabled={students.length === 0 || exportingKey !== null}
              onClick={() => handleExportBulk(activeTlTemplate)}
              className="h-8 px-3 bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            >
              {exportingKey === `bulk-${activeTlTemplate}` ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <FileDown className="w-3.5 h-3.5 shrink-0" />
              )}
              Hàng loạt Thanh lý
            </button>
          </div>
        </div>

        {/* Chọn mẫu chi tiết */}
        {selectedCourse && (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Mẫu Hợp đồng đào tạo
              </label>
              {activeTab === "MOTO" ? (
                <select
                  value={motoHdTemplate}
                  onChange={(e) => setMotoHdTemplate(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  {TEMPLATES_HOPDONG_MOTO.map((t) => (
                    <option key={t.file} value={t.file}>
                      {t.label}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={otoHdTemplate}
                  onChange={(e) => setOtoHdTemplate(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  {TEMPLATES_HOPDONG_OTO.map((t) => (
                    <option key={t.file} value={t.file}>
                      {t.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeTab === "OTO" && (
              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium text-slate-600 block truncate">
                  Mẫu Phiếu thu
                </label>
                <select
                  value={otoPtTemplate}
                  onChange={(e) => setOtoPtTemplate(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-semibold bg-white"
                >
                  {TEMPLATES_PHIEUTHU_OTO.map((t) => (
                    <option key={t.file} value={t.file}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1 min-w-0">
              <label className="text-xs font-medium text-slate-600 block truncate">
                Mẫu Biên bản thanh lý
              </label>
              <div className="h-9 px-3 border border-slate-200/80 bg-slate-50 rounded-lg flex items-center text-xs font-semibold text-slate-700 truncate">
                {activeTab === "MOTO"
                  ? "Biên bản thanh lý Mô tô"
                  : "Biên bản thanh lý Ô tô"}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* KHỐI 2: BẢNG HỌC VIÊN TOÀN CHIỀU NGANG & IN TRỰC TIẾP TRÊN TỪNG DÒNG */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Danh sách học viên ({filteredStudents.length})
            </span>
            {students.length > 0 && (
              <Link
                href="/records/logbook?tab=logs"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap"
              >
                Mở khóa in lại <ExternalLink className="w-3 h-3" />
              </Link>
            )}
          </div>

          <div className="relative w-52 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Tìm tên, CCCD, SĐT..."
              className="w-full h-8 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs"
            />
          </div>
        </div>

        {!selectedCourse ? (
          <div className="p-12 text-center text-slate-400 text-sm">
            Chọn khóa đào tạo ở thanh phía trên để kiểm tra thông tin và in hợp đồng.
          </div>
        ) : loadingStudents ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[580px] overflow-y-auto">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-3.5 py-2.5 w-11 text-center">STT</th>
                  <th className="px-3.5 py-2.5">Học viên / CCCD</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">SĐT</th>
                  <th className="px-3.5 py-2.5 min-w-[200px]">Địa chỉ cư trú</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Học phí</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Đã in</th>
                  <th className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    Xem Preview &amp; Xuất
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((s, idx) => {
                  const pDocs = s.printedDocs || [];
                  const isDirty = Boolean(dirtyMap[s.MaDK]);
                  const hasHd = pDocs.includes("HOP_DONG");
                  const hasPt = pDocs.includes("PHIEU_THU");
                  const hasTl = pDocs.includes("THANH_LY");

                  return (
                    <tr
                      key={s.MaDK}
                      className="hover:bg-slate-50/80 transition-colors bg-white"
                    >
                      <td className="px-3.5 py-2 text-center font-medium text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3.5 py-2">
                        <div className="font-semibold text-slate-900">
                          {s.HoTen}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {s.CCCD || "Thiếu CCCD"} • {s.NgaySinh || "—"}
                        </div>
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <input
                          type="text"
                          value={s.SDT || ""}
                          onChange={(e) =>
                            handleFieldChange(s.MaDK, "SDT", e.target.value)
                          }
                          placeholder="SĐT..."
                          className="w-28 h-7 px-2 border border-slate-200 rounded-md text-xs font-mono bg-slate-50/50 focus:bg-white"
                        />
                      </td>
                      <td className="px-3.5 py-2">
                        <input
                          type="text"
                          value={s.DiaChi || ""}
                          onChange={(e) =>
                            handleFieldChange(s.MaDK, "DiaChi", e.target.value)
                          }
                          placeholder="Nhập địa chỉ..."
                          className="w-full h-7 px-2 border border-slate-200 rounded-md text-xs bg-slate-50/50 focus:bg-white"
                        />
                      </td>
                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={
                              s.HocPhi ? Number(s.HocPhi).toLocaleString("vi-VN") : ""
                            }
                            onChange={(e) =>
                              handleFieldChange(s.MaDK, "HocPhi", e.target.value)
                            }
                            placeholder="0"
                            className="w-28 h-7 px-2 border border-slate-200 rounded-md text-xs font-mono text-right bg-slate-50/50 focus:bg-white"
                          />
                          {isDirty && (
                            <button
                              type="button"
                              onClick={() => handleSaveStudent(s)}
                              disabled={savingMaDk === s.MaDK}
                              className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer shrink-0"
                              title="Lưu thay đổi"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="px-3.5 py-2 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {hasHd && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> HĐ
                            </span>
                          )}
                          {hasPt && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> PT
                            </span>
                          )}
                          {hasTl && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold">
                              <CheckCircle2 className="w-3 h-3" /> TL
                            </span>
                          )}
                          {!hasHd && !hasPt && !hasTl && (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </div>
                      </td>

                      <td className="px-3.5 py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={exportingKey !== null}
                            onClick={() =>
                              openPreviewForStudent(s, activeHdTemplate, idx)
                            }
                            className={`h-7 px-2.5 rounded-md text-xs font-semibold border cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                              hasHd
                                ? "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                            }`}
                            title="Mở cửa sổ Nhập liệu & Xem trước Hợp đồng"
                          >
                            <Eye className="w-3 h-3" />
                            HĐ
                          </button>

                          {activeTab === "OTO" && (
                            <button
                              type="button"
                              disabled={exportingKey !== null}
                              onClick={() =>
                                openPreviewForStudent(s, otoPtTemplate, idx)
                              }
                              className={`h-7 px-2.5 rounded-md text-xs font-semibold border cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                                hasPt
                                  ? "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              }`}
                              title="Mở cửa sổ Nhập liệu & Xem trước Phiếu thu"
                            >
                              <Eye className="w-3 h-3" />
                              Phiếu thu
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={exportingKey !== null}
                            onClick={() =>
                              openPreviewForStudent(s, activeTlTemplate, idx)
                            }
                            className={`h-7 px-2.5 rounded-md text-xs font-semibold border cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                              hasTl
                                ? "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                            }`}
                            title="Mở cửa sổ Nhập liệu & Xem trước Biên bản thanh lý"
                          >
                            <Eye className="w-3 h-3" />
                            Thanh lý
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="p-10 text-center text-slate-400 text-sm"
                    >
                      Không tìm thấy học viên.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ContractPreviewExportModal
        open={previewModalState.open}
        initialTemplate={previewModalState.template || activeHdTemplate}
        initialStudent={previewModalState.student}
        initialStudentIndex={previewModalState.studentIdx}
        courseStudents={filteredStudents.length > 0 ? filteredStudents : students}
        courseMeta={{
          maKhoa: selectedCourse,
          hangXe:
            courses.find((c) => c.MaKhoa === selectedCourse)?.HangXe ||
            (activeTab === "MOTO" ? "A1" : "B"),
          khaiGiang:
            courses.find((c) => c.MaKhoa === selectedCourse)?.KhaiGiang || "",
          beGiang:
            courses.find((c) => c.MaKhoa === selectedCourse)?.BeGiang || "",
        }}
        onClose={() =>
          setPreviewModalState((prev) => ({ ...prev, open: false }))
        }
        onExportedOrSaved={() => {
          if (selectedCourse) loadCourseStudents(selectedCourse);
        }}
      />
    </div>
  );
}
