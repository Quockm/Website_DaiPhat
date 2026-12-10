"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from "lucide-react";
import {
  bulkUpdateLicenseStatus,
  getLicenseIssuanceStudents,
  importLicenseNumbersBatch,
  type LicenseStatus,
  type LicenseStudentRow,
  updateStudentLicenseRecord,
} from "@/actions/testing/licenses.actions";
import { DateInput } from "@/components/ui/date-input";
import { useToast } from "@/components/ui/toast";

const STATUS_META: Record<
  LicenseStatus,
  { label: string; badgeCls: string; dotCls: string }
> = {
  CHO_CAP: {
    label: "Chờ Sở cấp bằng",
    badgeCls: "bg-amber-50 text-amber-800 border-amber-200",
    dotCls: "bg-amber-500",
  },
  DA_VE_TT: {
    label: "Đã có bằng tại TT",
    badgeCls: "bg-sky-50 text-sky-800 border-sky-200",
    dotCls: "bg-sky-600",
  },
  DA_TRA_HV: {
    label: "Đã phát bằng HV",
    badgeCls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotCls: "bg-emerald-600",
  },
};

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(Math.max(0, Number(amount) || 0))}đ`;
}

export function LicensesClient() {
  const { toast } = useToast();
  const [rows, setRows] = useState<LicenseStudentRow[]>([]);
  const [canWrite, setCanWrite] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | LicenseStatus>("ALL");
  const [vehicleGroupFilter, setVehicleGroupFilter] = useState<
    "ALL" | "OTO" | "MOTO"
  >("ALL");
  const [examDateFilter, setExamDateFilter] = useState("ALL");
  const [debtFilter, setDebtFilter] = useState<"ALL" | "HAS_DEBT" | "NO_DEBT">(
    "ALL"
  );

  const [selectedCccds, setSelectedCccds] = useState<Set<string>>(new Set());
  const [editingRow, setEditingRow] = useState<LicenseStudentRow | null>(null);
  const [editLicenseNum, setEditLicenseNum] = useState("");
  const [editStatus, setEditStatus] = useState<LicenseStatus>("DA_VE_TT");
  const [editRecDate, setEditRecDate] = useState("");
  const [editHandDate, setEditHandDate] = useState("");
  const [editHandBy, setEditHandBy] = useState("");
  const [editNote, setEditNote] = useState("");
  const [confirmDebtOverride, setConfirmDebtOverride] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getLicenseIssuanceStudents();
      if (res.success) {
        setRows(res.data || []);
        setCanWrite(Boolean(res.canWrite));
      } else {
        toast({
          type: "error",
          title: "Không thể tải danh sách Cấp bằng GPLX",
          description: res.error,
        });
      }
    } finally {
      setSelectedCccds(new Set());
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const examDateOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      const dt = r.passedExamDate || r.examDate;
      if (dt) set.add(dt);
    }
    return Array.from(set);
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "ALL" && r.licenseStatus !== statusFilter) {
        return false;
      }
      if (vehicleGroupFilter === "OTO" && r.isMoto) return false;
      if (vehicleGroupFilter === "MOTO" && !r.isMoto) return false;
      if (examDateFilter !== "ALL") {
        const dt = r.passedExamDate || r.examDate;
        if (dt !== examDateFilter) return false;
      }
      if (debtFilter === "HAS_DEBT" && r.conNo <= 0) return false;
      if (debtFilter === "NO_DEBT" && r.conNo > 0) return false;

      if (q) {
        const hay =
          `${r.name} ${r.cccd} ${r.sdt} ${r.maKhoa} ${r.tenKhoa} ${r.licenseNumber} ${r.gv}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    rows,
    search,
    statusFilter,
    vehicleGroupFilter,
    examDateFilter,
    debtFilter,
  ]);

  const stats = useMemo(() => {
    let choCap = 0;
    let daVe = 0;
    let daTra = 0;
    let coNo = 0;
    for (const r of rows) {
      if (r.licenseStatus === "CHO_CAP") choCap++;
      else if (r.licenseStatus === "DA_VE_TT") daVe++;
      else if (r.licenseStatus === "DA_TRA_HV") daTra++;
      if (r.conNo > 0 && r.licenseStatus !== "DA_TRA_HV") coNo++;
    }
    return {
      total: rows.length,
      choCap,
      daVe,
      daTra,
      coNo,
    };
  }, [rows]);

  const openEditModal = (row: LicenseStudentRow, defaultNextStatus?: LicenseStatus) => {
    setEditingRow(row);
    setEditLicenseNum(row.licenseNumber || "");
    setEditStatus(
      defaultNextStatus ||
        (row.licenseStatus === "CHO_CAP" ? "DA_VE_TT" : row.licenseStatus)
    );
    setEditRecDate(row.licenseReceivedDate || "");
    setEditHandDate(row.licenseHandoverDate || "");
    setEditHandBy(row.licenseHandoverBy || "");
    setEditNote(row.licenseNote || "");
    setConfirmDebtOverride(false);
  };

  const handleSaveModal = async () => {
    if (!editingRow) return;
    if (
      editStatus === "DA_TRA_HV" &&
      editingRow.conNo > 0 &&
      !confirmDebtOverride
    ) {
      toast({
        type: "error",
        title: "Học viên đang còn nợ học phí",
        description:
          "Vui lòng kiểm tra công nợ với Phòng Kế toán hoặc tick xác nhận cho phép bàn giao bằng.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await updateStudentLicenseRecord({
        cccd: editingRow.cccd,
        licenseNumber: editLicenseNum,
        licenseStatus: editStatus,
        licenseReceivedDate: editRecDate,
        licenseHandoverDate: editHandDate,
        licenseHandoverBy: editHandBy,
        licenseNote: editNote,
        confirmDebtOverride,
      });
      if (res.success) {
        toast({
          type: "success",
          title: "Đã lưu thông tin Cấp bằng GPLX",
          description: `${editingRow.name} (${editingRow.cccd})`,
        });
        setEditingRow(null);
        await loadData();
      } else {
        toast({
          type: "error",
          title: "Không thể cập nhật",
          description: res.error,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkStatus = async (targetStatus: LicenseStatus) => {
    const ids = Array.from(selectedCccds);
    if (ids.length === 0) return;
    setSubmitting(true);
    try {
      const res = await bulkUpdateLicenseStatus({
        cccds: ids,
        licenseStatus: targetStatus,
      });
      if (res.success) {
        toast({
          type: "success",
          title: "Cập nhật hàng loạt thành công",
          description: res.message,
        });
        await loadData();
      } else {
        toast({
          type: "error",
          title: "Lỗi cập nhật hàng loạt",
          description: res.error,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitting(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, {
        defval: "",
      });

      const parsed: Array<{ cccd: string; licenseNumber: string }> = [];
      for (const r of jsonRows) {
        let cccd = "";
        let lic = "";
        for (const [k, v] of Object.entries(r)) {
          const nk = k
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase();
          if (
            !cccd &&
            (nk.includes("cccd") ||
              nk.includes("cmnd") ||
              nk.includes("can cuoc") ||
              nk.includes("dinh danh"))
          ) {
            cccd = String(v || "").trim();
          }
          if (
            !lic &&
            (nk.includes("gplx") ||
              nk.includes("so bang") ||
              nk.includes("so hieu"))
          ) {
            lic = String(v || "").trim();
          }
        }
        if (cccd && lic) {
          parsed.push({ cccd, licenseNumber: lic });
        }
      }

      if (parsed.length === 0) {
        toast({
          type: "error",
          title: "Không tìm thấy cột dữ liệu hợp lệ",
          description:
            "File Excel cần có cột Số CCCD (CCCD/CMND) và cột Số GPLX (Số GPLX/Số bằng/Số hiệu).",
        });
        return;
      }

      const res = await importLicenseNumbersBatch(parsed);
      if (res.success) {
        toast({
          type: "success",
          title: "Import danh sách Số GPLX thành công",
          description: res.message,
        });
        await loadData();
      } else {
        toast({
          type: "error",
          title: "Lỗi import Số GPLX",
          description: res.error,
        });
      }
    } catch (err: any) {
      toast({
        type: "error",
        title: "Không đọc được file Excel",
        description: err?.message || String(err),
      });
    } finally {
      setSubmitting(false);
      e.target.value = "";
    }
  };

  const handleExportExcel = () => {
    const exportData = filteredRows.map((r, idx) => ({
      STT: idx + 1,
      "Họ và tên": r.name,
      "Ngày sinh": r.dob,
      "Số CCCD": r.cccd,
      "Số điện thoại": r.sdt,
      Hạng: r.hang,
      Khóa: r.tenKhoa || r.maKhoa,
      "Ngày Đạt SH": r.passedExamDate || r.examDate,
      "Số GPLX": r.licenseNumber,
      "Trạng thái cấp bằng": STATUS_META[r.licenseStatus].label,
      "Ngày bằng về TT": r.licenseReceivedDate,
      "Ngày trả bằng": r.licenseHandoverDate,
      "Người bàn giao / Nhận": r.licenseHandoverBy,
      "Còn nợ học phí": r.conNo,
      "Ký nhận": "",
    }));
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DS_Cap_Bang_GPLX");
    XLSX.writeFile(wb, `Danh_Sach_Cap_Bang_GPLX.xlsx`);
  };

  const allVisibleSelected =
    filteredRows.length > 0 &&
    filteredRows.every((r) => selectedCccds.has(r.cccd));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedCccds(new Set());
    } else {
      setSelectedCccds(new Set(filteredRows.map((r) => r.cccd)));
    }
  };

  const toggleRow = (cccd: string) => {
    setSelectedCccds((prev) => {
      const next = new Set(prev);
      if (next.has(cccd)) next.delete(cccd);
      else next.add(cccd);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* 4 Thẻ Thống kê Tổng quan Cấp bằng */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter("ALL")}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            statusFilter === "ALL"
              ? "bg-indigo-50/70 border-indigo-300 shadow-xs"
              : "bg-white border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Tổng Đạt Sát Hạch</span>
            <Award className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
            {stats.total}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Ô tô &amp; Mô tô đủ điều kiện cấp bằng
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("CHO_CAP")}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            statusFilter === "CHO_CAP"
              ? "bg-amber-50/80 border-amber-300 shadow-xs"
              : "bg-white border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-amber-800">
            <span>1. Chờ Sở Cấp Bằng</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-700 tabular-nums">
            {stats.choCap}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Đang chờ Sở in &amp; gửi GPLX về
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("DA_VE_TT")}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            statusFilter === "DA_VE_TT"
              ? "bg-sky-50/80 border-sky-300 shadow-xs"
              : "bg-white border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-sky-800">
            <span>2. Đã Có Bằng Tại TT</span>
            <PackageCheck className="w-4 h-4 text-sky-600" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-sky-700 tabular-nums">
            {stats.daVe}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Sẵn sàng hẹn học viên lên nhận
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("DA_TRA_HV")}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            statusFilter === "DA_TRA_HV"
              ? "bg-emerald-50/80 border-emerald-300 shadow-xs"
              : "bg-white border-slate-200 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-emerald-800">
            <span>3. Đã Trả Bằng Cho HV</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {stats.daTra}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Hoàn tất vòng đời hồ sơ đào tạo
          </div>
        </button>
      </div>

      {/* Thanh Bộ lọc & Thao tác */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-indigo-600" />
              Quản Lý Cấp Bằng &amp; Bàn Giao GPLX
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tự động tiếp nhận học viên Đạt Sát hạch (Ô tô &amp; Mô tô) &bull;
              Đối chiếu công nợ Kế toán trước khi trả bằng
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs">
                <FileSpreadsheet className="w-4 h-4" />
                <span>Import Số GPLX (.XLSX)</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleImportExcel}
                  disabled={submitting}
                />
              </label>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span>Xuất DS Ký Nhận</span>
            </button>

            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên HV, số CCCD, SĐT, Số GPLX, khóa..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={vehicleGroupFilter}
            onChange={(e) => setVehicleGroupFilter(e.target.value as any)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
          >
            <option value="ALL">Tất cả nhóm hạng (Ô tô &amp; Mô tô)</option>
            <option value="OTO">Chỉ hạng Ô tô (B, B01, C1...)</option>
            <option value="MOTO">Chỉ hạng Mô tô (A1, A)</option>
          </select>

          <select
            value={examDateFilter}
            onChange={(e) => setExamDateFilter(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
          >
            <option value="ALL">Tất cả kỳ Sát hạch</option>
            {examDateOptions.map((dt) => (
              <option key={dt} value={dt}>
                Kỳ Đạt SH: {dt}
              </option>
            ))}
          </select>

          <select
            value={debtFilter}
            onChange={(e) => setDebtFilter(e.target.value as any)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white"
          >
            <option value="ALL">Tất cả công nợ</option>
            <option value="NO_DEBT">Đã hoàn tất học phí (Nợ = 0)</option>
            <option value="HAS_DEBT">
              Đang còn nợ học phí ({stats.coNo})
            </option>
          </select>
        </div>

        {/* Thanh Thao tác Hàng loạt khi có chọn dòng */}
        {canWrite && selectedCccds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-indigo-50/90 border border-indigo-200 rounded-lg px-3 py-2">
            <span className="text-xs font-bold text-indigo-900">
              Đang chọn {selectedCccds.size} học viên
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkStatus("DA_VE_TT")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Đánh dấu Bằng đã về TT</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleBulkStatus("DA_TRA_HV")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Xác nhận Đã trả bằng (HV hết nợ)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bảng Danh sách Học viên Đạt SH & Cấp bằng */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto max-h-[70dvh]">
          <table className="w-full text-left text-xs text-slate-700 whitespace-nowrap">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              <tr>
                {canWrite && (
                  <th className="px-3 py-3 w-9 text-center">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                    />
                  </th>
                )}
                <th className="px-3 py-3">STT</th>
                <th className="px-3 py-3">Học viên</th>
                <th className="px-3 py-3">Hạng / Khóa</th>
                <th className="px-3 py-3">Ngày Đạt SH</th>
                <th className="px-3 py-3">Công nợ KT</th>
                <th className="px-3 py-3">Số GPLX</th>
                <th className="px-3 py-3">Trạng thái Cấp bằng</th>
                <th className="px-3 py-3">Bàn giao</th>
                {canWrite && <th className="px-3 py-3 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={canWrite ? 10 : 8}
                    className="px-4 py-10 text-center text-slate-500 font-medium"
                  >
                    Đang tải danh sách học viên Đạt Sát hạch...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canWrite ? 10 : 8}
                    className="px-4 py-10 text-center text-slate-500 font-medium"
                  >
                    Không có học viên nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const meta = STATUS_META[row.licenseStatus];
                  return (
                    <tr
                      key={row.cccd}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      {canWrite && (
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={selectedCccds.has(row.cccd)}
                            onChange={() => toggleRow(row.cccd)}
                            className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-3 py-2.5 font-semibold text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">
                          {row.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {row.cccd}
                          {row.sdt ? ` • ${row.sdt}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10.5px] font-extrabold border ${
                              row.isMoto
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-indigo-50 text-indigo-700 border-indigo-200"
                            }`}
                          >
                            {row.hang || "-"}
                          </span>
                          <span className="font-semibold text-slate-700">
                            {row.tenKhoa || row.maKhoa || "-"}
                          </span>
                        </div>
                        {row.gv && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            GV: {row.gv}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-emerald-700 tabular-nums">
                        {row.passedExamDate || row.examDate || "-"}
                      </td>
                      <td className="px-3 py-2.5">
                        {row.conNo > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-bold tabular-nums">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Nợ {formatVnd(row.conNo)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                            Đủ học phí
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                        {row.licenseNumber || (
                          <span className="text-slate-400 font-sans font-normal">
                            Chưa nhập
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.badgeCls}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${meta.dotCls}`}
                          />
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-slate-600">
                        {row.licenseStatus === "DA_TRA_HV" ? (
                          <div>
                            <div className="font-bold text-slate-800">
                              {row.licenseHandoverDate || "Đã giao"}
                            </div>
                            {row.licenseHandoverBy && (
                              <div className="text-slate-500">
                                {row.licenseHandoverBy}
                              </div>
                            )}
                          </div>
                        ) : row.licenseReceivedDate ? (
                          <span>Về TT: {row.licenseReceivedDate}</span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      {canWrite && (
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {row.licenseStatus !== "DA_TRA_HV" && (
                              <button
                                type="button"
                                onClick={() => openEditModal(row, "DA_TRA_HV")}
                                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                              >
                                Trả bằng
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              Cập nhật
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Popup Cập nhật Số GPLX & Bàn giao bằng */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Cập nhật Cấp bằng &amp; Bàn giao GPLX
                </h3>
                <p className="text-xs text-slate-500">
                  {editingRow.name} &bull; CCCD: {editingRow.cccd} &bull; Hạng{" "}
                  {editingRow.hang}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {editingRow.conNo > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 space-y-2">
                  <div className="flex items-center gap-2 font-extrabold">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>
                      Cảnh báo công nợ: Học viên còn nợ{" "}
                      {formatVnd(editingRow.conNo)}
                    </span>
                  </div>
                  {editStatus === "DA_TRA_HV" && (
                    <label className="flex items-start gap-2 cursor-pointer font-semibold text-rose-900 pt-1">
                      <input
                        type="checkbox"
                        checked={confirmDebtOverride}
                        onChange={(e) =>
                          setConfirmDebtOverride(e.target.checked)
                        }
                        className="mt-0.5 w-4 h-4 rounded accent-rose-600"
                      />
                      <span>
                        Tôi xác nhận Kế toán đã kiểm tra thu đủ hoặc duyệt cho
                        phép bàn giao bằng GPLX cho học viên này.
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Trạng thái cấp bằng
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as LicenseStatus)
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-semibold text-slate-800 bg-white"
                  >
                    <option value="CHO_CAP">1. Chờ Sở cấp bằng</option>
                    <option value="DA_VE_TT">2. Đã có bằng tại Trung tâm</option>
                    <option value="DA_TRA_HV">
                      3. Đã bàn giao bằng cho Học viên
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Số hiệu GPLX
                  </label>
                  <input
                    type="text"
                    value={editLicenseNum}
                    onChange={(e) => setEditLicenseNum(e.target.value)}
                    placeholder="VD: 790261001234"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Ngày bằng về Trung tâm
                  </label>
                  <DateInput
                    outputFormat="dmy-dash"
                    value={editRecDate}
                    onValueChange={setEditRecDate}
                    placeholder="dd-mm-yyyy (mặc định hôm nay)"
                    className="h-9 px-2.5 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Ngày trả bằng cho Học viên
                  </label>
                  <DateInput
                    outputFormat="dmy-dash"
                    value={editHandDate}
                    onValueChange={setEditHandDate}
                    placeholder="dd-mm-yyyy"
                    className="h-9 px-2.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Người nhận / Cán bộ bàn giao
                </label>
                <input
                  type="text"
                  value={editHandBy}
                  onChange={(e) => setEditHandBy(e.target.value)}
                  placeholder="Để trống sẽ tự ghi tên tài khoản đang đăng nhập"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Ghi chú bàn giao
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="VD: Học viên nhận trực tiếp kèm hồ sơ gốc / Ủy quyền..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-100 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSaveModal}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-2xs disabled:opacity-50"
              >
                {submitting ? "Đang lưu..." : "Lưu thông tin"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
