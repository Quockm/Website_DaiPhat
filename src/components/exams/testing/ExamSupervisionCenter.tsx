"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import * as XLSX from "xlsx";
import {
  History,
  RefreshCw,
  Download,
  Search,
  CheckCircle2,
  Clock,
  UserX,
  Database,
  Calendar,
  ArrowRightLeft,
  ListChecks,
  FileSpreadsheet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toDmyDash } from "@/lib/date-utils";
import { isMotoHang, isTienThanhSchool, parseNdshSubjects } from "@/lib/testing-utils";
import { isSameTestingDate, normalizeTestingDateVariants } from "@/lib/testing-logic";

interface ArchivedRow {
  exam_date: string;
  cccd: string;
  stt: string;
  sbd: string;
  name: string;
  dob: string;
  hang: string;
  school: string;
  ndsh: string;
  gv: string;
  ghep: string;
  pet: string;
  note: string;
  has_checked_in: boolean;
  lt_scan_time: string;
  lt_approve_time: string;
  lt_down_time: string;
  lt_status: string;
  lt_loai: string;
  th_scan_time: string;
  th_approve_time: string;
  th_status: string;
  th_loai: string;
  last_synced_at?: string;
}

interface ArchivedEvent {
  id: number;
  exam_date: string;
  cccd: string;
  sbd: string;
  name: string;
  hang: string;
  loai: string;
  room_group: "LT" | "TH";
  scan_time: string;
  raw_status: string;
  approve_status: string;
  approve_time: string;
  gv: string;
}

function formatDateTimeVN(iso?: string | null): string {
  if (!iso) return "Chưa đồng bộ";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function ExamSupervisionCenter() {
  const [selectedExamDate, setSelectedExamDate] = useState<string>("");
  const [archivedDates, setArchivedDates] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [rows, setRows] = useState<ArchivedRow[]>([]);
  const [events, setEvents] = useState<ArchivedEvent[]>([]);
  const [syncState, setSyncState] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [syncingNow, setSyncingNow] = useState(false);

  const [viewMode, setViewMode] = useState<"SUMMARY" | "EVENTS">("SUMMARY");
  const [schoolMode, setSchoolMode] = useState<"ALL" | "OTO_DP" | "OTO_TT" | "MOTO">("ALL");
  const [attendanceFilter, setAttendanceFilter] = useState<
    "ALL" | "CHECKED_IN" | "ABSENT" | "HAS_LT" | "HAS_TH"
  >("ALL");
  const [selectedGv, setSelectedGv] = useState("");
  const [search, setSearch] = useState("");

  const [showReassignModal, setShowReassignModal] = useState(false);
  const [reassignTargetDate, setReassignTargetDate] = useState("");
  const [reassigning, setReassigning] = useState(false);

  const loadArchive = useCallback(async (targetDate?: string) => {
    setLoading(true);
    try {
      const qs = targetDate ? `?examDate=${encodeURIComponent(targetDate)}` : "";
      const res = await fetch(`/api/testing/supervision${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Không thể tải lịch sử Check-in");
      }
      setArchivedDates(data.archivedDates || []);
      setSchedules(data.schedules || []);
      setRows(data.rows || []);
      setEvents(data.events || []);
      setSyncState(data.syncState || null);
      if (!targetDate && data.selectedExamDate) {
        setSelectedExamDate(data.selectedExamDate);
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadArchive();
  }, [loadArchive]);

  // Tự động làm mới nhẹ mỗi 2 phút nếu người dùng đang mở trang theo dõi trong ngày thi
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && selectedExamDate) {
        void loadArchive(selectedExamDate);
      }
    }, 120_000);
    return () => clearInterval(timer);
  }, [selectedExamDate, loadArchive]);

  const handleDateChange = (newDate: string) => {
    setSelectedExamDate(newDate);
    void loadArchive(newDate);
  };

  const handleSyncFromDemo1Now = async () => {
    setSyncingNow(true);
    try {
      const res = await fetch("/api/testing/supervision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync_now" }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || "Đồng bộ thất bại");
      }
      const nextDate = data.examDate || selectedExamDate;
      if (data.examDate) setSelectedExamDate(data.examDate);
      await loadArchive(nextDate);
      alert(data.message);
    } catch (err: any) {
      alert("Lỗi đồng bộ từ DEMO1: " + err?.message);
    } finally {
      setSyncingNow(false);
    }
  };

  const handleReassignExamDate = async () => {
    if (!selectedExamDate || !reassignTargetDate) return;
    setReassigning(true);
    try {
      const res = await fetch("/api/testing/supervision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reassign_date",
          fromDate: selectedExamDate,
          toDate: reassignTargetDate,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Không thể chuyển ngày thi");
      }
      const targetIso = normalizeTestingDateVariants(reassignTargetDate).iso;
      setShowReassignModal(false);
      setSelectedExamDate(targetIso);
      await loadArchive(targetIso);
      alert(data.message);
    } catch (err: any) {
      alert("Lỗi đổi ngày thi: " + err?.message);
    } finally {
      setReassigning(false);
    }
  };

  // Danh sách ngày thi kết hợp giữa các đợt đã lưu Check-in trong DB và lịch thi SH
  const dateOptions = useMemo(() => {
    const map = new Map<
      string,
      { iso: string; title: string; archivedTotal: number; archivedCheckedIn: number }
    >();

    for (const a of archivedDates) {
      const iso = normalizeTestingDateVariants(a.exam_date).iso;
      if (!iso) continue;
      const sch = schedules.find((s) => isSameTestingDate(s.exam_date, iso));
      map.set(iso, {
        iso,
        title: sch?.title || "Đợt Check-in lưu từ DEMO1",
        archivedTotal: a.total_students || 0,
        archivedCheckedIn: a.checked_in_count || 0,
      });
    }

    for (const s of schedules) {
      const iso = normalizeTestingDateVariants(s.exam_date).iso;
      if (!iso || map.has(iso)) continue;
      map.set(iso, {
        iso,
        title: s.title || "Kỳ Sát hạch",
        archivedTotal: 0,
        archivedCheckedIn: 0,
      });
    }

    return Array.from(map.values()).sort((a, b) => b.iso.localeCompare(a.iso));
  }, [archivedDates, schedules]);

  const teachers = useMemo(() => {
    return Array.from(new Set(rows.map((r) => r.gv).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, "vi")
    );
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      const moto = isMotoHang(r.hang);
      const tt = isTienThanhSchool(r.school);
      if (schoolMode === "MOTO" && !moto) return false;
      if (schoolMode === "OTO_DP" && (moto || tt)) return false;
      if (schoolMode === "OTO_TT" && (moto || !tt)) return false;

      if (selectedGv && r.gv !== selectedGv) return false;

      if (attendanceFilter === "CHECKED_IN" && !r.has_checked_in) return false;
      if (attendanceFilter === "ABSENT" && r.has_checked_in) return false;
      if (attendanceFilter === "HAS_LT" && !r.lt_scan_time) return false;
      if (attendanceFilter === "HAS_TH" && !r.th_scan_time) return false;

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          r.name.toLowerCase().includes(q) ||
          r.cccd.toLowerCase().includes(q) ||
          r.sbd.toLowerCase().includes(q) ||
          r.gv.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [rows, schoolMode, selectedGv, attendanceFilter, search]);

  const filteredEvents = useMemo(() => {
    if (!search.trim() && !selectedGv && schoolMode === "ALL") return events;
    const allowedCccds = new Set(filteredRows.map((r) => r.cccd));
    return events.filter((e) => allowedCccds.has(e.cccd));
  }, [events, filteredRows, search, selectedGv, schoolMode]);

  const stats = useMemo(() => {
    const total = filteredRows.length;
    let checkedIn = 0;
    let hasLt = 0;
    let hasTh = 0;
    for (const r of filteredRows) {
      if (r.has_checked_in) checkedIn++;
      if (r.lt_scan_time) hasLt++;
      if (r.th_scan_time) hasTh++;
    }
    return {
      total,
      checkedIn,
      absent: Math.max(0, total - checkedIn),
      hasLt,
      hasTh,
    };
  }, [filteredRows]);

  const handleExportExcel = () => {
    if (filteredRows.length === 0) {
      alert("Không có dữ liệu để xuất Excel!");
      return;
    }

    const summarySheetRows = filteredRows.map((r, idx) => ({
      STT: r.stt || idx + 1,
      SBD: r.sbd || "",
      "Họ và Tên": r.name || "",
      CCCD: r.cccd || "",
      "Ngày Sinh": r.dob || "",
      Hạng: r.hang || "",
      Trường: r.school || "",
      "Nội dung SH": r.ndsh || "",
      "Giáo Viên": r.gv || "",
      "Trạng thái": r.has_checked_in ? "Đã Check-in" : "Vắng Check-in",
      "Giờ quét LT": r.lt_scan_time || "",
      "Giờ duyệt LT": r.lt_approve_time || "",
      "Giờ ra LT": r.lt_down_time || "",
      "Giờ quét TH": r.th_scan_time || "",
      "Giờ duyệt TH": r.th_approve_time || "",
      "Ngày Thi": toDmyDash(r.exam_date) || r.exam_date,
    }));

    const eventSheetRows = filteredEvents.map((e, idx) => ({
      "#": idx + 1,
      "Giờ quét": e.scan_time,
      SBD: e.sbd,
      "Họ và Tên": e.name,
      CCCD: e.cccd,
      Hạng: e.hang,
      "Cửa / Loại": e.loai,
      "Trạng thái quét": e.raw_status,
      "Trạng thái duyệt": e.approve_status,
      "Giờ duyệt": e.approve_time,
      "Giáo Viên": e.gv,
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(summarySheetRows),
      "Tong_Hop_Checkin"
    );
    if (eventSheetRows.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(eventSheetRows),
        "Chi_Tiet_Luot_Quet"
      );
    }
    XLSX.writeFile(
      wb,
      `Lich_Su_Checkin_SH_${toDmyDash(selectedExamDate) || selectedExamDate || "TatCa"}.xlsx`
    );
  };

  const hasSavedArchiveForSelectedDate = archivedDates.some((a) =>
    isSameTestingDate(a.exam_date, selectedExamDate)
  );

  return (
    <div className="space-y-4 min-w-0">
      {/* Thanh trạng thái tự động lưu DB từ DEMO1 */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0 mt-0.5">
            <Database className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                Kho Lưu Trữ Thời Điểm Check-in Sát Hạch (Từ Google Sheet{" "}
                {syncState?.sheetName || "DEMO1"})
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Tự động lưu DB mỗi {syncState?.autoIntervalMinutes || 30} phút
              </span>
            </div>
            <p className="text-xs text-slate-600">
              Website Check-in bên ngoài cập nhật lên{" "}
              <strong>{syncState?.sheetName || "DEMO1"}</strong> → Hệ thống tự động sao lưu vĩnh
              viễn thời điểm Check-in xuống SQL Server theo Ngày thi (dữ liệu vẫn giữ nguyên khi
              bạn xóa trắng Sheet cho kỳ thi kế tiếp).
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5">
              <span>
                Lần lưu DB gần nhất:{" "}
                <strong className="text-slate-700">
                  {formatDateTimeVN(syncState?.lastSyncedAt)}
                </strong>
              </span>
              {syncState?.lastSheetModifiedTime && (
                <span>
                  DEMO1 cập nhật lúc:{" "}
                  <strong className="text-slate-700">
                    {formatDateTimeVN(syncState.lastSheetModifiedTime)}
                  </strong>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasSavedArchiveForSelectedDate && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setReassignTargetDate(selectedExamDate);
                setShowReassignModal(true);
              }}
              className="bg-white text-slate-700 h-9 font-semibold"
              title="Đổi ngày thi quy chiếu nếu đợt Check-in trên DEMO1 chưa điền cột Ngày Thi"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Gán sang Ngày thi khác</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={handleSyncFromDemo1Now}
            disabled={syncingNow}
            className="bg-indigo-600 hover:bg-indigo-700 text-white h-9 font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncingNow ? "animate-spin" : ""}`} />
            <span>{syncingNow ? "Đang lưu từ DEMO1..." : "Đồng bộ từ DEMO1 ngay"}</span>
          </Button>
        </div>
      </div>

      {/* Bộ thẻ thống kê nhanh theo Ngày thi */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200/85 shadow-2xs">
          <div className="text-xs font-medium text-slate-500">Tổng DS Kỳ Thi</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-emerald-200/80 shadow-2xs">
          <div className="text-xs font-medium text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Đã Check-in</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
            {stats.checkedIn}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-sky-200/80 shadow-2xs">
          <div className="text-xs font-medium text-sky-700 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Có giờ Check-in LT</span>
          </div>
          <div className="text-2xl font-extrabold text-sky-700 mt-1 tabular-nums">
            {stats.hasLt}
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-indigo-200/80 shadow-2xs">
          <div className="text-xs font-medium text-indigo-700 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Có giờ Check-in TH</span>
          </div>
          <div className="text-2xl font-extrabold text-indigo-700 mt-1 tabular-nums">
            {stats.hasTh}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded-xl border border-amber-200/80 shadow-2xs">
          <div className="text-xs font-medium text-amber-700 flex items-center gap-1">
            <UserX className="w-3.5 h-3.5" />
            <span>Chưa Check-in (Vắng)</span>
          </div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">
            {stats.absent}
          </div>
        </div>
      </div>

      {/* Bảng Tra cứu Lịch sử Check-in */}
      <div className="bg-white rounded-xl border border-slate-200/85 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3.5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center bg-slate-200/75 p-1 rounded-lg border border-slate-200/80 gap-1">
                <button
                  type="button"
                  onClick={() => setViewMode("SUMMARY")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
                    viewMode === "SUMMARY"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>Tổng hợp theo Học viên ({filteredRows.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("EVENTS")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
                    viewMode === "EVENTS"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Nhật ký từng lượt quét ({filteredEvents.length})</span>
                </button>
              </div>

              <div className="inline-flex items-center bg-slate-200/75 p-1 rounded-lg border border-slate-200/80 gap-1">
                {(
                  [
                    { id: "ALL", label: "Tất cả" },
                    { id: "OTO_DP", label: "Ô tô ĐP" },
                    { id: "OTO_TT", label: "Ô tô TT" },
                    { id: "MOTO", label: "Mô tô" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSchoolMode(m.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                      schoolMode === m.id
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white border border-slate-200/90 rounded-lg px-2.5 h-9">
                <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <select
                  value={selectedExamDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="bg-transparent text-xs sm:text-sm font-bold text-slate-800 focus:outline-none max-w-[290px] truncate"
                >
                  {dateOptions.length === 0 && <option value="">Chưa có kỳ thi</option>}
                  {dateOptions.map((opt) => (
                    <option key={opt.iso} value={opt.iso}>
                      {toDmyDash(opt.iso) || opt.iso} — {opt.title}
                      {opt.archivedTotal > 0
                        ? ` [Lưu DB: ${opt.archivedCheckedIn}/${opt.archivedTotal} HV]`
                        : " [Chưa có Check-in]"}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                disabled={filteredRows.length === 0}
                className="bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50 h-9 font-semibold"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Xuất Excel Đối soát</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/75">
            <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm SBD, Họ tên, CCCD, Giáo viên..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-white border border-slate-200/90 text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              />
            </div>

            <select
              value={attendanceFilter}
              onChange={(e) => setAttendanceFilter(e.target.value as any)}
              className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-medium text-slate-700"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="CHECKED_IN">Đã Check-in</option>
              <option value="ABSENT">Chưa Check-in (Vắng)</option>
              <option value="HAS_LT">Đã Check-in Lý thuyết</option>
              <option value="HAS_TH">Đã Check-in Thực hành</option>
            </select>

            <select
              value={selectedGv}
              onChange={(e) => setSelectedGv(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-medium text-slate-700 max-w-[220px] truncate"
            >
              <option value="">Tất cả Giáo viên</option>
              {teachers.map((gv) => (
                <option key={gv} value={gv}>
                  {gv}
                </option>
              ))}
            </select>
          </div>
        </div>

        {viewMode === "SUMMARY" ? (
          <div className="max-h-[70dvh] overflow-auto bg-white">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="p-3.5 text-center w-14">STT</th>
                  <th className="p-3.5 text-center w-20">SBD</th>
                  <th className="p-3.5">Họ và Tên (CCCD)</th>
                  <th className="p-3.5 text-center">Hạng</th>
                  <th className="p-3.5">Trường / Giáo Viên</th>
                  <th className="p-3.5">Nội dung SH</th>
                  <th className="p-3.5 text-center border-l border-slate-200/80">
                    Thời điểm Check-in LT
                  </th>
                  <th className="p-3.5 text-center border-r border-slate-200/80">
                    Thời điểm Check-in TH
                  </th>
                  <th className="p-3.5 text-center">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="p-10 text-center text-slate-400 text-xs font-medium">
                      Đang tải lịch sử Check-in từ SQL Server...
                    </td>
                  </tr>
                ) : filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-10 text-center text-slate-400 text-sm">
                      Không có dữ liệu Check-in cho bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r, idx) => {
                    const subj = parseNdshSubjects(r.ndsh, r.hang);
                    return (
                      <tr key={r.cccd || idx} className="hover:bg-indigo-50/25 transition-colors">
                        <td className="p-3.5 text-center text-slate-500 tabular-nums">
                          {r.stt || idx + 1}
                        </td>
                        <td className="p-3.5 text-center font-extrabold text-indigo-700 tabular-nums">
                          {r.sbd || "-"}
                        </td>
                        <td className="p-3.5">
                          <div className="font-bold text-slate-800">{r.name}</div>
                          <div className="text-xs font-mono text-slate-500 tabular-nums">
                            {r.cccd} {r.dob ? `• ${r.dob}` : ""}
                          </div>
                        </td>
                        <td className="p-3.5 text-center">
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold">
                            {r.hang || "-"}
                          </span>
                        </td>
                        <td className="p-3.5">
                          <div className="font-medium text-slate-800">{r.gv || "-"}</div>
                          <div className="text-xs text-slate-500">{r.school || "-"}</div>
                        </td>
                        <td className="p-3.5 text-slate-700 font-medium">{r.ndsh || "-"}</td>
                        <td className="p-3.5 text-center border-l border-slate-100 tabular-nums">
                          {!subj.hasLT && !r.lt_scan_time ? (
                            <span className="text-xs italic text-slate-300">Miễn LT</span>
                          ) : r.lt_scan_time ? (
                            <div className="inline-flex flex-col items-center">
                              <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200/80 text-xs font-bold">
                                Quét: {r.lt_scan_time}
                              </span>
                              {(r.lt_approve_time || r.lt_down_time) && (
                                <span className="text-[10.5px] text-slate-500 mt-0.5">
                                  {r.lt_approve_time ? `Duyệt: ${r.lt_approve_time}` : ""}
                                  {r.lt_approve_time && r.lt_down_time ? " • " : ""}
                                  {r.lt_down_time ? `Ra: ${r.lt_down_time}` : ""}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                        <td className="p-3.5 text-center border-r border-slate-100 tabular-nums">
                          {!subj.hasTH && !r.th_scan_time ? (
                            <span className="text-xs italic text-slate-300">Miễn TH</span>
                          ) : r.th_scan_time ? (
                            <div className="inline-flex flex-col items-center">
                              <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-xs font-bold">
                                Quét: {r.th_scan_time}
                              </span>
                              {r.th_approve_time && (
                                <span className="text-[10.5px] text-slate-500 mt-0.5">
                                  Duyệt: {r.th_approve_time}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                        <td className="p-3.5 text-center">
                          {r.has_checked_in ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Đã Check-in
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80 text-xs font-bold">
                              <UserX className="w-3.5 h-3.5" />
                              Chưa Check-in
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="max-h-[70dvh] overflow-auto bg-white">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="p-3.5 text-center w-14">#</th>
                  <th className="p-3.5 text-center">Thời điểm quét</th>
                  <th className="p-3.5 text-center">Cửa / Loại</th>
                  <th className="p-3.5 text-center">SBD</th>
                  <th className="p-3.5">Họ và Tên (CCCD)</th>
                  <th className="p-3.5 text-center">Hạng</th>
                  <th className="p-3.5">Giáo Viên</th>
                  <th className="p-3.5 text-center">Xác nhận (Admin Check)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-slate-400 text-sm">
                      Chưa có lượt quét chi tiết nào trong đợt này.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((ev, idx) => (
                    <tr key={ev.id || idx} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="p-3.5 text-center text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="p-3.5 text-center font-extrabold text-slate-900 tabular-nums">
                        {ev.scan_time}
                      </td>
                      <td className="p-3.5 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-bold border ${
                            ev.room_group === "TH"
                              ? "bg-indigo-50 text-indigo-700 border-indigo-200/80"
                              : "bg-sky-50 text-sky-700 border-sky-200/80"
                          }`}
                        >
                          {ev.loai}
                        </span>
                      </td>
                      <td className="p-3.5 text-center font-bold text-indigo-700 tabular-nums">
                        {ev.sbd || "-"}
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-800">{ev.name}</div>
                        <div className="text-xs font-mono text-slate-500 tabular-nums">
                          {ev.cccd}
                        </div>
                      </td>
                      <td className="p-3.5 text-center font-bold text-slate-700">
                        {ev.hang || "-"}
                      </td>
                      <td className="p-3.5 text-slate-600">{ev.gv || "-"}</td>
                      <td className="p-3.5 text-center tabular-nums">
                        {ev.approve_status ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-bold">
                            {ev.approve_status}
                            {ev.approve_time ? ` (${ev.approve_time})` : ""}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal gán / đổi Ngày thi quy chiếu cho đợt Check-in đã lưu */}
      {showReassignModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowReassignModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Gán sang Ngày thi Sát hạch khác
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowReassignModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <p className="text-xs text-slate-600">
                Đang chuyển toàn bộ dữ liệu Check-in của đợt{" "}
                <strong>{toDmyDash(selectedExamDate) || selectedExamDate}</strong> sang ngày thi Sát
                hạch đích:
              </p>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Chọn từ Lịch thi Sát hạch hoặc nhập ngày (YYYY-MM-DD)
                </label>
                <select
                  value={reassignTargetDate}
                  onChange={(e) => setReassignTargetDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium text-slate-800"
                >
                  {schedules.map((s) => {
                    const iso = normalizeTestingDateVariants(s.exam_date).iso;
                    return (
                      <option key={s.id} value={iso}>
                        {toDmyDash(iso) || iso} — {s.title}
                      </option>
                    );
                  })}
                </select>
                <input
                  type="date"
                  value={reassignTargetDate}
                  onChange={(e) => setReassignTargetDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium text-slate-800"
                />
              </div>
            </div>
            <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowReassignModal(false)}
                className="bg-white"
              >
                Hủy
              </Button>
              <Button
                type="button"
                onClick={handleReassignExamDate}
                disabled={reassigning || !reassignTargetDate}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
              >
                {reassigning ? "Đang chuyển..." : "Xác nhận chuyển Ngày thi"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
