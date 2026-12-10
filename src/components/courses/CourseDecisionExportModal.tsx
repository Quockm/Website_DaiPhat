"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Plus,
  Printer,
  Trash2,
  X,
} from "lucide-react";
import {
  buildDecisionNumberString,
  formatSigningDateLine,
  getCenterAbbreviation,
  normalizeCourseDecisionHang,
  type CourseDecisionAllocationRow,
  type CourseDecisionPayload,
} from "@/lib/course-decision-docx";

interface CourseDecisionExportModalProps {
  open: boolean;
  maKhoa: string | null;
  autoDownloadOnLoad?: boolean;
  initialAllocationsOverride?: CourseDecisionAllocationRow[] | null;
  doneButtonLabel?: string;
  onDone?: () => void;
  onClose: () => void;
}

export default function CourseDecisionExportModal({
  open,
  maKhoa,
  autoDownloadOnLoad = false,
  initialAllocationsOverride = null,
  doneButtonLabel,
  onDone,
  onClose,
}: CourseDecisionExportModalProps) {
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isEnoughResources, setIsEnoughResources] = useState(true);
  const [resourceSummary, setResourceSummary] = useState<{
    requiredCars: number;
    requiredTeachers: number;
    assignedCars: number;
    assignedTeachers: number;
  } | null>(null);
  const [availableTeachers, setAvailableTeachers] = useState<
    Array<{ id: string; hoTen: string }>
  >([]);
  const [draft, setDraft] = useState<CourseDecisionPayload | null>(null);

  const autoDownloadedRef = useRef<string>("");

  const computedSoQdFull = useMemo(() => {
    if (!draft) return "";
    return buildDecisionNumberString({
      soThuTuQd: draft.soThuTuQd,
      hangCodeForNumber: draft.hangCodeForNumber,
      khoaShort: draft.khoaShort,
      trungTam: draft.trungTam,
      nam: draft.namKeHoach,
    });
  }, [draft]);

  const totalQuotaSum = useMemo(() => {
    if (!draft) return 0;
    return draft.allocations.reduce(
      (acc, r) => acc + (Number(r.chiTieu) || 0),
      0
    );
  }, [draft]);

  const triggerDownloadDocx = useCallback(
    async (payloadToExport: CourseDecisionPayload) => {
      setDownloading(true);
      setErrorMsg("");
      try {
        const res = await fetch("/api/export/course-decision", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            maKhoa: payloadToExport.maKhoa,
            payload: {
              ...payloadToExport,
              soQuyetDinhFull: buildDecisionNumberString({
                soThuTuQd: payloadToExport.soThuTuQd,
                hangCodeForNumber: payloadToExport.hangCodeForNumber,
                khoaShort: payloadToExport.khoaShort,
                trungTam: payloadToExport.trungTam,
                nam: payloadToExport.namKeHoach,
              }),
            },
          }),
        });

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson?.message || "Không thể xuất file Word Quyết định mở khóa."
          );
        }

        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Quyet_Dinh_Ke_Hoach_Dao_Tao_${payloadToExport.khoaShort || "Khoa"}_${payloadToExport.maKhoa}.docx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => window.URL.revokeObjectURL(url), 1500);
      } catch (err: any) {
        setErrorMsg(err?.message || "Lỗi tải file Word Quyết định.");
      } finally {
        setDownloading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open || !maKhoa) return;

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setErrorMsg("");
      try {
        const res = await fetch(
          `/api/export/course-decision?maKhoa=${encodeURIComponent(maKhoa)}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (cancelled) return;

        if (!res.ok || json.status === "error") {
          throw new Error(
            json.message || "Không thể tải thông tin Quyết định mở khóa."
          );
        }

        const nextPayload: CourseDecisionPayload = {
          ...json.payload,
          allocations:
            initialAllocationsOverride && initialAllocationsOverride.length > 0
              ? initialAllocationsOverride.map((r, i) => ({
                  ...r,
                  stt: i + 1,
                }))
              : json.payload.allocations,
        };

        setDraft(nextPayload);
        setIsEnoughResources(Boolean(json.isEnoughResources));
        setResourceSummary({
          requiredCars: Number(json.requiredCarCount) || 0,
          requiredTeachers: Number(json.requiredTeacherCount) || 0,
          assignedCars: Number(json.assignedCarCount) || 0,
          assignedTeachers: Number(json.assignedTeacherCount) || 0,
        });
        setAvailableTeachers(json.teachers || []);

        if (
          autoDownloadOnLoad &&
          json.isEnoughResources &&
          autoDownloadedRef.current !== maKhoa
        ) {
          autoDownloadedRef.current = maKhoa;
          await triggerDownloadDocx(nextPayload);
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(err?.message || "Lỗi tải dữ liệu khóa học.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    maKhoa,
    autoDownloadOnLoad,
    initialAllocationsOverride,
    triggerDownloadDocx,
  ]);

  if (!open || !maKhoa) return null;

  const handleEvenDistributeQuota = () => {
    if (!draft || draft.allocations.length === 0) return;
    const n = draft.allocations.length;
    const base = Math.floor((draft.luuLuong || 0) / n);
    const rem = (draft.luuLuong || 0) % n;
    setDraft({
      ...draft,
      allocations: draft.allocations.map((row, idx) => ({
        ...row,
        stt: idx + 1,
        chiTieu: base + (idx < rem ? 1 : 0),
      })),
    });
  };

  const handlePrintDirectA4 = () => {
    if (!draft) return;
    const centerInfo = getCenterAbbreviation(draft.trungTam);
    const hangNorm = normalizeCourseDecisionHang(draft.hangRaw);
    const signing = formatSigningDateLine(draft.diaDanh, draft.ngayKy);
    const loaiXeText = hangNorm.isMoto ? "mô tô" : "ô tô";
    const bgText =
      draft.ngayBeGiang && draft.ngayBeGiang.trim()
        ? draft.ngayBeGiang
        : ".................................";

    const esc = (v: unknown) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const rowsHtml = draft.allocations
      .map((r, i) => {
        const ct =
          r.chiTieu > 0 && r.chiTieu < 10
            ? `0${r.chiTieu}`
            : String(r.chiTieu || 0);
        return `<tr>
          <td style="text-align:center;">${i + 1}</td>
          <td style="text-align:center;">${esc(r.bienSoXe)}</td>
          <td style="text-align:left;padding-left:10px;">${esc(r.giaoVien)}</td>
          <td style="text-align:center;">${esc(ct)}</td>
        </tr>`;
      })
      .join("");

    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Quyết định mở khóa ${esc(draft.maKhoa)}</title>
<style>
  @page { size: A4 portrait; margin: 20mm 18mm 20mm 25mm; }
  body {
    font-family: "Times New Roman", Times, serif;
    font-size: 13pt;
    line-height: 1.42;
    color: #000;
    margin: 0;
  }
  table.hdr { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  table.hdr td { vertical-align: top; text-align: center; }
  .center { text-align: center; }
  ul.bullets { margin: 4px 0 10px 0; padding-left: 26px; }
  ul.bullets li { margin-bottom: 5px; text-align: justify; }
  table.alloc { width: 100%; border-collapse: collapse; margin: 10px 0 14px 0; }
  table.alloc th, table.alloc td {
    border: 1px solid #000;
    padding: 7px 6px;
    font-size: 12.5pt;
  }
  table.alloc th { background: #f2f2f2; font-weight: bold; text-align: center; }
  table.sig { width: 100%; border-collapse: collapse; margin-top: 18px; page-break-inside: avoid; }
  table.sig td { width: 50%; text-align: center; vertical-align: top; }
</style>
</head>
<body>
  <table class="hdr">
    <tr>
      <td style="width:44%;">
        <div style="font-weight:bold;">TRUNG TÂM GDNN</div>
        <div style="font-weight:bold;">${esc(centerInfo.upperName)}</div>
        <div style="margin-top:4px;">Số:${esc(computedSoQdFull)}</div>
      </td>
      <td style="width:56%;">
        <div style="font-weight:bold;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div style="font-weight:bold;">Độc lập - Tự do - Hạnh phúc</div>
        <div style="margin-top:4px;font-style:italic;">${esc(signing.line)}</div>
      </td>
    </tr>
  </table>

  <div class="center" style="font-size:15pt;font-weight:bold;margin-top:14px;">QUYẾT ĐỊNH</div>
  <div class="center" style="font-style:italic;margin-top:2px;">(V/v: Ban hành kế hoạch tổ chức đào tạo lái xe hạng ${esc(draft.hangDisplay)} – khóa ${esc(draft.khoaShort)})</div>
  <div class="center" style="font-weight:bold;margin-top:6px;margin-bottom:10px;">BAN LÃNH ĐẠO TRUNG TÂM GDNN ${esc(centerInfo.upperName)}</div>

  <ul class="bullets" style="font-style:italic;">
    <li>Căn cứ chức năng, nhiệm vụ và quyền hạn của ban lãnh đạo Trung Tâm;</li>
    <li>Căn cứ vào kế hoạch đào tạo năm ${esc(draft.namKeHoach)} đã được phê duyệt;</li>
    <li>Xét đề nghị của Phòng Đào tạo về việc tổ chức lớp đào tạo lái xe ${esc(loaiXeText)};</li>
  </ul>

  <div style="text-align:justify;margin-bottom:6px;"><strong>Điều 1.</strong> Phê duyệt kế hoạch tổ chức đào tạo lái xe hạng ${esc(draft.hangDisplay)} chi tiết như sau:</div>
  <ul class="bullets">
    <li>Tên khóa học: <strong>${esc(draft.maKhoa)}</strong></li>
    <li>Dự kiến khai giảng: <strong>${esc(draft.ngayKhaiGiang || "................... ")}</strong></li>
    <li>Dự kiến bế giảng: <strong>${esc(bgText)}</strong></li>
    <li>Dự kiến số lượng học viên: <strong>${esc(draft.luuLuong)} học viên</strong></li>
  </ul>

  <div style="margin-bottom:4px;"><strong>Điều 2.</strong> Phân bổ chỉ tiêu đào tạo:</div>
  <div style="text-align:justify;margin-bottom:8px;">Phòng Đào tạo phối hợp với các giáo viên thực hiện công tác giảng dạy theo phân bổ sau:</div>

  <table class="alloc">
    <thead>
      <tr>
        <th style="width:11%;">STT</th>
        <th style="width:24%;">Biển số xe</th>
        <th style="width:45%;">Giáo viên giảng dạy</th>
        <th style="width:20%;">Chỉ tiêu<br/>(Hồ sơ)</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div style="font-weight:bold;margin-bottom:6px;">Điều 3. Trách nhiệm thực hiện:</div>
  <ul class="bullets">
    <li>Phòng Đào tạo: Cam kết chịu trách nhiệm về kế hoạch đào tạo theo quy định của Sở xây dựng. Sau khi kế hoạch được Ban lãnh đạo phê duyệt, Phòng Đào tạo sẽ chuyển dữ liệu đầy đủ sang bộ phận Tuyển sinh.</li>
    <li>Bộ phận Tuyển sinh: Căn cứ trên dữ liệu đã được phê duyệt từ Phòng Đào tạo, bộ phận Tuyển sinh thực hiện soạn thảo và đăng tải thông báo tuyển sinh công khai, đảm bảo công tác chiêu sinh diễn ra kịp thời và đúng tiến độ của Trung tâm.</li>
  </ul>

  <div style="text-align:justify;"><strong>Điều 4.</strong> Quyết định này có hiệu lực kể từ ngày ký. Các phòng ban, bộ phận và cá nhân liên quan chịu trách nhiệm thi hành Quyết định này./.</div>

  <table class="sig">
    <tr>
      <td>
        <div style="font-weight:bold;">Người lập</div>
        <div style="font-weight:bold;">(Trình ký)</div>
        <div style="font-style:italic;">(Ký, ghi rõ họ tên)</div>
        <div style="height:78px;"></div>
        <div style="font-weight:bold;">${esc(draft.nguoiLap)}</div>
      </td>
      <td>
        <div style="font-weight:bold;">Đại diện trung tâm</div>
        <div style="font-weight:bold;">(Người phê duyệt)</div>
        <div style="font-style:italic;">(Ký, đóng dấu, ghi rõ họ tên)</div>
        <div style="height:78px;"></div>
        <div style="font-weight:bold;">${esc(draft.nguoiPheDuyet)}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    let iframe = document.getElementById(
      "course-decision-print-iframe"
    ) as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement("iframe");
      iframe.id = "course-decision-print-iframe";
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

  const centerInfo = draft
    ? getCenterAbbreviation(draft.trungTam)
    : { upperName: "ĐẠI PHÁT", shortCode: "ĐP" };
  const signingInfo = draft
    ? formatSigningDateLine(draft.diaDanh, draft.ngayKy)
    : { line: "", year: "2026" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 shrink-0">
              <FileText className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-extrabold truncate">
                  Xuất Quyết Định Kế Hoạch Mở Khóa Đào Tạo • {maKhoa}
                </h3>
                {resourceSummary &&
                  (isEnoughResources ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Đã đủ {resourceSummary.assignedCars} Xe &amp;{" "}
                      {resourceSummary.assignedTeachers} GV
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      Xe: {resourceSummary.assignedCars}/
                      {resourceSummary.requiredCars} • GV:{" "}
                      {resourceSummary.assignedTeachers}/
                      {resourceSummary.requiredTeachers}
                    </span>
                  ))}
              </div>
              <p className="text-[11px] text-slate-300">
                Kiểm tra ghép cặp Biển số xe &ndash; Giáo viên &ndash; Chỉ tiêu
                (Điều 2) trước khi xuất file Word (.docx) hoặc In trình ký
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
            <span className="text-xs font-semibold">
              Đang tổng hợp dữ liệu khóa học, phương tiện &amp; giáo viên...
            </span>
          </div>
        ) : !draft ? (
          <div className="py-16 px-6 flex flex-col items-center justify-center gap-3 text-center">
            <AlertTriangle className="w-8 h-8 text-rose-500" />
            <div className="text-sm font-bold text-slate-800">
              {errorMsg || "Không tải được dữ liệu Quyết định mở khóa."}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold"
            >
              Đóng và thử lại
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-12 flex-1 min-h-0 overflow-hidden">
            {/* CỘT TRÁI (5/12): CHỈNH SỐ QĐ, NGÀY KÝ, NGƯỜI KÝ & GHÉP CẶP XE - GV */}
            <div className="col-span-12 lg:col-span-5 border-r border-slate-200 bg-slate-50/70 p-4 overflow-y-auto space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {errorMsg}
                </div>
              )}

              {/* 1. Thông tin Số Quyết Định & Khóa */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  1. Số Quyết định &amp; Thông tin Khóa
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Số thứ tự QĐ
                    </label>
                    <input
                      type="text"
                      value={draft.soThuTuQd}
                      onChange={(e) =>
                        setDraft({ ...draft, soThuTuQd: e.target.value })
                      }
                      placeholder="VD: 01 hoặc ....."
                      className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Khóa (Tiêu đề)
                    </label>
                    <input
                      type="text"
                      value={draft.khoaShort}
                      onChange={(e) =>
                        setDraft({ ...draft, khoaShort: e.target.value })
                      }
                      placeholder="VD: K35"
                      className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Hạng hiển thị
                    </label>
                    <input
                      type="text"
                      value={draft.hangDisplay}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          hangDisplay: e.target.value,
                          hangCodeForNumber: e.target.value.replace(/\./g, ""),
                        })
                      }
                      placeholder="VD: B, B.01, C1"
                      className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-mono font-bold text-amber-950">
                  Số:{computedSoQdFull}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Ngày ký Quyết định
                    </label>
                    <input
                      type="text"
                      value={draft.ngayKy}
                      onChange={(e) =>
                        setDraft({ ...draft, ngayKy: e.target.value })
                      }
                      placeholder="dd/mm/yyyy"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Năm kế hoạch
                    </label>
                    <input
                      type="text"
                      value={draft.namKeHoach}
                      onChange={(e) =>
                        setDraft({ ...draft, namKeHoach: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Dự kiến khai giảng
                    </label>
                    <input
                      type="text"
                      value={draft.ngayKhaiGiang}
                      onChange={(e) =>
                        setDraft({ ...draft, ngayKhaiGiang: e.target.value })
                      }
                      placeholder="dd/mm/yyyy"
                      className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Dự kiến bế giảng
                    </label>
                    <input
                      type="text"
                      value={draft.ngayBeGiang}
                      onChange={(e) =>
                        setDraft({ ...draft, ngayBeGiang: e.target.value })
                      }
                      placeholder="Để trống = in dòng chấm ...."
                      className="w-full px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Bảng Điều 2: Ghép cặp Biển số xe - Giáo viên - Chỉ tiêu */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      2. Phân bổ Xe &ndash; Giáo viên &ndash; Chỉ tiêu
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Tổng chỉ tiêu:{" "}
                      <strong
                        className={
                          totalQuotaSum === draft.luuLuong
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }
                      >
                        {totalQuotaSum} / {draft.luuLuong} học viên
                      </strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleEvenDistributeQuota}
                      className="px-2 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1"
                      title="Chia đều lưu lượng khóa cho các xe"
                    >
                      <Calculator className="w-3 h-3" />
                      Chia đều
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          allocations: [
                            ...draft.allocations,
                            {
                              stt: draft.allocations.length + 1,
                              bienSoXe: "",
                              giaoVien: "",
                              chiTieu: 5,
                            },
                          ],
                        })
                      }
                      className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      Dòng
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-2 py-1.5 text-center w-9">#</th>
                        <th className="px-2 py-1.5 text-left w-28">Biển số xe</th>
                        <th className="px-2 py-1.5 text-left">Giáo viên</th>
                        <th className="px-2 py-1.5 text-center w-16">Chỉ tiêu</th>
                        <th className="px-1.5 py-1.5 w-7" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {draft.allocations.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2 py-1.5 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-1.5 py-1">
                            <input
                              type="text"
                              value={row.bienSoXe}
                              onChange={(e) => {
                                const next = [...draft.allocations];
                                next[idx] = {
                                  ...next[idx],
                                  bienSoXe: e.target.value,
                                };
                                setDraft({ ...draft, allocations: next });
                              }}
                              className="w-full px-2 py-1 font-mono font-bold text-xs border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="px-1.5 py-1">
                            {availableTeachers.length > 0 ? (
                              <select
                                value={row.giaoVien}
                                onChange={(e) => {
                                  const pickedName = e.target.value;
                                  const matched = availableTeachers.find(
                                    (t) => t.hoTen === pickedName
                                  );
                                  const next = [...draft.allocations];
                                  next[idx] = {
                                    ...next[idx],
                                    giaoVien: pickedName,
                                    maGv: matched?.id || next[idx].maGv,
                                  };
                                  setDraft({ ...draft, allocations: next });
                                }}
                                className="w-full px-2 py-1 font-semibold text-xs border border-slate-200 rounded bg-white focus:outline-none focus:border-indigo-500"
                              >
                                {!availableTeachers.some(
                                  (t) => t.hoTen === row.giaoVien
                                ) && (
                                  <option value={row.giaoVien}>
                                    {row.giaoVien || "-- Chọn GV --"}
                                  </option>
                                )}
                                {availableTeachers.map((t) => (
                                  <option key={t.id} value={t.hoTen}>
                                    {t.hoTen}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={row.giaoVien}
                                onChange={(e) => {
                                  const next = [...draft.allocations];
                                  next[idx] = {
                                    ...next[idx],
                                    giaoVien: e.target.value,
                                  };
                                  setDraft({ ...draft, allocations: next });
                                }}
                                className="w-full px-2 py-1 font-semibold text-xs border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                              />
                            )}
                          </td>
                          <td className="px-1.5 py-1">
                            <input
                              type="number"
                              min={0}
                              value={row.chiTieu}
                              onChange={(e) => {
                                const next = [...draft.allocations];
                                next[idx] = {
                                  ...next[idx],
                                  chiTieu: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                };
                                setDraft({ ...draft, allocations: next });
                              }}
                              className="w-full px-1.5 py-1 text-center font-bold text-xs border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="px-1 py-1 text-center">
                            {draft.allocations.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = draft.allocations
                                    .filter((_, i) => i !== idx)
                                    .map((r, i) => ({ ...r, stt: i + 1 }));
                                  setDraft({ ...draft, allocations: next });
                                }}
                                className="p-1 text-slate-400 hover:text-rose-600"
                                title="Xóa dòng"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3. Chữ ký Người lập & Người phê duyệt */}
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  3. Chữ ký Trình ký &amp; Phê duyệt
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Người lập (Trình ký)
                    </label>
                    <input
                      type="text"
                      value={draft.nguoiLap}
                      onChange={(e) =>
                        setDraft({ ...draft, nguoiLap: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Đại diện TT (Người phê duyệt)
                    </label>
                    <input
                      type="text"
                      value={draft.nguoiPheDuyet}
                      onChange={(e) =>
                        setDraft({ ...draft, nguoiPheDuyet: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* CỘT PHẢI (7/12): BẢN XEM TRƯỚC TRANG GIẤY A4 CHUẨN MẪU */}
            <div className="col-span-12 lg:col-span-7 bg-slate-200/70 p-4 sm:p-6 overflow-y-auto">
              <div
                className="mx-auto bg-white text-black shadow-lg border border-slate-300 px-8 py-9 max-w-[680px] text-[13.5px] leading-[1.48]"
                style={{ fontFamily: '"Times New Roman", Times, serif' }}
              >
                {/* Quốc hiệu - Tiêu ngữ */}
                <div className="grid grid-cols-12 gap-2 text-center">
                  <div className="col-span-5">
                    <div className="font-bold uppercase">TRUNG TÂM GDNN</div>
                    <div className="font-bold uppercase">
                      {centerInfo.upperName}
                    </div>
                    <div className="mt-1 text-[13px]">
                      Số:{computedSoQdFull}
                    </div>
                  </div>
                  <div className="col-span-7">
                    <div className="font-bold uppercase">
                      CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                    </div>
                    <div className="font-bold">
                      Độc lập - Tự do - Hạnh phúc
                    </div>
                    <div className="mt-1 italic text-[13px]">
                      {signingInfo.line}
                    </div>
                  </div>
                </div>

                {/* Tiêu đề QUYẾT ĐỊNH */}
                <div className="text-center mt-5">
                  <div className="text-[17px] font-bold uppercase">
                    QUYẾT ĐỊNH
                  </div>
                  <div className="italic">
                    (V/v: Ban hành kế hoạch tổ chức đào tạo lái xe hạng{" "}
                    {draft.hangDisplay} &ndash; khóa {draft.khoaShort})
                  </div>
                  <div className="font-bold uppercase mt-1.5">
                    BAN LÃNH ĐẠO TRUNG TÂM GDNN {centerInfo.upperName}
                  </div>
                </div>

                {/* 3 Căn cứ */}
                <ul className="list-disc pl-7 mt-3 space-y-1 italic text-justify">
                  <li>
                    Căn cứ chức năng, nhiệm vụ và quyền hạn của ban lãnh đạo
                    Trung Tâm;
                  </li>
                  <li>
                    Căn cứ vào kế hoạch đào tạo năm {draft.namKeHoach} đã được
                    phê duyệt;
                  </li>
                  <li>
                    Xét đề nghị của Phòng Đào tạo về việc tổ chức lớp đào tạo
                    lái xe{" "}
                    {normalizeCourseDecisionHang(draft.hangRaw).isMoto
                      ? "mô tô"
                      : "ô tô"}
                    ;
                  </li>
                </ul>

                {/* Điều 1 */}
                <div className="mt-3">
                  <div>
                    <strong>Điều 1.</strong> Phê duyệt kế hoạch tổ chức đào tạo
                    lái xe hạng {draft.hangDisplay} chi tiết như sau:
                  </div>
                  <ul className="list-disc pl-7 mt-1 space-y-1">
                    <li>
                      Tên khóa học: <strong>{draft.maKhoa}</strong>
                    </li>
                    <li>
                      Dự kiến khai giảng:{" "}
                      <strong>
                        {draft.ngayKhaiGiang || "..................."}
                      </strong>
                    </li>
                    <li>
                      Dự kiến bế giảng:{" "}
                      <strong>
                        {draft.ngayBeGiang ||
                          "................................."}
                      </strong>
                    </li>
                    <li>
                      Dự kiến số lượng học viên:{" "}
                      <strong>{draft.luuLuong} học viên</strong>
                    </li>
                  </ul>
                </div>

                {/* Điều 2 */}
                <div className="mt-3">
                  <div>
                    <strong>Điều 2.</strong> Phân bổ chỉ tiêu đào tạo:
                  </div>
                  <div className="mt-0.5">
                    Phòng Đào tạo phối hợp với các giáo viên thực hiện công tác
                    giảng dạy theo phân bổ sau:
                  </div>

                  <table className="w-full border-collapse border border-black mt-2 text-[13px]">
                    <thead>
                      <tr className="bg-slate-100 font-bold text-center">
                        <th className="border border-black px-2 py-1.5 w-12">
                          STT
                        </th>
                        <th className="border border-black px-2 py-1.5 w-28">
                          Biển số xe
                        </th>
                        <th className="border border-black px-2 py-1.5">
                          Giáo viên giảng dạy
                        </th>
                        <th className="border border-black px-2 py-1.5 w-24">
                          Chỉ tiêu
                          <br />
                          (Hồ sơ)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {draft.allocations.map((r, i) => (
                        <tr key={i}>
                          <td className="border border-black px-2 py-1.5 text-center">
                            {i + 1}
                          </td>
                          <td className="border border-black px-2 py-1.5 text-center">
                            {r.bienSoXe}
                          </td>
                          <td className="border border-black px-3 py-1.5 text-left">
                            {r.giaoVien}
                          </td>
                          <td className="border border-black px-2 py-1.5 text-center">
                            {r.chiTieu > 0 && r.chiTieu < 10
                              ? `0${r.chiTieu}`
                              : r.chiTieu}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Điều 3 */}
                <div className="mt-3.5">
                  <div className="font-bold">Điều 3. Trách nhiệm thực hiện:</div>
                  <ul className="list-disc pl-7 mt-1 space-y-1.5 text-justify">
                    <li>
                      Phòng Đào tạo: Cam kết chịu trách nhiệm về kế hoạch đào
                      tạo theo quy định của Sở xây dựng. Sau khi kế hoạch được
                      Ban lãnh đạo phê duyệt, Phòng Đào tạo sẽ chuyển dữ liệu
                      đầy đủ sang bộ phận Tuyển sinh.
                    </li>
                    <li>
                      Bộ phận Tuyển sinh: Căn cứ trên dữ liệu đã được phê duyệt
                      từ Phòng Đào tạo, bộ phận Tuyển sinh thực hiện soạn thảo
                      và đăng tải thông báo tuyển sinh công khai, đảm bảo công
                      tác chiêu sinh diễn ra kịp thời và đúng tiến độ của Trung
                      tâm.
                    </li>
                  </ul>
                </div>

                {/* Điều 4 */}
                <div className="mt-3 text-justify">
                  <strong>Điều 4.</strong> Quyết định này có hiệu lực kể từ ngày
                  ký. Các phòng ban, bộ phận và cá nhân liên quan chịu trách
                  nhiệm thi hành Quyết định này./.
                </div>

                {/* Chữ ký */}
                <div className="grid grid-cols-2 gap-4 text-center mt-6">
                  <div>
                    <div className="font-bold">Người lập</div>
                    <div className="font-bold">(Trình ký)</div>
                    <div className="italic">(Ký, ghi rõ họ tên)</div>
                    <div className="h-16" />
                    <div className="font-bold">{draft.nguoiLap}</div>
                  </div>
                  <div>
                    <div className="font-bold">Đại diện trung tâm</div>
                    <div className="font-bold">(Người phê duyệt)</div>
                    <div className="italic">(Ký, đóng dấu, ghi rõ họ tên)</div>
                    <div className="h-16" />
                    <div className="font-bold">{draft.nguoiPheDuyet}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="text-xs text-slate-500">
            Mọi điều chỉnh về Số QĐ, ghép cặp Xe &ndash; GV và Người ký đều được
            lưu tự động vào khóa học khi xuất.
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
              disabled={!draft}
              onClick={handlePrintDirectA4}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              In Trực Tiếp A4
            </button>

            <button
              type="button"
              disabled={!draft || downloading}
              onClick={() => draft && triggerDownloadDocx(draft)}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {downloading
                ? "Đang xuất file Word..."
                : "Tải File Word Quyết Định (.docx)"}
            </button>

            {onDone && (
              <button
                type="button"
                onClick={onDone}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs"
              >
                <span>{doneButtonLabel || "Hoàn tất & Tiếp tục"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
