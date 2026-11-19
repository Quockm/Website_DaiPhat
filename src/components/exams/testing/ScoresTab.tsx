"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { GraduationCap, Printer, Bolt, Download, RefreshCw, Search } from "lucide-react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { getTestingStudents } from "@/actions/testing/students.actions";
import { isRequiredSubject } from "@/lib/testing-utils";

export function ScoresTab() {
  const [schedules, setSchedules] = useState<any[]>([]);
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [schools, setSchools] = useState<string[]>([]);
  const [selectedSchool, setSelectedSchool] = useState("");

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
      const res = await getTestingStudents(selectedScheduleId || undefined);
      if (res.success && res.data) {
        setStudents(res.data);
        const distinctSchools = Array.from(
          new Set(res.data.map((s: any) => s.school).filter(Boolean))
        ) as string[];
        setSchools(distinctSchools.sort());
      } else {
        setStudents([]);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedScheduleId]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const matchSchool = selectedSchool ? s.school === selectedSchool : true;
      const term = search.trim().toLowerCase();
      const matchSearch =
        term === "" ||
        (s.name && s.name.toLowerCase().includes(term)) ||
        (s.sbd && s.sbd.toString().toLowerCase().includes(term)) ||
        (s.cccd && s.cccd.toString().toLowerCase().includes(term)) ||
        (s.gv && s.gv.toLowerCase().includes(term));
      return matchSchool && matchSearch;
    });
  }, [students, search, selectedSchool]);

  const renderScoreCell = (
    student: any,
    type: "lt" | "hinh" | "duong",
    scoreProp: string,
    resultProp: string
  ) => {
    if (!isRequiredSubject(student.ndsh, type, student.hang)) {
      return <span className="text-slate-300 italic text-xs">Miễn</span>;
    }
    const score = (student[scoreProp] ?? "").toString().trim();
    const resText = (student[resultProp] ?? "").toString().trim();

    if (!score && !resText) {
      return <span className="text-slate-400">-</span>;
    }

    const resLower = resText.toLowerCase();
    let badgeClass = "text-slate-700 bg-slate-100";
    if (resLower.includes("đạt") && !resLower.includes("không")) {
      badgeClass = "text-emerald-700 bg-emerald-100";
    } else if (resLower.includes("trượt") || resLower.includes("rớt") || resLower.includes("không")) {
      badgeClass = "text-rose-700 bg-rose-100";
    } else if (resLower.includes("vắng")) {
      badgeClass = "text-amber-700 bg-amber-100";
    }

    return (
      <div className="inline-flex items-center gap-1.5">
        {score && <span className="font-bold text-slate-800">{score}</span>}
        {resText && (
          <span className={`px-2 py-0.5 rounded text-xs font-bold ${badgeClass}`}>{resText}</span>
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
      "Trường": s.school || "",
      Hạng: s.hang || "",
      "Nội dung SH": s.ndsh || "",
      "Điểm LT": s.score_lt || "",
      "KQ LT": s.result_lt || "",
      "Điểm Hình": s.score_hinh || "",
      "KQ Hình": s.result_hinh || "",
      "Điểm Đường": s.score_duong || "",
      "KQ Đường": s.result_duong || "",
      "K.Q Chung": s.kq_final || "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Diem_Sat_Hach");
    XLSX.writeFile(wb, `Diem_Sat_Hach_${selectedScheduleId || "TatCa"}.xlsx`);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden min-w-0">
      <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2.5 min-w-0 leading-snug">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-xs shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <span>Quản Lý Điểm Học Viên Sát Hạch</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-1.5 bg-white rounded-lg">
              <Printer className="w-4 h-4 shrink-0" /> In Danh Sách
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              className="gap-1.5 bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50 font-bold rounded-lg"
            >
              <Download className="w-4 h-4 shrink-0" /> Xuất Excel
            </Button>
            <Link href="/exams/testing/point">
              <Button size="sm" className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs rounded-lg">
                <Bolt className="w-4 h-4 text-amber-300 shrink-0" /> Nhập điểm nhanh
              </Button>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-200/80">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              className="h-9 pl-9 pr-3 w-full rounded-lg bg-white border border-slate-200 text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="Tìm theo SBD, Tên, CCCD..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-auto"
            value={selectedSchool}
            onChange={(e) => setSelectedSchool(e.target.value)}
          >
            <option value="">Tất cả trường</option>
            {schools.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            className="h-9 bg-white border border-slate-200 text-slate-700 text-xs sm:text-sm rounded-lg px-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium w-full sm:w-auto"
            value={selectedScheduleId}
            onChange={(e) => setSelectedScheduleId(e.target.value)}
          >
            <option value="">Tất cả kỳ thi SH</option>
            {schedules.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.exam_date})
              </option>
            ))}
          </select>
          <Button variant="outline" size="icon" onClick={loadStudents} disabled={loading} title="Tải lại" className="h-9 w-9 bg-white rounded-lg">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto overflow-y-hidden bg-white">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
            <tr>
              <th className="p-3.5 text-center whitespace-nowrap">STT</th>
              <th className="p-3.5 text-center whitespace-nowrap">SBD</th>
              <th className="p-3.5 whitespace-nowrap">Họ Tên (CCCD)</th>
              <th className="p-3.5 whitespace-nowrap">Giáo Viên</th>
              <th className="p-3.5 whitespace-nowrap">Trường</th>
              <th className="p-3.5 text-center whitespace-nowrap">Hạng</th>
              <th className="p-3.5 whitespace-nowrap">Nội dung SH</th>
              <th className="p-3.5 text-center border-l border-slate-200 whitespace-nowrap">Lý Thuyết</th>
              <th className="p-3.5 text-center whitespace-nowrap">Hình</th>
              <th className="p-3.5 text-center border-r border-slate-200 whitespace-nowrap">Đường</th>
              <th className="p-3.5 text-center whitespace-nowrap">K.Q Chung</th>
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
                <tr key={student.cccd || idx} className="hover:bg-indigo-50/25 transition-colors">
                  <td className="p-3.5 text-center font-medium text-slate-500 whitespace-nowrap">{student.stt || idx + 1}</td>
                  <td className="p-3.5 text-center font-bold text-indigo-700 whitespace-nowrap">{student.sbd || "-"}</td>
                  <td className="p-3.5 whitespace-nowrap">
                    <div className="font-bold text-slate-800">{student.name}</div>
                    <div className="text-slate-500 text-xs font-mono whitespace-nowrap">CCCD: {student.cccd}</div>
                  </td>
                  <td className="p-3.5 whitespace-nowrap">{student.gv || "-"}</td>
                  <td className="p-3.5 text-slate-600 text-xs whitespace-nowrap">{student.school || "-"}</td>
                  <td className="p-3.5 text-center font-bold text-indigo-600 whitespace-nowrap">{student.hang || "-"}</td>
                  <td className="p-3.5 font-medium whitespace-nowrap">{student.ndsh || "-"}</td>
                  <td className="p-3.5 text-center border-l border-slate-100 whitespace-nowrap">
                    {renderScoreCell(student, "lt", "score_lt", "result_lt")}
                  </td>
                  <td className="p-3.5 text-center bg-slate-50/40 whitespace-nowrap">
                    {renderScoreCell(student, "hinh", "score_hinh", "result_hinh")}
                  </td>
                  <td className="p-3.5 text-center border-r border-slate-100 whitespace-nowrap">
                    {renderScoreCell(student, "duong", "score_duong", "result_duong")}
                  </td>
                  <td className="p-3.5 text-center whitespace-nowrap">
                    {student.kq_final ? (
                      <span
                        className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap ${
                          student.kq_final.toUpperCase() === "ĐẠT"
                            ? "bg-emerald-100 text-emerald-700"
                            : student.kq_final.toUpperCase() === "VẮNG"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {student.kq_final}
                      </span>
                    ) : (
                      <span className="text-slate-400 italic text-xs whitespace-nowrap">Chưa hoàn tất</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
