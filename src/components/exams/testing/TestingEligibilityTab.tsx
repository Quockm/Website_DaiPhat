"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  getTestingStudents,
  updateTestingCheck,
  assignTestingExamDates,
  syncGraduationToTesting,
  getMotoCoursesForTesting,
  pullMotoCourseToTesting,
  bulkMarkTestingEligible,
} from "@/actions/testing/students.actions";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { Button } from "@/components/ui/button";
import {
  FileCheck,
  AlertCircle,
  Calendar,
  CheckCircle2,
  Search,
  RefreshCw,
  Bike,
  CheckCheck,
  X,
} from "lucide-react";
import { toDmyDash } from "@/lib/date-utils";
import {
  evaluateKqshOutcome,
  isMotoTestingClass,
} from "@/lib/testing-logic";

function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  const trimmed = String(dateStr).trim();
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function TestingEligibilityTab() {
  const [students, setStudents] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCccds, setSelectedCccds] = useState<Set<string>>(new Set());
  const [selectedSchedule, setSelectedSchedule] = useState<string>("");
  const [assigning, setAssigning] = useState(false);
  const [bulkChecking, setBulkChecking] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [vehicleGroup, setVehicleGroup] = useState<"ALL" | "OTO" | "MOTO">("ALL");
  const [filterHang, setFilterHang] = useState("");
  const [minDays, setMinDays] = useState(18);

  const [showMotoPullModal, setShowMotoPullModal] = useState(false);
  const [motoCourses, setMotoCourses] = useState<any[]>([]);
  const [selectedMotoCourse, setSelectedMotoCourse] = useState("");
  const [pullingMoto, setPullingMoto] = useState(false);

  const loadData = async () => {
    setLoading(true);
    await syncGraduationToTesting().catch(() => null);

    const [resStudents, resSchedules] = await Promise.all([
      getTestingStudents(),
      getExamSchedules("SH"),
    ]);

    if (resStudents.success) {
      setStudents(resStudents.data || []);
    } else {
      alert("Lỗi tải danh sách: " + resStudents.error);
    }

    if (resSchedules.success && resSchedules.data) {
      setSchedules(resSchedules.data);
    }

    setSelectedCccds(new Set());
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const openMotoModal = async () => {
    setShowMotoPullModal(true);
    if (motoCourses.length === 0) {
      const res = await getMotoCoursesForTesting();
      if (res.success && res.data) {
        setMotoCourses(res.data);
        if (res.data.length > 0) setSelectedMotoCourse(res.data[0].MaKhoa);
      }
    }
  };

  const handlePullMoto = async () => {
    if (!selectedMotoCourse) return alert("Vui lòng chọn khóa Mô tô!");
    setPullingMoto(true);
    try {
      const res = await pullMotoCourseToTesting(selectedMotoCourse);
      if (res.success) {
        alert(res.message);
        setShowMotoPullModal(false);
        await loadData();
      } else {
        alert("Lỗi kéo khóa Mô tô: " + res.error);
      }
    } finally {
      setPullingMoto(false);
    }
  };

  const handleToggle = async (
    cccd: string,
    field: "is_health_check" | "is_profile_valid",
    currentValue: boolean
  ) => {
    setStudents((prev) =>
      prev.map((s) => (s.cccd === cccd ? { ...s, [field]: !currentValue } : s))
    );
    const res = await updateTestingCheck(cccd, field, !currentValue);
    if (!res.success) {
      alert("Lỗi lưu dữ liệu: " + res.error);
      loadData();
    }
  };

  const handleBulkMarkValid = async () => {
    const targetCccds = unassignedStudents.map((s) => s.cccd).filter(Boolean);
    if (targetCccds.length === 0) return;
    setBulkChecking(true);
    try {
      const res = await bulkMarkTestingEligible(targetCccds, true);
      if (res.success) {
        await loadData();
      } else {
        alert("Lỗi cập nhật hàng loạt: " + res.error);
      }
    } finally {
      setBulkChecking(false);
    }
  };

  const handleAssign = async () => {
    if (!selectedSchedule) return alert("Vui lòng chọn ngày thi dự kiến trước!");
    if (selectedCccds.size === 0)
      return alert("Vui lòng chọn ít nhất 1 học viên đủ điều kiện!");

    setAssigning(true);
    const res = await assignTestingExamDates(Array.from(selectedCccds), selectedSchedule);
    if (res.success) {
      alert(`Đã xếp lịch thi Sát hạch cho ${selectedCccds.size} học viên!`);
      loadData();
    } else {
      alert("Lỗi xếp lịch: " + res.error);
    }
    setAssigning(false);
  };

  const checkEligibility = (st: any) => {
    if (!selectedSchedule) return false;
    const isMoto = isMotoTestingClass(st.hang);

    // Mô tô (A1, A, A1m, Am): Miễn thi Tốt nghiệp & miễn 18 ngày, chỉ xét Khám SK & Hồ sơ
    if (isMoto) {
      return Boolean(st.is_health_check && st.is_profile_valid);
    }

    // Ô tô: Bắt buộc ĐẠT Tốt nghiệp + đủ số ngày tối thiểu sau ngày thi TN + Khám SK + Hồ sơ
    const tnPassed =
      st.tn_kq_final &&
      (st.tn_kq_final.trim().toUpperCase() === "ĐẠT" ||
        st.tn_kq_final.trim().toUpperCase() === "DAT");
    if (!tnPassed) return false;

    const scheduleDateObj = parseDate(selectedSchedule);
    const tnDateObj = parseDate(st.tn_exam_date);
    if (!scheduleDateObj || !tnDateObj) return false;

    const diffTime = scheduleDateObj.getTime() - tnDateObj.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const isTimeValid = scheduleDateObj >= tnDateObj && diffDays >= minDays;

    return Boolean(isTimeValid && st.is_health_check && st.is_profile_valid);
  };

  const unassignedStudents = useMemo(() => {
    return students.filter((st) => {
      const outcome = evaluateKqshOutcome(st);
      // Học viên đã ĐẠT Sát hạch thì không bao giờ quay lại phòng chờ
      if (st.passed_exam_date || st.sh_status === "ĐẠT" || outcome.status === "ĐẠT") {
        return false;
      }

      const isFailedOrAbsent = outcome.status === "RỚT" || outcome.status === "VẮNG";
      if (st.exam_date && String(st.exam_date).trim() !== "" && !isFailedOrAbsent) {
        return false;
      }

      const isMoto = isMotoTestingClass(st.hang);
      if (!isMoto) {
        const tnPassed =
          st.tn_kq_final &&
          (st.tn_kq_final.trim().toUpperCase() === "ĐẠT" ||
            st.tn_kq_final.trim().toUpperCase() === "DAT");
        if (!tnPassed && !isFailedOrAbsent) return false;
      }

      if (vehicleGroup === "MOTO" && !isMoto) return false;
      if (vehicleGroup === "OTO" && isMoto) return false;
      if (filterHang && st.hang !== filterHang) return false;

      if (searchTerm) {
        const lower = searchTerm.toLowerCase();
        if (
          !st.name?.toLowerCase().includes(lower) &&
          !st.cccd?.toLowerCase().includes(lower) &&
          !st.gv?.toLowerCase().includes(lower)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [students, vehicleGroup, filterHang, searchTerm]);

  const hangOptions = useMemo(() => {
    const defaults = ["A1", "A", "B", "B.01", "C1", "C", "D2", "D"];
    const dynamic = students
      .filter((s) => s.hang)
      .map((s) => String(s.hang).trim());
    return Array.from(new Set([...defaults, ...dynamic]));
  }, [students]);

  const toggleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      const eligibleCccds = unassignedStudents.filter(checkEligibility).map((s) => s.cccd);
      setSelectedCccds(new Set(eligibleCccds));
    } else {
      setSelectedCccds(new Set());
    }
  };

  const toggleSelect = (cccd: string, isEligible: boolean) => {
    if (!isEligible) return alert("Học viên này chưa đủ điều kiện đối với ngày thi đã chọn!");
    const next = new Set(selectedCccds);
    if (next.has(cccd)) next.delete(cccd);
    else next.add(cccd);
    setSelectedCccds(next);
  };

  return (
    <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
      <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
              <FileCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
              Phòng Chờ Xét Duyệt &amp; Xếp Lịch Sát Hạch
            </h2>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap shrink-0 tabular-nums">
              {unassignedStudents.length} HV
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={openMotoModal}
              variant="outline"
              size="sm"
              className="bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50 font-semibold"
            >
              <Bike className="w-3.5 h-3.5 shrink-0" />
              <span>Kéo HV Khóa Mô tô</span>
            </Button>
            <Button
              type="button"
              onClick={handleBulkMarkValid}
              variant="outline"
              size="sm"
              disabled={bulkChecking || unassignedStudents.length === 0}
              className="bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50 font-semibold"
              title="Đánh dấu đủ Khám sức khỏe & Hồ sơ đạt cho danh sách đang lọc"
            >
              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{bulkChecking ? "Đang duyệt..." : "Duyệt nhanh KSK & Hồ sơ"}</span>
            </Button>
            <Button
              onClick={loadData}
              variant="outline"
              size="sm"
              className="bg-white"
              disabled={loading}
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Đang tải..." : "Tải lại"}</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-end gap-3 p-3.5 bg-white rounded-xl border border-slate-200/90 shadow-2xs min-w-0">
          <div className="space-y-1 flex-1 min-w-0">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Ngày dự kiến thi Sát hạch</span>
            </label>
            <select
              value={selectedSchedule}
              onChange={(e) => {
                setSelectedSchedule(e.target.value);
                setSelectedCccds(new Set());
              }}
              className="w-full h-9 border border-slate-200/90 rounded-lg px-3 bg-slate-50/70 focus:bg-white text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 truncate"
            >
              <option value="">-- Chọn kỳ thi Sát hạch --</option>
              {schedules.map((sch) => (
                <option key={sch.id} value={sch.exam_date}>
                  {toDmyDash(sch.exam_date) || sch.exam_date}{" "}
                  {sch.title ? `— ${sch.title}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2.5 shrink-0">
            <div className="space-y-1 w-32 shrink-0">
              <label
                className="text-xs font-bold text-slate-700 whitespace-nowrap block"
                title="Áp dụng cho Ô tô (tính từ ngày đậu Tốt nghiệp). Hạng Mô tô được miễn."
              >
                Tối thiểu Ô tô (ngày)
              </label>
              <input
                type="number"
                value={minDays}
                onChange={(e) => {
                  setMinDays(Number(e.target.value));
                  setSelectedCccds(new Set());
                }}
                className="w-full h-9 border border-slate-200/90 rounded-lg px-2.5 text-center text-xs sm:text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 tabular-nums"
              />
            </div>

            <Button
              onClick={handleAssign}
              disabled={assigning || selectedCccds.size === 0 || !selectedSchedule}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-4"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>
                {assigning ? "Đang xử lý..." : `Xác nhận Xếp lịch (${selectedCccds.size})`}
              </span>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="inline-flex items-center bg-slate-200/70 p-1 rounded-lg border border-slate-200/80 gap-1 shrink-0">
            {(
              [
                { id: "ALL", label: "Tất cả" },
                { id: "OTO", label: "Ô tô" },
                { id: "MOTO", label: "Mô tô (A1, A)" },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setVehicleGroup(g.id);
                  setFilterHang("");
                }}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all cursor-pointer whitespace-nowrap ${
                  vehicleGroup === g.id
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[180px] sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm theo CCCD, Họ tên hoặc Giáo viên..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-9 pr-3 border border-slate-200/90 rounded-lg bg-white text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
            />
          </div>

          <select
            value={filterHang}
            onChange={(e) => setFilterHang(e.target.value)}
            className="h-9 border border-slate-200/90 rounded-lg px-3 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 w-full sm:w-44 shrink-0"
          >
            <option value="">Tất cả các hạng</option>
            {hangOptions.map((h) => (
              <option key={h} value={h}>
                Hạng {h}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="max-h-[70dvh] overflow-auto bg-white">
        <table className="w-full text-sm text-left">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
            <tr>
              <th className="px-4 py-3.5 w-12 text-center whitespace-nowrap">
                <input
                  type="checkbox"
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 w-4 h-4 cursor-pointer"
                  onChange={toggleSelectAll}
                  checked={
                    unassignedStudents.length > 0 &&
                    selectedCccds.size > 0 &&
                    selectedCccds.size === unassignedStudents.filter(checkEligibility).length
                  }
                />
              </th>
              <th className="px-4 py-3.5 whitespace-nowrap">CCCD</th>
              <th className="px-4 py-3.5">Họ và Tên</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Hạng</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Ngày đậu TN</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Sức khỏe hợp lệ</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap">Hồ sơ đạt</th>
              <th className="px-4 py-3.5 text-center whitespace-nowrap w-32">Điều kiện</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="text-center py-10 text-slate-400 text-xs font-medium">
                  Đang tải dữ liệu...
                </td>
              </tr>
            ) : unassignedStudents.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-10 text-slate-400 text-sm">
                  Không có học viên nào đang chờ xếp lịch Sát hạch.
                </td>
              </tr>
            ) : (
              unassignedStudents.map((st) => {
                const isEligible = checkEligibility(st);
                const isSelected = selectedCccds.has(st.cccd);
                const isMoto = isMotoTestingClass(st.hang);
                const outcome = evaluateKqshOutcome(st);
                const isRetake = outcome.status === "RỚT" || outcome.status === "VẮNG";

                return (
                  <tr
                    key={st.cccd}
                    className={`transition-colors ${
                      isSelected ? "bg-indigo-50/50" : "hover:bg-indigo-50/25"
                    }`}
                  >
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <input
                        type="checkbox"
                        className={`rounded w-4 h-4 text-indigo-600 focus:ring-indigo-600 ${
                          isEligible
                            ? "cursor-pointer border-slate-300"
                            : "cursor-not-allowed border-slate-200 bg-slate-100"
                        }`}
                        checked={isSelected}
                        onChange={() => toggleSelect(st.cccd, isEligible)}
                        disabled={!isEligible}
                      />
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700 whitespace-nowrap tabular-nums">
                      {st.cccd}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-800 font-bold">{st.name}</div>
                      {isRetake && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200/80 whitespace-nowrap">
                            THI LẠI ({outcome.failureSummary})
                          </span>
                          {outcome.recommendedRetakeNdsh && (
                            <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200/80 whitespace-nowrap">
                              Gợi ý: {outcome.recommendedRetakeNdsh}
                            </span>
                          )}
                          {st.exam_date && (
                            <span className="text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                              Kỳ cũ: {toDmyDash(st.exam_date) || st.exam_date}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded text-xs font-bold whitespace-nowrap">
                        {st.hang}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-slate-600 font-medium whitespace-nowrap tabular-nums">
                      {isMoto ? (
                        <span className="text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200/80 px-2 py-0.5 rounded">
                          Mô tô (Miễn TN)
                        </span>
                      ) : (
                        toDmyDash(st.tn_exam_date) || st.tn_exam_date || "-"
                      )}
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggle(st.cccd, "is_health_check", st.is_health_check)
                        }
                        className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          st.is_health_check
                            ? "bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold"
                            : "bg-slate-100 text-slate-400 border border-slate-200 hover:bg-slate-200"
                        }`}
                      >
                        {st.is_health_check ? "✓" : ""}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          handleToggle(st.cccd, "is_profile_valid", st.is_profile_valid)
                        }
                        className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          st.is_profile_valid
                            ? "bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold"
                            : "bg-slate-100 text-slate-400 border border-slate-200 hover:bg-slate-200"
                        }`}
                      >
                        {st.is_profile_valid ? "✓" : ""}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {!selectedSchedule ? (
                        <span className="text-xs text-slate-400 italic whitespace-nowrap">
                          Chọn ngày thi
                        </span>
                      ) : isEligible ? (
                        <span className="inline-flex items-center justify-center gap-1 text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2.5 py-0.5 rounded-md text-xs font-bold whitespace-nowrap">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Đủ ĐK</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center gap-1 text-rose-700 bg-rose-50 border border-rose-200/80 px-2.5 py-0.5 rounded-md text-xs font-bold whitespace-nowrap">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Chưa đủ</span>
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

      {showMotoPullModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowMotoPullModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50/80 border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100">
                  <Bike className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Kéo Học Viên Khóa Mô Tô (A1 / A)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMotoPullModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm">
              <p className="text-xs text-slate-600">
                Học viên Mô tô không qua kỳ thi Tốt nghiệp. Chọn khóa học để đưa danh sách học viên vào Phòng chờ Xét ĐK Sát hạch (tự động miễn điều kiện Tốt nghiệp &amp; 18 ngày).
              </p>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Chọn Khóa Mô tô
                </label>
                <select
                  value={selectedMotoCourse}
                  onChange={(e) => setSelectedMotoCourse(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white font-medium text-slate-800"
                >
                  {motoCourses.map((c) => (
                    <option key={c.MaKhoa} value={c.MaKhoa}>
                      {c.TenKhoa || c.MaKhoa} ({c.Hang} • {c.studentCount} HV)
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="bg-slate-50/80 border-t border-slate-200 px-5 py-3.5 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowMotoPullModal(false)}
                className="bg-white"
              >
                Hủy
              </Button>
              <Button
                type="button"
                onClick={handlePullMoto}
                disabled={pullingMoto || !selectedMotoCourse}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
              >
                {pullingMoto ? "Đang kéo..." : "Kéo vào Phòng chờ SH"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
