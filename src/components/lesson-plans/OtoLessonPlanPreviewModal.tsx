"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  BookOpen,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  X,
} from "lucide-react";
import { parseDateParts, toDmyDash } from "@/lib/date-utils";

export type OtoPreviewTabMode = "DOCX" | "XLSX";

interface OtoLessonPlanPreviewModalProps {
  open: boolean;
  initialMode?: OtoPreviewTabMode;
  initialValues: {
    maKhoa: string;
    tenKhoa: string;
    hang: string;
    wordTemplate: string;
    excelTemplate: string;
    selectedTeacher: string;
    selectedCar: string;
    c1BD: string;
    c1KT: string;
    c1Ngay: string;
    c2BD: string;
    c2KT: string;
    c2Ngay: string;
    c3BD: string;
    c3KT: string;
    c3Ngay: string;
    students: any[];
    datRecords: Record<number, any>;
    allTeachers: string[];
    carOptions: string[];
  };
  onClose: () => void;
  onZipSaved?: (zipUrl: string) => void;
}

const OTO_WORD_TEMPLATES = [
  { file: "GA B(STĐ).docx", label: "Giáo án B Số tự động — GA B(STĐ).docx" },
  { file: "GA B.docx", label: "Giáo án B Số sàn — GA B.docx" },
  { file: "GA C1 - 6hv.docx", label: "Giáo án Hạng C1 (6 HV) — GA C1 - 6hv.docx" },
  { file: "GA C1 - 7hv.docx", label: "Giáo án Hạng C1 (7 HV) — GA C1 - 7hv.docx" },
  { file: "GA B-C.docx", label: "Giáo án nâng hạng B-C — GA B-C.docx" },
  { file: "GA C1-C.docx", label: "Giáo án nâng hạng C1-C — GA C1-C.docx" },
  { file: "GA Cabin.docx", label: "Giáo án Cabin điện tử — GA Cabin.docx" },
];

const OTO_EXCEL_TEMPLATES = [
  { file: "STD B (STĐ).xlsx", label: "Sổ theo dõi B (STĐ) — STD B (STĐ).xlsx" },
  { file: "STD B.xlsx", label: "Sổ theo dõi B — STD B.xlsx" },
  { file: "STD C1 - 6HV .xlsx", label: "Sổ theo dõi C1 (6 HV) — STD C1 - 6HV .xlsx" },
  { file: "STD C1 - 7HV.xlsx", label: "Sổ theo dõi C1 (7 HV) — STD C1 - 7HV.xlsx" },
  { file: "STD B-C.xlsx", label: "Sổ theo dõi B-C — STD B-C.xlsx" },
  { file: "STD C1-C.xlsx", label: "Sổ theo dõi C1-C — STD C1-C.xlsx" },
];

export default function OtoLessonPlanPreviewModal({
  open,
  initialMode = "DOCX",
  initialValues,
  onClose,
  onZipSaved,
}: OtoLessonPlanPreviewModalProps) {
  const [viewMode, setViewMode] = useState<OtoPreviewTabMode>(initialMode);
  const [wordTemplate, setWordTemplate] = useState("GA B.docx");
  const [excelTemplate, setExcelTemplate] = useState("STD B.xlsx");

  const [maKhoa, setMaKhoa] = useState("");
  const [tenKhoa, setTenKhoa] = useState("");
  const [hang, setHang] = useState("B");
  const [tenGiaoVien, setTenGiaoVien] = useState("");
  const [bienSoXe, setBienSoXe] = useState("");
  const [slHv, setSlHv] = useState<number>(0);
  const [slXe, setSlXe] = useState<number>(1);

  const [c1BD, setC1BD] = useState("");
  const [c1KT, setC1KT] = useState("");
  const [c1Ngay, setC1Ngay] = useState("0");
  const [c2BD, setC2BD] = useState("");
  const [c2KT, setC2KT] = useState("");
  const [c2Ngay, setC2Ngay] = useState("0");
  const [c3BD, setC3BD] = useState("");
  const [c3KT, setC3KT] = useState("");
  const [c3Ngay, setC3Ngay] = useState("0");

  const [tuNgay, setTuNgay] = useState("");
  const [denNgay, setDenNgay] = useState("");
  const [ngayKyFull, setNgayKyFull] = useState("");

  // Điểm danh & nhận xét giáo viên trên các bài giáo án
  const [coMat, setCoMat] = useState<number>(0);
  const [vang, setVang] = useState<number>(0);
  const [tenHsVang, setTenHsVang] = useState("Không");
  const [nhanXetGv, setNhanXetGv] = useState(
    "Học viên nắm vững nội dung bài học, chấp hành tốt nội quy an toàn."
  );

  // Preview state
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewSheets, setPreviewSheets] = useState<
    Array<{ name: string; html: string }>
  >([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busyAction, setBusyAction] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    setViewMode(initialMode);
    setWordTemplate(initialValues.wordTemplate || "GA B.docx");
    setExcelTemplate(initialValues.excelTemplate || "STD B.xlsx");
    setMaKhoa(initialValues.maKhoa || "KHOA_MOI");
    setTenKhoa(initialValues.tenKhoa || initialValues.maKhoa || "");
    setHang(initialValues.hang || "B");
    setTenGiaoVien(initialValues.selectedTeacher || "");
    setBienSoXe(initialValues.selectedCar || "");

    const countHv = initialValues.students?.length || 5;
    setSlHv(countHv);
    setSlXe(Math.max(1, Math.ceil(countHv / 5)));

    setC1BD(initialValues.c1BD || "");
    setC1KT(initialValues.c1KT || "");
    setC1Ngay(initialValues.c1Ngay || "0");
    setC2BD(initialValues.c2BD || "");
    setC2KT(initialValues.c2KT || "");
    setC2Ngay(initialValues.c2Ngay || "0");
    setC3BD(initialValues.c3BD || "");
    setC3KT(initialValues.c3KT || "");
    setC3Ngay(initialValues.c3Ngay || "0");

    const startStr =
      toDmyDash(initialValues.c2BD || initialValues.c1BD, true) ||
      initialValues.c2BD ||
      initialValues.c1BD ||
      "";
    const endStr =
      toDmyDash(
        initialValues.c3KT || initialValues.c2KT || initialValues.c1KT,
        true
      ) ||
      initialValues.c3KT ||
      initialValues.c2KT ||
      "";
    setTuNgay(startStr);
    setDenNgay(endStr);

    const sp = parseDateParts(startStr) || parseDateParts(new Date());
    setNgayKyFull(
      sp
        ? `Ngày ${sp.dd} tháng ${sp.mm} năm ${sp.yyyy}`
        : `Ngày .... tháng .... năm ${new Date().getFullYear()}`
    );

    setCoMat(countHv);
    setVang(0);
    setTenHsVang("Không");
    setErrorMsg("");
  }, [open, initialMode, initialValues]);

  const exportPayload = useMemo(
    () => ({
      ma_khoa: maKhoa || "KHOA_OTO",
      ten_khoa: tenKhoa || maKhoa || "KHOA_OTO",
      hang,
      template: viewMode === "DOCX" ? wordTemplate : excelTemplate,
      wordTemplate,
      excelTemplate,
      c1: { bd: c1BD, kt: c1KT, soNgay: c1Ngay },
      c2: { bd: c2BD, kt: c2KT, soNgay: c2Ngay },
      c3: { bd: c3BD, kt: c3KT, soNgay: c3Ngay },
      tu_ngay: tuNgay,
      den_ngay: denNgay,
      ngay_ky_full: ngayKyFull,
      sl_hv: slHv,
      sl_xe: slXe,
      ten_giaovien: tenGiaoVien,
      bien_so_xe: bienSoXe,
      hs_co_mat_common: coMat,
      hs_vang_common: vang,
      ten_hs_vang_common: tenHsVang,
      nhan_xet_gv_common: nhanXetGv,
      students: initialValues.students || [],
      datRecords: initialValues.datRecords || {},
    }),
    [
      maKhoa,
      tenKhoa,
      hang,
      viewMode,
      wordTemplate,
      excelTemplate,
      c1BD,
      c1KT,
      c1Ngay,
      c2BD,
      c2KT,
      c2Ngay,
      c3BD,
      c3KT,
      c3Ngay,
      tuNgay,
      denNgay,
      ngayKyFull,
      slHv,
      slXe,
      tenGiaoVien,
      bienSoXe,
      coMat,
      vang,
      tenHsVang,
      nhanXetGv,
      initialValues.students,
      initialValues.datRecords,
    ]
  );

  const fetchPreview = useCallback(
    async (mode: OtoPreviewTabMode, payloadObj: any) => {
      setLoadingPreview(true);
      setErrorMsg("");
      try {
        const res = await fetch("/api/export/document-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: mode === "DOCX" ? "OTO_DOCX" : "OTO_XLSX",
            payload: {
              ...payloadObj,
              template:
                mode === "DOCX"
                  ? payloadObj.wordTemplate
                  : payloadObj.excelTemplate,
            },
          }),
        });
        const json = await res.json();
        if (!res.ok || json.status === "error") {
          throw new Error(json.message || "Không thể dựng bản xem trước.");
        }
        if (mode === "DOCX") {
          setPreviewHtml(json.html || "");
        } else {
          setPreviewSheets(json.sheets || []);
          setActiveSheetIdx(0);
        }
      } catch (err: any) {
        setErrorMsg(err?.message || "Lỗi tải bản xem trước Giáo án Ô tô.");
      } finally {
        setLoadingPreview(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      fetchPreview(viewMode, exportPayload);
    }, 340);
    return () => clearTimeout(timer);
  }, [open, viewMode, exportPayload, fetchPreview]);

  if (!open) return null;

  const triggerDownload = async (kind: "WORD" | "EXCEL" | "ZIP") => {
    setBusyAction(kind);
    setErrorMsg("");
    try {
      const endpoint =
        kind === "WORD"
          ? "/api/export/docx"
          : kind === "EXCEL"
            ? "/api/export/xlsx"
            : "/api/export/oto/zip";
      const bodyPayload = {
        ...exportPayload,
        template: kind === "EXCEL" ? excelTemplate : wordTemplate,
      };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      if (!res.ok) {
        const errJ = await res.json().catch(() => ({}));
        throw new Error(errJ.error || "Không thể xuất file từ máy chủ.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeCode = maKhoa || "KhoaOto";
      a.download =
        kind === "WORD"
          ? `GiaoAn_${safeCode}.docx`
          : kind === "EXCEL"
            ? `SoTheoDoi_${safeCode}.xlsx`
            : `${safeCode}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      if (kind === "ZIP" && onZipSaved) {
        const safe = safeCode.replace(/[^a-zA-Z0-9.\-_]/g, "_");
        onZipSaved(
          `/api/files/Luu_Tru_Giao_an/Giao_an_Oto/${encodeURIComponent(
            safe
          )}/${encodeURIComponent(`${safe}.zip`)}`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi tải file Giáo án Ô tô.");
    } finally {
      setBusyAction("");
    }
  };

  const handlePrintDirectA4 = () => {
    if (viewMode !== "DOCX" || !previewHtml) return;
    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Giáo án Ô tô - ${maKhoa}</title>
<style>
  @page { size: A4 portrait; margin: 18mm 16mm 18mm 22mm; }
  body { font-family: "Times New Roman", Times, serif; font-size: 13pt; line-height: 1.4; color: #000; margin: 0; }
  .docx-page-break { page-break-after: always; height: 0; }
</style>
</head>
<body>${previewHtml}</body>
</html>`;
    let iframe = document.getElementById(
      "oto-ga-print-iframe"
    ) as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "oto-ga-print-iframe";
      iframe.style.position = "fixed";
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-7xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-500/20 border border-indigo-400/40">
              <BookOpen className="w-4 h-4 text-indigo-300" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">
                Nhập liệu &amp; Xem Trước Giáo Án Ô Tô / Sổ Theo Dõi • {maKhoa}
              </h3>
              <p className="text-[11px] text-slate-300">
                Điền hoặc chỉnh sửa thông số khóa, giáo viên, xe, ngày thực hiện
                &amp; sĩ số bên trái &rarr; Xem trực tiếp trang giấy bên phải
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex bg-slate-800 p-1 rounded-lg border border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("DOCX")}
                className={`px-3 py-1 rounded-md font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "DOCX"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Xem Giáo án Word
              </button>
              <button
                type="button"
                onClick={() => setViewMode("XLSX")}
                className={`px-3 py-1 rounded-md font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  viewMode === "XLSX"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Xem Sổ Theo Dõi Excel
              </button>
            </div>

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
          {/* CỘT TRÁI (5/12): FORM NHẬP LIỆU */}
          <div className="col-span-12 lg:col-span-5 border-r border-slate-200 bg-slate-50/70 p-4 overflow-y-auto space-y-3.5">
            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* 1. Chọn Biểu mẫu Word & Excel */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                1. Biểu mẫu Giáo án &amp; Sổ theo dõi
              </div>
              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Mẫu Giáo án Word (.docx)
                  </label>
                  <select
                    value={wordTemplate}
                    onChange={(e) => setWordTemplate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-indigo-200 bg-indigo-50/40 rounded-lg"
                  >
                    {OTO_WORD_TEMPLATES.map((t) => (
                      <option key={t.file} value={t.file}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Mẫu Sổ theo dõi thực hành (.xlsx)
                  </label>
                  <select
                    value={excelTemplate}
                    onChange={(e) => setExcelTemplate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-emerald-200 bg-emerald-50/30 rounded-lg"
                  >
                    {OTO_EXCEL_TEMPLATES.map((t) => (
                      <option key={t.file} value={t.file}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* 2. Thông tin Khóa, Giáo viên & Xe */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                2. Thông tin Khóa, Giáo viên &amp; Phương tiện
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Mã khóa
                  </label>
                  <input
                    type="text"
                    value={maKhoa}
                    onChange={(e) => setMaKhoa(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tên khóa / Lớp
                  </label>
                  <input
                    type="text"
                    value={tenKhoa}
                    onChange={(e) => setTenKhoa(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Hạng xe
                  </label>
                  <input
                    type="text"
                    value={hang}
                    onChange={(e) => setHang(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Giáo viên giảng dạy (chọn hoặc gõ)
                  </label>
                  <input
                    type="text"
                    list="oto-teachers-datalist"
                    value={tenGiaoVien}
                    onChange={(e) => setTenGiaoVien(e.target.value)}
                    placeholder="Nhập họ tên GV..."
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                  <datalist id="oto-teachers-datalist">
                    {initialValues.allTeachers.map((gv) => (
                      <option key={gv} value={gv} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Biển số xe tập lái (chọn hoặc gõ)
                  </label>
                  <input
                    type="text"
                    list="oto-cars-datalist"
                    value={bienSoXe}
                    onChange={(e) => setBienSoXe(e.target.value)}
                    placeholder="VD: 51G32801"
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg"
                  />
                  <datalist id="oto-cars-datalist">
                    {initialValues.carOptions.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tổng sĩ số học viên (tong_hs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={slHv}
                    onChange={(e) => {
                      const n = Math.max(0, Number(e.target.value) || 0);
                      setSlHv(n);
                      setCoMat(Math.max(0, n - vang));
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Số lượng xe
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={slXe}
                    onChange={(e) =>
                      setSlXe(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* 3. Thời gian thực hiện & Ngày ký */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                3. Thời gian thực hiện &amp; Ngày ký Giáo án
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Thực hiện từ ngày (tu_ngay)
                  </label>
                  <input
                    type="text"
                    value={tuNgay}
                    onChange={(e) => setTuNgay(e.target.value)}
                    placeholder="dd-mm-yyyy"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Đến ngày (den_ngay)
                  </label>
                  <input
                    type="text"
                    value={denNgay}
                    onChange={(e) => setDenNgay(e.target.value)}
                    placeholder="dd-mm-yyyy"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Dòng ngày ký cuối Giáo án (ngay_ky_full)
                  </label>
                  <input
                    type="text"
                    value={ngayKyFull}
                    onChange={(e) => setNgayKyFull(e.target.value)}
                    placeholder="VD: Ngày 18 tháng 09 năm 2026"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-indigo-700">1. Lý thuyết</div>
                  <input
                    type="text"
                    value={c1BD}
                    onChange={(e) => setC1BD(e.target.value)}
                    placeholder="BĐ dd-mm-yyyy"
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[11px]"
                  />
                  <input
                    type="text"
                    value={c1KT}
                    onChange={(e) => setC1KT(e.target.value)}
                    placeholder="KT dd-mm-yyyy"
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[11px]"
                  />
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-amber-700">2. Sa hình</div>
                  <input
                    type="text"
                    value={c2BD}
                    onChange={(e) => setC2BD(e.target.value)}
                    placeholder="BĐ dd-mm-yyyy"
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[11px]"
                  />
                  <input
                    type="text"
                    value={c2KT}
                    onChange={(e) => setC2KT(e.target.value)}
                    placeholder="KT dd-mm-yyyy"
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[11px]"
                  />
                </div>
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="font-bold text-emerald-700">3. Chạy DAT</div>
                  <input
                    type="text"
                    value={c3BD}
                    onChange={(e) => setC3BD(e.target.value)}
                    placeholder="BĐ dd-mm-yyyy"
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[11px]"
                  />
                  <input
                    type="text"
                    value={c3KT}
                    onChange={(e) => setC3KT(e.target.value)}
                    placeholder="KT dd-mm-yyyy"
                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-[11px]"
                  />
                </div>
              </div>
            </div>

            {/* 4. Điểm danh & Nhận xét các bài trong Giáo án */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                4. Sĩ số có mặt / Vắng &amp; Nhận xét Giáo viên
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    HV có mặt
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={coMat}
                    onChange={(e) =>
                      setCoMat(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Số HV vắng
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={vang}
                    onChange={(e) => {
                      const v = Math.max(0, Number(e.target.value) || 0);
                      setVang(v);
                      setCoMat(Math.max(0, slHv - v));
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tên HV vắng
                  </label>
                  <input
                    type="text"
                    value={tenHsVang}
                    onChange={(e) => setTenHsVang(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Nhận xét đánh giá buổi học
                  </label>
                  <input
                    type="text"
                    value={nhanXetGv}
                    onChange={(e) => setNhanXetGv(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* CỘT PHẢI (7/12): BẢN XEM TRƯỚC TRANG GIẤY A4 / SỔ EXCEL */}
          <div className="col-span-12 lg:col-span-7 bg-slate-200/75 flex flex-col min-h-0">
            <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 font-bold text-slate-700">
                <Eye className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  {viewMode === "DOCX"
                    ? `Xem trước Giáo án Word: ${wordTemplate}`
                    : `Xem trước Sổ Theo Dõi Excel: ${excelTemplate}`}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {viewMode === "XLSX" && previewSheets.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap">
                    {previewSheets.map((sh, idx) => (
                      <button
                        key={sh.name}
                        type="button"
                        onClick={() => setActiveSheetIdx(idx)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          activeSheetIdx === idx
                            ? "bg-emerald-600 text-white"
                            : "bg-white text-slate-700 border border-slate-300"
                        }`}
                      >
                        {sh.name}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => fetchPreview(viewMode, exportPayload)}
                  className="px-2.5 py-1 rounded bg-white border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${loadingPreview ? "animate-spin" : ""}`}
                  />
                  Làm mới
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-auto flex-1">
              {viewMode === "DOCX" ? (
                <div
                  className="mx-auto bg-white text-black shadow-lg border border-slate-300 px-8 py-9 max-w-[710px] min-h-[840px] text-[13px] leading-[1.45] relative"
                  style={{ fontFamily: '"Times New Roman", Times, serif' }}
                >
                  {loadingPreview && (
                    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[11px] font-sans font-bold inline-flex items-center gap-1 shadow">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Đang cập nhật...
                    </div>
                  )}
                  <style>{`
                    .oto-docx-preview .docx-page-break {
                      border-top: 2px dashed #94a3b8;
                      margin: 24px -32px;
                    }
                  `}</style>
                  <div
                    className="oto-docx-preview"
                    dangerouslySetInnerHTML={{
                      __html:
                        previewHtml ||
                        `<div style="padding:40px;text-align:center;color:#94a3b8;">Đang dựng trang giấy A4 Giáo án Ô tô...</div>`,
                    }}
                  />
                </div>
              ) : (
                <div className="bg-white rounded-xl shadow border border-slate-300 p-3 overflow-x-auto relative min-h-[500px]">
                  {loadingPreview && (
                    <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Đang cập nhật...
                    </div>
                  )}
                  <div
                    dangerouslySetInnerHTML={{
                      __html:
                        previewSheets[activeSheetIdx]?.html ||
                        `<div style="padding:40px;text-align:center;color:#94a3b8;">Đang dựng bảng Sổ theo dõi Excel...</div>`,
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="text-xs text-slate-500">
            Đã ghép {Object.keys(initialValues.datRecords || {}).length}/
            {initialValues.students?.length || 0} hồ sơ phiên chạy DAT học viên.
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              Đóng
            </button>

            {viewMode === "DOCX" && (
              <button
                type="button"
                disabled={!previewHtml}
                onClick={handlePrintDirectA4}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                In Trực Tiếp A4
              </button>
            )}

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => triggerDownload("WORD")}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              {busyAction === "WORD" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Tải Giáo Án Word (.docx)
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => triggerDownload("EXCEL")}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              {busyAction === "EXCEL" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              Tải Sổ Theo Dõi (.xlsx)
            </button>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => triggerDownload("ZIP")}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              {busyAction === "ZIP" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              Trọn Bộ (.ZIP)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
