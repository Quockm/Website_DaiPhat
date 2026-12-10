"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  RotateCcw,
  AlertCircle,
  Search,
  X,
  CheckCircle2,
  Download,
  RefreshCw,
  ExternalLink,
} from "lucide-react";

interface CourseOverviewRow {
  maKhoa: string;
  tenKhoa: string;
  hang: string;
  khaiGiang: string;
  beGiang: string;
  siSo: number;
  isMoto: boolean;
  decisionsCount: number;
  hasLessonPlan: boolean;
  contractsPrinted: number;
}

interface PrintLog {
  id: number;
  entity_type: string;
  entity_id: string;
  entity_name: string;
  course_code?: string;
  document_type: string;
  document_name: string;
  printed_by: string;
  printed_at: string;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  HOP_DONG: "Hợp đồng ĐT",
  PHIEU_THU: "Phiếu thu",
  THANH_LY: "Thanh lý",
  GIAO_AN: "Giáo án / Sổ",
  QUYET_DINH: "Quyết định khóa",
};

export default function LogbookClient({
  initialOverview,
  isAdmin,
  initialTab = "OVERVIEW",
}: {
  initialOverview: CourseOverviewRow[];
  isAdmin: boolean;
  initialTab?: "OVERVIEW" | "LOGS";
}) {
  const [activeTab, setActiveTab] = useState<"OVERVIEW" | "LOGS">(initialTab);

  // Tab 1 state
  const [overviewSearch, setOverviewSearch] = useState("");
  const [overviewType, setOverviewType] = useState<"ALL" | "OTO" | "MOTO">(
    "ALL"
  );

  // Tab 2 state
  const [logs, setLogs] = useState<PrintLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logSearch, setLogSearch] = useState("");
  const [docTypeFilter, setDocTypeFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Password modal cho tài khoản không phải Admin
  const [pendingResetIds, setPendingResetIds] = useState<number[] | null>(null);
  const [password, setPassword] = useState("");

  const fetchLogs = async () => {
    setLoadingLogs(true);
    try {
      const res = await fetch("/api/logs/prints");
      const data = await res.json();
      if (data.success) {
        setLogs(data.data || []);
        setSelectedIds([]);
      }
    } catch {}
    setLoadingLogs(false);
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filteredOverview = useMemo(() => {
    const q = overviewSearch.trim().toLowerCase();
    return initialOverview.filter((c) => {
      if (overviewType === "MOTO" && !c.isMoto) return false;
      if (overviewType === "OTO" && c.isMoto) return false;
      if (q) {
        return (
          c.maKhoa.toLowerCase().includes(q) ||
          c.tenKhoa.toLowerCase().includes(q) ||
          c.hang.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [initialOverview, overviewType, overviewSearch]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((log) => {
      if (docTypeFilter !== "ALL" && log.document_type !== docTypeFilter)
        return false;
      if (q) {
        return (
          (log.entity_name || "").toLowerCase().includes(q) ||
          (log.entity_id || "").toLowerCase().includes(q) ||
          (log.course_code || "").toLowerCase().includes(q) ||
          (log.document_name || "").toLowerCase().includes(q) ||
          (log.printed_by || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [logs, docTypeFilter, logSearch]);

  const executeReset = async (ids: number[], pwd?: string) => {
    try {
      const res = await fetch("/api/logs/prints/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, password: pwd || "" }),
      });
      const data = await res.json();
      if (data.success) {
        setPendingResetIds(null);
        setPassword("");
        await fetchLogs();
      } else {
        alert(data.error || "Không thể cấp phép in lại.");
      }
    } catch {
      alert("Lỗi kết nối máy chủ.");
    }
  };

  const requestReset = (ids: number[]) => {
    if (ids.length === 0) return;
    if (isAdmin) {
      if (
        confirm(
          `Cấp phép in lại cho ${ids.length} bản ghi đã chọn?`
        )
      ) {
        executeReset(ids);
      }
    } else {
      setPendingResetIds(ids);
    }
  };

  const toggleSelectAll = () => {
    const allVisibleIds = filteredLogs.map((l) => l.id);
    if (
      allVisibleIds.length > 0 &&
      allVisibleIds.every((id) => selectedIds.includes(id))
    ) {
      setSelectedIds([]);
    } else {
      setSelectedIds(allVisibleIds);
    }
  };

  const handleExportLogsExcel = () => {
    if (filteredLogs.length === 0) return;
    const ws = XLSX.utils.json_to_sheet(
      filteredLogs.map((l, idx) => ({
        STT: idx + 1,
        "Biểu mẫu": l.document_name,
        "Phân loại": DOC_TYPE_LABELS[l.document_type] || l.document_type,
        "Học viên / Đối tượng": l.entity_name,
        "Mã định danh / CCCD": l.entity_id,
        "Khóa học": l.course_code || "",
        "Người thực hiện": l.printed_by || "",
        "Thời gian": l.printed_at
          ? new Date(l.printed_at).toLocaleString("vi-VN")
          : "",
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "NhatKyInAn");
    XLSX.writeFile(wb, `NhatKy_SoSach_${Date.now()}.xlsx`);
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        {/* Thanh chuyển Tab chính */}
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-200/60 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab("OVERVIEW")}
              className={`h-7 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === "OVERVIEW"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Tiến độ Sổ sách theo Khóa ({initialOverview.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("LOGS")}
              className={`h-7 px-3 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === "LOGS"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Nhật ký In ấn &amp; Cấp phép In lại ({logs.length})
            </button>
          </div>

          {activeTab === "OVERVIEW" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/courses/records-tracking"
                className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
              >
                <span>Theo dõi Đầy Đủ 6 Nhóm Sổ Sách &amp; BC &rarr;</span>
              </Link>

              <select
                value={overviewType}
                onChange={(e) => setOverviewType(e.target.value as any)}
                className="h-8 px-2.5 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700"
              >
                <option value="ALL">Tất cả khóa</option>
                <option value="OTO">Khóa Ô tô</option>
                <option value="MOTO">Khóa Mô tô</option>
              </select>

              <div className="relative w-48 sm:w-60">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm mã khóa, hạng..."
                  value={overviewSearch}
                  onChange={(e) => setOverviewSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={docTypeFilter}
                onChange={(e) => setDocTypeFilter(e.target.value)}
                className="h-8 px-2.5 border border-slate-200 rounded-lg bg-white text-xs font-medium text-slate-700"
              >
                <option value="ALL">Tất cả loại biểu mẫu</option>
                <option value="HOP_DONG">Hợp đồng ĐT</option>
                <option value="PHIEU_THU">Phiếu thu</option>
                <option value="THANH_LY">Biên bản thanh lý</option>
                <option value="GIAO_AN">Giáo án / Sổ lên lớp</option>
                <option value="QUYET_DINH">Quyết định khóa</option>
              </select>

              <div className="relative w-48 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm tên, CCCD, khóa, người in..."
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  className="w-full h-8 pl-8 pr-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                />
              </div>

              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => requestReset(selectedIds)}
                  className="h-8 px-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  Cho in lại ({selectedIds.length})
                </button>
              )}

              <button
                type="button"
                onClick={fetchLogs}
                className="h-8 px-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${
                    loadingLogs ? "animate-spin" : ""
                  }`}
                />
                Làm mới
              </button>

              <button
                type="button"
                onClick={handleExportLogsExcel}
                disabled={filteredLogs.length === 0}
                className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Xuất Excel
              </button>
            </div>
          )}
        </div>

        {/* NỘI DUNG TAB 1: TIẾN ĐỘ SỔ SÁCH THEO KHÓA */}
        {activeTab === "OVERVIEW" ? (
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Mã khóa</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Hạng / Sĩ số</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Thời gian khóa</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Quyết định khóa</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Giáo án &amp; Sổ</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Hợp đồng ĐT</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">
                    Mở nhanh
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOverview.map((c) => {
                  const qdDone = c.decisionsCount >= 5;
                  const hdDone = c.siSo > 0 && c.contractsPrinted >= c.siSo;
                  const lpHref = c.isMoto
                    ? `/lesson-plans/moto?course=${encodeURIComponent(c.maKhoa)}`
                    : `/lesson-plans/oto?course=${encodeURIComponent(c.maKhoa)}`;

                  return (
                    <tr
                      key={c.maKhoa}
                      className="hover:bg-slate-50/80 transition-colors bg-white"
                    >
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {c.maKhoa}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="inline-flex px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold">
                          {c.hang || "—"}
                        </span>
                        <span className="ml-2 text-xs font-medium text-slate-600 tabular-nums">
                          {c.siSo} HV
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-xs tabular-nums text-slate-600">
                        {c.khaiGiang || "—"} &rarr; {c.beGiang || "—"}
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border tabular-nums ${
                            qdDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : c.decisionsCount > 0
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-slate-50 text-slate-500 border-slate-200"
                          }`}
                        >
                          {qdDone && <CheckCircle2 className="w-3 h-3" />}
                          {Math.min(5, c.decisionsCount)}/5 file
                        </span>
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {c.hasLessonPlan ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            Đã lưu NAS
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Chưa lưu ZIP
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold border tabular-nums ${
                            hdDone
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : c.contractsPrinted > 0
                                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                : "bg-slate-50 text-slate-500 border-slate-200"
                          }`}
                        >
                          {c.contractsPrinted}/{c.siSo} HV
                        </span>
                      </td>

                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Link
                            href={`/records/decisions?course=${encodeURIComponent(
                              c.maKhoa
                            )}`}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 whitespace-nowrap"
                          >
                            Quyết định
                          </Link>
                          <Link
                            href={lpHref}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 whitespace-nowrap"
                          >
                            Giáo án
                          </Link>
                          <Link
                            href={`/records/contracts?course=${encodeURIComponent(
                              c.maKhoa
                            )}`}
                            className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 whitespace-nowrap"
                          >
                            Hợp đồng <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredOverview.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="p-12 text-center text-slate-400 text-sm"
                    >
                      Không tìm thấy khóa đào tạo nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* NỘI DUNG TAB 2: NHẬT KÝ IN ẤN & CẤP PHÉP IN LẠI */
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-xs sm:text-sm text-left text-slate-600">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredLogs.length > 0 &&
                        filteredLogs.every((l) => selectedIds.includes(l.id))
                      }
                      onChange={toggleSelectAll}
                      className="rounded w-3.5 h-3.5 text-indigo-600 cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-2.5">Tên biểu mẫu</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Phân loại</th>
                  <th className="px-4 py-2.5">Học viên / Đối tượng</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Khóa</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Người in</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Thời gian</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingLogs ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-slate-400">
                      Đang tải nhật ký...
                    </td>
                  </tr>
                ) : filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-slate-400">
                      Chưa có nhật ký in ấn nào khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => {
                    const checked = selectedIds.includes(log.id);
                    return (
                      <tr
                        key={log.id}
                        className="hover:bg-slate-50/80 transition-colors bg-white"
                      >
                        <td className="px-4 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedIds((prev) => [...prev, log.id]);
                              } else {
                                setSelectedIds((prev) =>
                                  prev.filter((id) => id !== log.id)
                                );
                              }
                            }}
                            className="rounded w-3.5 h-3.5 text-indigo-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900">
                          {log.document_name}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold">
                            {DOC_TYPE_LABELS[log.document_type] ||
                              log.document_type}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-800">
                            {log.entity_name}
                          </div>
                          {log.entity_type === "STUDENT" && (
                            <div className="text-[11px] font-mono text-slate-400">
                              {log.entity_id}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap font-medium text-slate-700">
                          {log.course_code || "—"}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-xs text-slate-600">
                          {log.printed_by || "—"}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-xs tabular-nums text-slate-600">
                          {log.printed_at
                            ? new Date(log.printed_at).toLocaleString("vi-VN")
                            : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => requestReset([log.id])}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                          >
                            <RotateCcw className="w-3 h-3 shrink-0" />
                            Cho in lại
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* POPUP NHẬP MẬT KHẨU QUẢN TRỊ (CHỈ HIỆN KHI USER KHÔNG PHẢI ADMIN) */}
      {pendingResetIds && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setPendingResetIds(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden animate-ui-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 border-b border-slate-200/80 px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">
                  Xác nhận cấp phép in lại ({pendingResetIds.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingResetIds(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <label className="text-xs font-medium text-slate-700 block">
                Mật khẩu quản trị
              </label>
              <input
                type="password"
                className="w-full h-9 border border-slate-300 rounded-lg px-3 text-sm"
                placeholder="Nhập mật khẩu..."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) =>
                  e.key === "Enter" && executeReset(pendingResetIds, password)
                }
                autoFocus
              />
            </div>

            <div className="bg-slate-50 border-t border-slate-100 px-5 py-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingResetIds(null)}
                className="h-8 px-3 text-xs font-semibold text-slate-600 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => executeReset(pendingResetIds, password)}
                className="h-8 px-3.5 text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
