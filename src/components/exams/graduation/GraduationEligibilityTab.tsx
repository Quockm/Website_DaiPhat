"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  getGraduationStudents,
  updateEligibility,
  bulkMarkGraduationEligible,
  assignExamDates,
} from "@/actions/graduation/graduation.actions";
import { getExamSchedules } from "@/actions/exam-schedules.actions";
import { Button } from "@/components/ui/button";
import {
  FileCheck,
  FileText,
  AlertCircle,
  Calendar,
  CheckCircle2,
  Search,
  RefreshCw,
  CheckCheck,
} from "lucide-react";
import { toDmyDash } from "@/lib/date-utils";
import { evaluateGraduationEligibility } from "@/lib/graduation-logic";
import { useToast } from "@/components/ui/toast";
import { GraduationWorkflowBar } from "./GraduationWorkflowBar";

export function GraduationEligibilityTab() {
  const router = useRouter();
  const { toast } = useToast();

  const [students, setStudents] = useState<any[]>([]);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCccds, setSelectedCccds] = useState<Set<string>>(new Set());
  const [selectedSchedule, setSelectedSchedule] = useState<string>("");
  const [assigning, setAssigning] = useState(false);
  const [bulkMarking, setBulkMarking] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [filterHang, setFilterHang] = useState("");
  const [filterKhoa, setFilterKhoa] = useState("");
  const [eligFilter, setEligFilter] = useState<"ALL" | "ELIGIBLE" | "INELIGIBLE">(
    "ALL"
  );

  const loadData = async () => {
    setLoading(true);
    const [resStudents, resSchedules] = await Promise.all([
      getGraduationStudents(),
      getExamSchedules("TN"),
    ]);

    if (resStudents.success) {
      setStudents(resStudents.data || []);
    } else {
      toast({
        type: "error",
        title: "Lỗi tải phòng chờ xét điều kiện",
        description: resStudents.error,
      });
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

  const handleToggle = async (
    cccd: string,
    field: string,
    currentValue: boolean
  ) => {
    setStudents((prev) =>
      prev.map((s) => (s.cccd === cccd ? { ...s, [field]: !currentValue } : s))
    );
    const res = await updateEligibility(cccd, { [field]: !currentValue });
    if (!res.success) {
      toast({
        type: "error",
        title: "Không thể lưu điều kiện",
        description: res.error,
      });
      loadData();
    }
  };

  const waitingPool = useMemo(
    () => students.filter((st) => !st.exam_date),
    [students]
  );

  const khoaOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of waitingPool) {
      if (s.khoa) {
        map.set(s.khoa, s.ten_khoa ? `${s.ten_khoa} [${s.khoa}]` : s.khoa);
      }
    }
    return Array.from(map.entries());
  }, [waitingPool]);

  const hangOptions = useMemo(() => {
    const defaults = ["A1", "A", "B01", "B-TD", "B", "B-SS", "C1", "C"];
    const dynamic = waitingPool
      .filter((s) => s.hang)
      .map((s) => String(s.hang).trim());
    return Array.from(new Set([...defaults, ...dynamic]));
  }, [waitingPool]);

  const enrichedWaiting = useMemo(() => {
    return waitingPool.map((st) => {
      const check = evaluateGraduationEligibility(st, selectedSchedule);
      return {
        ...st,
        isEligible: check.isEligible,
        isMoto: check.isMoto,
        missingReasons: check.missingReasons,
      };
    });
  }, [waitingPool, selectedSchedule]);

  const summaryCounts = useMemo(() => {
    let eligible = 0;
    let ineligible = 0;
    for (const s of enrichedWaiting) {
      if (s.isEligible) eligible++;
      else ineligible++;
    }
    return { total: enrichedWaiting.length, eligible, ineligible };
  }, [enrichedWaiting]);

  const visibleStudents = useMemo(() => {
    const lower = searchTerm.trim().toLowerCase();
    return enrichedWaiting.filter((st) => {
      if (filterHang && st.hang !== filterHang) return false;
      if (filterKhoa && st.khoa !== filterKhoa) return false;
      if (eligFilter === "ELIGIBLE" && !st.isEligible) return false;
      if (eligFilter === "INELIGIBLE" && st.isEligible) return false;
      if (lower) {
        if (
          !st.name?.toLowerCase().includes(lower) &&
          !st.cccd?.toLowerCase().includes(lower) &&
          !st.ma_dk?.toLowerCase().includes(lower) &&
          !st.khoa?.toLowerCase().includes(lower) &&
          !st.ten_khoa?.toLowerCase().includes(lower) &&
          !st.nguoi_phu_trach?.toLowerCase().includes(lower) &&
          !st.dia_chi?.toLowerCase().includes(lower)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [enrichedWaiting, filterHang, filterKhoa, eligFilter, searchTerm]);

  const toggleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      // Nếu đang xem Tất cả hoặc Đủ ĐK -> ưu tiên chọn các học viên Đủ ĐK để tránh xếp nhầm HV thiếu hồ sơ;
      // Nếu đang lọc riêng tab "Chưa đủ ĐK" (để tick đủ hàng loạt) -> chọn các dòng đang hiển thị.
      const targets =
        eligFilter === "INELIGIBLE"
          ? visibleStudents
          : visibleStudents.filter((s) => s.isEligible);
      const fallback = targets.length > 0 ? targets : visibleStudents;
      setSelectedCccds(new Set(fallback.map((s) => s.cccd)));
    } else {
      setSelectedCccds(new Set());
    }
  };

  const toggleSelect = (cccd: string) => {
    const next = new Set(selectedCccds);
    if (next.has(cccd)) next.delete(cccd);
    else next.add(cccd);
    setSelectedCccds(next);
  };

  const handleBulkMarkEligible = async () => {
    const targets =
      selectedCccds.size > 0
        ? Array.from(selectedCccds)
        : visibleStudents.map((s) => s.cccd);
    if (targets.length === 0) return;

    setBulkMarking(true);
    const res = await bulkMarkGraduationEligible(targets, true);
    setBulkMarking(false);

    if (res.success) {
      toast({
        type: "success",
        title: `Đã đánh dấu Đủ điều kiện cho ${targets.length} học viên`,
      });
      await loadData();
    } else {
      toast({
        type: "error",
        title: "Lỗi cập nhật hàng loạt",
        description: res.error,
      });
    }
  };

  const handleAssign = async () => {
    if (!selectedSchedule) {
      toast({
        type: "warning",
        title: "Chưa chọn ngày thi Tốt nghiệp",
        description: "Vui lòng chọn Lịch thi TN trước khi xác nhận xếp lịch.",
      });
      return;
    }
    if (selectedCccds.size === 0) {
      toast({
        type: "warning",
        title: "Chưa chọn học viên",
        description: "Vui lòng chọn ít nhất 1 học viên để xếp lịch thi.",
      });
      return;
    }

    const selectedObjs = enrichedWaiting.filter((s) => selectedCccds.has(s.cccd));
    const ineligibleSelected = selectedObjs.filter((s) => !s.isEligible);
    if (ineligibleSelected.length > 0) {
      const ok = confirm(
        `Cảnh báo: Có ${ineligibleSelected.length}/${selectedObjs.length} học viên đang chọn CHƯA ĐỦ ĐIỀU KIỆN hồ sơ.\n\nBạn có chắc chắn vẫn muốn xếp lịch thi cho các học viên này không?`
      );
      if (!ok) return;
    }

    setAssigning(true);
    const res = await assignExamDates(
      Array.from(selectedCccds),
      selectedSchedule
    );
    setAssigning(false);

    if (res.success) {
      toast({
        type: "success",
        title: `Đã xếp lịch thi cho ${selectedCccds.size} học viên!`,
        description: `Chuyển sang Danh sách dự thi ngày ${toDmyDash(selectedSchedule) || selectedSchedule}.`,
      });
      router.push("/exams/graduation/students");
    } else {
      toast({
        type: "error",
        title: "Lỗi xếp lịch thi",
        description: res.error,
      });
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <GraduationWorkflowBar />

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                <FileCheck className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                Phòng Chờ Xét Điều Kiện &amp; Xếp Lịch Tốt Nghiệp
              </h2>

              <div className="inline-flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setEligFilter("ALL")}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    eligFilter === "ALL"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600"
                  }`}
                >
                  Tất cả ({summaryCounts.total})
                </button>
                <button
                  type="button"
                  onClick={() => setEligFilter("ELIGIBLE")}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    eligFilter === "ELIGIBLE"
                      ? "bg-emerald-600 text-white shadow-2xs"
                      : "text-emerald-700"
                  }`}
                >
                  Đủ ĐK ({summaryCounts.eligible})
                </button>
                <button
                  type="button"
                  onClick={() => setEligFilter("INELIGIBLE")}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    eligFilter === "INELIGIBLE"
                      ? "bg-rose-600 text-white shadow-2xs"
                      : "text-rose-700"
                  }`}
                >
                  Chưa đủ ({summaryCounts.ineligible})
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {visibleStudents.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={bulkMarking}
                  onClick={handleBulkMarkEligible}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200 font-bold"
                >
                  <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {selectedCccds.size > 0
                      ? `Tick đủ ĐK (${selectedCccds.size} HV chọn)`
                      : `Tick đủ ĐK cả danh sách (${visibleStudents.length})`}
                  </span>
                </Button>
              )}

              {summaryCounts.eligible > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => router.push("/exams/graduation/minutes")}
                  className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200 font-bold"
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Biên bản TN &amp; Ảnh 3x4 ({summaryCounts.eligible})</span>
                </Button>
              )}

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
                <span>Tải lại</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-3 border-t border-slate-200/75 min-w-0">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[180px] sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm tên, CCCD, mã ĐK, khóa, GV..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-9 pr-3 rounded-lg border border-slate-200/90 bg-white w-full text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <select
                aria-label="Lọc theo khóa"
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500 max-w-[220px]"
                value={filterKhoa}
                onChange={(e) => setFilterKhoa(e.target.value)}
              >
                <option value="">Tất cả khóa học</option>
                {khoaOptions.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo hạng"
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
                value={filterHang}
                onChange={(e) => setFilterHang(e.target.value)}
              >
                <option value="">Tất cả hạng</option>
                {hangOptions.map((h) => (
                  <option key={h} value={h}>
                    Hạng {h}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-white p-1.5 rounded-xl border border-slate-200/90 shadow-2xs min-w-0">
              <div className="flex items-center gap-1.5 px-2.5 border-r border-slate-200 whitespace-nowrap shrink-0 tabular-nums">
                <span className="text-xs font-medium text-slate-600">Đã chọn:</span>
                <span className="text-xs sm:text-sm font-extrabold text-indigo-600">
                  {selectedCccds.size}
                </span>
              </div>

              <select
                aria-label="Chọn ngày thi tốt nghiệp"
                className="h-8 px-2.5 text-xs sm:text-[13px] font-semibold rounded-lg border border-slate-200/80 bg-slate-50/80 focus:bg-white focus:outline-none focus:border-indigo-500 flex-1 min-w-0 sm:w-56 max-w-[260px] truncate"
                value={selectedSchedule}
                onChange={(e) => setSelectedSchedule(e.target.value)}
              >
                <option value="">-- Chọn ngày thi TN --</option>
                {schedules.map((sc) => (
                  <option key={sc.id} value={sc.exam_date}>
                    {sc.title} ({toDmyDash(sc.exam_date) || sc.exam_date})
                  </option>
                ))}
              </select>

              <Button
                size="sm"
                onClick={handleAssign}
                disabled={
                  assigning || selectedCccds.size === 0 || !selectedSchedule
                }
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>{assigning ? "Đang xếp..." : "Xác nhận xếp lịch"}</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="max-h-[70dvh] overflow-auto bg-white">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3.5 w-12 text-center whitespace-nowrap">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả học viên đủ điều kiện"
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                    checked={
                      visibleStudents.length > 0 &&
                      selectedCccds.size > 0 &&
                      visibleStudents
                        .filter((s) =>
                          eligFilter === "INELIGIBLE" ? true : s.isEligible
                        )
                        .every((s) => selectedCccds.has(s.cccd))
                    }
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-3 py-3.5 w-14 text-center whitespace-nowrap">
                  STT
                </th>
                <th className="px-4 py-3.5">Học viên / Khóa / Hạng</th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  5 PDF Lý Thuyết
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  File DAT
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  File Mô Phỏng
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Đủ Xăng/Dầu
                </th>
                <th className="px-4 py-3.5 text-center whitespace-nowrap w-40">
                  Kết luận ĐK
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="text-center py-10 text-slate-400 text-xs font-medium"
                  >
                    Đang tải danh sách phòng chờ...
                  </td>
                </tr>
              ) : visibleStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="text-center py-10 text-slate-400 text-sm"
                  >
                    Không có học viên nào đang chờ xét duyệt khớp bộ lọc
                  </td>
                </tr>
              ) : (
                visibleStudents.map((st, i) => {
                  const isSelected = selectedCccds.has(st.cccd);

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
                          aria-label={`Chọn ${st.name}`}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                          checked={isSelected}
                          onChange={() => toggleSelect(st.cccd)}
                        />
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-500 text-center whitespace-nowrap tabular-nums">
                        {i + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800 flex items-center gap-2 flex-wrap">
                          <span>{st.name}</span>
                          {st.in_hop_dong ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              HĐ ✓
                            </span>
                          ) : null}
                          {st.in_thanh_ly ? (
                            <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-bold">
                              TL ✓
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono whitespace-nowrap tabular-nums">
                            CCCD: {st.cccd}
                          </span>
                          {st.ma_dk && (
                            <span className="font-mono text-indigo-700 bg-indigo-50/70 px-1.5 py-0.5 rounded border border-indigo-100 whitespace-nowrap">
                              Mã ĐK: {st.ma_dk}
                            </span>
                          )}
                          {st.dob && (
                            <span className="whitespace-nowrap">
                              NS: {toDmyDash(st.dob) || st.dob}
                            </span>
                          )}
                          {st.khoa && (
                            <span className="text-slate-600 font-semibold whitespace-nowrap">
                              • Khóa:{" "}
                              {st.ten_khoa && st.ten_khoa !== st.khoa
                                ? `${st.ten_khoa} [${st.khoa}]`
                                : st.ten_khoa || st.khoa}
                            </span>
                          )}
                          {st.hang && (
                            <span className="font-semibold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100 whitespace-nowrap">
                              Hạng {st.hang}
                              {st.hang_gplx_da_co ? ` (đã có ${st.hang_gplx_da_co})` : ""}
                            </span>
                          )}
                          {st.nguoi_phu_trach && (
                            <span className="text-slate-600 font-medium">
                              • GV/PT: {st.nguoi_phu_trach}
                            </span>
                          )}
                          {st.is_retake ? (
                            <span className="text-amber-700 font-bold border border-amber-200 bg-amber-50 px-1.5 py-0.5 rounded whitespace-nowrap">
                              Thi lại
                            </span>
                          ) : null}
                        </div>
                      </td>

                      {/* 1. Lý thuyết */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <input
                          type="checkbox"
                          aria-label="5 PDF Lý thuyết"
                          className="w-4 h-4 text-indigo-600 rounded border-slate-300 cursor-pointer"
                          checked={Boolean(st.has_5_pdf_lt)}
                          onChange={() =>
                            handleToggle(
                              st.cccd,
                              "has_5_pdf_lt",
                              Boolean(st.has_5_pdf_lt)
                            )
                          }
                        />
                      </td>

                      {/* 2. DAT */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {st.isMoto ? (
                          <span className="text-[11px] text-slate-400 font-medium">
                            Miễn (Mô tô)
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            aria-label="File DAT"
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 cursor-pointer"
                            checked={Boolean(st.has_file_dat)}
                            onChange={() =>
                              handleToggle(
                                st.cccd,
                                "has_file_dat",
                                Boolean(st.has_file_dat)
                              )
                            }
                          />
                        )}
                      </td>

                      {/* 3. Mô phỏng */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {st.isMoto ? (
                          <span className="text-[11px] text-slate-400 font-medium">
                            Miễn (Mô tô)
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            aria-label="File Mô phỏng"
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 cursor-pointer"
                            checked={Boolean(st.has_file_mp)}
                            onChange={() =>
                              handleToggle(
                                st.cccd,
                                "has_file_mp",
                                Boolean(st.has_file_mp)
                              )
                            }
                          />
                        )}
                      </td>

                      {/* 4. Xăng dầu */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {st.isMoto ? (
                          <span className="text-[11px] text-slate-400 font-medium">
                            Miễn (Mô tô)
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            aria-label="Đủ Xăng/Dầu"
                            className="w-4 h-4 text-indigo-600 rounded border-slate-300 cursor-pointer"
                            checked={Boolean(st.has_xang_dau)}
                            onChange={() =>
                              handleToggle(
                                st.cccd,
                                "has_xang_dau",
                                Boolean(st.has_xang_dau)
                              )
                            }
                          />
                        )}
                      </td>

                      {/* Kết luận ĐK */}
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {st.isEligible ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Đủ ĐK
                          </span>
                        ) : (
                          <div className="flex flex-col items-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200/80 whitespace-nowrap">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> Chưa đủ
                            </span>
                            <span
                              className="text-[10px] text-rose-600 mt-0.5 max-w-[150px] truncate"
                              title={st.missingReasons.join(", ")}
                            >
                              Thiếu: {st.missingReasons.join(", ")}
                            </span>
                          </div>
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
