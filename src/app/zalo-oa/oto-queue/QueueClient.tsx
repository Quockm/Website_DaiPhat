"use client";

import {
  Clock,
  Search,
  Trash2,
  CheckCircle2,
  XCircle,
  Pencil,
  X,
  Save,
  Send,
  RefreshCw,
  RotateCcw,
  CalendarClock,
  Download,
  ArrowRight,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { DateInput } from "@/components/ui/date-input";
import {
  deleteZaloQueueItem,
  updateZaloQueueDetails,
  sendZaloQueueItemNow,
  getZaloQueue,
  bulkUpdateOtoStage2Schedule,
} from "@/actions/zalo";
import { toDdMmYyyy, todayIsoDate } from "../components/zalo-file-utils";

const CAMPAIGN_LABELS: Record<string, string> = {
  OTO_GD2: "Ô tô GĐ2",
  TUYEN_SINH: "Trúng tuyển",
  HOC_SA_HINH: "Học Sa hình",
  NHAC_THI_SH: "Nhắc thi SH",
  NHAC_THI_TN: "Nhắc thi TN",
};

function normalizeQueueStatus(raw: any): "Pending" | "Sent" | "Failed" {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "sent" || s === "đã gửi" || s === "thành công") return "Sent";
  if (s === "failed" || s === "thất bại" || s.startsWith("lỗi")) return "Failed";
  return "Pending";
}

function toLocalDateTimeInput(val: any): string {
  if (!val) return "";
  const dt = new Date(val);
  if (isNaN(dt.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(
    dt.getDate()
  )}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function parseQueuePayload(rawJson?: string | null): Record<string, any> {
  if (!rawJson) return {};
  try {
    return JSON.parse(rawJson) || {};
  } catch {
    return {};
  }
}

export default function QueueClient({
  initialQueue,
  stage2Only = false,
  defaultCourseFilter = "ALL",
  onPendingGd2CountChange,
}: {
  initialQueue: any[];
  stage2Only?: boolean;
  defaultCourseFilter?: string;
  onPendingGd2CountChange?: (cnt: number) => void;
}) {
  const [queue, setQueue] = useState(initialQueue || []);
  const [searchTerm, setSearchTerm] = useState("");
  const [campaignFilter, setCampaignFilter] = useState<string>(
    stage2Only ? "OTO_GD2" : "ALL"
  );
  const [courseFilter, setCourseFilter] = useState(defaultCourseFilter || "ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "Pending" | "Sent" | "Failed"
  >(stage2Only ? "Pending" : "ALL");

  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [reloading, setReloading] = useState(false);

  // Popup đổi lịch hẹn GĐ2 hàng loạt cho cả khóa
  const [showBulkReschedule, setShowBulkReschedule] = useState(false);
  const [bulkCourse, setBulkCourse] = useState<string>("ALL");
  const [bulkDateIso, setBulkDateIso] = useState<string>(todayIsoDate());
  const [bulkTime, setBulkTime] = useState<string>("08:00");
  const [bulkSaving, setBulkSaving] = useState(false);

  useEffect(() => {
    setQueue(initialQueue || []);
  }, [initialQueue]);

  useEffect(() => {
    const gd2Pending = queue.filter(
      (q) =>
        (q.CampaignType || "OTO_GD2") === "OTO_GD2" &&
        normalizeQueueStatus(q.Status) === "Pending"
    ).length;
    onPendingGd2CountChange?.(gd2Pending);
  }, [queue, onPendingGd2CountChange]);

  const reloadQueue = async () => {
    setReloading(true);
    const fresh = await getZaloQueue(stage2Only ? "OTO_GD2" : "ALL");
    setQueue(fresh || []);
    setReloading(false);
  };

  const campaignScopedQueue = useMemo(() => {
    return queue.filter((q) => {
      const cType = q.CampaignType || "OTO_GD2";
      if (stage2Only) return cType === "OTO_GD2";
      if (campaignFilter === "ALL") return true;
      if (campaignFilter === "OTHER") return cType !== "OTO_GD2";
      return cType === campaignFilter;
    });
  }, [queue, stage2Only, campaignFilter]);

  const courseOptions = useMemo(() => {
    const s = new Set<string>();
    campaignScopedQueue.forEach((q) => {
      if (q.CourseName) s.add(q.CourseName);
    });
    return Array.from(s).sort();
  }, [campaignScopedQueue]);

  const counts = useMemo(() => {
    let pending = 0;
    let sent = 0;
    let failed = 0;
    campaignScopedQueue.forEach((q) => {
      if (courseFilter !== "ALL" && q.CourseName !== courseFilter) return;
      const st = normalizeQueueStatus(q.Status);
      if (st === "Sent") sent += 1;
      else if (st === "Failed") failed += 1;
      else pending += 1;
    });
    return { total: pending + sent + failed, pending, sent, failed };
  }, [campaignScopedQueue, courseFilter]);

  const filtered = useMemo(() => {
    const s = searchTerm.trim().toLowerCase();
    return campaignScopedQueue.filter((q) => {
      const st = normalizeQueueStatus(q.Status);
      if (statusFilter !== "ALL" && st !== statusFilter) return false;
      if (courseFilter !== "ALL" && q.CourseName !== courseFilter) return false;
      if (s) {
        return (
          (q.StudentName || "").toLowerCase().includes(s) ||
          (q.CCCD || "").toLowerCase().includes(s) ||
          (q.Phone || "").toLowerCase().includes(s) ||
          (q.CourseName || "").toLowerCase().includes(s) ||
          (q.TeacherName || "").toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [campaignScopedQueue, statusFilter, courseFilter, searchTerm]);

  const handleOpenEdit = (q: any, resetToPending = false) => {
    const payload = parseQueuePayload(q.PayloadJson);
    setEditingItem({
      id: q.ID,
      studentName: q.StudentName || "",
      cccd: q.CCCD || "",
      phone: q.Phone || "",
      courseType: q.CourseType || "",
      courseName: q.CourseName || "",
      scheduledTime: toLocalDateTimeInput(q.ScheduledTime),
      ngayBatDau: payload.ngay_bat_dau || "",
      ngayKetThuc: payload.ngay_ket_thuc || "",
      resetToPending,
    });
  };

  const handleSaveEdit = async () => {
    if (!editingItem) return;
    setSaving(true);
    const res = await updateZaloQueueDetails(editingItem);
    setSaving(false);
    if (res.success) {
      await reloadQueue();
      setEditingItem(null);
    } else {
      alert("Lỗi cập nhật: " + res.error);
    }
  };

  const handleBulkRescheduleSave = async () => {
    if (!bulkDateIso) {
      alert("Vui lòng chọn ngày hẹn gửi mới.");
      return;
    }
    const targetIso = `${bulkDateIso}T${bulkTime || "08:00"}:00`;
    setBulkSaving(true);
    const res = await bulkUpdateOtoStage2Schedule({
      courseName: bulkCourse,
      scheduledTimeIso: targetIso,
      ngayBatDauDmy: toDdMmYyyy(bulkDateIso),
    });
    setBulkSaving(false);
    if (res.success) {
      setShowBulkReschedule(false);
      await reloadQueue();
      alert(
        `Đã cập nhật giờ hẹn GĐ2 cho ${res.updatedCount || 0} học viên đang chờ!`
      );
    } else {
      alert("Lỗi cập nhật hàng loạt: " + (res.error || ""));
    }
  };

  const handleSendNow = async (q: any) => {
    if (
      !confirm(
        `Bắn ngay tin ZNS GĐ2 cho học viên ${q.StudentName} (${
          q.Phone || "chưa có SĐT"
        })?`
      )
    ) {
      return;
    }
    setSendingId(q.ID);
    const res = await sendZaloQueueItemNow(q.ID);
    setSendingId(null);
    await reloadQueue();
    if (!res.success) {
      alert("Gửi không thành công: " + (res.error || "Lỗi không xác định"));
    }
  };

  const handleDelete = async (q: any) => {
    if (!confirm(`Xóa dòng lịch hẹn của học viên ${q.StudentName}?`)) return;
    const res = await deleteZaloQueueItem(q.ID);
    if (res.success) {
      setQueue((prev) => prev.filter((item) => item.ID !== q.ID));
      if (editingItem?.id === q.ID) setEditingItem(null);
    } else {
      alert("Lỗi xóa: " + res.error);
    }
  };

  const handleExportExcel = () => {
    if (filtered.length === 0) {
      alert("Không có học viên nào trong danh sách để xuất Excel.");
      return;
    }
    const rows = filtered.map((q, idx) => {
      const payload = parseQueuePayload(q.PayloadJson);
      const st = normalizeQueueStatus(q.Status);
      return {
        STT: idx + 1,
        "Họ và Tên": q.StudentName || "",
        CCCD: q.CCCD || "",
        "Số điện thoại": q.Phone || "",
        "Giáo viên": q.TeacherName || "",
        "Khóa học": q.CourseName || "",
        Hạng: q.CourseType || "",
        "Trạng thái GĐ1": q.Gd1SentTime ? "Đã gửi GĐ1" : "Xếp lịch GĐ2",
        "Thời điểm gửi GĐ1": q.Gd1SentTime
          ? new Date(q.Gd1SentTime).toLocaleString("vi-VN")
          : "",
        "Ngày bắt đầu HP2 (GĐ2)": payload.ngay_bat_dau || "",
        "Ngày kết thúc khóa": payload.ngay_ket_thuc || "",
        "Giờ hẹn gửi GĐ2": q.ScheduledTime
          ? new Date(q.ScheduledTime).toLocaleString("vi-VN")
          : "",
        "Trạng thái GĐ2":
          st === "Pending"
            ? "Đang chờ gửi GĐ2"
            : st === "Sent"
            ? "Đã gửi GĐ2"
            : "Lỗi gửi GĐ2",
        "Chi tiết lỗi": q.ErrorDetail || "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "HangCho_GD2");
    XLSX.writeFile(wb, `HangCho_Zalo_GD2_${Date.now()}.xlsx`);
  };

  const tabs: Array<{
    key: "Pending" | "Sent" | "Failed" | "ALL";
    label: string;
    count: number;
  }> = [
    { key: "Pending", label: "Đang chờ GĐ2", count: counts.pending },
    { key: "Sent", label: "Đã gửi GĐ2", count: counts.sent },
    { key: "Failed", label: "Lỗi gửi", count: counts.failed },
    { key: "ALL", label: "Tất cả", count: counts.total },
  ];

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Thẻ tóm tắt trực quan tiến trình GĐ1 -> Chờ GĐ2 -> Đã gửi GĐ2 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter("Pending")}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === "Pending"
              ? "bg-amber-50/90 border-amber-300 shadow-2xs"
              : "bg-white border-slate-200/85 hover:border-amber-200"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Đã gửi GĐ1
              <ArrowRight className="w-3 h-3 text-slate-400" />
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              Đang chờ GĐ2
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {counts.pending}
            </span>
            <span className="text-xs text-slate-500">
              học viên sẽ tự động gửi khi đến giờ hẹn Học phần 2
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("Sent")}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === "Sent"
              ? "bg-emerald-50/90 border-emerald-300 shadow-2xs"
              : "bg-white border-slate-200/85 hover:border-emerald-200"
          }`}
        >
          <div className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Đã hoàn tất gửi GĐ2
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {counts.sent}
            </span>
            <span className="text-xs text-slate-500">
              học viên đã nhận đủ cả GĐ1 &amp; GĐ2
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("Failed")}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
            statusFilter === "Failed"
              ? "bg-rose-50/90 border-rose-300 shadow-2xs"
              : "bg-white border-slate-200/85 hover:border-rose-200"
          }`}
        >
          <div className="text-xs font-semibold text-rose-800 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
            Gửi lỗi cần kiểm tra lại SĐT
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {counts.failed}
            </span>
            <span className="text-xs text-slate-500">
              có thể sửa SĐT hoặc bấm Gửi ngay
            </span>
          </div>
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        {/* Thanh điều khiển lọc & hành động */}
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {!stage2Only && (
              <select
                value={campaignFilter}
                onChange={(e) => setCampaignFilter(e.target.value)}
                className="h-8 px-2.5 border border-indigo-200 rounded-lg text-xs font-bold bg-indigo-50/60 text-indigo-800"
              >
                <option value="ALL">Tất cả chiến dịch hẹn giờ</option>
                <option value="OTO_GD2">Chỉ Hàng chờ Ô tô GĐ2</option>
                <option value="OTHER">Trúng tuyển / Sa hình / Nhắc thi</option>
              </select>
            )}

            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-200/60 p-1 rounded-lg">
              {tabs.map((t) => {
                const active = statusFilter === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setStatusFilter(t.key)}
                    className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[11px] tabular-nums ${
                        active
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-slate-200/80 text-slate-600"
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded-lg text-xs font-medium bg-white text-slate-700 max-w-[210px]"
            >
              <option value="ALL">Tất cả khóa ({courseOptions.length})</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="relative w-48 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm tên, CCCD, SĐT, GV..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-8 pl-8 pr-2.5 border border-slate-200 rounded-lg bg-white text-xs"
              />
            </div>

            {counts.pending > 0 && (
              <button
                type="button"
                onClick={() => {
                  setBulkCourse(courseFilter);
                  setShowBulkReschedule(true);
                }}
                className="h-8 px-2.5 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                title="Đổi ngày giờ hẹn gửi GĐ2 hàng loạt cho cả khóa"
              >
                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                Đổi giờ hẹn khóa
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="h-8 px-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              Xuất Excel
            </button>

            <button
              type="button"
              onClick={reloadQueue}
              disabled={reloading}
              className="h-8 px-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${
                  reloading ? "animate-spin" : ""
                }`}
              />
              Làm mới
            </button>
          </div>
        </div>

        {/* Bảng dữ liệu Hàng chờ GĐ2 */}
        <div className="max-h-[68dvh] overflow-auto bg-white">
          <table className="w-full text-xs sm:text-sm text-left text-slate-600">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-3.5 py-2.5 w-10 text-center">STT</th>
                <th className="px-3.5 py-2.5">Học viên &amp; CCCD</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">
                  SĐT / Giáo viên
                </th>
                <th className="px-3.5 py-2.5">Khóa / Hạng</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">
                  Trạng thái GĐ1
                </th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">
                  Lịch hẹn gửi GĐ2
                </th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">
                  Trạng thái GĐ2
                </th>
                <th className="px-3.5 py-2.5 text-right whitespace-nowrap">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-12 text-center text-slate-400 text-sm"
                  >
                    Không có học viên nào trong bộ lọc Hàng chờ hiện tại.
                  </td>
                </tr>
              ) : (
                filtered.map((q, idx) => {
                  const st = normalizeQueueStatus(q.Status);
                  const isSendingThis = sendingId === q.ID;
                  const payload = parseQueuePayload(q.PayloadJson);
                  const isOtoGd2 =
                    (q.CampaignType || "OTO_GD2") === "OTO_GD2";

                  return (
                    <tr
                      key={q.ID}
                      className="hover:bg-slate-50/80 transition-colors bg-white"
                    >
                      <td className="px-3.5 py-2.5 text-center text-slate-400 tabular-nums font-medium">
                        {idx + 1}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {q.StudentName}
                        </div>
                        {q.CCCD && (
                          <div className="text-[11px] text-slate-400 font-mono">
                            {q.CCCD}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-800">
                          {q.Phone || "—"}
                        </div>
                        {q.TeacherName && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                            GV: {q.TeacherName}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-medium text-slate-800">
                          {q.CourseName || "—"}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {q.CourseType && (
                            <span className="text-[11px] font-semibold text-indigo-600">
                              Hạng {q.CourseType}
                            </span>
                          )}
                          {!stage2Only && (
                            <span className="inline-flex px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10.5px] font-semibold">
                              {CAMPAIGN_LABELS[q.CampaignType] ||
                                q.CampaignType ||
                                "Ô tô GĐ2"}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Cột mới: Đối chiếu trực tiếp đã gửi GĐ1 lúc nào */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        {isOtoGd2 ? (
                          q.Gd1SentTime ? (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                Đã gửi GĐ1
                              </span>
                              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                {new Date(q.Gd1SentTime).toLocaleString("vi-VN")}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                              Hẹn GĐ2 trực tiếp
                            </span>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      {/* Cột giờ hẹn gửi GĐ2 + Ngày bắt đầu Học phần 2 */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-semibold text-indigo-700 tabular-nums text-xs">
                          {q.ScheduledTime
                            ? new Date(q.ScheduledTime).toLocaleString("vi-VN")
                            : "—"}
                        </div>
                        {payload.ngay_bat_dau && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            HP2: {payload.ngay_bat_dau}
                            {payload.ngay_ket_thuc
                              ? ` → ${payload.ngay_ket_thuc}`
                              : ""}
                          </div>
                        )}
                      </td>

                      {/* Cột trạng thái GĐ2 */}
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-semibold text-xs">
                          {st === "Sent" && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          {st === "Failed" && (
                            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                          {st === "Pending" && (
                            <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          <span
                            className={
                              st === "Sent"
                                ? "text-emerald-600"
                                : st === "Failed"
                                ? "text-rose-600"
                                : "text-amber-600"
                            }
                          >
                            {st === "Pending"
                              ? isOtoGd2
                                ? "Đang chờ GĐ2"
                                : "Chờ gửi"
                              : st === "Sent"
                              ? isOtoGd2
                                ? "Đã gửi GĐ2"
                                : "Đã gửi"
                              : "Lỗi gửi"}
                          </span>
                        </div>
                        {q.ErrorDetail && st === "Failed" && (
                          <div
                            className="text-[11px] text-rose-500 mt-0.5 max-w-[210px] truncate"
                            title={q.ErrorDetail}
                          >
                            {q.ErrorDetail}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {st !== "Sent" ? (
                            <button
                              type="button"
                              onClick={() => handleSendNow(q)}
                              disabled={isSendingThis}
                              className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-semibold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              title="Bắn tin GĐ2 ngay lập tức không chờ tới giờ hẹn"
                            >
                              <Send
                                className={`w-3 h-3 shrink-0 ${
                                  isSendingThis ? "animate-pulse" : ""
                                }`}
                              />
                              {isSendingThis ? "Đang gửi" : "Gửi GĐ2 ngay"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(q, true)}
                              className="inline-flex items-center gap-1 h-7 px-2.5 text-xs font-semibold rounded-md bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                              title="Đặt lịch gửi lại"
                            >
                              <RotateCcw className="w-3 h-3 shrink-0" />
                              Hẹn lại
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenEdit(q, st !== "Sent")}
                            className="inline-flex items-center gap-1 h-7 px-2 text-xs font-semibold rounded-md bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 cursor-pointer whitespace-nowrap"
                            title="Chỉnh sửa SĐT, thông tin khóa và giờ hẹn"
                          >
                            <Pencil className="w-3 h-3 shrink-0" />
                            Sửa
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDelete(q)}
                            className="inline-flex items-center justify-center h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                            title="Xóa khỏi hàng chờ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* POPUP ĐỔI GIỜ HẸN GĐ2 HÀNG LOẠT THEO KHÓA */}
      {showBulkReschedule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setShowBulkReschedule(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Đổi ngày &amp; giờ hẹn GĐ2 hàng loạt
              </h3>
              <button
                type="button"
                onClick={() => setShowBulkReschedule(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">
                  Áp dụng cho khóa học (chỉ các HV đang chờ gửi GĐ2)
                </label>
                <select
                  value={bulkCourse}
                  onChange={(e) => setBulkCourse(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-semibold bg-white"
                >
                  <option value="ALL">Tất cả khóa đang chờ GĐ2</option>
                  {courseOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Ngày bắt đầu HP2 &amp; gửi GĐ2
                  </label>
                  <DateInput
                    value={bulkDateIso}
                    onChange={(e) => setBulkDateIso(e.target.value)}
                    className="h-9 text-xs sm:text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 block">
                    Giờ tự động bắn tin
                  </label>
                  <input
                    type="time"
                    value={bulkTime}
                    onChange={(e) => setBulkTime(e.target.value)}
                    className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-semibold"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkReschedule(false)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleBulkRescheduleSave}
                disabled={bulkSaving}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                {bulkSaving ? "Đang cập nhật..." : "Cập nhật hàng loạt"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP CHỈNH SỬA LỊCH HẸN TỪNG HỌC VIÊN */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setEditingItem(null)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-ui-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Chỉnh sửa lịch hẹn gửi ZNS GĐ2
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Họ và tên
                </label>
                <input
                  value={editingItem.studentName}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      studentName: e.target.value,
                    })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-medium"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Số điện thoại
                </label>
                <input
                  value={editingItem.phone}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, phone: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  CCCD
                </label>
                <input
                  value={editingItem.cccd}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, cccd: e.target.value })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Giờ hẹn gửi GĐ2
                </label>
                <input
                  type="datetime-local"
                  value={editingItem.scheduledTime}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      scheduledTime: e.target.value,
                    })
                  }
                  className="w-full h-9 px-2.5 border border-indigo-200 bg-indigo-50/30 rounded-lg text-xs sm:text-sm font-medium"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Khóa học
                </label>
                <input
                  value={editingItem.courseName}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      courseName: e.target.value,
                    })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Hạng
                </label>
                <input
                  value={editingItem.courseType}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      courseType: e.target.value,
                    })
                  }
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Ngày bắt đầu HP2
                </label>
                <DateInput
                  outputFormat="dmy-slash"
                  value={editingItem.ngayBatDau}
                  onValueChange={(v) =>
                    setEditingItem({
                      ...editingItem,
                      ngayBatDau: v,
                    })
                  }
                  placeholder="dd-mm-yyyy"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Ngày kết thúc
                </label>
                <DateInput
                  outputFormat="dmy-slash"
                  value={editingItem.ngayKetThuc}
                  onValueChange={(v) =>
                    setEditingItem({
                      ...editingItem,
                      ngayKetThuc: v,
                    })
                  }
                  placeholder="dd-mm-yyyy"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={saving}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                {saving ? "Đang lưu..." : "Lưu lịch hẹn"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
