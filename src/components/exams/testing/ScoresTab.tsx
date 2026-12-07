"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  FileSpreadsheet,
  Printer,
  Download,
  RefreshCw,
  Search,
  CheckCircle2,
  UserMinus,
  AlertCircle,
  RotateCcw,
} from "lucide-react";
import * as XLSX from "xlsx";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  getExamSchedules,
  getKqshResults,
  saveKqshResults,
  reprocessScheduleKqsh,
} from "@/actions/exam-schedules.actions";
import { getTestingStudents } from "@/actions/testing/students.actions";
import { isRequiredSubject } from "@/lib/testing-utils";
import { toDmyDash } from "@/lib/date-utils";
import { evaluateKqshOutcome } from "@/lib/testing-logic";
import { parseKqshWorkbookBuffer } from "@/lib/kqsh-excel-parser";

export function ScoresTab() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [students, setStudents] = useState<any[]>([]);
  const [hasKqshFile, setHasKqshFile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [lastSyncBanner, setLastSyncBanner] = useState<string>("");

  const [search, setSearch] = useState("");
  const [selectedGv, setSelectedGv] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ĐẠT" | "RỚT" | "VẮNG">("ALL");

  useEffect(() => {
    async function init() {
      const res = await getExamSchedules("SH");
      if (res.success && res.data) {
        setSchedules(res.data);
        if (res.data.length > 0) {
          setSelectedScheduleId(res.data[0].id.toString());
        }
      }
    }
    init();
  }, []);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      if (selectedScheduleId) {
        const res = await getKqshResults(Number(selectedScheduleId));
        if (res.success) {
          setStudents(res.data || []);
          setHasKqshFile(Boolean((res as any).hasKqshFile));
        } else {
          setStudents([]);
          setHasKqshFile(false);
        }
      } else {
        const res = await getTestingStudents();
        setStudents(res.success && res.data ? res.data : []);
        setHasKqshFile(false);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedScheduleId]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const handleUploadKqsh = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!selectedScheduleId) {
      alert("Vui lòng chọn một Kỳ Sát Hạch trước khi tải lên File KQSH!");
      e.target.value = "";
      return;
    }

    setUploading(true);
    try {
      const sched = schedules.find((s) => s.id.toString() === selectedScheduleId);
      const buffer = await file.arrayBuffer();
      const mapped = parseKqshWorkbookBuffer(buffer, sched?.exam_date);

      const apiRes = await fetch("/api/testing/kqsh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          scheduleId: Number(selectedScheduleId),
          results: mapped,
        }),
      });
      const res = await apiRes.json();
      if (res.success) {
        setLastSyncBanner(res.message || "Đã cập nhật File KQSH thành công!");
        await loadStudents();
      } else {
        alert("Lỗi lưu File KQSH: " + res.error);
      }
    } catch (err: any) {
      alert("Lỗi đọc File KQSH: " + (err?.message || err));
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
        setLastSyncBanner(res.message || "Đã đồng bộ lại Ngày đạt & Kho VR SH!");
        await loadStudents();
      } else {
        alert(res.error || "Đồng bộ thất bại");
      }
    } finally {
      setReprocessing(false);
    }
  };

  const teachers = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.gv).filter(Boolean))).sort((a: any, b: any) =>
      String(a).localeCompare(String(b), "vi")
    ) as string[];
  }, [students]);

  const hasMpColumn = useMemo(
    () =>
      students.some(
        (s) =>
          (s.score_mp && String(s.score_mp).trim() !== "") ||
          (s.result_mp && String(s.result_mp).trim() !== "")
      ),
    [students]
  );

  const enrichedStudents = useMemo(() => {
    return students.map((s) => ({
      ...s,
      _eval: evaluateKqshOutcome(s),
    }));
  }, [students]);

  const counts = useMemo(() => {
    let pass = 0;
    let fail = 0;
    let absent = 0;
    for (const s of enrichedStudents) {
      if (s._eval.status === "ĐẠT") pass++;
      else if (s._eval.status === "RỚT") fail++;
      else if (s._eval.status === "VẮNG") absent++;
    }
    return { total: enrichedStudents.length, pass, fail, absent };
  }, [enrichedStudents]);

  const filteredStudents = useMemo(() => {
    return enrichedStudents.filter((s) => {
      if (selectedGv && s.gv !== selectedGv) return false;
      if (statusFilter !== "ALL" && s._eval.status !== statusFilter) return false;

      const term = search.trim().toLowerCase();
      if (term) {
        const hit =
          s.name?.toLowerCase().includes(term) ||
          s.sbd?.toString().toLowerCase().includes(term) ||
          s.cccd?.toString().toLowerCase().includes(term) ||
          s.gv?.toLowerCase().includes(term);
        if (!hit) return false;
      }
      return true;
    });
  }, [enrichedStudents, selectedGv, statusFilter, search]);

  const renderScoreCell = (
    student: any,
    type: "lt" | "mp" | "hinh" | "duong",
    scoreProp: string,
    resultProp: string
  ) => {
    const score = (student[scoreProp] ?? "").toString().trim();
    const resText = (student[resultProp] ?? "").toString().trim();

    if (score.toLowerCase() === "x" && resText.toLowerCase() === "x") {
      return <span className="text-slate-300 italic text-xs">Chưa dự / Miễn</span>;
    }

    if (
      type !== "mp" &&
      !score &&
      !resText &&
      !isRequiredSubject(student.ndsh, type, student.hang)
    ) {
      return <span className="text-slate-300 italic text-xs">Miễn</span>;
    }

    if (!score && !resText) {
      return <span className="text-slate-400">-</span>;
    }

    const resLower = resText.toLowerCase();
    let badgeClass = "text-slate-700 bg-slate-100";
    if (resLower.includes("đạt") && !resLower.includes("không")) {
      badgeClass = "text-emerald-700 bg-emerald-50 border border-emerald-200/80";
    } else if (
      resLower.includes("trượt") ||
      resLower.includes("rớt") ||
      resLower.includes("không")
    ) {
      badgeClass = "text-rose-700 bg-rose-50 border border-rose-200/80";
    } else if (resLower.includes("vắng")) {
      badgeClass = "text-amber-700 bg-amber-50 border border-amber-200/80";
    }

    return (
      <div className="inline-flex items-center gap-1.5 tabular-nums">
        {score && score.toLowerCase() !== "x" && (
          <span className="font-bold text-slate-800">{score}</span>
        )}
        {resText && resText.toLowerCase() !== "x" && (
          <span className={`px-2 py-0.5 rounded text-xs font-bold whitespace-nowrap ${badgeClass}`}>
            {resText}
          </span>
        )}
      </div>
    );
  };

  const handleExportExcel = () => {
    if (filteredStudents.length === 0) {
      alert("Không có dữ liệu để xuất!");
      return;
    }
    const rows = filteredStudents.map((s, idx) => ({
      STT: s.stt || idx + 1,
      SBD: s.sbd || "",
      "Họ Tên": s.name || "",
      CCCD: s.cccd || "",
      "Giáo Viên": s.gv || "",
      Hạng: s.hang || "",
      "Nội dung SH": s.ndsh || "",
      "Điểm LT": s.score_lt || "",
      "KQ LT": s.result_lt || "",
      ...(hasMpColumn
        ? {
            "Điểm MP": s.score_mp || "",
            "KQ MP": s.result_mp || "",
          }
        : {}),
      "Điểm Hình": s.score_hinh || "",
      "KQ Hình": s.result_hinh || "",
      "Điểm Đường": s.score_duong || "",
      "KQ Đường": s.result_duong || "",
      "Tình Trạng": s._eval.status || "Chưa có KQ",
      "Ngày Đạt SH":
        s._eval.status === "ĐẠT"
          ? toDmyDash(s.passed_exam_date || s.exam_date) || s.passed_exam_date || s.exam_date
          : "",
      "Hậu kiểm VR SH":
        s._eval.status === "VẮNG" || s._eval.status === "RỚT"
          ? `${s._eval.failureSummary} (${s._eval.recommendedRetakeNdsh})`
          : "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "KQSH_Tong_Hop");
    XLSX.writeFile(wb, `Ket_Qua_Sat_Hach_${selectedScheduleId || "TatCa"}.xlsx`);
  };

  return (
    <div className="space-y-4 min-w-0">
      {lastSyncBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-emerald-900">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{lastSyncBanner}</span>
          </div>
          <Link
            href="/absent/testing"
            className="text-xs font-bold text-indigo-700 hover:underline whitespace-nowrap"
          >
            Kiểm tra Kho VR Sát hạch →
          </Link>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3.5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 min-w-0">
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                  <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <span className="truncate">
                  Bảng Kết Quả KQSH — Tự Động Lưu Ngày Đạt &amp; Đẩy Kho VR Sát Hạch
                </span>
              </h2>
              <p className="text-xs text-slate-500 pl-9">
                Tải lên File Excel KQSH của Hội đồng thi: học viên <strong>ĐẠT</strong> tự lưu Ngày
                đạt Sát hạch • học viên <strong>VẮNG / RỚT</strong> tự động chuyển sang Quản lý VR
                Sát hạch.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label
                className={`px-3.5 h-9 rounded-lg text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap select-none ${
                  uploading || !selectedScheduleId
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer shadow-2xs"
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>{uploading ? "Đang xử lý KQSH..." : "Upload File KQSH"}</span>
                <input
                  type="file"
                  accept=".xls,.xlsx"
                  onChange={handleUploadKqsh}
                  disabled={uploading || !selectedScheduleId}
                  className="hidden"
                />
              </label>

              {hasKqshFile && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleReprocess}
                  disabled={reprocessing}
                  className="bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50 font-semibold h-9"
                  title="Đồng bộ lại Ngày Đạt SH và Kho VR SH từ dữ liệu KQSH của kỳ này"
                >
                  <RotateCcw
                    className={`w-3.5 h-3.5 shrink-0 ${reprocessing ? "animate-spin" : ""}`}
                  />
                  <span>{reprocessing ? "Đang đồng bộ..." : "Đồng bộ lại Đạt & VR"}</span>
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="bg-white h-9"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>In</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                className="bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50 font-semibold h-9"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Xuất Excel</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/75 min-w-0">
            <select
              className="h-9 bg-white border border-slate-200/90 text-slate-800 text-xs sm:text-sm rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 font-bold min-w-0 w-full sm:w-64 max-w-[280px] truncate"
              value={selectedScheduleId}
              onChange={(e) => {
                setSelectedScheduleId(e.target.value);
                setLastSyncBanner("");
              }}
            >
              <option value="">Tất cả học viên Sát hạch</option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {toDmyDash(s.exam_date) || s.exam_date} — {s.title}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center bg-slate-200/70 p-1 rounded-lg border border-slate-200/80 gap-1">
              {(
                [
                  { id: "ALL", label: `Tất cả (${counts.total})` },
                  { id: "ĐẠT", label: `ĐẠT (${counts.pass})` },
                  { id: "RỚT", label: `RỚT (${counts.fail})` },
                  { id: "VẮNG", label: `VẮNG (${counts.absent})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    statusFilter === pill.id
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[180px] lg:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                className="h-9 pl-9 pr-3 w-full rounded-lg bg-white border border-slate-200/90 text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                placeholder="Tìm SBD, Họ tên, CCCD, GV..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-medium text-slate-700 max-w-[200px] truncate"
              value={selectedGv}
              onChange={(e) => setSelectedGv(e.target.value)}
            >
              <option value="">Tất cả Giáo viên</option>
              {teachers.map((gv) => (
                <option key={gv} value={gv}>
                  {gv}
                </option>
              ))}
            </select>

            <Button
              variant="outline"
              size="icon"
              onClick={loadStudents}
              disabled={loading}
              title="Tải lại"
              className="h-9 w-9 bg-white shrink-0 ml-auto"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        <div className="max-h-[72dvh] overflow-auto bg-white">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="p-3.5 text-center">STT</th>
                <th className="p-3.5 text-center">SBD</th>
                <th className="p-3.5">Họ Tên (CCCD)</th>
                <th className="p-3.5">Giáo Viên</th>
                <th className="p-3.5 text-center">Hạng</th>
                <th className="p-3.5">Nội dung SH</th>
                <th className="p-3.5 text-center border-l border-slate-200/80">Lý Thuyết</th>
                {hasMpColumn && <th className="p-3.5 text-center">Mô Phỏng</th>}
                <th className="p-3.5 text-center">Hình</th>
                <th className="p-3.5 text-center border-r border-slate-200/80">Đường</th>
                <th className="p-3.5 text-center">Tình Trạng</th>
                <th className="p-3.5">Ngày Đạt / Hậu kiểm VR SH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={hasMpColumn ? 12 : 11}
                    className="p-10 text-center text-slate-400 text-xs font-medium"
                  >
                    Đang tải dữ liệu...
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={hasMpColumn ? 12 : 11}
                    className="p-10 text-center text-slate-400 text-sm"
                  >
                    Chưa có dữ liệu KQSH cho lựa chọn hiện tại. Hãy bấm{" "}
                    <strong>Upload File KQSH</strong> để cập nhật kết quả kỳ thi.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => {
                  const ev = student._eval;
                  const passDateStr =
                    toDmyDash(student.passed_exam_date || student.exam_date) ||
                    student.passed_exam_date ||
                    student.exam_date ||
                    "";

                  return (
                    <tr
                      key={`${student.cccd || "row"}_${idx}`}
                      className="hover:bg-indigo-50/25 transition-colors"
                    >
                      <td className="p-3.5 text-center font-medium text-slate-500 tabular-nums">
                        {student.stt || idx + 1}
                      </td>
                      <td className="p-3.5 text-center font-bold text-indigo-700 tabular-nums">
                        {student.sbd || "-"}
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-800">{student.name}</div>
                        <div className="text-slate-500 text-xs font-mono tabular-nums">
                          CCCD: {student.cccd}
                        </div>
                      </td>
                      <td className="p-3.5 text-slate-700">{student.gv || "-"}</td>
                      <td className="p-3.5 text-center">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold">
                          {student.hang || "-"}
                        </span>
                      </td>
                      <td className="p-3.5 font-medium text-slate-700">{student.ndsh || "-"}</td>
                      <td className="p-3.5 text-center border-l border-slate-100">
                        {renderScoreCell(student, "lt", "score_lt", "result_lt")}
                      </td>
                      {hasMpColumn && (
                        <td className="p-3.5 text-center">
                          {renderScoreCell(student, "mp", "score_mp", "result_mp")}
                        </td>
                      )}
                      <td className="p-3.5 text-center bg-slate-50/40">
                        {renderScoreCell(student, "hinh", "score_hinh", "result_hinh")}
                      </td>
                      <td className="p-3.5 text-center border-r border-slate-100">
                        {renderScoreCell(student, "duong", "score_duong", "result_duong")}
                      </td>
                      <td className="p-3.5 text-center">
                        {ev.status === "ĐẠT" ? (
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                            ĐẠT
                          </span>
                        ) : ev.status === "VẮNG" ? (
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-amber-50 text-amber-700 border border-amber-200/80">
                            VẮNG
                          </span>
                        ) : ev.status === "RỚT" ? (
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200/80">
                            RỚT
                          </span>
                        ) : (
                          <span className="text-slate-400 italic text-xs">Chờ KQSH</span>
                        )}
                      </td>
                      <td className="p-3.5">
                        {ev.status === "ĐẠT" ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 tabular-nums">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Đạt ngày: {passDateStr || "-"}</span>
                          </span>
                        ) : ev.status === "VẮNG" || ev.status === "RỚT" ? (
                          <div className="flex flex-col gap-0.5">
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                              <UserMinus className="w-3.5 h-3.5 shrink-0" />
                              <span>Kho VR SH: {ev.failureSummary}</span>
                            </span>
                            {ev.recommendedRetakeNdsh && (
                              <span className="text-[11px] text-slate-500">
                                Thi lại: <strong>{ev.recommendedRetakeNdsh}</strong>
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Chưa cập nhật KQSH</span>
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
      </div>
    </div>
  );
}
