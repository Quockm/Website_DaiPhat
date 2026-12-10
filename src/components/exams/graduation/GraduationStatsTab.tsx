"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  BarChart3,
  Users,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Percent,
  Send,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getGraduationStudents,
  handoffGraduationResults,
} from "@/actions/graduation/graduation.actions";
import { toDmyDash } from "@/lib/date-utils";
import { evaluateGraduationEligibility } from "@/lib/graduation-logic";
import { useToast } from "@/components/ui/toast";
import { GraduationWorkflowBar } from "./GraduationWorkflowBar";

export function GraduationStatsTab() {
  const { toast } = useToast();
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingHandoff, setSyncingHandoff] = useState(false);
  const [filterDate, setFilterDate] = useState("");

  const loadData = async () => {
    setLoading(true);
    const res = await getGraduationStudents();
    if (res.success && res.data) {
      setStudents(res.data);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const examDates = useMemo(
    () =>
      Array.from(
        new Set(students.map((s) => s.exam_date).filter((d) => Boolean(d && String(d).trim())))
      ).sort((a, b) => String(b).localeCompare(String(a), "vi")),
    [students]
  );

  const scopedStudents = useMemo(() => {
    if (!filterDate) return students;
    return students.filter((s) => s.exam_date === filterDate);
  }, [students, filterDate]);

  const stats = useMemo(() => {
    const total = scopedStudents.length;
    const eligible = scopedStudents.filter(
      (s) => evaluateGraduationEligibility(s).isEligible
    ).length;
    const passed = scopedStudents.filter((s) => s.kq_final === "ĐẠT").length;
    const failed = scopedStudents.filter((s) => s.kq_final === "RỚT").length;
    const absent = scopedStudents.filter((s) => s.kq_final === "VẮNG").length;
    const gradedTotal = passed + failed + absent;
    const passRate =
      gradedTotal > 0 ? Math.round((passed / gradedTotal) * 100) : 0;
    return { total, eligible, passed, failed, absent, gradedTotal, passRate };
  }, [scopedStudents]);

  const hangBreakdown = useMemo(() => {
    const map: Record<
      string,
      {
        hang: string;
        total: number;
        eligible: number;
        passed: number;
        failed: number;
        absent: number;
      }
    > = {};
    for (const s of scopedStudents) {
      const h = (s.hang || "Chưa phân hạng").trim();
      if (!map[h]) {
        map[h] = {
          hang: h,
          total: 0,
          eligible: 0,
          passed: 0,
          failed: 0,
          absent: 0,
        };
      }
      map[h].total++;
      if (evaluateGraduationEligibility(s).isEligible) map[h].eligible++;
      if (s.kq_final === "ĐẠT") map[h].passed++;
      else if (s.kq_final === "RỚT") map[h].failed++;
      else if (s.kq_final === "VẮNG") map[h].absent++;
    }
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [scopedStudents]);

  const handleHandoff = async () => {
    setSyncingHandoff(true);
    const res = await handoffGraduationResults(filterDate || undefined);
    setSyncingHandoff(false);

    if (res.success) {
      toast({
        type: "success",
        title: "Liên thông kết quả Tốt nghiệp hoàn tất",
        description: res.message,
      });
    } else {
      toast({
        type: "error",
        title: "Lỗi liên thông kết quả",
        description: res.error,
      });
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      <GraduationWorkflowBar />

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <span className="truncate">
                Thống Kê Kết Quả &amp; Liên Thông Sát Hạch / Vắng Rớt
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Lọc kỳ thi tốt nghiệp"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-indigo-500 min-w-0 max-w-[220px] truncate"
            >
              <option value="">Tất cả dữ liệu TN</option>
              {examDates.map((d) => (
                <option key={d} value={d}>
                  Kỳ thi: {toDmyDash(d) || d}
                </option>
              ))}
            </select>

            <Button
              type="button"
              size="sm"
              disabled={syncingHandoff}
              onClick={handleHandoff}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>
                {syncingHandoff
                  ? "Đang liên thông..."
                  : "Liên thông Đạt → SH & Rớt → VR"}
              </span>
            </Button>

            <Link
              href="/exams/testing/eligibility"
              className="h-8 px-3 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1"
            >
              <span>Mở Xét ĐK Sát Hạch</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>

            <Link
              href="/absent/graduation"
              className="h-8 px-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold inline-flex items-center gap-1"
            >
              <span>Mở Kho VR TN</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>

            <Button
              onClick={loadData}
              variant="outline"
              size="sm"
              disabled={loading}
              className="bg-white"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`}
              />
            </Button>
          </div>
        </div>

        <div className="p-4 sm:p-5 bg-white grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
          <div className="bg-white p-4 rounded-xl border border-slate-200/85 shadow-2xs flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">
                Tổng Học Viên
              </p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {stats.total}
              </h3>
            </div>
            <div className="p-2 bg-slate-100 text-slate-600 rounded-lg shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200/85 shadow-2xs flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">
                Đủ điều kiện
              </p>
              <h3 className="text-2xl font-bold text-indigo-700 mt-1 tabular-nums">
                {stats.eligible}
              </h3>
            </div>
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-emerald-200/85 shadow-2xs flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-emerald-700 truncate">
                Thi Đạt (Sang SH)
              </p>
              <h3 className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {stats.passed}
              </h3>
            </div>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-rose-200/85 shadow-2xs flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-rose-700 truncate">
                Rớt / Vắng (Vào VR TN)
              </p>
              <h3 className="text-2xl font-bold text-rose-600 mt-1 tabular-nums">
                {stats.failed + stats.absent}
              </h3>
            </div>
            <div className="p-2 bg-rose-50 text-rose-600 rounded-lg shrink-0">
              <XCircle className="w-4 h-4" />
            </div>
          </div>

          <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded-xl border border-slate-200/85 shadow-2xs flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500 truncate">
                Tỷ lệ Đạt (trên HV đã chấm)
              </p>
              <h3 className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {stats.passRate}%
              </h3>
            </div>
            <div className="p-2 bg-slate-100 text-slate-600 rounded-lg shrink-0">
              <Percent className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* Chi tiết theo Hạng GPLX */}
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/85 bg-slate-50/70">
          <h3 className="text-sm sm:text-base font-bold text-slate-800">
            Phân bổ kết quả theo Hạng đào tạo
          </h3>
        </div>
        <div className="overflow-x-auto overflow-y-hidden bg-white">
          <table className="w-full text-sm text-left whitespace-nowrap">
            <thead className="bg-slate-50/90 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85">
              <tr>
                <th className="px-4 py-3">Hạng GPLX</th>
                <th className="px-4 py-3 text-center">Tổng HV</th>
                <th className="px-4 py-3 text-center text-indigo-700">
                  Đủ ĐK
                </th>
                <th className="px-4 py-3 text-center text-emerald-700">
                  Thi Đạt
                </th>
                <th className="px-4 py-3 text-center text-rose-700">
                  Thi Rớt
                </th>
                <th className="px-4 py-3 text-center text-amber-700">Vắng</th>
                <th className="px-4 py-3 text-center">Tỷ lệ Đạt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-slate-400 text-xs font-medium"
                  >
                    Đang tải thống kê...
                  </td>
                </tr>
              ) : hangBreakdown.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-slate-400 text-sm"
                  >
                    Chưa có dữ liệu thống kê
                  </td>
                </tr>
              ) : (
                hangBreakdown.map((row) => {
                  const graded = row.passed + row.failed + row.absent;
                  const rate =
                    graded > 0 ? Math.round((row.passed / graded) * 100) : 0;
                  return (
                    <tr
                      key={row.hang}
                      className="hover:bg-indigo-50/25 transition-colors tabular-nums"
                    >
                      <td className="px-4 py-3 font-bold text-slate-800">
                        <span className="px-2.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold">
                          {row.hang}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-slate-700">
                        {row.total}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-indigo-600">
                        {row.eligible}
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-emerald-600">
                        {row.passed}
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-rose-600">
                        {row.failed}
                      </td>
                      <td className="px-4 py-3 text-center font-bold text-amber-600">
                        {row.absent}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-slate-700">
                        {graded > 0 ? `${rate}%` : "—"}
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
