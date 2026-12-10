"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  Bike,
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

export type MotoPreviewTabMode = "BIA_DOCX" | "GA_DOCX" | "SLL_XLSX";

interface MotoLessonPlanPreviewModalProps {
  open: boolean;
  initialMode?: MotoPreviewTabMode;
  initialValues: {
    maKhoa: string;
    hang: string;
    lop: string;
    quyetDinh: string;
    gvLT: string;
    gvTH: string;
    khaiGiangDmy: string;
    beGiangDmy: string;
    ngayThiDmy: string;
    tuNgay: string;
    denNgay: string;
    dates: string[];
    students: any[];
    teacherNames: string[];
  };
  onClose: () => void;
  onZipSaved?: (zipUrl: string) => void;
}

export default function MotoLessonPlanPreviewModal({
  open,
  initialMode = "GA_DOCX",
  initialValues,
  onClose,
  onZipSaved,
}: MotoLessonPlanPreviewModalProps) {
  const [viewMode, setViewMode] = useState<MotoPreviewTabMode>(initialMode);
  const [hang, setHang] = useState<"A1" | "A">("A1");
  const [maKhoa, setMaKhoa] = useState("");
  const [lop, setLop] = useState("");
  const [quyetDinh, setQuyetDinh] = useState("");
  const [slHv, setSlHv] = useState<number>(0);
  const [gvLT, setGvLT] = useState("");
  const [gvTH, setGvTH] = useState("");

  const [khaiGiang, setKhaiGiang] = useState("");
  const [beGiang, setBeGiang] = useState("");
  const [tuNgay, setTuNgay] = useState("");
  const [denNgay, setDenNgay] = useState("");
  const [ngayThi, setNgayThi] = useState("");
  const [ngayKyFull, setNgayKyFull] = useState("");

  const [coMatOverride, setCoMatOverride] = useState<string>("");
  const [vangOverride, setVangOverride] = useState<string>("");
  const [tenHsVangOverride, setTenHsVangOverride] = useState<string>("");
  const [nhanXetGv, setNhanXetGv] = useState<string>("");

  const [previewHtml, setPreviewHtml] = useState("");
  const [previewSheets, setPreviewSheets] = useState<
    Array<{ name: string; html: string }>
  >([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    setViewMode(initialMode);
    const h = initialValues.hang === "A" ? "A" : "A1";
    setHang(h);
    setMaKhoa(initialValues.maKhoa || "KHOA_MOTO");
    setLop(initialValues.lop || initialValues.maKhoa || "");
    setQuyetDinh(initialValues.quyetDinh || initialValues.maKhoa || "");
    setSlHv(initialValues.students?.length || 0);
    setGvLT(initialValues.gvLT || "");
    setGvTH(initialValues.gvTH || "");
    const kgDash =
      toDmyDash(initialValues.khaiGiangDmy, true) ||
      initialValues.khaiGiangDmy ||
      "";
    const bgDash =
      toDmyDash(initialValues.beGiangDmy, true) ||
      initialValues.beGiangDmy ||
      "";
    const tuDash =
      toDmyDash(initialValues.tuNgay || initialValues.khaiGiangDmy, true) ||
      kgDash;
    const denDash =
      toDmyDash(initialValues.denNgay || initialValues.beGiangDmy, true) ||
      bgDash;
    const thiDash =
      toDmyDash(initialValues.ngayThiDmy, true) ||
      initialValues.ngayThiDmy ||
      "";

    setKhaiGiang(kgDash);
    setBeGiang(bgDash);
    setTuNgay(tuDash);
    setDenNgay(denDash);
    setNgayThi(thiDash);

    const sp =
      parseDateParts(initialValues.khaiGiangDmy) || parseDateParts(new Date());
    setNgayKyFull(
      sp
        ? `Ngày ${sp.dd} tháng ${sp.mm} năm ${sp.yyyy}`
        : `Ngày .... tháng .... năm ${new Date().getFullYear()}`
    );

    setCoMatOverride("");
    setVangOverride("");
    setTenHsVangOverride("");
    setNhanXetGv("");
    setErrorMsg("");
  }, [open, initialMode, initialValues]);

  const wordTemplate = hang === "A1" ? "GA A1m.docx" : "GA Am.docx";
  const biaTemplate = hang === "A1" ? "BIA A1m.docx" : "BIA Am.docx";
  const excelTemplate = hang === "A1" ? "SLL A1m.xlsx" : "SLL Am.xlsx";

  const exportPayload = useMemo(
    () => ({
      khoa: {
        ma_khoa: maKhoa || "MOTO",
        sl_hv: slHv,
        quyet_dinh: quyetDinh || maKhoa,
        khai_giang: khaiGiang,
      },
      sl_hv_override: slHv,
      hang,
      template: viewMode === "BIA_DOCX" ? biaTemplate : wordTemplate,
      biaTemplate,
      excelTemplate,
      ngay_thi: ngayThi,
      tu_ngay: tuNgay,
      den_ngay: denNgay,
      khai_giang: khaiGiang,
      be_giang: beGiang,
      ngay_ky_full: ngayKyFull,
      lop: lop || maKhoa,
      giao_vien: gvTH || gvLT,
      gv_lt: gvLT,
      gv_th: gvTH,
      hs_co_mat_common: coMatOverride,
      hs_vang_common: vangOverride,
      ten_hs_vang_common: tenHsVangOverride,
      nhan_xet_gv_common: nhanXetGv,
      dates: initialValues.dates || [],
      students: initialValues.students || [],
    }),
    [
      maKhoa,
      slHv,
      quyetDinh,
      khaiGiang,
      hang,
      viewMode,
      biaTemplate,
      wordTemplate,
      excelTemplate,
      ngayThi,
      tuNgay,
      denNgay,
      beGiang,
      ngayKyFull,
      lop,
      gvTH,
      gvLT,
      coMatOverride,
      vangOverride,
      tenHsVangOverride,
      nhanXetGv,
      initialValues.dates,
      initialValues.students,
    ]
  );

  const fetchPreview = useCallback(
    async (mode: MotoPreviewTabMode, payloadObj: any) => {
      setLoadingPreview(true);
      setErrorMsg("");
      try {
        const isExcel = mode === "SLL_XLSX";
        const res = await fetch("/api/export/document-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: isExcel ? "MOTO_XLSX" : "MOTO_DOCX",
            payload: {
              ...payloadObj,
              template:
                mode === "BIA_DOCX"
                  ? payloadObj.biaTemplate
                  : payloadObj.template,
            },
          }),
        });
        const json = await res.json();
        if (!res.ok || json.status === "error") {
          throw new Error(json.message || "Không thể dựng bản xem trước.");
        }
        if (isExcel) {
          setPreviewSheets(json.sheets || []);
          setActiveSheetIdx(0);
        } else {
          setPreviewHtml(json.html || "");
        }
      } catch (err: any) {
        setErrorMsg(err?.message || "Lỗi tải bản xem trước Giáo án Mô tô.");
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

  const triggerDownload = async (
    kind: "BIA" | "WORD" | "EXCEL" | "ZIP"
  ) => {
    setBusyAction(kind);
    setErrorMsg("");
    try {
      const endpoint =
        kind === "BIA" || kind === "WORD"
          ? "/api/export/moto/docx"
          : kind === "EXCEL"
            ? "/api/export/moto/xlsx"
            : "/api/export/moto/zip";
      const bodyPayload = {
        ...exportPayload,
        template: kind === "BIA" ? biaTemplate : wordTemplate,
      };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      if (!res.ok) throw new Error("Không thể xuất file từ máy chủ.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeCode = maKhoa || "KhoaMoto";
      a.download =
        kind === "BIA"
          ? `Bia_Moto_${safeCode}.docx`
          : kind === "WORD"
            ? `GiaoAn_Moto_${safeCode}.docx`
            : kind === "EXCEL"
              ? `SoLenLop_Moto_${safeCode}.xlsx`
              : `${safeCode}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      if (kind === "ZIP" && onZipSaved) {
        const safe = safeCode.replace(/[^a-zA-Z0-9.\-_]/g, "_");
        onZipSaved(
          `/api/files/Luu_Tru_Giao_an/Giao_an_Moto/${encodeURIComponent(
            safe
          )}/${encodeURIComponent(`${safe}.zip`)}`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi tải file Giáo án Mô tô.");
    } finally {
      setBusyAction("");
    }
  };

  const handlePrintDirectA4 = () => {
    if (viewMode === "SLL_XLSX" || !previewHtml) return;
    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Giáo án Mô tô - ${maKhoa}</title>
<style>
  @page { size: A4 portrait; margin: 18mm 16mm 18mm 22mm; }
  body { font-family: "Times New Roman", Times, serif; font-size: 13pt; line-height: 1.4; color: #000; margin: 0; }
  .docx-page-break { page-break-after: always; height: 0; }
</style>
</head>
<body>${previewHtml}</body>
</html>`;
    let iframe = document.getElementById(
      "moto-ga-print-iframe"
    ) as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "moto-ga-print-iframe";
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
            <div className="p-2 rounded-lg bg-sky-500/20 border border-sky-400/40">
              <Bike className="w-4 h-4 text-sky-300" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">
                Nhập liệu &amp; Xem Trước Giáo Án Mô Tô (Bìa • Ruột Giáo Án • Sổ Lên Lớp)
              </h3>
              <p className="text-[11px] text-slate-300">
                Chỉnh thông số lớp, giáo viên LT/TH, ngày thi &amp; nhận xét bên
                trái &rarr; Xem trực tiếp trang giấy A4 bên phải
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex bg-slate-800 p-1 rounded-lg border border-slate-700 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("BIA_DOCX")}
                className={`px-2.5 py-1 rounded-md font-bold inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === "BIA_DOCX"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                1. Bìa Word
              </button>
              <button
                type="button"
                onClick={() => setViewMode("GA_DOCX")}
                className={`px-2.5 py-1 rounded-md font-bold inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === "GA_DOCX"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                2. Giáo án Word
              </button>
              <button
                type="button"
                onClick={() => setViewMode("SLL_XLSX")}
                className={`px-2.5 py-1 rounded-md font-bold inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === "SLL_XLSX"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                3. Sổ Lên Lớp Excel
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

            {/* 1. Hạng Mô tô & Thông tin Lớp */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                1. Hạng Mô tô &amp; Thông tin Khóa / Lớp
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(["A1", "A"] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHang(h)}
                    className={`py-1.5 px-3 rounded-lg border text-xs font-extrabold cursor-pointer ${
                      hang === h
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    Hạng {h} ({h === "A1" ? "GA A1m.docx" : "GA Am.docx"})
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Mã khóa (makhoa)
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
                    Tên lớp hiển thị (lop)
                  </label>
                  <input
                    type="text"
                    value={lop}
                    onChange={(e) => setLop(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Số Quyết định mở lớp
                  </label>
                  <input
                    type="text"
                    value={quyetDinh}
                    onChange={(e) => setQuyetDinh(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Sĩ số lớp (tong_hs)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={slHv}
                    onChange={(e) =>
                      setSlHv(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* 2. Giáo viên Lý thuyết & Thực hành */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                2. Giáo viên Giảng dạy (Chọn hoặc gõ trực tiếp)
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Giáo viên Lý thuyết
                  </label>
                  <input
                    type="text"
                    list="moto-teachers-datalist"
                    value={gvLT}
                    onChange={(e) => setGvLT(e.target.value)}
                    placeholder="Nhập tên GV LT..."
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Giáo viên Thực hành (in trên Bìa &amp; GA)
                  </label>
                  <input
                    type="text"
                    list="moto-teachers-datalist"
                    value={gvTH}
                    onChange={(e) => setGvTH(e.target.value)}
                    placeholder="Nhập tên GV TH..."
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg"
                  />
                </div>
                <datalist id="moto-teachers-datalist">
                  {initialValues.teacherNames.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* 3. Các mốc Ngày đào tạo & Ngày thi */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                3. Mốc Thời gian Đào tạo &amp; Ngày thi
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Ngày khai giảng
                  </label>
                  <input
                    type="text"
                    value={khaiGiang}
                    onChange={(e) => setKhaiGiang(e.target.value)}
                    placeholder="dd-mm-yyyy"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Ngày bế giảng
                  </label>
                  <input
                    type="text"
                    value={beGiang}
                    onChange={(e) => setBeGiang(e.target.value)}
                    placeholder="dd-mm-yyyy"
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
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
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Ngày thi Sát hạch (in trên Bìa)
                  </label>
                  <input
                    type="text"
                    value={ngayThi}
                    onChange={(e) => setNgayThi(e.target.value)}
                    placeholder="dd-mm-yyyy"
                    className="w-full px-2.5 py-1.5 text-xs font-bold border border-indigo-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Dòng ngày ký Giáo án
                  </label>
                  <input
                    type="text"
                    value={ngayKyFull}
                    onChange={(e) => setNgayKyFull(e.target.value)}
                    placeholder="Ngày ... tháng ... năm ..."
                    className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* 4. Tùy chỉnh Điểm danh & Nhận xét (tùy chọn) */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                4. Điểm danh &amp; Nhận xét (Để trống = tự tính theo khóa)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    HV có mặt
                  </label>
                  <input
                    type="text"
                    value={coMatOverride}
                    onChange={(e) => setCoMatOverride(e.target.value)}
                    placeholder="Tự động"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Số HV vắng
                  </label>
                  <input
                    type="text"
                    value={vangOverride}
                    onChange={(e) => setVangOverride(e.target.value)}
                    placeholder="Tự động"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Tên HV vắng
                  </label>
                  <input
                    type="text"
                    value={tenHsVangOverride}
                    onChange={(e) => setTenHsVangOverride(e.target.value)}
                    placeholder="Tự động / Không"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Nhận xét của Giáo viên
                  </label>
                  <input
                    type="text"
                    value={nhanXetGv}
                    onChange={(e) => setNhanXetGv(e.target.value)}
                    placeholder="Để trống = hệ thống tự điền nhận xét đa dạng từng bài..."
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* CỘT PHẢI (7/12): BẢN XEM TRƯỚC TRANG GIẤY A4 / SỔ LÊN LỚP */}
          <div className="col-span-12 lg:col-span-7 bg-slate-200/75 flex flex-col min-h-0">
            <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 font-bold text-slate-700">
                <Eye className="w-3.5 h-3.5 text-indigo-600" />
                <span>
                  {viewMode === "BIA_DOCX"
                    ? `Xem trước Bìa Giáo án: ${biaTemplate}`
                    : viewMode === "GA_DOCX"
                      ? `Xem trước Ruột Giáo án: ${wordTemplate}`
                      : `Xem trước Sổ Lên Lớp: ${excelTemplate}`}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {viewMode === "SLL_XLSX" && previewSheets.length > 0 && (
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
              {viewMode !== "SLL_XLSX" ? (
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
                    .moto-docx-preview .docx-page-break {
                      border-top: 2px dashed #94a3b8;
                      margin: 24px -32px;
                    }
                  `}</style>
                  <div
                    className="moto-docx-preview"
                    dangerouslySetInnerHTML={{
                      __html:
                        previewHtml ||
                        `<div style="padding:40px;text-align:center;color:#94a3b8;">Đang dựng trang giấy A4 Giáo án Mô tô...</div>`,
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
                        `<div style="padding:40px;text-align:center;color:#94a3b8;">Đang dựng bảng Sổ lên lớp Excel...</div>`,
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
            Sĩ số: <strong>{slHv}</strong> học viên • Hạng{" "}
            <strong>{hang}</strong>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              Đóng
            </button>

            {viewMode !== "SLL_XLSX" && (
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
              onClick={() => triggerDownload("BIA")}
              className="px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busyAction === "BIA" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              Tải Bìa (.docx)
            </button>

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
              Tải Giáo Án (.docx)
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
              Tải Sổ Lên Lớp (.xlsx)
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
