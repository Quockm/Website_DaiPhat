"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSignature,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  UserPlus,
  X,
} from "lucide-react";
import { updateContractStudentInfo } from "@/actions/contracts";
import { toDmySlash } from "@/lib/date-utils";

export interface ContractStudentRecord {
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

export const ALL_CONTRACT_TEMPLATES = [
  {
    file: "1.1 HĐĐT_Phụ Lục (BSS).docx",
    label: "Hợp đồng & Phụ lục Ô tô Hạng B (Số sàn)",
    docCategory: "HOP_DONG" as const,
    system: "OTO" as const,
  },
  {
    file: "1.2 HĐĐT_Phụ Lục (B01).docx",
    label: "Hợp đồng & Phụ lục Ô tô Hạng B01 / B-TD (STĐ)",
    docCategory: "HOP_DONG" as const,
    system: "OTO" as const,
  },
  {
    file: "1.3 HĐĐT_Phụ Lục ((C1).docx",
    label: "Hợp đồng & Phụ lục Ô tô Hạng C1",
    docCategory: "HOP_DONG" as const,
    system: "OTO" as const,
  },
  {
    file: "1.1 HĐĐT_Phụ lục 01 (A1).docx",
    label: "Hợp đồng & Phụ lục Mô tô Hạng A1",
    docCategory: "HOP_DONG" as const,
    system: "MOTO" as const,
  },
  {
    file: "1.2 HĐĐT_Phụ lục 01 (A).docx",
    label: "Hợp đồng & Phụ lục Mô tô Hạng A",
    docCategory: "HOP_DONG" as const,
    system: "MOTO" as const,
  },
  {
    file: "2.1 Phiếu thu (BSS).docx",
    label: "Phiếu thu Học phí Ô tô Hạng B (Số sàn)",
    docCategory: "PHIEU_THU" as const,
    system: "OTO" as const,
  },
  {
    file: "2.2 Phiếu thu (B01).docx",
    label: "Phiếu thu Học phí Ô tô Hạng B01 (STĐ)",
    docCategory: "PHIEU_THU" as const,
    system: "OTO" as const,
  },
  {
    file: "2.2 Phiếu thu (C1).docx",
    label: "Phiếu thu Học phí Ô tô Hạng C1",
    docCategory: "PHIEU_THU" as const,
    system: "OTO" as const,
  },
  {
    file: "3. Biên bản thanh lý.docx",
    label: "Biên bản Thanh lý Hợp đồng Ô tô",
    docCategory: "THANH_LY" as const,
    system: "OTO" as const,
  },
  {
    file: "2. BBTL MÔ TÔ.docx",
    label: "Biên bản Thanh lý Hợp đồng Mô tô",
    docCategory: "THANH_LY" as const,
    system: "MOTO" as const,
  },
];

const DIGITS_VI = [
  "không",
  "một",
  "hai",
  "ba",
  "bốn",
  "năm",
  "sáu",
  "bảy",
  "tám",
  "chín",
];

function readThreeVi(num: number, fullZero: boolean): string {
  const tr = Math.floor(num / 100);
  const ch = Math.floor((num % 100) / 10);
  const dv = num % 10;
  const p: string[] = [];
  if (tr > 0 || fullZero) p.push(`${DIGITS_VI[tr]} trăm`);
  if (ch > 1) {
    p.push(`${DIGITS_VI[ch]} mươi`);
    if (dv === 1) p.push("mốt");
    else if (dv === 4) p.push("tư");
    else if (dv === 5) p.push("lăm");
    else if (dv > 0) p.push(DIGITS_VI[dv]);
  } else if (ch === 1) {
    p.push("mười");
    if (dv === 5) p.push("lăm");
    else if (dv > 0) p.push(DIGITS_VI[dv]);
  } else if (ch === 0 && dv > 0) {
    if (tr > 0 || fullZero) p.push("lẻ");
    p.push(DIGITS_VI[dv]);
  }
  return p.join(" ").trim();
}

function moneyToWordsClient(amount: number): string {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (n === 0) return "";
  const units = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ"];
  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue;
    const chunk = readThreeVi(groups[i], i !== groups.length - 1);
    if (chunk) words.push(units[i] ? `${chunk} ${units[i]}` : chunk);
  }
  const s = words.join(" ").replace(/\s+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) + " đồng./." : "";
}

function getTodaySlash(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${d}/${m}/${now.getFullYear()}`;
}

interface ContractPreviewExportModalProps {
  open: boolean;
  initialTemplate: string;
  initialStudent: ContractStudentRecord | null;
  initialStudentIndex?: number;
  courseStudents: ContractStudentRecord[];
  courseMeta: {
    maKhoa: string;
    hangXe: string;
    khaiGiang?: string | null;
    beGiang?: string | null;
  };
  onClose: () => void;
  onExportedOrSaved?: () => void;
}

export default function ContractPreviewExportModal({
  open,
  initialTemplate,
  initialStudent,
  initialStudentIndex = 0,
  courseStudents,
  courseMeta,
  onClose,
  onExportedOrSaved,
}: ContractPreviewExportModalProps) {
  const [template, setTemplate] = useState(initialTemplate);
  const [activeIdx, setActiveIdx] = useState<number>(initialStudentIndex);
  const [isCustomEntry, setIsCustomEntry] = useState<boolean>(!initialStudent);

  // Các trường nhập liệu đầy đủ cho Hợp đồng / Phiếu thu / Biên bản thanh lý
  const [maDK, setMaDK] = useState("");
  const [soHopDong, setSoHopDong] = useState("");
  const [stt, setStt] = useState("1");
  const [soVaoSo, setSoVaoSo] = useState("1");
  const [ngayKy, setNgayKy] = useState(getTodaySlash());
  const [hoTen, setHoTen] = useState("");
  const [ngaySinh, setNgaySinh] = useState("");
  const [cccd, setCccd] = useState("");
  const [sdt, setSdt] = useState("");
  const [diaChi, setDiaChi] = useState("");
  const [hocPhi, setHocPhi] = useState<number>(0);
  const [hocPhiBangChu, setHocPhiBangChu] = useState("");
  const [maKhoa, setMaKhoa] = useState("");
  const [hangXe, setHangXe] = useState("");
  const [ngayKhaiGiang, setNgayKhaiGiang] = useState("");
  const [ngayBeGiang, setNgayBeGiang] = useState("");
  const [allowReprint, setAllowReprint] = useState(true);

  const [previewHtml, setPreviewHtml] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [savingInfo, setSavingInfo] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [savedNotice, setSavedNotice] = useState("");

  const populateFromStudent = useCallback(
    (s: ContractStudentRecord | null, idx: number) => {
      const seqStr = String(idx + 1);
      setStt(seqStr);
      setSoVaoSo(seqStr);
      setMaKhoa(s?.MaKhoa || courseMeta.maKhoa || "");
      setHangXe(courseMeta.hangXe || "B");
      setNgayKhaiGiang(
        toDmySlash(courseMeta.khaiGiang || "") || courseMeta.khaiGiang || ""
      );
      setNgayBeGiang(
        toDmySlash(courseMeta.beGiang || "") || courseMeta.beGiang || ""
      );
      setNgayKy(getTodaySlash());

      if (s) {
        setIsCustomEntry(false);
        setMaDK(s.MaDK || "");
        setSoHopDong(s.MaDK || `${seqStr}/${s.MaKhoa || courseMeta.maKhoa}`);
        setHoTen(s.HoTen || "");
        setNgaySinh(toDmySlash(s.NgaySinh) || s.NgaySinh || "");
        setCccd(s.CCCD || "");
        setSdt(s.SDT || "");
        setDiaChi(s.DiaChi || "");
        const hp = Number(s.HocPhi) || 0;
        setHocPhi(hp);
        setHocPhiBangChu(moneyToWordsClient(hp));
      } else {
        setIsCustomEntry(true);
        setMaDK("");
        setSoHopDong("");
        setHoTen("");
        setNgaySinh("");
        setCccd("");
        setSdt("");
        setDiaChi("");
        setHocPhi(0);
        setHocPhiBangChu("");
      }
      setSavedNotice("");
      setErrorMsg("");
    },
    [courseMeta]
  );

  useEffect(() => {
    if (!open) return;
    setTemplate(initialTemplate || ALL_CONTRACT_TEMPLATES[0].file);
    setActiveIdx(initialStudentIndex);
    populateFromStudent(initialStudent, initialStudentIndex);
  }, [open, initialTemplate, initialStudent, initialStudentIndex, populateFromStudent]);

  const requestPayload = useMemo(
    () => ({
      template,
      student: {
        MaDK: maDK || soHopDong,
        HoTen: hoTen,
        NgaySinh: ngaySinh,
        CCCD: cccd,
        SDT: sdt,
        DiaChi: diaChi,
        HocPhi: hocPhi,
        MaKhoa: maKhoa,
      },
      extraData: {
        courseName: maKhoa,
        hangXe,
        stt,
        soVaoSo,
        soHopDong,
        ngayKy,
        ngayKhaiGiang,
        ngayBeGiang,
        hocPhiBangChu,
      },
    }),
    [
      template,
      maDK,
      soHopDong,
      hoTen,
      ngaySinh,
      cccd,
      sdt,
      diaChi,
      hocPhi,
      maKhoa,
      hangXe,
      stt,
      soVaoSo,
      ngayKy,
      ngayKhaiGiang,
      ngayBeGiang,
      hocPhiBangChu,
    ]
  );

  const fetchPreview = useCallback(async (payloadObj: any) => {
    if (!payloadObj.template) return;
    setLoadingPreview(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/export/document-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "CONTRACT_DOCX",
          payload: payloadObj,
        }),
      });
      const json = await res.json();
      if (!res.ok || json.status === "error") {
        throw new Error(json.message || "Lỗi dựng bản xem trước.");
      }
      setPreviewHtml(json.html || "");
    } catch (err: any) {
      setErrorMsg(err?.message || "Không thể tải bản xem trước hợp đồng.");
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      fetchPreview(requestPayload);
    }, 320);
    return () => clearTimeout(timer);
  }, [open, requestPayload, fetchPreview]);

  if (!open) return null;

  const handleSaveToDb = async () => {
    if (!maDK) return;
    setSavingInfo(true);
    setSavedNotice("");
    const res = await updateContractStudentInfo({
      maDK,
      sdt,
      diaChi,
      hocPhi,
    });
    setSavingInfo(false);
    if (res.success) {
      setSavedNotice("Đã lưu SĐT, Địa chỉ & Học phí vào hồ sơ HV!");
      onExportedOrSaved?.();
    } else {
      setErrorMsg(res.error || "Lỗi lưu thông tin học viên.");
    }
  };

  const handleDownloadWord = async () => {
    setDownloading(true);
    setErrorMsg("");
    try {
      if (maDK && !isCustomEntry) {
        await updateContractStudentInfo({ maDK, sdt, diaChi, hocPhi });
      }
      const res = await fetch("/api/export/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template,
          student: requestPayload.student,
          bulk: false,
          courseName: maKhoa,
          hangXe,
          extraData: requestPayload.extraData,
          allowReprint,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Không thể xuất file Word.");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${(hoTen || "HocVien").trim()}_${template}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 1500);
      onExportedOrSaved?.();
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi tải file Word.");
    } finally {
      setDownloading(false);
    }
  };

  const handlePrintDirectA4 = () => {
    if (!previewHtml) return;
    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>${hoTen || "Hợp đồng"} - ${template}</title>
<style>
  @page { size: A4 portrait; margin: 18mm 16mm 18mm 22mm; }
  body {
    font-family: "Times New Roman", Times, serif;
    font-size: 13pt;
    line-height: 1.42;
    color: #000;
    margin: 0;
  }
  .docx-page-break { page-break-after: always; height: 0; }
</style>
</head>
<body>${previewHtml}</body>
</html>`;

    let iframe = document.getElementById(
      "contract-preview-print-iframe"
    ) as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "contract-preview-print-iframe";
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      document.body.appendChild(iframe);
    }
    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!doc || !iframe.contentWindow) return;
    doc.open();
    doc.write(html);
    doc.close();
    const win = iframe.contentWindow;
    setTimeout(() => win.print(), 90);
  };

  const switchStudentAt = (idx: number) => {
    if (idx < 0 || idx >= courseStudents.length) return;
    setActiveIdx(idx);
    populateFromStudent(courseStudents[idx], idx);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-7xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-indigo-500/20 border border-indigo-400/40 shrink-0">
              <FileSignature className="w-4 h-4 text-indigo-300" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">
                Nhập liệu &amp; Xem Trước Biểu Mẫu Hợp Đồng / Phiếu Thu / Thanh Lý
              </h3>
              <p className="text-[11px] text-slate-300">
                Chỉnh sửa trực tiếp thông tin bên trái &rarr; Xem trang giấy A4
                thay đổi tức thời bên phải trước khi In hoặc Tải file Word (.docx)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {courseStudents.length > 0 && !isCustomEntry && (
              <div className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs">
                <button
                  type="button"
                  disabled={activeIdx <= 0}
                  onClick={() => switchStudentAt(activeIdx - 1)}
                  className="p-1 rounded hover:bg-slate-700 disabled:opacity-35"
                  title="Học viên trước"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-bold px-1.5">
                  HV {activeIdx + 1}/{courseStudents.length}
                </span>
                <button
                  type="button"
                  disabled={activeIdx >= courseStudents.length - 1}
                  onClick={() => switchStudentAt(activeIdx + 1)}
                  className="p-1 rounded hover:bg-slate-700 disabled:opacity-35"
                  title="Học viên kế tiếp"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => populateFromStudent(null, 0)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold inline-flex items-center gap-1.5"
              title="Nhập tự do hợp đồng cho học viên lẻ chưa có trong khóa"
            >
              <UserPlus className="w-3.5 h-3.5 text-emerald-400" />
              Nhập HV tự do
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Split Body */}
        <div className="grid grid-cols-12 flex-1 min-h-0 overflow-hidden">
          {/* CỘT TRÁI (5/12): FORM NHẬP LIỆU CHI TIẾT */}
          <div className="col-span-12 lg:col-span-5 border-r border-slate-200 bg-slate-50/70 p-4 overflow-y-auto space-y-3.5">
            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {errorMsg}
              </div>
            )}
            {savedNotice && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                {savedNotice}
              </div>
            )}

            {/* 1. Chọn Biểu mẫu & Học viên */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                1. Chọn Biểu mẫu Word cần xem &amp; xuất
              </div>

              <select
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold border border-indigo-300 bg-indigo-50/40 text-indigo-950 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {ALL_CONTRACT_TEMPLATES.map((t) => (
                  <option key={t.file} value={t.file}>
                    {t.label} ({t.file})
                  </option>
                ))}
              </select>

              {courseStudents.length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Chọn nhanh học viên trong khóa {courseMeta.maKhoa}
                  </label>
                  <select
                    value={isCustomEntry ? "__CUSTOM__" : String(activeIdx)}
                    onChange={(e) => {
                      if (e.target.value === "__CUSTOM__") {
                        populateFromStudent(null, 0);
                      } else {
                        switchStudentAt(Number(e.target.value));
                      }
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="__CUSTOM__">
                      -- Nhập tay học viên mới / tự do --
                    </option>
                    {courseStudents.map((st, idx) => (
                      <option key={st.MaDK || idx} value={String(idx)}>
                        {idx + 1}. {st.HoTen} — {st.CCCD || "Chưa có CCCD"}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* 2. Thông tin Học viên & Học phí */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                2. Thông tin Học viên &amp; Học phí
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Họ và tên học viên
                  </label>
                  <input
                    type="text"
                    value={hoTen}
                    onChange={(e) => setHoTen(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Ngày sinh
                  </label>
                  <input
                    type="text"
                    value={ngaySinh}
                    onChange={(e) => setNgaySinh(e.target.value)}
                    placeholder="dd/mm/yyyy"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Số CCCD / CMND
                  </label>
                  <input
                    type="text"
                    value={cccd}
                    onChange={(e) => setCccd(e.target.value)}
                    placeholder="12 chữ số CCCD"
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="text"
                    value={sdt}
                    onChange={(e) => setSdt(e.target.value)}
                    placeholder="09xxxxxxxx"
                    className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Học phí / Số tiền (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={hocPhi ? hocPhi.toLocaleString("vi-VN") : ""}
                    onChange={(e) => {
                      const n =
                        Number(e.target.value.replace(/[^\d]/g, "")) || 0;
                      setHocPhi(n);
                      setHocPhiBangChu(moneyToWordsClient(n));
                    }}
                    placeholder="VD: 10.000.000"
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold text-right border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Viết bằng chữ (dùng trên Phiếu thu)
                  </label>
                  <input
                    type="text"
                    value={hocPhiBangChu}
                    onChange={(e) => setHocPhiBangChu(e.target.value)}
                    placeholder="Tự động đọc số tiền bằng chữ..."
                    className="w-full px-2.5 py-1.5 text-xs italic border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Nơi cư trú / Địa chỉ thường trú
                  </label>
                  <input
                    type="text"
                    value={diaChi}
                    onChange={(e) => setDiaChi(e.target.value)}
                    placeholder="Nhập địa chỉ đầy đủ in trên Hợp đồng..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* 3. Số Hợp đồng, Ngày ký & Khóa học */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                3. Số Hợp đồng, Ngày ký &amp; Thông tin Khóa
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Số Hợp đồng / Mã ĐK
                  </label>
                  <input
                    type="text"
                    value={soHopDong}
                    onChange={(e) => setSoHopDong(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    STT / Số vào sổ
                  </label>
                  <input
                    type="text"
                    value={stt}
                    onChange={(e) => {
                      setStt(e.target.value);
                      setSoVaoSo(e.target.value);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Ngày ký / Lập phiếu
                  </label>
                  <input
                    type="text"
                    value={ngayKy}
                    onChange={(e) => setNgayKy(e.target.value)}
                    placeholder="dd/mm/yyyy"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Mã khóa
                  </label>
                  <input
                    type="text"
                    value={maKhoa}
                    onChange={(e) => setMaKhoa(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Hạng xe
                  </label>
                  <input
                    type="text"
                    value={hangXe}
                    onChange={(e) => setHangXe(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Ngày khai giảng
                  </label>
                  <input
                    type="text"
                    value={ngayKhaiGiang}
                    onChange={(e) => setNgayKhaiGiang(e.target.value)}
                    placeholder="dd/mm/yyyy"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Ngày bế giảng
                  </label>
                  <input
                    type="text"
                    value={ngayBeGiang}
                    onChange={(e) => setNgayBeGiang(e.target.value)}
                    placeholder="dd/mm/yyyy"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allowReprint}
                  onChange={(e) => setAllowReprint(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                Cho phép tải / in lại nếu học viên đã từng in biểu mẫu này
              </label>
            </div>
          </div>

          {/* CỘT PHẢI (7/12): BẢN XEM TRƯỚC TRANG GIẤY A4 TRỰC TIẾP TỪ FILE WORD */}
          <div className="col-span-12 lg:col-span-7 bg-slate-200/75 flex flex-col min-h-0">
            <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs shrink-0">
              <div className="flex items-center gap-2 font-bold text-slate-700">
                <Eye className="w-3.5 h-3.5 text-indigo-600" />
                <span>Xem trước trang giấy A4: {template}</span>
              </div>
              <button
                type="button"
                onClick={() => fetchPreview(requestPayload)}
                className="px-2.5 py-1 rounded bg-white border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1"
              >
                <RefreshCw
                  className={`w-3 h-3 ${loadingPreview ? "animate-spin" : ""}`}
                />
                Làm mới Preview
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              <div
                className="mx-auto bg-white text-black shadow-lg border border-slate-300 px-8 py-9 max-w-[700px] min-h-[840px] text-[13px] leading-[1.45] relative"
                style={{ fontFamily: '"Times New Roman", Times, serif' }}
              >
                {loadingPreview && (
                  <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[11px] font-sans font-bold inline-flex items-center gap-1 shadow">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Đang cập nhật...
                  </div>
                )}
                <style>{`
                  .docx-a4-preview .docx-page-break {
                    border-top: 2px dashed #94a3b8;
                    margin: 24px -32px;
                    position: relative;
                  }
                `}</style>
                <div
                  className="docx-a4-preview"
                  dangerouslySetInnerHTML={{
                    __html:
                      previewHtml ||
                      `<div style="padding:40px;text-align:center;color:#94a3b8;">Đang dựng bản xem trước biểu mẫu...</div>`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            {maDK && !isCustomEntry && (
              <button
                type="button"
                disabled={savingInfo}
                onClick={handleSaveToDb}
                className="px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold inline-flex items-center gap-1.5"
              >
                {savingInfo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Lưu vào Hồ sơ HV
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              Đóng
            </button>

            <button
              type="button"
              disabled={!previewHtml}
              onClick={handlePrintDirectA4}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              In Trực Tiếp A4
            </button>

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadWord}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {downloading ? "Đang xuất file..." : "Tải File Word (.docx)"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
