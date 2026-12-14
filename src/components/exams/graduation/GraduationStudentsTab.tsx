"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Users,
  FileSpreadsheet,
  Trash2,
  CheckCircle2,
  Search,
  RefreshCw,
  BellRing,
  Edit3,
  AlertCircle,
  ClipboardCheck,
  ListOrdered,
} from "lucide-react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import {
  getGraduationStudents,
  bulkUnassignExamDates,
  normalizeGraduationExamDateStt,
} from "@/actions/graduation/graduation.actions";
import { toDmyDash } from "@/lib/date-utils";
import { evaluateGraduationEligibility } from "@/lib/graduation-logic";
import { useToast } from "@/components/ui/toast";
import { GraduationWorkflowBar } from "./GraduationWorkflowBar";

export function GraduationStudentsTab() {
  const { toast } = useToast();
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterDate, setFilterDate] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterHang, setFilterHang] = useState("");
  const [selectedCccds, setSelectedCccds] = useState<Set<string>>(new Set());
  const [unassigning, setUnassigning] = useState(false);
  const [normalizingStt, setNormalizingStt] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const res = await getGraduationStudents();
    if (res.success) {
      setStudents(res.data || []);
    } else {
      toast({
        type: "error",
        title: "Không thể tải danh sách dự thi",
        description: res.error,
      });
    }
    setSelectedCccds(new Set());
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const assignedStudents = useMemo(
    () => students.filter((st) => Boolean(st.exam_date && String(st.exam_date).trim())),
    [students]
  );

  const examDates = useMemo(
    () =>
      Array.from(new Set(assignedStudents.map((s) => s.exam_date))).sort((a, b) =>
        String(b).localeCompare(String(a), "vi")
      ),
    [assignedStudents]
  );

  const hangOptions = useMemo(() => {
    const defaults = ["B01", "B-TD", "B", "B-SS", "C1", "C"];
    const dynamic = assignedStudents
      .filter((s) => s.hang)
      .map((s) => String(s.hang).trim());
    return Array.from(new Set([...defaults, ...dynamic]));
  }, [assignedStudents]);

  useEffect(() => {
    if (!filterDate && examDates.length > 0) {
      setFilterDate(examDates[0]);
    }
  }, [examDates, filterDate]);

  const filteredStudents = useMemo(() => {
    const lower = searchTerm.trim().toLowerCase();
    const list = assignedStudents.filter((s) => {
      if (filterDate && s.exam_date !== filterDate) return false;
      if (filterHang && s.hang !== filterHang) return false;
      if (lower) {
        if (
          String(s.stt || "").toLowerCase() !== lower &&
          !s.name?.toLowerCase().includes(lower) &&
          !s.cccd?.toLowerCase().includes(lower) &&
          !s.ma_dk?.toLowerCase().includes(lower) &&
          !s.sbd?.toLowerCase().includes(lower) &&
          !s.khoa?.toLowerCase().includes(lower) &&
          !s.ten_khoa?.toLowerCase().includes(lower) &&
          !s.nguoi_phu_trach?.toLowerCase().includes(lower)
        ) {
          return false;
        }
      }
      return true;
    });
    return [...list].sort((a, b) => {
      const sa = parseInt(String(a.stt || "").replace(/\D/g, ""), 10);
      const sb = parseInt(String(b.stt || "").replace(/\D/g, ""), 10);
      if (Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb) {
        return sa - sb;
      }
      if (Number.isFinite(sa) && !Number.isFinite(sb)) return -1;
      if (!Number.isFinite(sa) && Number.isFinite(sb)) return 1;
      return String(a.name || "").localeCompare(String(b.name || ""), "vi");
    });
  }, [assignedStudents, filterDate, filterHang, searchTerm]);

  const handleNormalizeStt = async () => {
    if (!filterDate) {
      toast({
        type: "error",
        title: "Hãy chọn 1 ngày thi cụ thể để chuẩn hóa STT (1..N)",
      });
      return;
    }
    setNormalizingStt(true);
    const res = await normalizeGraduationExamDateStt(filterDate, true);
    setNormalizingStt(false);
    if (res.success) {
      toast({
        type: "success",
        title: `Đã chuẩn hóa STT 1..${res.total || filteredStudents.length} cho kỳ thi ${toDmyDash(filterDate) || filterDate}`,
      });
      loadData();
    } else {
      toast({
        type: "error",
        title: "Không thể chuẩn hóa STT",
        description: res.error,
      });
    }
  };

  const handleUnassignMany = async (cccds: string[]) => {
    if (cccds.length === 0) return;
    if (
      !confirm(
        `Hủy lịch thi của ${cccds.length} học viên và đưa trở lại Phòng chờ Xét điều kiện?`
      )
    ) {
      return;
    }

    setUnassigning(true);
    const res = await bulkUnassignExamDates(cccds);
    setUnassigning(false);

    if (res.success) {
      toast({
        type: "success",
        title: `Đã trả ${cccds.length} học viên về Phòng chờ Xét điều kiện`,
      });
      loadData();
    } else {
      toast({
        type: "error",
        title: "Lỗi khi hủy lịch thi",
        description: res.error,
      });
    }
  };

  const toggleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedCccds(new Set(filteredStudents.map((s) => s.cccd)));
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

  const handleExportExcel = () => {
    if (filteredStudents.length === 0) return;
    const rows = filteredStudents.map((st, idx) => {
      const check = evaluateGraduationEligibility(st);
      return {
        STT: Number(st.stt) || idx + 1,
        SBD: st.sbd || "",
        "Mã đăng ký": st.ma_dk || "",
        CCCD: st.cccd || "",
        "Mã khóa": st.khoa || "",
        "Tên khóa": st.ten_khoa || "",
        "Họ và tên": st.name || "",
        "Ngày sinh": toDmyDash(st.dob) || st.dob || "",
        "Nơi cư trú": st.dia_chi || "",
        Hạng: st.hang || "",
        "Hạng GPLX đã có": st.hang_gplx_da_co || "",
        "Người phụ trách": st.nguoi_phu_trach || "",
        "Số HĐ": st.so_hop_dong || "",
        "Ngày ký HĐ": st.ngay_ky_hd || "",
        "Số TLHĐ": st.so_tlhd || "",
        "Ngày ký TLHĐ": st.ngay_ky_tlhd || "",
        "Phân loại": st.is_retake ? "Thi lại" : "Mới",
        "Điều kiện HS": check.isEligible
          ? "Đủ ĐK"
          : `Thiếu: ${check.missingReasons.join(", ")}`,
        "Ngày thi TN": toDmyDash(st.exam_date) || st.exam_date || "",
        "Kết quả": st.kq_final || "Chưa thi",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DS_DuThi_TotNghiep");
    XLSX.writeFile(
      wb,
      `Danh_Sach_Du_Thi_TN_${toDmyDash(filterDate) || filterDate || "TatCa"}.xlsx`
    );
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <GraduationWorkflowBar />

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-slate-200/85 bg-slate-50/70 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-indigo-600 text-white shadow-2xs shrink-0">
                <Users className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                Danh Sách Dự Thi Tốt Nghiệp
              </h2>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap shrink-0 tabular-nums">
                {filteredStudents.length} HV
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filterDate && (
                <button
                  type="button"
                  disabled={normalizingStt}
                  onClick={handleNormalizeStt}
                  className="h-8 px-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                  title="Đánh lại STT chuẩn 1..N khớp giữa Biên bản TN, Tờ Bill và Máy Duyệt Hồ Sơ"
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                  <span>
                    {normalizingStt ? "Đang đánh STT..." : "Chuẩn hóa STT (1..N)"}
                  </span>
                </button>
              )}

              <Link
                href={
                  filterDate
                    ? `/exams/graduation/checkin?examDate=${encodeURIComponent(filterDate)}`
                    : "/exams/graduation/checkin"
                }
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Mở Checkin &amp; In Bill Kỳ Này</span>
              </Link>

              <Link
                href="/zalo-oa/exam-reminder"
                className="h-8 px-3 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Gửi Zalo Nhắc Lịch TN</span>
              </Link>

              <Link
                href={
                  filterDate
                    ? `/exams/graduation/scores?date=${encodeURIComponent(filterDate)}`
                    : "/exams/graduation/scores"
                }
                className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Sang Nhập Điểm Kỳ Này &rarr;</span>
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
                <span>Tải lại</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-3 border-t border-slate-200/75 min-w-0">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[170px] sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Dò STT, tên, CCCD, khóa..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-9 pr-3 rounded-lg border border-slate-200/90 bg-white w-full text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <select
                aria-label="Lọc theo hạng"
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white w-full sm:w-36 text-xs sm:text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500 shrink-0"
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
              <select
                aria-label="Lọc ngày thi"
                className="h-9 px-3 rounded-lg border border-slate-200/90 bg-white w-full sm:w-52 max-w-[240px] truncate text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-indigo-500"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              >
                <option value="">Tất cả ngày thi ({assignedStudents.length})</option>
                {examDates.map((date) => (
                  <option key={date} value={date}>
                    Ngày thi: {toDmyDash(date) || date}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {selectedCccds.size > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={unassigning}
                  onClick={() => handleUnassignMany(Array.from(selectedCccds))}
                  className="bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 font-bold"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Trả về Phòng chờ ({selectedCccds.size})</span>
                </Button>
              )}

              <Button
                onClick={handleExportExcel}
                disabled={filteredStudents.length === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>Xuất Excel ({filteredStudents.length})</span>
              </Button>
            </div>
          </div>
        </div>

        <div className="max-h-[72dvh] overflow-auto bg-white">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200/85 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3.5 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả danh sách dự thi"
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                    checked={
                      filteredStudents.length > 0 &&
                      selectedCccds.size === filteredStudents.length
                    }
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-3 py-3.5 w-14 text-center whitespace-nowrap">
                  STT
                </th>
                <th className="px-3 py-3.5 whitespace-nowrap">SBD / CCCD</th>
                <th className="px-3 py-3.5 whitespace-nowrap">Khóa</th>
                <th className="px-4 py-3.5">Họ và tên</th>
                <th className="px-3 py-3.5 whitespace-nowrap">Ngày sinh</th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Hạng
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Loại
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap">
                  Điều kiện
                </th>
                <th className="px-3 py-3.5 text-center whitespace-nowrap w-20">
                  Hủy lịch
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={10}
                    className="text-center py-10 text-slate-400 text-xs font-medium"
                  >
                    Đang tải danh sách dự thi...
                  </td>
                </tr>
              ) : filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="text-center py-10 text-slate-400 text-sm"
                  >
                    Chưa có học viên nào được xếp lịch thi khớp bộ lọc
                  </td>
                </tr>
              ) : (
                filteredStudents.map((st, i) => {
                  const check = evaluateGraduationEligibility(st);
                  const isSelected = selectedCccds.has(st.cccd);

                  return (
                    <tr
                      key={st.cccd}
                      className={`transition-colors ${
                        isSelected ? "bg-indigo-50/50" : "hover:bg-indigo-50/25"
                      }`}
                    >
                      <td className="px-4 py-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${st.name}`}
                          className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                          checked={isSelected}
                          onChange={() => toggleSelect(st.cccd)}
                        />
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap tabular-nums">
                        <span className="inline-flex items-center justify-center min-w-[32px] px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 font-mono font-extrabold text-xs">
                          {st.stt || i + 1}
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                        {st.sbd && (
                          <div className="text-xs font-extrabold text-indigo-700">
                            SBD: {st.sbd}
                          </div>
                        )}
                        <div className="font-mono text-xs text-slate-600">
                          {st.cccd}
                        </div>
                        {st.ma_dk && (
                          <div className="text-[11px] font-mono text-slate-400">
                            {st.ma_dk}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-bold text-slate-800 text-xs">
                          {st.ten_khoa || st.khoa || "—"}
                        </div>
                        {st.khoa && st.ten_khoa && st.khoa !== st.ten_khoa && (
                          <div className="text-[11px] font-mono text-slate-400">
                            {st.khoa}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">
                        <div>{st.name}</div>
                        <div className="text-[11px] font-medium text-slate-400">
                          Ngày thi: {toDmyDash(st.exam_date) || st.exam_date}
                          {st.nguoi_phu_trach ? ` • GV: ${st.nguoi_phu_trach}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600 whitespace-nowrap tabular-nums">
                        {toDmyDash(st.dob) || st.dob || "-"}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold whitespace-nowrap">
                          {st.hang || "-"}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {st.is_retake ? (
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80 whitespace-nowrap">
                            Thi lại
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-700 whitespace-nowrap">
                            Mới
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {check.isEligible ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Đủ ĐK
                          </span>
                        ) : (
                          <span
                            title={`Thiếu: ${check.missingReasons.join(", ")}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200/80"
                          >
                            <AlertCircle className="w-3.5 h-3.5" /> Chưa đủ
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleUnassignMany([st.cccd])}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
                          title="Hủy lịch thi & trả về Phòng chờ"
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
      </div>
    </div>
  );
}
