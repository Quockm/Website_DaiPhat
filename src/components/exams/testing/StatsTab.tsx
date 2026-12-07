"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  BarChart3,
  Users,
  Search,
  Download,
  FileSpreadsheet,
  ListOrdered,
  Trash2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import * as XLSX from "xlsx";
import {
  getExamSchedules,
  saveKqshResults,
  getKqshResults,
  deleteKqshResults,
  reprocessScheduleKqsh,
} from "@/actions/exam-schedules.actions";
import { toDmyDash } from "@/lib/date-utils";
import { evaluateKqshOutcome } from "@/lib/testing-logic";
import { parseKqshWorkbookBuffer } from "@/lib/kqsh-excel-parser";

export function StatsTab() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [students, setStudents] = useState<any[]>([]);
  const [hasKqshFile, setHasKqshFile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [teachers, setTeachers] = useState<string[]>([]);
  const [selectedGv, setSelectedGv] = useState("");
  const [uploading, setUploading] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [bannerMsg, setBannerMsg] = useState("");
  const [sortConfig, setSortConfig] = useState<{
    key: string;
    direction: "asc" | "desc";
  } | null>(null);
  const [showFailDetails, setShowFailDetails] = useState(false);
  const [showTeacherStats, setShowTeacherStats] = useState(true);

  const handleSort = (key: string) => {
    let direction: "asc" | "desc" = "desc";
    if (sortConfig && sortConfig.key === key && sortConfig.direction === "desc") {
      direction = "asc";
    }
    setSortConfig({ key, direction });
  };

  useEffect(() => {
    async function fetchSchedules() {
      const res = await getExamSchedules("SH");
      if (res.success && res.data) {
        setSchedules(res.data);
        if (res.data.length > 0) {
          setSelectedScheduleId(res.data[0].id.toString());
        }
      }
    }
    fetchSchedules();
  }, []);

  const fetchResults = async () => {
    if (!selectedScheduleId) return;
    setLoading(true);
    const res = await getKqshResults(Number(selectedScheduleId));
    if (res.success && res.data) {
      setStudents(res.data);
      setHasKqshFile(Boolean((res as any).hasKqshFile));
      const distinctGV = Array.from(
        new Set(res.data.map((s: any) => s.gv).filter(Boolean))
      ) as string[];
      setTeachers(distinctGV);
    } else {
      setStudents([]);
      setHasKqshFile(false);
      setTeachers([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchResults();
  }, [selectedScheduleId]);

  const handleDeleteResults = async () => {
    if (!selectedScheduleId) return;
    const confirmDelete = confirm(
      "Bạn có chắc chắn muốn xóa toàn bộ dữ liệu Kết Quả Sát Hạch của kỳ này không?"
    );
    if (!confirmDelete) return;

    setLoading(true);
    const res = await deleteKqshResults(Number(selectedScheduleId));
    if (res.success) {
      setBannerMsg("");
      alert("Đã xóa dữ liệu Kết Quả Sát Hạch thành công!");
      await fetchResults();
    } else {
      alert("Xóa thất bại: " + res.error);
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!selectedScheduleId) {
      alert("Vui lòng chọn một Kỳ Sát Hạch trước khi upload!");
      return;
    }

    setUploading(true);
    try {
      const sched = schedules.find((s) => s.id.toString() === selectedScheduleId);
      const buffer = await file.arrayBuffer();
      const mappedStudents = parseKqshWorkbookBuffer(buffer, sched?.exam_date);

      const apiRes = await fetch("/api/testing/kqsh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          scheduleId: Number(selectedScheduleId),
          results: mappedStudents,
        }),
      });
      const res = await apiRes.json();
      if (res.success) {
        setBannerMsg(res.message || "Lưu kết quả sát hạch thành công!");
        await fetchResults();
      } else {
        alert("Lưu kết quả thất bại: " + res.error);
      }
    } catch (err: any) {
      console.error(err);
      alert("Lỗi đọc file Excel KQSH: " + (err?.message || err));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleReprocess = async () => {
    if (!selectedScheduleId) return;
    setReprocessing(true);
    try {
      const res = await reprocessScheduleKqsh(Number(selectedScheduleId));
      if (res.success) {
        setBannerMsg(res.message || "Đã đồng bộ lại Ngày đạt & Kho VR SH!");
        await fetchResults();
      } else {
        alert(res.error || "Đồng bộ thất bại");
      }
    } finally {
      setReprocessing(false);
    }
  };

  const enrichedStudents = useMemo(
    () =>
      students.map((s) => ({
        ...s,
        _eval: evaluateKqshOutcome(s),
      })),
    [students]
  );

  const filteredStudents = useMemo(() => {
    return enrichedStudents.filter((s) => {
      const term = search.trim().toLowerCase();
      const matchSearch =
        term === "" ||
        s.name?.toLowerCase().includes(term) ||
        s.sbd?.toString().toLowerCase().includes(term) ||
        s.cccd?.toString().toLowerCase().includes(term);
      const matchGv = selectedGv ? s.gv === selectedGv : true;
      return matchSearch && matchGv;
    });
  }, [enrichedStudents, search, selectedGv]);

  const { total, pass, fail, absent } = useMemo(() => {
    let pass = 0;
    let fail = 0;
    let absent = 0;
    filteredStudents.forEach((s) => {
      if (s._eval.status === "ĐẠT") pass++;
      else if (s._eval.status === "RỚT") fail++;
      else if (s._eval.status === "VẮNG") absent++;
    });
    return { total: filteredStudents.length, pass, fail, absent };
  }, [filteredStudents]);

  const passRate = total > 0 ? Math.round((pass / total) * 100) : 0;

  const teacherStats = useMemo(() => {
    const stats: Record<string, any> = {};

    enrichedStudents.forEach((s) => {
      const gv = s.gv || "Chưa phân bổ";
      if (!stats[gv]) {
        stats[gv] = {
          gv,
          total: 0,
          pass: 0,
          fail: 0,
          absent: 0,
          tRate: 0,
          fRate: 0,
          aRate: 0,
          failLt: 0,
          failHinh: 0,
          failDuong: 0,
        };
      }
      stats[gv].total++;
      const ev = s._eval;
      if (ev.status === "ĐẠT") stats[gv].pass++;
      else if (ev.status === "RỚT") {
        stats[gv].fail++;
        if (ev.ltState === "FAIL") stats[gv].failLt++;
        if (ev.hinhState === "FAIL") stats[gv].failHinh++;
        if (ev.duongState === "FAIL") stats[gv].failDuong++;
      } else if (ev.status === "VẮNG") {
        stats[gv].absent++;
      }
    });

    const result = Object.values(stats).map((stat) => {
      stat.tRate = stat.total > 0 ? (stat.pass / stat.total) * 100 : 0;
      stat.fRate = stat.total > 0 ? (stat.fail / stat.total) * 100 : 0;
      stat.aRate = stat.total > 0 ? (stat.absent / stat.total) * 100 : 0;
      return stat;
    });

    if (sortConfig) {
      result.sort((a, b) => {
        const valA = a[sortConfig.key];
        const valB = b[sortConfig.key];
        if (typeof valA === "string" && typeof valB === "string") {
          return sortConfig.direction === "asc"
            ? valA.localeCompare(valB, "vi")
            : valB.localeCompare(valA, "vi");
        }
        return sortConfig.direction === "asc" ? valA - valB : valB - valA;
      });
    } else {
      result.sort((a, b) => b.total - a.total);
    }

    return result;
  }, [enrichedStudents, sortConfig]);

  const exportTeacherStatsToExcel = () => {
    if (teacherStats.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(
      teacherStats.map((s: any) => ({
        "Giáo Viên": s.gv,
        "Tổng HV": s.total,
        Đậu: s.pass,
        "Trượt (Tổng)": s.fail,
        "Rớt LT": s.failLt,
        "Rớt Hình": s.failHinh,
        "Rớt Đường": s.failDuong,
        Vắng: s.absent,
        "Tỷ lệ Đậu (%)": Math.round(s.tRate),
        "Tỷ lệ Rớt (%)": Math.round(s.fRate),
        "Tỷ lệ Vắng (%)": Math.round(s.aRate),
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "ThongKeGV");
    XLSX.writeFile(wb, `Thong_Ke_Giao_Vien_KySH_${selectedScheduleId}.xlsx`);
  };

  const exportStudentStatsToExcel = () => {
    if (filteredStudents.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(
      filteredStudents.map((s: any, idx: number) => ({
        STT: s.stt || idx + 1,
        SBD: s.sbd,
        "Họ Tên": s.name,
        CCCD: s.cccd,
        "Giáo Viên": s.gv,
        Hạng: s.hang,
        "Nội dung thi": s.ndsh,
        "Ngày Thi": toDmyDash(s.exam_date) || s.exam_date,
        "Điểm LT": s.score_lt,
        "KQ LT": s.result_lt,
        "Điểm Hình": s.score_hinh,
        "KQ Hình": s.result_hinh,
        "Điểm Đường": s.score_duong,
        "KQ Đường": s.result_duong,
        "Tình Trạng": s._eval.status || "Chưa có KQ",
        "Ngày Đạt SH":
          s._eval.status === "ĐẠT"
            ? toDmyDash(s.passed_exam_date || s.exam_date) || s.exam_date
            : "",
        "Ghi Chú VR SH":
          s._eval.status === "VẮNG" || s._eval.status === "RỚT"
            ? `${s._eval.failureSummary} (${s._eval.recommendedRetakeNdsh})`
            : "",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "ChiTietHV");
    XLSX.writeFile(wb, `Chi_Tiet_Hoc_Vien_KySH_${selectedScheduleId}.xlsx`);
  };

  const renderScoreCell = (student: any, scoreProp: string, resultProp: string) => {
    const score = (student[scoreProp] || "").toString().trim();
    const resultText = (student[resultProp] || "").toString().trim();
    if (!score && !resultText) return <span className="text-slate-400 italic text-xs">-</span>;
    if (score.toLowerCase() === "x" && resultText.toLowerCase() === "x") {
      return <span className="text-slate-300 italic text-xs">Chưa dự</span>;
    }

    const t = resultText.toLowerCase();
    let label = resultText;
    let colorClass = "text-slate-600 font-semibold";
    if (t.includes("vắng")) {
      label = "VẮNG";
      colorClass = "text-amber-600 font-bold";
    } else if (t.includes("rớt") || t.includes("trượt") || t.includes("không")) {
      label = "RỚT";
      colorClass = "text-rose-600 font-bold";
    } else if (t.includes("đạt")) {
      label = "ĐẠT";
      colorClass = "text-emerald-600 font-bold";
    }

    return (
      <div className="inline-flex items-center gap-1.5 tabular-nums">
        {score && score.toLowerCase() !== "x" && (
          <span className="font-bold text-slate-800">{score}</span>
        )}
        <span className={colorClass}>{label}</span>
      </div>
    );
  };

  return (
    <div className="space-y-5 min-w-0">
      {bannerMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{bannerMsg}</span>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
              <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="truncate">Thống Kê Kết Quả Sát Hạch Theo Kỳ &amp; Giáo Viên</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2 shrink-0 min-w-0">
            <select
              className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 font-semibold text-slate-700 min-w-0 w-full sm:w-64 max-w-[280px] truncate"
              value={selectedScheduleId}
              onChange={(e) => {
                setSelectedScheduleId(e.target.value);
                setBannerMsg("");
              }}
            >
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {toDmyDash(s.exam_date) || s.exam_date} — {s.title}
                </option>
              ))}
            </select>

            {hasKqshFile && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleReprocess}
                disabled={reprocessing}
                className="h-9 bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50 font-semibold"
              >
                <RotateCcw
                  className={`w-3.5 h-3.5 shrink-0 ${reprocessing ? "animate-spin" : ""}`}
                />
                <span>{reprocessing ? "Đang đồng bộ..." : "Đồng bộ Đạt & VR"}</span>
              </Button>
            )}

            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteResults}
              disabled={loading || uploading || !hasKqshFile}
              className="h-9 font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Xóa KQSH</span>
            </Button>

            <label
              className={`px-3.5 h-9 rounded-lg text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 select-none ${
                uploading
                  ? "bg-slate-100 text-slate-500 cursor-not-allowed"
                  : "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-2xs"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>{uploading ? "Đang xử lý..." : "Upload File KQSH"}</span>
              <input
                type="file"
                className="hidden"
                accept=".xls,.xlsx"
                onChange={handleFileUpload}
                disabled={uploading}
              />
            </label>
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-white grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
          <div className="bg-white p-4 rounded-xl border border-slate-200/85 shadow-2xs min-w-0">
            <h3 className="font-medium text-slate-500 text-xs truncate">Tổng Học Viên</h3>
            <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">{total}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-emerald-200/85 shadow-2xs min-w-0">
            <h3 className="font-medium text-emerald-700 text-xs truncate">
              ĐẠT (Đã lưu Ngày đạt)
            </h3>
            <p className="text-2xl font-bold text-emerald-700 mt-1.5 tabular-nums">{pass}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-rose-200/85 shadow-2xs min-w-0">
            <h3 className="font-medium text-rose-700 text-xs truncate">
              RỚT (Chuyển Kho VR SH)
            </h3>
            <p className="text-2xl font-bold text-rose-700 mt-1.5 tabular-nums">{fail}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-amber-200/85 shadow-2xs min-w-0">
            <h3 className="font-medium text-amber-700 text-xs truncate">
              VẮNG (Chuyển Kho VR SH)
            </h3>
            <p className="text-2xl font-bold text-amber-700 mt-1.5 tabular-nums">{absent}</p>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded-xl border border-indigo-200/85 shadow-2xs min-w-0">
            <h3 className="font-medium text-indigo-700 text-xs truncate">Tỷ lệ Đậu</h3>
            <p className="text-2xl font-bold text-indigo-700 mt-1.5 tabular-nums">{passRate}%</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <div
          className={`p-4 sm:p-5 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            showTeacherStats ? "border-b border-slate-200" : ""
          }`}
        >
          <button
            type="button"
            className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 hover:text-indigo-600 transition-colors cursor-pointer text-left"
            onClick={() => setShowTeacherStats(!showTeacherStats)}
          >
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <span>Thống kê theo Giáo viên</span>
            {showTeacherStats ? (
              <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
            )}
          </button>

          {showTeacherStats && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowFailDetails(!showFailDetails)}
                className="bg-white text-slate-700 hover:text-indigo-600 h-9 rounded-lg font-semibold"
              >
                {showFailDetails ? "Ẩn chi tiết rớt" : "Hiện chi tiết rớt"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={exportTeacherStatsToExcel}
                disabled={loading || teacherStats.length === 0}
                className="h-9 bg-white text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border-emerald-200 rounded-lg font-bold gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" />
                Xuất Excel GV
              </Button>
            </div>
          )}
        </div>

        {showTeacherStats && (
          <div className="max-h-[65dvh] overflow-auto bg-white">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="p-3.5 cursor-pointer" onClick={() => handleSort("gv")}>
                    Giáo Viên
                  </th>
                  <th className="p-3.5 text-center cursor-pointer" onClick={() => handleSort("total")}>
                    Tổng HV
                  </th>
                  <th
                    className="p-3.5 text-center text-emerald-600 cursor-pointer"
                    onClick={() => handleSort("pass")}
                  >
                    ĐẠT
                  </th>
                  <th
                    className="p-3.5 text-center text-rose-600 cursor-pointer"
                    onClick={() => handleSort("fail")}
                  >
                    RỚT (Tổng)
                  </th>
                  {showFailDetails && (
                    <>
                      <th className="p-3.5 text-center text-rose-500" onClick={() => handleSort("failLt")}>
                        Rớt LT
                      </th>
                      <th className="p-3.5 text-center text-rose-500" onClick={() => handleSort("failHinh")}>
                        Rớt Hình
                      </th>
                      <th className="p-3.5 text-center text-rose-500" onClick={() => handleSort("failDuong")}>
                        Rớt Đường
                      </th>
                    </>
                  )}
                  <th
                    className="p-3.5 text-center text-amber-600 cursor-pointer"
                    onClick={() => handleSort("absent")}
                  >
                    VẮNG
                  </th>
                  <th className="p-3.5 text-center cursor-pointer" onClick={() => handleSort("tRate")}>
                    Tỷ lệ Đậu
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={showFailDetails ? 9 : 6} className="p-10 text-center text-slate-400">
                      Đang tải dữ liệu...
                    </td>
                  </tr>
                ) : teacherStats.length === 0 ? (
                  <tr>
                    <td colSpan={showFailDetails ? 9 : 6} className="p-10 text-center text-slate-400">
                      Không có dữ liệu.
                    </td>
                  </tr>
                ) : (
                  teacherStats.map((stat: any, idx: number) => (
                    <tr key={idx} className="hover:bg-indigo-50/25 transition-colors">
                      <td className="p-3.5 font-bold text-slate-800">{stat.gv}</td>
                      <td className="p-3.5 text-center font-semibold">{stat.total}</td>
                      <td className="p-3.5 text-center text-emerald-600 font-bold">{stat.pass}</td>
                      <td className="p-3.5 text-center text-rose-600 font-bold">{stat.fail}</td>
                      {showFailDetails && (
                        <>
                          <td className="p-3.5 text-center text-rose-500">{stat.failLt}</td>
                          <td className="p-3.5 text-center text-rose-500">{stat.failHinh}</td>
                          <td className="p-3.5 text-center text-rose-500">{stat.failDuong}</td>
                        </>
                      )}
                      <td className="p-3.5 text-center text-amber-600 font-bold">{stat.absent}</td>
                      <td className="p-3.5 text-center font-bold text-indigo-700">
                        {Math.round(stat.tRate)}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
              <ListOrdered className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="truncate">Chi tiết Học Viên</span>
          </h3>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 min-w-0">
            <div className="relative flex-1 min-w-[160px] sm:w-56">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                className="w-full pl-9 pr-3 h-9 rounded-lg bg-white border border-slate-200/90 text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                placeholder="Tìm tên, SBD, CCCD..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-medium text-slate-700 min-w-0 w-full sm:w-44 max-w-[200px] truncate"
              value={selectedGv}
              onChange={(e) => setSelectedGv(e.target.value)}
            >
              <option value="">Tất cả Giáo viên</option>
              {teachers.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              size="sm"
              onClick={exportStudentStatsToExcel}
              disabled={loading || filteredStudents.length === 0}
              className="h-9 bg-white text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border-emerald-200 font-semibold"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Xuất Excel</span>
            </Button>
          </div>
        </div>
        <div className="max-h-[72dvh] overflow-auto bg-white">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="p-3.5">STT</th>
                <th className="p-3.5">SBD</th>
                <th className="p-3.5">Họ Tên (CCCD)</th>
                <th className="p-3.5">Giáo Viên</th>
                <th className="p-3.5 text-center">Hạng</th>
                <th className="p-3.5">Nội dung thi</th>
                <th className="p-3.5">Ngày Thi</th>
                <th className="p-3.5 text-center border-l border-slate-200">Lý Thuyết</th>
                <th className="p-3.5 text-center">Hình</th>
                <th className="p-3.5 text-center border-r border-slate-200">Đường</th>
                <th className="p-3.5 text-center">Kết Quả Cuối</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="p-10 text-center text-slate-400">
                    Đang tải dữ liệu...
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-10 text-center text-slate-400">
                    Không tìm thấy dữ liệu.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => (
                  <tr
                    key={`${student.cccd || "st"}_${idx}`}
                    className="hover:bg-indigo-50/25 transition-colors"
                  >
                    <td className="p-3.5 font-medium text-slate-500">{student.stt || idx + 1}</td>
                    <td className="p-3.5 font-bold text-indigo-700">{student.sbd || "-"}</td>
                    <td className="p-3.5">
                      <div className="font-bold text-slate-800">{student.name}</div>
                      <div className="text-slate-500 text-xs font-mono">CCCD: {student.cccd}</div>
                    </td>
                    <td className="p-3.5">{student.gv || "-"}</td>
                    <td className="p-3.5 text-center font-bold text-indigo-600">
                      {student.hang || "-"}
                    </td>
                    <td className="p-3.5 text-slate-600">{student.ndsh || "-"}</td>
                    <td className="p-3.5 text-slate-600 tabular-nums">
                      {toDmyDash(student.exam_date) || student.exam_date || "-"}
                    </td>
                    <td className="p-3.5 text-center border-l border-slate-100">
                      {renderScoreCell(student, "score_lt", "result_lt")}
                    </td>
                    <td className="p-3.5 text-center bg-slate-50/40">
                      {renderScoreCell(student, "score_hinh", "result_hinh")}
                    </td>
                    <td className="p-3.5 text-center border-r border-slate-100">
                      {renderScoreCell(student, "score_duong", "result_duong")}
                    </td>
                    <td className="p-3.5 text-center">
                      {student._eval.status === "ĐẠT" ? (
                        <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-100 text-emerald-700">
                          ĐẠT
                        </span>
                      ) : student._eval.status === "RỚT" ? (
                        <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-rose-100 text-rose-700">
                          RỚT
                        </span>
                      ) : student._eval.status === "VẮNG" ? (
                        <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-amber-100 text-amber-700">
                          VẮNG
                        </span>
                      ) : (
                        <span className="text-slate-400 italic text-xs">Chưa có KQ</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
