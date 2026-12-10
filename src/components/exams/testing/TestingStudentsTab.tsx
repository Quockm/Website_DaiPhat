"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Users,
  FileSpreadsheet,
  Trash2,
  CheckCircle2,
  Upload,
  CloudUpload,
  X,
  Search,
  RefreshCw,
} from "lucide-react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import {
  getTestingStudents,
  unassignTestingExamDate,
  importTestingExcelRows,
} from "@/actions/testing/students.actions";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { toDmyDash } from "@/lib/date-utils";
import {
  isMotoTestingClass,
  isSameTestingDate,
  normalizeTestingDateVariants,
} from "@/lib/testing-logic";

export function TestingStudentsTab() {
  const [students, setStudents] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterDate, setFilterDate] = useState<string>("");
  const [examMode, setExamMode] = useState<"OTO" | "MOTO">("OTO");

  const [searchTerm, setSearchTerm] = useState("");
  const [filterHang, setFilterHang] = useState("");
  const [syncing, setSyncing] = useState(false);

  const [showImportModal, setShowImportModal] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importTargetDate, setImportTargetDate] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadData = async () => {
    setLoading(true);
    const [resStudents, resSchedules] = await Promise.all([
      getTestingStudents(),
      getExamSchedules("SH"),
    ]);
    if (resStudents.success) {
      setStudents(resStudents.data || []);
    } else {
      alert("Lỗi tải học viên: " + resStudents.error);
    }
    if (resSchedules.success) {
      setSchedules(resSchedules.data || []);
    }
    setLoading(false);
  };

  const handleUnassign = async (cccd: string) => {
    if (
      !confirm(
        "Bạn có chắc muốn hủy lịch thi của học viên này? Học viên sẽ được đưa về Phòng chờ Xét duyệt."
      )
    ) {
      return;
    }

    const res = await unassignTestingExamDate(cccd);
    if (res.success) {
      alert("Đã hủy lịch thi thành công!");
      loadData();
    } else {
      alert("Lỗi khi hủy lịch: " + res.error);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const assignedStudents = useMemo(
    () => students.filter((st) => st.exam_date && String(st.exam_date).trim() !== ""),
    [students]
  );

  // Gom ngày thi chuẩn ISO để không bị tách đôi DD-MM-YYYY và YYYY-MM-DD
  const examDates = useMemo(() => {
    const map = new Map<string, string>();
    for (const sch of schedules) {
      const iso = normalizeTestingDateVariants(sch.exam_date).iso;
      if (iso && !map.has(iso)) map.set(iso, iso);
    }
    for (const st of assignedStudents) {
      const iso = normalizeTestingDateVariants(st.exam_date).iso;
      if (iso && !map.has(iso)) map.set(iso, iso);
    }
    return Array.from(map.values()).sort((a, b) => b.localeCompare(a, "vi"));
  }, [schedules, assignedStudents]);

  useEffect(() => {
    if (!filterDate && examDates.length > 0) {
      // Ưu tiên chọn ngày có học viên đang gán
      const assignedIsoSet = new Set(
        assignedStudents.map((s) => normalizeTestingDateVariants(s.exam_date).iso)
      );
      const firstWithStudents = examDates.find((d) => assignedIsoSet.has(d)) || examDates[0];
      setFilterDate(firstWithStudents);
      setImportTargetDate(firstWithStudents);
    }
  }, [examDates, assignedStudents, filterDate]);

  const filteredStudents = useMemo(() => {
    return assignedStudents.filter((s) => {
      const isMoto = isMotoTestingClass(s.hang);
      if (examMode === "MOTO" && !isMoto) return false;
      if (examMode === "OTO" && isMoto) return false;
      if (filterDate && !isSameTestingDate(s.exam_date, filterDate)) return false;
      if (filterHang && s.hang !== filterHang) return false;
      if (searchTerm) {
        const lower = searchTerm.toLowerCase();
        const hit =
          s.name?.toLowerCase().includes(lower) ||
          s.cccd?.toLowerCase().includes(lower) ||
          s.sbd?.toString().toLowerCase().includes(lower) ||
          s.gv?.toLowerCase().includes(lower) ||
          s.school?.toLowerCase().includes(lower);
        if (!hit) return false;
      }
      return true;
    });
  }, [assignedStudents, examMode, filterDate, filterHang, searchTerm]);

  const handleExportExcel = () => {
    if (filteredStudents.length === 0) {
      alert("Không có học viên nào để xuất Excel!");
      return;
    }
    const rows = filteredStudents.map((st, idx) => ({
      STT: st.stt || idx + 1,
      SBD: st.sbd || "",
      CCCD: st.cccd || "",
      "Họ và Tên": st.name || "",
      "Ngày Sinh": toDmyDash(st.dob) || st.dob || "",
      Hạng: st.hang || "",
      "Nội dung SH": st.ndsh || "",
      "Giáo Viên": st.gv || "",
      Trường: st.school || "",
      "Ghép / PET": st.ghep || st.pet || "",
      "Ghi Chú": st.note || "",
      "Ngày Thi": toDmyDash(st.exam_date) || st.exam_date || "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DS_Du_Thi_SH");
    XLSX.writeFile(
      wb,
      `Danh_Sach_Du_Thi_SH_${examMode}_${toDmyDash(filterDate) || filterDate || "TatCa"}.xlsx`
    );
  };

  const handleImportExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows: any[][] = XLSX.utils.sheet_to_json(ws, {
        header: 1,
        raw: false,
        defval: "",
      });

      let headerIdx = 0;
      for (let i = 0; i < Math.min(15, rawRows.length); i++) {
        const joined = (rawRows[i] || [])
          .map((c) => String(c || "").toUpperCase())
          .join(" ");
        if (
          joined.includes("CCCD") ||
          joined.includes("CMND") ||
          joined.includes("CHỨNG MINH") ||
          joined.includes("SBD")
        ) {
          headerIdx = i;
          break;
        }
      }

      const headers = (rawRows[headerIdx] || []).map((h) =>
        String(h || "").toUpperCase().trim()
      );
      const findCol = (preds: string[]) =>
        headers.findIndex((h) => preds.some((p) => h.includes(p)));

      const iStt = findCol(["STT"]);
      const iSbd = findCol(["SBD", "SỐ BÁO DANH", "SO BAO DANH", "BÁO DANH"]);
      const iName = headers.findIndex(
        (h) =>
          (h.includes("HỌ TÊN") || h.includes("HỌ VÀ TÊN") || h.includes("TÊN")) &&
          !h.includes("TRƯỜNG")
      );
      const iDob = findCol(["NGÀY SINH", "SINH", "NS"]);
      const iCccd = findCol(["CCCD", "CMND", "CHỨNG MINH", "CĂN CƯỚC"]);
      const iHang = findCol(["HẠNG", "HANG"]);
      const iNdsh = findCol(["NĐSH", "NDSH", "NỘI DUNG", "NOI DUNG"]);
      const iSchool = findCol(["TRƯỜNG", "TRUONG"]);
      const iGv = findCol(["GV", "GIÁO VIÊN", "GIAO VIEN"]);
      const iGhep = findCol(["GHÉP", "GHEP"]);
      const iPet = findCol(["PET", "GPLX"]);
      const iNote = findCol(["GHI CHÚ", "GHI CHU", "NOTE"]);
      const iExamDate = findCol(["NGÀY THI", "NGAY THI", "NGÀY SH"]);
      const iMaDk = findCol(["MÃ ĐK", "MA DK", "MÃ HỌC VIÊN"]);

      const parsed: any[] = [];
      for (let i = headerIdx + 1; i < rawRows.length; i++) {
        const r = rawRows[i];
        if (!r || r.length === 0) continue;
        const cccd = iCccd !== -1 ? String(r[iCccd] || "").trim() : "";
        if (!cccd) continue;

        parsed.push({
          stt: iStt !== -1 ? r[iStt] : "",
          sbd: iSbd !== -1 ? r[iSbd] : "",
          name: iName !== -1 ? r[iName] : "",
          dob: iDob !== -1 ? r[iDob] : "",
          cccd,
          hang: iHang !== -1 ? r[iHang] : "",
          ndsh: iNdsh !== -1 ? r[iNdsh] : "",
          school: iSchool !== -1 ? r[iSchool] : "",
          gv: iGv !== -1 ? r[iGv] : "",
          ghep: iGhep !== -1 ? r[iGhep] : "",
          pet: iPet !== -1 ? r[iPet] : "",
          note: iNote !== -1 ? r[iNote] : "",
          ma_dk: iMaDk !== -1 ? r[iMaDk] : "",
          exam_date:
            iExamDate !== -1 && r[iExamDate]
              ? r[iExamDate]
              : importTargetDate || filterDate,
        });
      }

      if (parsed.length === 0) {
        alert("Không đọc được học viên nào có cột CCCD/CMND hợp lệ trong file Excel!");
        return;
      }

      const res = await importTestingExcelRows(parsed, importTargetDate || filterDate);
      if (res.success) {
        alert(res.message);
        setShowImportModal(false);
        await loadData();
      } else {
        alert("Lỗi import: " + res.error);
      }
    } catch (err: any) {
      alert("Lỗi đọc file Excel: " + err?.message);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSyncToSheet = async () => {
    const clearCheckin = confirm(
      "Bạn có muốn làm mới luôn tab CHECK_IN trên Google Sheet DEMO1 cho kỳ thi mới không?\n\n(Hệ thống sẽ TỰ ĐỘNG sao lưu toàn bộ giờ Check-in cũ trên DEMO1 xuống CSDL trước khi làm mới)."
    );
    setSyncing(true);
    try {
      const res = await fetch("/api/testing/gs-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examDate: filterDate || undefined,
          clear_checkin: clearCheckin,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || "Đồng bộ thất bại");
      alert(data.message || "Đã đồng bộ lên Google Sheet DEMO1!");
    } catch (err: any) {
      alert("Lỗi đồng bộ Google Sheet: " + err?.message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
      <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3.5">
        <div className="flex flex-wrap sm:flex-nowrap justify-between items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
              <Users className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
              Danh sách Học viên Dự thi Sát hạch
            </h2>
            <span className="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap shrink-0 tabular-nums">
              {filteredStudents.length} HV
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center bg-slate-200/70 p-1 rounded-lg border border-slate-200/80 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setExamMode("OTO");
                  setFilterHang("");
                }}
                className={`px-3 py-1 text-xs sm:text-[13px] font-bold rounded-md transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  examMode === "OTO"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Ô tô
              </button>
              <button
                type="button"
                onClick={() => {
                  setExamMode("MOTO");
                  setFilterHang("");
                }}
                className={`px-3 py-1 text-xs sm:text-[13px] font-bold rounded-md transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  examMode === "MOTO"
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Mô tô (A1, A)
              </button>
            </div>
            <Button
              onClick={loadData}
              variant="outline"
              size="sm"
              disabled={loading}
              className="bg-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />
              <span>Tải lại</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-3 border-t border-slate-200/75 min-w-0">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[160px] sm:max-w-[250px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm tên, SBD, CCCD, GV..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-9 pr-3 rounded-lg border border-slate-200/90 bg-white w-full text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              />
            </div>
            <select
              className="h-9 px-2.5 rounded-lg border border-slate-200/90 bg-white w-full sm:w-32 text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 shrink-0"
              value={filterHang}
              onChange={(e) => setFilterHang(e.target.value)}
            >
              <option value="">Tất cả hạng</option>
              {examMode === "MOTO" ? (
                <>
                  <option value="A1">Hạng A1</option>
                  <option value="A1m">Hạng A1m</option>
                  <option value="A">Hạng A</option>
                  <option value="Am">Hạng Am</option>
                </>
              ) : (
                <>
                  <option value="B">Hạng B</option>
                  <option value="B.01">Hạng B.01</option>
                  <option value="B-TD">Hạng B-TD</option>
                  <option value="B-SS">Hạng B-SS</option>
                  <option value="C1">Hạng C1</option>
                  <option value="C">Hạng C</option>
                  <option value="D2">Hạng D2</option>
                  <option value="D">Hạng D</option>
                </>
              )}
            </select>
            <select
              className="h-9 px-2.5 rounded-lg border border-slate-200/90 bg-white min-w-0 w-full sm:w-56 max-w-[260px] truncate text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
            >
              <option value="">Tất cả ngày thi</option>
              {examDates.map((date) => {
                const scheduleInfo = schedules.find((s) =>
                  isSameTestingDate(s.exam_date, date)
                );
                const dmy = toDmyDash(String(date)) || String(date);
                return (
                  <option key={String(date)} value={String(date)}>
                    {dmy} {scheduleInfo?.title ? `— ${scheduleInfo.title}` : ""}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setImportTargetDate(filterDate || (schedules[0]?.exam_date ?? ""));
                setShowImportModal(true);
              }}
              className="bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold h-9"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Nhập SBD / Excel</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSyncToSheet}
              disabled={syncing}
              className="bg-white border-sky-200 text-sky-700 hover:bg-sky-50 font-semibold h-9"
            >
              <CloudUpload className="w-3.5 h-3.5 shrink-0" />
              <span>{syncing ? "Đang đồng bộ..." : "Đẩy lên DEMO1"}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleExportExcel}
              className="bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600/10 font-semibold h-9"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Xuất Excel</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="max-h-[72dvh] overflow-auto bg-white">
        <table className="w-full text-sm text-left">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
            <tr>
              <th className="px-3.5 py-3.5 w-14 text-center whitespace-nowrap">STT</th>
              <th className="px-3.5 py-3.5 w-20 text-center whitespace-nowrap">SBD</th>
              <th className="px-3.5 py-3.5 whitespace-nowrap">CCCD</th>
              <th className="px-3.5 py-3.5">Họ và tên</th>
              <th className="px-3.5 py-3.5 whitespace-nowrap">Ngày sinh</th>
              <th className="px-3.5 py-3.5 text-center whitespace-nowrap">Hạng</th>
              <th className="px-3.5 py-3.5 whitespace-nowrap">Nội dung SH</th>
              <th className="px-3.5 py-3.5">Giáo viên</th>
              <th className="px-3.5 py-3.5">Trường</th>
              <th className="px-3.5 py-3.5 text-center whitespace-nowrap">Loại</th>
              <th className="px-3.5 py-3.5 text-center whitespace-nowrap">Đ.Kiện</th>
              <th className="px-3.5 py-3.5 text-center whitespace-nowrap w-20">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={12} className="text-center py-10 text-slate-400 text-xs font-medium">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : filteredStudents.length === 0 ? (
              <tr>
                <td colSpan={12} className="text-center py-10 text-slate-400 text-sm">
                  Chưa có dữ liệu học viên trong kỳ thi đang chọn.
                </td>
              </tr>
            ) : (
              filteredStudents.map((st, i) => {
                const isRetake =
                  Boolean(st.is_retake) ||
                  (st.ndsh || "").toLowerCase().includes("lại") ||
                  (st.ndsh || "").toLowerCase().includes("vắng") ||
                  (st.ndsh || "").toLowerCase().includes("rớt");
                return (
                  <tr key={st.cccd} className="hover:bg-indigo-50/25 transition-colors">
                    <td className="px-3.5 py-3 font-medium text-slate-500 text-center whitespace-nowrap tabular-nums">
                      {st.stt || i + 1}
                    </td>
                    <td className="px-3.5 py-3 font-bold text-indigo-700 text-center whitespace-nowrap tabular-nums">
                      {st.sbd || "-"}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                      {st.cccd}
                    </td>
                    <td className="px-3.5 py-3 font-bold text-slate-800">{st.name}</td>
                    <td className="px-3.5 py-3 text-slate-600 whitespace-nowrap tabular-nums">
                      {toDmyDash(st.dob) || st.dob || "-"}
                    </td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold whitespace-nowrap">
                        {st.hang || "-"}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-slate-700 whitespace-nowrap">
                      {st.ndsh || "-"}
                    </td>
                    <td className="px-3.5 py-3 text-slate-600">{st.gv || "-"}</td>
                    <td className="px-3.5 py-3 text-slate-600 text-xs">{st.school || "-"}</td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      {isRetake ? (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap">
                          Thi lại
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-700 whitespace-nowrap">
                          Mới
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto" />
                    </td>
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleUnassign(st.cccd)}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                        title="Hủy lịch thi"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showImportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowImportModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  Nhập / Cập nhật SBD &amp; DS dự thi
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 bg-white space-y-4 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Ngày thi mặc định (nếu file Excel không có cột Ngày thi)
                </label>
                <select
                  value={importTargetDate}
                  onChange={(e) => setImportTargetDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                >
                  <option value="">-- Giữ nguyên ngày thi trong DB / Excel --</option>
                  {schedules.map((s) => (
                    <option key={s.id} value={s.exam_date}>
                      {toDmyDash(s.exam_date) || s.exam_date} — {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 space-y-1">
                <p className="font-bold text-slate-700">
                  Các cột được tự động nhận diện theo tiêu đề:
                </p>
                <p>
                  STT, SBD (Số báo danh), CCCD/CMND, Họ Tên, Ngày Sinh, Hạng, NĐSH (Nội dung SH),
                  Trường, GV, Ghép, PET, Ghi Chú, Ngày Thi.
                </p>
              </div>

              <label
                className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl p-6 cursor-pointer transition-colors ${
                  importing
                    ? "border-slate-300 bg-slate-100 text-slate-400 cursor-wait"
                    : "border-indigo-200 bg-indigo-50/30 hover:bg-indigo-50/70 text-indigo-700"
                }`}
              >
                <FileSpreadsheet className="w-8 h-8" />
                <span className="font-bold text-sm">
                  {importing
                    ? "Đang đọc và cập nhật vào SQL Server..."
                    : "Chọn file Excel (.xlsx, .xls)"}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleImportExcelFile}
                  disabled={importing}
                  className="hidden"
                />
              </label>
            </div>

            <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowImportModal(false)}
                className="bg-white"
              >
                Đóng
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
