"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  Search,
  RotateCcw,
  Download,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  BookOpen,
  FileText,
  FileSpreadsheet,
  ClipboardCheck,
  IdCard,
  HardDrive,
  Car,
  X,
  Save,
  Loader2,
  CheckSquare,
  Square,
  Layers,
  Sparkles,
} from "lucide-react";
import { ActionMenu } from "@/components/ui/action-menu";
import { saveCourseRecordsChecklist } from "@/actions/course-records-tracking";
import {
  DECISION_TEMPLATES,
  REQUIRED_DECISION_COUNT,
  type CourseChecklistState,
  type CourseRecordsRow,
} from "@/lib/course-records-types";
import { useToast } from "@/components/ui/toast";

function stripAccents(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function recomputeRowWithChecklist(
  row: CourseRecordsRow,
  ck: CourseChecklistState
): CourseRecordsRow {
  const decisionsDone =
    row.decisionsCount >= REQUIRED_DECISION_COUNT || ck.quyetDinhVerified;
  const reportsDoneCount =
    (row.hasBaoCaoMoKhoaFile || ck.quyetDinhVerified ? 1 : 0) +
    (ck.hasBC1 ? 1 : 0) +
    (ck.hasBC2 ? 1 : 0);
  const reportsDone = ck.hasBC1 && ck.hasBC2;

  const hasAllocationOk = row.gvCount > 0 && (row.isMoto || row.xeCount > 0);
  const lessonPlanDone =
    ck.giaoAnVerified ||
    (row.hasLessonPlanZip && hasAllocationOk) ||
    (row.giaoAnPrintCount > 0 && hasAllocationOk);

  const logbooksDoneCount =
    (ck.soLenLopLT ? 1 : 0) +
    (ck.soThucHanh ? 1 : 0) +
    (ck.soDiemDanh ? 1 : 0) +
    (ck.soCapChungChi ? 1 : 0);
  const logbooksDone = logbooksDoneCount === 4;

  const contractsDone =
    ck.hopDongVerified || (row.siSo > 0 && row.contractsPrinted >= row.siSo);

  const cardsDone = row.isMoto ? true : ck.theDaoTaoVerified && row.siSo > 0;
  const totalPillarsCount = row.isMoto ? 5 : 6;

  const completedPillars =
    (decisionsDone ? 1 : 0) +
    (reportsDone ? 1 : 0) +
    (lessonPlanDone ? 1 : 0) +
    (logbooksDone ? 1 : 0) +
    (contractsDone ? 1 : 0) +
    (!row.isMoto && cardsDone ? 1 : 0);

  const completionPercent = Math.round((completedPillars / totalPillarsCount) * 100);
  const isComplete = completedPillars === totalPillarsCount;

  const missingItems: string[] = [];
  if (!decisionsDone)
    missingItems.push(
      `Quyết định & BC1 (${row.decisionsCount}/${REQUIRED_DECISION_COUNT})`
    );
  if (!reportsDone) {
    const missingBc: string[] = [];
    if (!ck.hasBC1) missingBc.push("BC1");
    if (!ck.hasBC2) missingBc.push("BC2");
    missingItems.push(`Báo cáo (thiếu ${missingBc.join(", ")})`);
  }
  if (!lessonPlanDone) {
    if (!hasAllocationOk) missingItems.push("Chưa phân công đủ Xe/GV");
    else if (!row.hasLessonPlanZip) missingItems.push("Giáo án (chưa lưu ZIP)");
    else missingItems.push("Giáo án");
  }
  if (!logbooksDone) missingItems.push(`Sổ sách (${logbooksDoneCount}/4 sổ)`);
  if (!contractsDone) {
    missingItems.push(
      row.siSo > 0
        ? `Hợp đồng (${row.contractsPrinted}/${row.siSo} HV)`
        : "Chưa có DS Học viên"
    );
  }
  if (!row.isMoto && !cardsDone) {
    missingItems.push(row.siSo > 0 ? "Thẻ đào tạo" : "Thẻ ĐT (0 HV)");
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const soonWindowTs = todayStart + 14 * 86_400_000;
  const isUrgentMissing =
    !isComplete &&
    (row.phaseState === "GRADUATED" || (row.bgTs !== null && row.bgTs <= soonWindowTs));

  return {
    ...row,
    checklist: ck,
    pillars: {
      decisionsDone,
      reportsDone,
      reportsDoneCount,
      lessonPlanDone,
      hasAllocationOk,
      logbooksDone,
      logbooksDoneCount,
      contractsDone,
      cardsDone,
    },
    completedPillars,
    completionPercent,
    isComplete,
    isUrgentMissing,
    missingItems,
  };
}

type StatusScope = "ALL" | "COMPLETE" | "INCOMPLETE" | "URGENT";
type MissingPillarFilter =
  | "ALL"
  | "DECISIONS"
  | "REPORTS"
  | "LESSON_PLAN"
  | "LOGBOOKS"
  | "CONTRACTS"
  | "CARDS";

export default function CourseRecordsTrackingClient({
  initialRows,
  initialCourseCode = "",
  initialCenter = "ALL",
  initialMissingFilter = "ALL",
}: {
  initialRows: CourseRecordsRow[];
  initialCourseCode?: string;
  initialCenter?: string;
  initialMissingFilter?: string;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<CourseRecordsRow[]>(initialRows);

  useEffect(() => {
    setRows(initialRows);
  }, [initialRows]);

  // Bộ lọc tìm kiếm đa chiều
  const [centerFilter, setCenterFilter] = useState<string>(
    initialCenter === "Đại Phát" || initialCenter === "Tiến Thành"
      ? initialCenter
      : "ALL"
  );
  const [vehicleGroup, setVehicleGroup] = useState<"ALL" | "OTO" | "MOTO">("ALL");
  const [hangFilter, setHangFilter] = useState<string>("ALL");
  const [phaseFilter, setPhaseFilter] = useState<
    "ALL" | "ACTIVE" | "UPCOMING" | "GRADUATED"
  >("ALL");
  const [statusScope, setStatusScope] = useState<StatusScope>("ALL");
  const [missingFilter, setMissingFilter] = useState<MissingPillarFilter>(
    (["DECISIONS", "REPORTS", "LESSON_PLAN", "LOGBOOKS", "CONTRACTS", "CARDS"].includes(
      initialMissingFilter
    )
      ? initialMissingFilter
      : "ALL") as MissingPillarFilter
  );
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Cửa sổ kiểm tra & bổ sung chi tiết khóa
  const [inspectingCode, setInspectingCode] = useState<string>("");
  const [draftChecklist, setDraftChecklist] = useState<CourseChecklistState | null>(
    null
  );
  const [savingChecklist, setSavingChecklist] = useState(false);

  // Tự mở chi tiết nếu đi từ đường dẫn ?course=...
  useEffect(() => {
    if (!initialCourseCode) return;
    const clean = initialCourseCode.trim().toLowerCase();
    const found =
      initialRows.find((r) => r.maKhoa.toLowerCase() === clean) ||
      initialRows.find((r) => r.tenKhoa.toLowerCase() === clean);
    if (found) {
      setInspectingCode(found.maKhoa);
      setDraftChecklist({ ...found.checklist });
    }
  }, [initialCourseCode, initialRows]);

  const inspectingRow = useMemo(
    () => rows.find((r) => r.maKhoa === inspectingCode) || null,
    [rows, inspectingCode]
  );

  const openInspector = (row: CourseRecordsRow) => {
    setInspectingCode(row.maKhoa);
    setDraftChecklist({ ...row.checklist });
  };

  const closeInspector = () => {
    setInspectingCode("");
    setDraftChecklist(null);
  };

  // Thống kê KPI theo Cơ sở + Phân hệ đang chọn
  const kpiStats = useMemo(() => {
    const scoped = rows.filter((r) => {
      if (centerFilter !== "ALL" && r.trungTam !== centerFilter) return false;
      if (vehicleGroup === "OTO" && r.isMoto) return false;
      if (vehicleGroup === "MOTO" && !r.isMoto) return false;
      return true;
    });

    let completeCount = 0;
    let incompleteCount = 0;
    let urgentCount = 0;
    for (const r of scoped) {
      if (r.isComplete) completeCount += 1;
      else incompleteCount += 1;
      if (r.isUrgentMissing) urgentCount += 1;
    }

    return {
      total: scoped.length,
      completeCount,
      incompleteCount,
      urgentCount,
    };
  }, [rows, centerFilter, vehicleGroup]);

  const filteredRows = useMemo(() => {
    const q = stripAccents(searchQuery.trim());
    return rows.filter((r) => {
      if (centerFilter !== "ALL" && r.trungTam !== centerFilter) return false;
      if (vehicleGroup === "OTO" && r.isMoto) return false;
      if (vehicleGroup === "MOTO" && !r.isMoto) return false;
      if (hangFilter !== "ALL" && r.hang !== hangFilter) return false;
      if (phaseFilter !== "ALL" && r.phaseState !== phaseFilter) return false;

      if (statusScope === "COMPLETE" && !r.isComplete) return false;
      if (statusScope === "INCOMPLETE" && r.isComplete) return false;
      if (statusScope === "URGENT" && !r.isUrgentMissing) return false;

      if (missingFilter === "DECISIONS" && r.pillars.decisionsDone) return false;
      if (missingFilter === "REPORTS" && r.pillars.reportsDone) return false;
      if (missingFilter === "LESSON_PLAN" && r.pillars.lessonPlanDone) return false;
      if (missingFilter === "LOGBOOKS" && r.pillars.logbooksDone) return false;
      if (missingFilter === "CONTRACTS" && r.pillars.contractsDone) return false;
      if (missingFilter === "CARDS" && (r.isMoto || r.pillars.cardsDone)) return false;

      if (q) {
        const blob = stripAccents(
          `${r.maKhoa} ${r.tenKhoa} ${r.hang} ${r.trungTam} ${r.khaiGiang} ${r.beGiang} ${r.checklist.ghiChu} ${r.missingItems.join(" ")}`
        );
        if (!blob.includes(q)) return false;
      }

      return true;
    });
  }, [
    rows,
    centerFilter,
    vehicleGroup,
    hangFilter,
    phaseFilter,
    statusScope,
    missingFilter,
    searchQuery,
  ]);

  const handleResetFilters = () => {
    setCenterFilter("ALL");
    setVehicleGroup("ALL");
    setHangFilter("ALL");
    setPhaseFilter("ALL");
    setStatusScope("ALL");
    setMissingFilter("ALL");
    setSearchQuery("");
  };

  const handleSaveChecklist = async () => {
    if (!inspectingRow || !draftChecklist) return;
    setSavingChecklist(true);

    const res = await saveCourseRecordsChecklist({
      maKhoa: inspectingRow.maKhoa,
      hasBC1: draftChecklist.hasBC1,
      hasBC2: draftChecklist.hasBC2,
      quyetDinhVerified: draftChecklist.quyetDinhVerified,
      giaoAnVerified: draftChecklist.giaoAnVerified,
      soLenLopLT: draftChecklist.soLenLopLT,
      soThucHanh: draftChecklist.soThucHanh,
      soDiemDanh: draftChecklist.soDiemDanh,
      soCapChungChi: draftChecklist.soCapChungChi,
      hopDongVerified: draftChecklist.hopDongVerified,
      theDaoTaoVerified: draftChecklist.theDaoTaoVerified,
      ghiChu: draftChecklist.ghiChu,
    });

    setSavingChecklist(false);

    if (!res.success) {
      toast({
        type: "error",
        title: "Không thể lưu sổ sách khóa học",
        description: res.error || "Vui lòng thử lại.",
      });
      return;
    }

    const updatedCk: CourseChecklistState = {
      ...draftChecklist,
      updatedBy: res.updatedBy || draftChecklist.updatedBy,
      updatedAt: res.updatedAt || draftChecklist.updatedAt,
    };

    setRows((prev) =>
      prev.map((item) =>
        item.maKhoa === inspectingRow.maKhoa
          ? recomputeRowWithChecklist(item, updatedCk)
          : item
      )
    );
    setDraftChecklist(updatedCk);

    toast({
      type: "success",
      title: `Đã cập nhật sổ sách khóa ${inspectingRow.tenKhoa}`,
      description: "Tiến độ hồ sơ, báo cáo, sổ sách và ghi chú đã được lưu.",
    });
  };

  const handleExportExcel = () => {
    if (filteredRows.length === 0) return;
    const sheetData = filteredRows.map((r, idx) => ({
      STT: idx + 1,
      "Mã khóa": r.maKhoa,
      "Tên khóa": r.tenKhoa,
      "Cơ sở": r.trungTam,
      Hạng: r.hang,
      "Sĩ số HV": r.siSo,
      "Khai giảng": r.khaiGiang || "",
      "Bế giảng": r.beGiang || "",
      "Tỷ lệ hoàn thiện": `${r.completionPercent}% (${r.completedPillars}/${r.isMoto ? 5 : 6})`,
      "Quyết định khóa": r.pillars.decisionsDone
        ? `Đủ (${r.decisionsCount}/${REQUIRED_DECISION_COUNT})`
        : `Thiếu (${r.decisionsCount}/${REQUIRED_DECISION_COUNT})`,
      "Báo cáo (BC1/BC2)": `BC MK: ${
        r.hasBaoCaoMoKhoaFile || r.checklist.quyetDinhVerified ? "Có" : "Chưa"
      } | BC1: ${r.checklist.hasBC1 ? "Đủ" : "Thiếu"} | BC2: ${
        r.checklist.hasBC2 ? "Đủ" : "Thiếu"
      }`,
      "Giáo án & Phân công": r.pillars.lessonPlanDone
        ? "Đã hoàn tất"
        : `GV:${r.gvCount}, Xe:${r.xeCount}, ZIP:${r.hasLessonPlanZip ? "Có" : "Chưa"}`,
      "Sổ sách (4 sổ)": `${r.pillars.logbooksDoneCount}/4 sổ`,
      "Hợp đồng & Thanh lý": `HĐ: ${r.contractsPrinted}/${r.siSo} | TL: ${r.liquidationsPrinted}/${r.siSo}`,
      "Thẻ đào tạo": r.isMoto
        ? "Miễn (Mô tô)"
        : r.pillars.cardsDone
          ? "Đã hoàn tất"
          : "Chưa xác nhận",
      "Các mục còn thiếu": r.missingItems.join("; ") || "Đã đủ 100%",
      "Ghi chú hồ sơ": r.checklist.ghiChu || "",
      "Cập nhật cuối": r.checklist.updatedBy
        ? `${r.checklist.updatedBy} (${r.checklist.updatedAt})`
        : "",
    }));

    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "TheoDoi_SoSach");
    XLSX.writeFile(wb, `TheoDoi_SoSach_KhoaHoc_${Date.now()}.xlsx`);
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* 4 Thẻ KPI tổng quan (Bấm để lọc nhanh theo tình trạng) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusScope("ALL")}
          className={`text-left p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer ${
            statusScope === "ALL"
              ? "bg-slate-900 text-white border-slate-900 shadow-sm"
              : "bg-white hover:bg-slate-50 text-slate-900 border-slate-200/85 shadow-2xs"
          }`}
        >
          <div
            className={`text-[11px] font-bold uppercase tracking-wider ${
              statusScope === "ALL" ? "text-slate-300" : "text-slate-500"
            }`}
          >
            Tổng số khóa theo dõi
          </div>
          <div className="text-xl sm:text-2xl font-extrabold mt-1 tabular-nums">
            {kpiStats.total}
          </div>
          <div
            className={`text-[11px] mt-0.5 ${
              statusScope === "ALL" ? "text-slate-300" : "text-slate-500"
            }`}
          >
            Kiểm soát 6 nhóm hồ sơ &amp; sổ sách
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusScope(statusScope === "COMPLETE" ? "ALL" : "COMPLETE")
          }
          className={`text-left p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer ${
            statusScope === "COMPLETE"
              ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
              : "bg-white hover:bg-emerald-50/50 text-slate-900 border-emerald-200/90 shadow-2xs"
          }`}
        >
          <div
            className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
              statusScope === "COMPLETE" ? "text-emerald-100" : "text-emerald-700"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Đã đủ bộ sổ sách (100%)</span>
          </div>
          <div
            className={`text-xl sm:text-2xl font-extrabold mt-1 tabular-nums ${
              statusScope === "COMPLETE" ? "text-white" : "text-emerald-700"
            }`}
          >
            {kpiStats.completeCount}
          </div>
          <div
            className={`text-[11px] mt-0.5 ${
              statusScope === "COMPLETE" ? "text-emerald-100" : "text-slate-500"
            }`}
          >
            Đủ Quyết định, BC, Giáo án, Sổ, HĐ, Thẻ
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusScope(statusScope === "INCOMPLETE" ? "ALL" : "INCOMPLETE")
          }
          className={`text-left p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer ${
            statusScope === "INCOMPLETE"
              ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
              : "bg-white hover:bg-indigo-50/50 text-slate-900 border-indigo-200/90 shadow-2xs"
          }`}
        >
          <div
            className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
              statusScope === "INCOMPLETE" ? "text-indigo-100" : "text-indigo-700"
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Đang bổ sung / Còn thiếu</span>
          </div>
          <div
            className={`text-xl sm:text-2xl font-extrabold mt-1 tabular-nums ${
              statusScope === "INCOMPLETE" ? "text-white" : "text-indigo-700"
            }`}
          >
            {kpiStats.incompleteCount}
          </div>
          <div
            className={`text-[11px] mt-0.5 ${
              statusScope === "INCOMPLETE" ? "text-indigo-100" : "text-slate-500"
            }`}
          >
            Bấm để lọc các khóa chưa hoàn tất
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusScope(statusScope === "URGENT" ? "ALL" : "URGENT")
          }
          className={`text-left p-3.5 sm:p-4 rounded-xl border transition-all cursor-pointer ${
            statusScope === "URGENT"
              ? "bg-rose-600 text-white border-rose-600 shadow-sm"
              : "bg-white hover:bg-rose-50/50 text-slate-900 border-rose-200/90 shadow-2xs"
          }`}
        >
          <div
            className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
              statusScope === "URGENT" ? "text-rose-100" : "text-rose-700"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Cần bổ sung gấp</span>
          </div>
          <div
            className={`text-xl sm:text-2xl font-extrabold mt-1 tabular-nums ${
              statusScope === "URGENT" ? "text-white" : "text-rose-600"
            }`}
          >
            {kpiStats.urgentCount}
          </div>
          <div
            className={`text-[11px] mt-0.5 ${
              statusScope === "URGENT" ? "text-rose-100" : "text-slate-500"
            }`}
          >
            Sắp / Đã bế giảng nhưng còn thiếu hồ sơ
          </div>
        </button>
      </div>

      {/* Khung Bảng & Thanh Tìm kiếm + Filter đa chiều */}
      <div className="bg-white rounded-xl shadow-[0_1px_3px_0_rgba(15,23,42,0.04)] border border-slate-200/85 overflow-hidden">
        {/* Tầng 1: Cơ sở + Ô tô/Mô tô + Tìm kiếm + Mở nhanh trang liên quan + Xuất Excel */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200/80 flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex flex-wrap items-center gap-2">
            {/* Chuyển cơ sở */}
            <div className="inline-flex bg-slate-200/70 p-0.5 rounded-lg">
              {["ALL", "Đại Phát", "Tiến Thành"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCenterFilter(c)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    centerFilter === c
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {c === "ALL" ? "Tất cả cơ sở" : c}
                </button>
              ))}
            </div>

            {/* Phân hệ Ô tô / Mô tô */}
            <div className="inline-flex bg-slate-200/70 p-0.5 rounded-lg">
              {[
                { id: "ALL", label: "Mọi hệ" },
                { id: "OTO", label: "Ô tô" },
                { id: "MOTO", label: "Mô tô" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setVehicleGroup(t.id as any);
                    setHangFilter("ALL");
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    vehicleGroup === t.id
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tìm kiếm nhanh */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã khóa, tên khóa, ghi chú thiếu..."
                className="w-full h-8 pl-8 pr-7 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/records/documents"
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600" />
              <span>Công văn chung</span>
            </Link>
            <Link
              href="/records/logbook?tab=logs"
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-teal-600" />
              <span>Nhật ký In &amp; Cấp in lại</span>
            </Link>
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredRows.length === 0}
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Xuất Excel ({filteredRows.length})</span>
            </button>
          </div>
        </div>

        {/* Tầng 2: Filter chi tiết theo Hạng, Giai đoạn khóa & Lọc đích danh Hạng mục còn thiếu */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={hangFilter}
              onChange={(e) => setHangFilter(e.target.value)}
              aria-label="Lọc hạng đào tạo"
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Tất cả hạng</option>
              <option value="B-TD">Hạng B01 / B-TD (STĐ)</option>
              <option value="B-SS">Hạng B / B-SS (Số sàn)</option>
              <option value="C1">Hạng C1 (Xe tải)</option>
              <option value="C">Hạng C</option>
              <option value="A1">Hạng A1 (Mô tô)</option>
              <option value="A">Hạng A (Mô tô PKL)</option>
            </select>

            <select
              value={phaseFilter}
              onChange={(e) => setPhaseFilter(e.target.value as any)}
              aria-label="Lọc giai đoạn khóa"
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Mọi giai đoạn khóa</option>
              <option value="ACTIVE">Đang đào tạo</option>
              <option value="UPCOMING">Chưa khai giảng / Tuyển sinh</option>
              <option value="GRADUATED">Đã bế giảng</option>
            </select>

            {/* Filter hạng mục còn thiếu — cực kỳ hữu ích khi rà soát bổ sung */}
            <select
              value={missingFilter}
              onChange={(e) => setMissingFilter(e.target.value as MissingPillarFilter)}
              aria-label="Lọc hạng mục còn thiếu"
              className={`h-8 px-2.5 rounded-lg border text-xs font-bold cursor-pointer focus:outline-none ${
                missingFilter !== "ALL"
                  ? "bg-amber-50 border-amber-300 text-amber-900"
                  : "bg-white border-slate-200 text-slate-700"
              }`}
            >
              <option value="ALL">Lọc theo mục còn thiếu: Tất cả</option>
              <option value="DECISIONS">
                ⚠️ Đang thiếu Quyết định khóa &amp; BC1 (&lt; {REQUIRED_DECISION_COUNT} file)
              </option>
              <option value="REPORTS">⚠️ Đang thiếu Báo cáo (BC1 / BC2)</option>
              <option value="LESSON_PLAN">⚠️ Đang thiếu Giáo án / Phân công Xe-GV</option>
              <option value="LOGBOOKS">⚠️ Đang thiếu Sổ sách (Sổ LT / TH / ĐD / CC)</option>
              <option value="CONTRACTS">⚠️ Đang thiếu Hợp đồng / Thanh lý</option>
              <option value="CARDS">⚠️ Đang thiếu Thẻ đào tạo học viên</option>
            </select>

            {(centerFilter !== "ALL" ||
              vehicleGroup !== "ALL" ||
              hangFilter !== "ALL" ||
              phaseFilter !== "ALL" ||
              statusScope !== "ALL" ||
              missingFilter !== "ALL" ||
              searchQuery) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Đặt lại</span>
              </button>
            )}
          </div>

          <div className="text-xs font-medium text-slate-500 tabular-nums">
            Hiển thị <strong className="text-slate-900">{filteredRows.length}</strong> /{" "}
            {rows.length} khóa đào tạo
          </div>
        </div>

        {/* Giao diện Mobile Card */}
        <div className="md:hidden divide-y divide-slate-100">
          {filteredRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Không có khóa đào tạo nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            filteredRows.map((r) => {
              const lpHref = r.isMoto
                ? `/lesson-plans/moto?course=${encodeURIComponent(r.maKhoa)}`
                : `/lesson-plans/oto?course=${encodeURIComponent(r.maKhoa)}`;

              return (
                <div key={r.maKhoa} className="p-3.5 space-y-2.5 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                        <span>{r.tenKhoa}</span>
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          {r.hang}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {r.maKhoa} • {r.trungTam} • {r.siSo} HV
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-extrabold border tabular-nums ${
                        r.isComplete
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : r.isUrgentMissing
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {r.completionPercent}% ({r.completedPillars}/{r.isMoto ? 5 : 6})
                    </span>
                  </div>

                  {r.missingItems.length > 0 && (
                    <div className="text-[11px] text-rose-700 bg-rose-50/70 border border-rose-200/70 rounded-lg px-2.5 py-1.5">
                      <strong>Còn thiếu:</strong> {r.missingItems.join(" • ")}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openInspector(r)}
                      className="h-8 px-3 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      Kiểm tra &amp; Bổ sung
                    </button>
                    <ActionMenu
                      label="Mở nhanh"
                      items={[
                        {
                          key: "bc1",
                          label: `Quyết định / BC1 (${r.decisionsCount}/${REQUIRED_DECISION_COUNT})`,
                          icon: <FileText className="w-3.5 h-3.5 text-slate-600" />,
                          href: `/records/exam-archive?tab=BC1&course=${encodeURIComponent(r.maKhoa)}`,
                        },
                        {
                          key: "lesson-plan",
                          label: "Mở Giáo án & Sổ",
                          icon: <BookOpen className="w-3.5 h-3.5 text-indigo-600" />,
                          tone: "primary",
                          href: lpHref,
                        },
                        {
                          key: "contracts",
                          label: `Hợp đồng (${r.contractsPrinted}/${r.siSo})`,
                          icon: <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />,
                          tone: "success",
                          href: `/records/contracts?course=${encodeURIComponent(r.maKhoa)}`,
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Giao diện Bảng Desktop */}
        <div className="hidden md:block isolate w-full overflow-x-auto max-h-[72dvh] overflow-y-auto">
          <table className="w-max min-w-full text-left text-xs text-slate-700 border-separate border-spacing-0">
            <thead className="sticky top-0 z-20 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
              <tr>
                <th className="sticky left-0 z-30 px-4 py-3 bg-slate-50 border-b border-r border-slate-200 shadow-[2px_0_5px_-2px_rgba(15,23,42,0.06)] whitespace-nowrap">
                  Khóa Đào Tạo / Tiến Độ Chung
                </th>
                <th className="px-3 py-3 bg-slate-50 border-b border-r border-slate-200 text-center whitespace-nowrap">
                  1. Quyết Định
                </th>
                <th className="px-3 py-3 bg-slate-50 border-b border-r border-slate-200 text-center whitespace-nowrap">
                  2. Báo Cáo (BC)
                </th>
                <th className="px-3 py-3 bg-slate-50 border-b border-r border-slate-200 text-center whitespace-nowrap">
                  3. Giáo Án &amp; Xe/GV
                </th>
                <th className="px-3 py-3 bg-slate-50 border-b border-r border-slate-200 text-center whitespace-nowrap">
                  4. Sổ Sách (4 Sổ)
                </th>
                <th className="px-3 py-3 bg-slate-50 border-b border-r border-slate-200 text-center whitespace-nowrap">
                  5. Hợp Đồng &amp; TL
                </th>
                <th className="px-3 py-3 bg-slate-50 border-b border-r border-slate-200 text-center whitespace-nowrap">
                  6. Thẻ ĐT
                </th>
                <th className="px-3.5 py-3 bg-slate-50 border-b border-slate-200 text-right whitespace-nowrap">
                  Mở Nhanh Để Bổ Sung
                </th>
              </tr>
            </thead>

            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-6 py-14 text-center text-sm text-slate-400 border-b border-slate-100"
                  >
                    Không tìm thấy khóa học nào khớp điều kiện lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => {
                  const lpHref = r.isMoto
                    ? `/lesson-plans/moto?course=${encodeURIComponent(r.maKhoa)}`
                    : `/lesson-plans/oto?course=${encodeURIComponent(r.maKhoa)}`;

                  const phaseBadge =
                    r.phaseState === "GRADUATED"
                      ? {
                          label: "Đã bế giảng",
                          cls: "bg-slate-100 text-slate-600 border-slate-200",
                        }
                      : r.phaseState === "UPCOMING"
                        ? {
                            label: "Chưa KG",
                            cls: "bg-sky-50 text-sky-700 border-sky-200",
                          }
                        : {
                            label: "Đang đào tạo",
                            cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
                          };

                  return (
                    <tr
                      key={r.maKhoa}
                      className="group bg-white hover:bg-slate-50/90 transition-colors"
                    >
                      {/* Cột cố định trái: Thông tin khóa + Thanh tiến độ + Tóm tắt thiếu */}
                      <td className="sticky left-0 z-10 px-4 py-3 bg-white group-hover:bg-slate-50 border-b border-r border-slate-200/90 shadow-[2px_0_5px_-2px_rgba(15,23,42,0.06)] min-w-[290px] max-w-[350px]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Link
                              href={`/courses/${encodeURIComponent(r.maKhoa)}`}
                              className="font-extrabold text-slate-900 hover:text-indigo-700 hover:underline text-xs sm:text-sm truncate"
                              title="Xem chi tiết khóa học"
                            >
                              {r.tenKhoa}
                            </Link>
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold shrink-0">
                              {r.hang}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${phaseBadge.cls}`}
                            >
                              {phaseBadge.label}
                            </span>
                          </div>

                          <span
                            className={`text-[11px] font-extrabold tabular-nums shrink-0 ${
                              r.isComplete
                                ? "text-emerald-600"
                                : r.isUrgentMissing
                                  ? "text-rose-600"
                                  : "text-indigo-600"
                            }`}
                          >
                            {r.completionPercent}%
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span className="font-mono text-slate-400">{r.maKhoa}</span>
                          <span>• {r.trungTam}</span>
                          <span>
                            • <strong className="text-slate-700">{r.siSo}</strong> HV
                          </span>
                          <span>
                            • {r.khaiGiang || "—"} &rarr; {r.beGiang || "—"}
                          </span>
                        </div>

                        {/* Thanh % tiến độ */}
                        <div className="mt-1.5 w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              r.isComplete
                                ? "bg-emerald-500"
                                : r.isUrgentMissing
                                  ? "bg-rose-500"
                                  : "bg-indigo-500"
                            }`}
                            style={{ width: `${Math.max(6, r.completionPercent)}%` }}
                          />
                        </div>

                        {r.checklist.ghiChu ? (
                          <div className="mt-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded px-2 py-0.5 truncate">
                            📝 {r.checklist.ghiChu}
                          </div>
                        ) : !r.isComplete ? (
                          <div className="mt-1 text-[10.5px] text-rose-600 font-medium truncate">
                            Thiếu: {r.missingItems.join(" • ")}
                          </div>
                        ) : (
                          <div className="mt-1 text-[10.5px] text-emerald-700 font-semibold">
                            ✓ Đã hoàn thiện đủ hồ sơ &amp; sổ sách
                          </div>
                        )}
                      </td>

                      {/* 1. Quyết định khóa */}
                      <td className="px-3 py-3 border-b border-r border-slate-100 text-center whitespace-nowrap">
                        <Link
                          href={`/records/exam-archive?tab=BC1&course=${encodeURIComponent(r.maKhoa)}`}
                          title="Bấm để mở trang Lưu trữ BC1 của khóa học"
                          className={`inline-flex flex-col items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            r.pillars.decisionsDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : r.decisionsCount > 0
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                : "bg-rose-50/70 text-rose-700 border-rose-200 hover:bg-rose-100"
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            {r.pillars.decisionsDone && (
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                            )}
                            {r.decisionsCount}/{REQUIRED_DECISION_COUNT} file
                          </span>
                          <span className="text-[10px] font-medium opacity-80">
                            {r.pillars.decisionsDone
                              ? "Đã đủ QĐ & BC1"
                              : `Thiếu ${Math.max(0, REQUIRED_DECISION_COUNT - r.decisionsCount)} mẫu`}
                          </span>
                        </Link>
                      </td>

                      {/* 2. Báo cáo (BC mở khóa / BC1 / BC2) */}
                      <td className="px-3 py-3 border-b border-r border-slate-100 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openInspector(r)}
                          title="Bấm để kiểm tra & xác nhận Báo cáo mở khóa, BC1, BC2"
                          className={`inline-flex flex-col items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                            r.pillars.reportsDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : r.checklist.hasBC1 || r.hasBaoCaoMoKhoaFile
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <span
                              className={`px-1 rounded text-[10px] ${
                                r.hasBaoCaoMoKhoaFile || r.checklist.quyetDinhVerified
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              MK
                            </span>
                            <span
                              className={`px-1 rounded text-[10px] ${
                                r.checklist.hasBC1
                                  ? "bg-emerald-600 text-white"
                                  : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              BC1
                            </span>
                            <span
                              className={`px-1 rounded text-[10px] ${
                                r.checklist.hasBC2
                                  ? "bg-emerald-600 text-white"
                                  : "bg-rose-100 text-rose-700"
                              }`}
                            >
                              BC2
                            </span>
                          </div>
                          <span className="text-[10px] font-medium mt-0.5 opacity-80">
                            {r.pillars.reportsDone ? "Đã đủ BC1 & BC2" : "Bấm cập nhật"}
                          </span>
                        </button>
                      </td>

                      {/* 3. Giáo án & Phân công Xe/GV */}
                      <td className="px-3 py-3 border-b border-r border-slate-100 text-center whitespace-nowrap">
                        <Link
                          href={lpHref}
                          title="Bấm mở trang Giáo án & Lịch giảng dạy của khóa"
                          className={`inline-flex flex-col items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            r.pillars.lessonPlanDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : r.pillars.hasAllocationOk
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                : "bg-rose-50/70 text-rose-700 border-rose-200 hover:bg-rose-100"
                          }`}
                        >
                          <span>
                            {r.hasLessonPlanZip || r.checklist.giaoAnVerified
                              ? "✓ Đã lưu Giáo án"
                              : "Chưa lưu ZIP"}
                          </span>
                          <span className="text-[10px] font-medium opacity-80 tabular-nums">
                            GV: {r.gvCount}
                            {!r.isMoto ? ` • Xe: ${r.xeCount}` : ""}
                          </span>
                        </Link>
                      </td>

                      {/* 4. Sổ sách (4 sổ: Sổ lên lớp LT, Sổ TH, Sổ Điểm danh, Sổ Chứng chỉ) */}
                      <td className="px-3 py-3 border-b border-r border-slate-100 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openInspector(r)}
                          title="Bấm để tick kiểm tra Sổ lên lớp LT, Sổ thực hành, Sổ điểm danh/DAT, Sổ cấp chứng chỉ"
                          className={`inline-flex flex-col items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                            r.pillars.logbooksDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : Number(r.pillars.logbooksDoneCount) > 0
                                ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <span className="tabular-nums">
                            {r.pillars.logbooksDoneCount}/4 sổ
                          </span>
                          <span className="text-[10px] font-medium opacity-80">
                            LT • TH • ĐD • CC
                          </span>
                        </button>
                      </td>

                      {/* 5. Hợp đồng, Phiếu thu & Thanh lý */}
                      <td className="px-3 py-3 border-b border-r border-slate-100 text-center whitespace-nowrap">
                        <Link
                          href={`/records/contracts?course=${encodeURIComponent(r.maKhoa)}`}
                          title="Bấm để mở trang Hợp đồng, Phiếu thu & Thanh lý của khóa"
                          className={`inline-flex flex-col items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                            r.pillars.contractsDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : r.contractsPrinted > 0
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <span className="tabular-nums">
                            HĐ: {r.contractsPrinted}/{r.siSo} HV
                          </span>
                          <span className="text-[10px] font-medium opacity-80 tabular-nums">
                            TL: {r.liquidationsPrinted}/{r.siSo} • PT: {r.receiptsPrinted}
                          </span>
                        </Link>
                      </td>

                      {/* 6. Thẻ đào tạo học viên (Chỉ áp dụng Ô tô; khóa Mô tô miễn) */}
                      <td className="px-3 py-3 border-b border-r border-slate-100 text-center whitespace-nowrap">
                        {r.isMoto ? (
                          <Link
                            href={`/courses/training-cards?course=${encodeURIComponent(r.maKhoa)}`}
                            title="Mở trang Tạo & In Thẻ Đào Tạo Học Viên Mô Tô A4 (khóa Mô tô được miễn trong chỉ tiêu 5 trụ cột)"
                            className="inline-flex flex-col items-center px-2.5 py-1 rounded-lg border border-teal-200 bg-teal-50/70 text-teal-700 hover:bg-teal-100 text-[11px] font-bold transition-colors"
                          >
                            <span>In thẻ Mô tô</span>
                            <span className="text-[10px] font-medium opacity-80 tabular-nums">
                              {r.siSo} HV • Miễn ĐT
                            </span>
                          </Link>
                        ) : (
                          <Link
                            href={`/courses/training-cards?course=${encodeURIComponent(r.maKhoa)}`}
                            title="Bấm mở trang Tạo & In Thẻ Đào Tạo Học Viên Ô Tô A4"
                            className={`inline-flex flex-col items-center px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                              r.pillars.cardsDone
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700"
                            }`}
                          >
                            <span>{r.pillars.cardsDone ? "✓ Đã in thẻ" : "In thẻ A4"}</span>
                            <span className="text-[10px] font-medium opacity-80 tabular-nums">
                              {r.siSo} HV
                            </span>
                          </Link>
                        )}
                      </td>

                      {/* Cột Mở nhanh để bổ sung */}
                      <td className="px-3.5 py-3 border-b border-slate-100 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openInspector(r)}
                            className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>Kiểm tra &amp; Tick</span>
                          </button>

                          <ActionMenu
                            iconOnly
                            variant="ghost"
                            label="Mở nhanh phân hệ"
                            items={[
                              {
                                key: "decisions",
                                label: "Quyết định khóa",
                                icon: <FileText className="w-3.5 h-3.5 text-slate-600" />,
                                href: `/records/decisions?course=${encodeURIComponent(r.maKhoa)}`,
                              },
                              {
                                key: "lesson-plans",
                                label: "Giáo án & Sổ theo dõi",
                                icon: <BookOpen className="w-3.5 h-3.5 text-indigo-600" />,
                                tone: "primary",
                                href: lpHref,
                              },
                              {
                                key: "contracts",
                                label: "Hợp đồng & Thanh lý",
                                icon: <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />,
                                tone: "success",
                                href: `/records/contracts?course=${encodeURIComponent(r.maKhoa)}`,
                              },
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL / DRAWER KIỂM TRA CHI TIẾT & MỞ NHANH ĐỂ BỔ SUNG CÁC MỤC CÒN THIẾU */}
      {inspectingRow && draftChecklist && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-ui-in">
            {/* Header */}
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-[11px] font-bold">
                    Hạng {inspectingRow.hang} • {inspectingRow.trungTam}
                  </span>
                  <h3 className="text-sm sm:text-base font-extrabold truncate">
                    Hồ Sơ &amp; Sổ Sách Khóa: {inspectingRow.tenKhoa} [{inspectingRow.maKhoa}]
                  </h3>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Khai giảng: {inspectingRow.khaiGiang || "—"} • Bế giảng:{" "}
                  {inspectingRow.beGiang || "—"} • Sĩ số: {inspectingRow.siSo} HV • Hoàn
                  thiện: <strong>{inspectingRow.completionPercent}%</strong>
                </p>
              </div>

              <button
                type="button"
                onClick={closeInspector}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
              {/* Khối 1: Lối tắt Mở nhanh đến đúng phân hệ để bổ sung ngay */}
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80">
                <div className="text-xs font-extrabold text-indigo-950 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Mở Nhanh Các Chức Năng Để Bổ Sung Hồ Sơ Còn Thiếu</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/records/exam-archive?tab=BC1&course=${encodeURIComponent(
                      inspectingRow.maKhoa
                    )}`}
                    className="h-8 px-3 rounded-lg bg-white hover:bg-indigo-600 hover:text-white text-slate-800 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      1. Lưu trữ BC1 ({inspectingRow.decisionsCount}/
                      {REQUIRED_DECISION_COUNT})
                    </span>
                  </Link>

                  <Link
                    href={
                      inspectingRow.isMoto
                        ? `/lesson-plans/moto?course=${encodeURIComponent(
                            inspectingRow.maKhoa
                          )}`
                        : `/lesson-plans/oto?course=${encodeURIComponent(
                            inspectingRow.maKhoa
                          )}`
                    }
                    className="h-8 px-3 rounded-lg bg-white hover:bg-indigo-600 hover:text-white text-slate-800 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>2. Mở Giáo án &amp; Xuất Sổ</span>
                  </Link>

                  <Link
                    href={`/records/contracts?course=${encodeURIComponent(
                      inspectingRow.maKhoa
                    )}`}
                    className="h-8 px-3 rounded-lg bg-white hover:bg-emerald-600 hover:text-white text-slate-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>
                      3. In Hợp đồng &amp; Thanh lý ({inspectingRow.contractsPrinted}/
                      {inspectingRow.siSo})
                    </span>
                  </Link>

                  <Link
                    href={`/allocations?courseId=${encodeURIComponent(
                      inspectingRow.maKhoa
                    )}`}
                    className="h-8 px-3 rounded-lg bg-white hover:bg-teal-600 hover:text-white text-slate-800 border border-teal-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <Car className="w-3.5 h-3.5" />
                    <span>
                      4. Phân công Xe ({inspectingRow.xeCount}) &amp; GV (
                      {inspectingRow.gvCount})
                    </span>
                  </Link>

                  <Link
                    href={`/courses/training-cards?course=${encodeURIComponent(
                      inspectingRow.maKhoa
                    )}`}
                    className="h-8 px-3 rounded-lg bg-white hover:bg-violet-600 hover:text-white text-slate-800 border border-violet-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <IdCard className="w-3.5 h-3.5" />
                    <span>
                      5. Tạo Thẻ Đào Tạo {inspectingRow.isMoto ? "Mô Tô" : "Ô Tô"} A4
                    </span>
                  </Link>

                  <Link
                    href="/nas?root=backup"
                    className="h-8 px-3 rounded-lg bg-white hover:bg-amber-600 hover:text-white text-slate-800 border border-amber-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>6. Mở Ổ NAS (BC1 / BC2 / XML)</span>
                  </Link>
                </div>
              </div>

              {/* Khối 2: Báo cáo Khóa (BC1, BC2) & 4 Sổ sách đào tạo */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Báo cáo & Xác nhận tổng thể */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                  <div className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                    A. Báo Cáo Khóa (BC) &amp; Xác Nhận Hồ Sơ Cứng
                  </div>

                  {[
                    {
                      key: "hasBC1" as const,
                      label: "Đã nộp & lưu Báo cáo 1 (BC1 — Đăng ký học viên mở khóa)",
                    },
                    {
                      key: "hasBC2" as const,
                      label: "Đã nộp & lưu Báo cáo 2 (BC2 — Xét điều kiện dự thi TN/SH)",
                    },
                    {
                      key: "quyetDinhVerified" as const,
                      label: "Đã ký & đóng dấu đủ bộ Quyết định khóa (bản cứng)",
                    },
                    {
                      key: "giaoAnVerified" as const,
                      label: "Đã hoàn thiện Giáo án & Phân công giảng dạy",
                    },
                    {
                      key: "hopDongVerified" as const,
                      label: "Đã thu & ký đủ Hợp đồng ĐT + Thanh lý hợp đồng",
                    },
                    ...(!inspectingRow.isMoto
                      ? [
                          {
                            key: "theDaoTaoVerified" as const,
                            label: "Đã in & cấp phát Thẻ đào tạo học viên Ô tô",
                          },
                        ]
                      : []),
                  ].map((item) => {
                    const checked = draftChecklist[item.key];
                    return (
                      <label
                        key={item.key}
                        onClick={() =>
                          setDraftChecklist({
                            ...draftChecklist,
                            [item.key]: !checked,
                          })
                        }
                        className={`flex items-center gap-2.5 p-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                          checked
                            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span>{item.label}</span>
                      </label>
                    );
                  })}
                </div>

                {/* 4 loại Sổ sách đào tạo */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                      B. Bộ 4 Sổ Sách Quản Lý Khóa Học
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftChecklist({
                          ...draftChecklist,
                          soLenLopLT: true,
                          soThucHanh: true,
                          soDiemDanh: true,
                          soCapChungChi: true,
                        })
                      }
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      Tick đủ cả 4 sổ
                    </button>
                  </div>

                  {[
                    {
                      key: "soLenLopLT" as const,
                      title: "1. Sổ lên lớp Lý thuyết",
                      desc: "Ghi chép lịch giảng, nội dung bài học & chữ ký GV lý thuyết",
                    },
                    {
                      key: "soThucHanh" as const,
                      title: "2. Sổ theo dõi Thực hành lái xe",
                      desc: "Sổ phân xe, giờ tập sa hình, cabin & đường trường của GV",
                    },
                    {
                      key: "soDiemDanh" as const,
                      title: "3. Sổ điểm danh & Theo dõi tiến độ / DAT",
                      desc: "Bảng điểm danh chuyên cần lý thuyết & kết quả quãng đường DAT",
                    },
                    {
                      key: "soCapChungChi" as const,
                      title: "4. Sổ theo dõi cấp Chứng chỉ / Tốt nghiệp",
                      desc: "Danh sách công nhận tốt nghiệp & ký nhận hồ sơ khóa",
                    },
                  ].map((book) => {
                    const checked = draftChecklist[book.key];
                    return (
                      <div
                        key={book.key}
                        onClick={() =>
                          setDraftChecklist({
                            ...draftChecklist,
                            [book.key]: !checked,
                          })
                        }
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          checked
                            ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <div className="text-xs font-bold">{book.title}</div>
                          <div className="text-[11px] text-slate-500">{book.desc}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Khối 3: Đối chiếu chi tiết Văn bản Quyết định mở khóa & BC1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>
                      C. Chi Tiết Hồ Sơ Quyết Định Mở Khóa &amp; Đào Tạo BC1 (
                      {inspectingRow.decisionsCount}/{REQUIRED_DECISION_COUNT})
                    </span>
                  </div>
                  <Link
                    href={`/records/exam-archive?tab=BC1&course=${encodeURIComponent(
                      inspectingRow.maKhoa
                    )}`}
                    className="text-xs font-bold text-indigo-600 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Mở Lưu trữ BC1 để tải mẫu &amp; upload bổ sung</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {DECISION_TEMPLATES.map((tpl) => {
                    const uploaded = inspectingRow.matchedDecisionIds.includes(tpl.id);
                    return (
                      <div
                        key={tpl.id}
                        className={`px-2.5 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                          uploaded
                            ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                            : "bg-rose-50/50 border-rose-200/70 text-slate-700"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold text-slate-400 uppercase">
                            {tpl.stage}
                          </div>
                          <div className="font-semibold truncate" title={tpl.name}>
                            {tpl.name}
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            uploaded
                              ? "bg-emerald-600 text-white"
                              : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {uploaded ? "Đã có" : "Thiếu"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Khối 4: Ghi chú hồ sơ còn thiếu */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ghi chú nhắc việc / Các giấy tờ còn thiếu cần bổ sung
                </label>
                <textarea
                  rows={2}
                  value={draftChecklist.ghiChu}
                  onChange={(e) =>
                    setDraftChecklist({ ...draftChecklist, ghiChu: e.target.value })
                  }
                  placeholder="Ví dụ: Còn thiếu chữ ký GV Nguyễn Văn A ở sổ lên lớp LT, chờ bổ sung 3 hợp đồng học viên nộp sau..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-indigo-500"
                />
                {draftChecklist.updatedBy && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    Cập nhật gần nhất bởi <strong>{draftChecklist.updatedBy}</strong> lúc{" "}
                    {draftChecklist.updatedAt}
                  </p>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={closeInspector}
                className="h-9 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={handleSaveChecklist}
                disabled={savingChecklist}
                className="h-9 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs cursor-pointer"
              >
                {savingChecklist ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>{savingChecklist ? "Đang lưu..." : "Lưu Trạng Thái Sổ Sách"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
