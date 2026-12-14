"use client";

import { useState, useMemo } from "react";
import {
  CheckCircle2,
  XCircle,
  Download,
  Search,
  RotateCcw,
  FileSpreadsheet,
  RefreshCw,
  Eye,
  Trash2,
  X,
  Send,
} from "lucide-react";
import * as XLSX from "xlsx";
import { DateInput } from "@/components/ui/date-input";
import {
  resendFailedHistoryItem,
  deleteZaloHistoryItem,
  getZaloHistory,
} from "@/actions/zalo";
import {
  exportFailedByTeacherExcel,
  ZaloImportedStudent,
} from "../components/zalo-file-utils";

const CAMPAIGN_LABELS: Record<string, string> = {
  MOTO: "Mô tô",
  OTO: "Ô tô GĐ1",
  OTO_GD2: "Ô tô GĐ2",
  TUYEN_SINH: "Trúng tuyển",
  HOC_SA_HINH: "Học Sa hình",
  NHAC_THI_SH: "Nhắc thi SH",
  NHAC_THI_TN: "Nhắc thi TN",
  RESEND: "Gửi lại",
};

export default function HistoryClient({
  initialHistory,
}: {
  initialHistory: any[];
}) {
  const [historyList, setHistoryList] = useState<any[]>(initialHistory || []);
  const [filterType, setFilterType] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState<
    "ALL" | "Thành công" | "Thất bại"
  >("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");

  const [resendingId, setResendingId] = useState<number | null>(null);
  const [resendingBatch, setResendingBatch] = useState(false);
  const [reloading, setReloading] = useState(false);

  // Popup xem chi tiết + sửa SĐT & gửi lại
  const [detailItem, setDetailItem] = useState<any | null>(null);
  const [overridePhone, setOverridePhone] = useState("");

  const reloadHistory = async () => {
    setReloading(true);
    const fresh = await getZaloHistory("ALL");
    setHistoryList(fresh || []);
    setReloading(false);
  };

  // Số liệu theo bộ lọc loại/ngày/từ khóa (trước khi lọc tab trạng thái)
  const baseFiltered = useMemo(() => {
    return historyList.filter((h) => {
      if (filterType !== "ALL" && h.CampaignType !== filterType) return false;

      if (fromDate && h.SentTime) {
        const sentDt = new Date(h.SentTime);
        const startDt = new Date(`${fromDate}T00:00:00`);
        if (sentDt < startDt) return false;
      }
      if (toDate && h.SentTime) {
        const sentDt = new Date(h.SentTime);
        const endDt = new Date(`${toDate}T23:59:59`);
        if (sentDt > endDt) return false;
      }

      if (search) {
        const s = search.toLowerCase();
        if (
          !h.StudentName?.toLowerCase().includes(s) &&
          !h.Phone?.includes(s) &&
          !h.CCCD?.includes(s) &&
          !h.CourseName?.toLowerCase().includes(s) &&
          !h.TeacherName?.toLowerCase().includes(s)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [historyList, filterType, fromDate, toDate, search]);

  const stats = useMemo(() => {
    const total = baseFiltered.length;
    const ok = baseFiltered.filter((h) => h.Status === "Thành công").length;
    const fail = total - ok;
    return { total, ok, fail };
  }, [baseFiltered]);

  const filteredHistory = useMemo(() => {
    if (filterStatus === "ALL") return baseFiltered;
    if (filterStatus === "Thành công") {
      return baseFiltered.filter((h) => h.Status === "Thành công");
    }
    return baseFiltered.filter((h) => h.Status !== "Thành công");
  }, [baseFiltered, filterStatus]);

  const handleExport = () => {
    if (filteredHistory.length === 0) {
      alert("Không có dữ liệu để xuất.");
      return;
    }
    const ws = XLSX.utils.json_to_sheet(
      filteredHistory.map((h, idx) => ({
        STT: idx + 1,
        "Thời gian gửi": h.SentTime
          ? new Date(h.SentTime).toLocaleString("vi-VN")
          : "",
        "Chiến dịch": CAMPAIGN_LABELS[h.CampaignType] || h.CampaignType,
        "Mã Mẫu ZNS": h.TemplateID || "",
        "Họ và Tên": h.StudentName,
        CCCD: h.CCCD || "",
        SĐT: h.Phone,
        "Khóa Học": h.CourseName,
        "Giáo Viên": h.TeacherName,
        "Trạng Thái": h.Status,
        "Chi Tiết": h.ErrorDetail,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "LichSuZalo");
    XLSX.writeFile(wb, `LichSu_ZaloZNS_${Date.now()}.xlsx`);
  };

  const handleExportFailedByTeacher = () => {
    const failedRows = baseFiltered.filter((h) => h.Status !== "Thành công");
    if (failedRows.length === 0) {
      alert("Không có bản ghi Thất bại nào.");
      return;
    }
    const mapped: ZaloImportedStudent[] = failedRows.map((h, idx) => ({
      rowKey: `hist-${h.ID || idx}`,
      stt: idx + 1,
      name: h.StudentName || "",
      dob: "",
      cccd: h.CCCD || "",
      sdt: h.Phone || "",
      gv: h.TeacherName || "Chưa rõ Giáo viên",
      khoa: h.CourseName || "",
      sendStatus: "Thất bại",
      errorDetail: h.ErrorDetail || "Lỗi gửi ZNS",
    }));
    exportFailedByTeacherExcel(mapped, "LichSu_LoiZalo_TheoGV");
  };

  const handleResendSingle = async (item: any, customPhone?: string) => {
    if (!item?.ID) return;
    const phoneToUse = (customPhone ?? item.Phone ?? "").trim();
    if (!phoneToUse) {
      alert("Vui lòng nhập Số điện thoại trước khi gửi lại.");
      return;
    }

    setResendingId(item.ID);
    const res = await resendFailedHistoryItem(item.ID, phoneToUse);
    setResendingId(null);
    await reloadHistory();

    if (res.success) {
      if (detailItem?.ID === item.ID) setDetailItem(null);
      alert(`Đã gửi lại thành công tới ${item.StudentName} (${phoneToUse})!`);
    } else {
      alert(`Gửi lại không thành công: ${res.error || "Lỗi không xác định"}`);
    }
  };

  const handleResendAllFilteredFailed = async () => {
    const failedItems = filteredHistory.filter(
      (h) => h.Status !== "Thành công" && h.ID
    );
    if (failedItems.length === 0) {
      alert("Không có tin lỗi nào trong danh sách hiện tại.");
      return;
    }
    if (!confirm(`Gửi lại ${failedItems.length} tin nhắn bị lỗi?`)) {
      return;
    }

    setResendingBatch(true);
    let okCount = 0;
    let failCount = 0;
    for (const item of failedItems) {
      const res = await resendFailedHistoryItem(item.ID);
      if (res.success) okCount += 1;
      else failCount += 1;
      await new Promise((r) => setTimeout(r, 350));
    }
    setResendingBatch(false);
    await reloadHistory();
    alert(`Đã gửi lại xong! Thành công: ${okCount} — Thất bại: ${failCount}`);
  };

  const handleDeleteRow = async (item: any) => {
    if (!item?.ID) return;
    if (!confirm(`Xóa dòng lịch sử của học viên ${item.StudentName}?`)) return;
    const res = await deleteZaloHistoryItem(item.ID);
    if (res.success) {
      setHistoryList((prev) => prev.filter((x) => x.ID !== item.ID));
      if (detailItem?.ID === item.ID) setDetailItem(null);
    } else {
      alert("Lỗi xóa: " + res.error);
    }
  };

  const openDetailModal = (h: any) => {
    setDetailItem(h);
    setOverridePhone(h.Phone || "");
  };

  const parsedDetailVars = useMemo(() => {
    if (!detailItem?.PayloadJson) return null;
    try {
      const obj = JSON.parse(detailItem.PayloadJson);
      return obj.template_data || obj;
    } catch {
      return null;
    }
  }, [detailItem]);

  const statusTabs: Array<{
    key: "ALL" | "Thành công" | "Thất bại";
    label: string;
    count: number;
  }> = [
    { key: "ALL", label: "Tất cả", count: stats.total },
    { key: "Thành công", label: "Thành công", count: stats.ok },
    { key: "Thất bại", label: "Thất bại", count: stats.fail },
  ];

  return (
    <div className="space-y-4 w-full min-w-0">
      <div className="bg-white rounded-xl shadow-2xs border border-slate-200/85 overflow-hidden">
        {/* Thanh công cụ trên: Tab trạng thái + Nút hành động */}
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-200/60 p-1 rounded-lg">
              {statusTabs.map((t) => {
                const active = filterStatus === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setFilterStatus(t.key)}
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
                          ? t.key === "Thất bại"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-indigo-50 text-indigo-700"
                          : "bg-slate-200/80 text-slate-600"
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={reloadHistory}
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

              {stats.fail > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleResendAllFilteredFailed}
                    disabled={resendingBatch}
                    className="h-8 px-3 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw
                      className={`w-3.5 h-3.5 shrink-0 ${
                        resendingBatch ? "animate-spin" : ""
                      }`}
                    />
                    {resendingBatch ? "Đang gửi..." : "Gửi lại lỗi"}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportFailedByTeacher}
                    className="h-8 px-3 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    Xuất lỗi GV
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleExport}
                className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" /> Xuất Excel
              </button>
            </div>
          </div>

          {/* Hàng lọc: Chiến dịch + Từ ngày + Đến ngày + Tìm kiếm */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="h-8 px-2.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium"
            >
              <option value="ALL">Tất cả chiến dịch</option>
              <option value="TUYEN_SINH">Thông báo Trúng tuyển</option>
              <option value="OTO">Ô tô — GĐ1</option>
              <option value="OTO_GD2">Ô tô — GĐ2</option>
              <option value="MOTO">Mô tô</option>
              <option value="HOC_SA_HINH">Thông báo Học Sa hình</option>
              <option value="NHAC_THI_SH">Nhắc thi Sát hạch</option>
              <option value="NHAC_THI_TN">Nhắc thi Tốt nghiệp</option>
            </select>

            <div className="w-[136px] shrink-0">
              <DateInput
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                placeholder="Từ dd-mm-yyyy"
                className="h-8 px-2.5 text-xs font-medium"
              />
            </div>

            <div className="w-[136px] shrink-0">
              <DateInput
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                placeholder="Đến dd-mm-yyyy"
                className="h-8 px-2.5 text-xs font-medium"
              />
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm tên, CCCD, SĐT, GV, khóa..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-8 pl-8 pr-2.5 border border-slate-200 rounded-lg bg-white text-xs font-medium"
              />
            </div>
          </div>
        </div>

        {/* Bảng nhật ký */}
        <div className="max-h-[70dvh] overflow-auto bg-white">
          <table className="w-full text-xs sm:text-sm text-left text-slate-600">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-200 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Thời gian</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Chiến dịch</th>
                <th className="px-4 py-2.5">Khóa / Đợt</th>
                <th className="px-4 py-2.5">Họ và tên</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Số điện thoại</th>
                <th className="px-4 py-2.5">Giáo viên</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Trạng thái</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredHistory.map((h, i) => {
                const isOk = h.Status === "Thành công";
                const isResendingThis = resendingId === h.ID;
                return (
                  <tr
                    key={h.ID || i}
                    className="hover:bg-slate-50/80 transition-colors bg-white"
                  >
                    <td className="px-4 py-2.5 text-xs font-medium text-slate-600 whitespace-nowrap tabular-nums">
                      {h.SentTime
                        ? new Date(h.SentTime).toLocaleString("vi-VN")
                        : "—"}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="inline-flex px-2 py-0.5 rounded text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 whitespace-nowrap">
                        {CAMPAIGN_LABELS[h.CampaignType] || h.CampaignType}
                      </span>
                    </td>
                    <td
                      className="px-4 py-2.5 text-slate-700 font-medium max-w-[160px] truncate"
                      title={h.CourseName}
                    >
                      {h.CourseName || "—"}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      <div>{h.StudentName}</div>
                      {h.CCCD && (
                        <div className="text-[11px] text-slate-400 font-mono">
                          {h.CCCD}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {h.Phone || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {h.TeacherName || "—"}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 font-semibold whitespace-nowrap text-xs">
                          {isOk ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          )}
                          <span
                            className={
                              isOk ? "text-emerald-600" : "text-rose-600"
                            }
                          >
                            {h.Status}
                          </span>
                        </div>
                        {h.ErrorDetail && !isOk && (
                          <div
                            className="text-[11px] text-rose-500 max-w-[220px] truncate"
                            title={h.ErrorDetail}
                          >
                            {h.ErrorDetail}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Cột Thao tác: luôn tương tác được cho CẢ bản ghi cũ lẫn mới */}
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {!isOk && (
                          <button
                            type="button"
                            onClick={() => handleResendSingle(h)}
                            disabled={isResendingThis}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            title="Gửi lại tin ZNS này"
                          >
                            <RotateCcw
                              className={`w-3 h-3 shrink-0 ${
                                isResendingThis ? "animate-spin" : ""
                              }`}
                            />
                            Gửi lại
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openDetailModal(h)}
                          className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 cursor-pointer whitespace-nowrap"
                          title="Xem chi tiết nội dung biến mẫu hoặc sửa SĐT để gửi lại"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          Chi tiết
                        </button>

                        {h.ID && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(h)}
                            className="inline-flex items-center justify-center h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                            title="Xóa bản ghi lịch sử này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredHistory.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="p-12 text-center text-slate-400 text-sm"
                  >
                    Không tìm thấy lịch sử gửi tin nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* POPUP CHI TIẾT BẢN GHI + SỬA SĐT & GỬI LẠI */}
      {detailItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-[2px]"
          onClick={() => setDetailItem(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-ui-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Chi tiết bản ghi ZNS #{detailItem.ID}
              </h3>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
                <div>
                  <span className="text-[11px] text-slate-400 block">
                    Học viên
                  </span>
                  <span className="font-semibold text-slate-900">
                    {detailItem.StudentName || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">CCCD</span>
                  <span className="font-mono text-slate-800">
                    {detailItem.CCCD || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">
                    Chiến dịch / Mẫu
                  </span>
                  <span className="font-semibold text-indigo-700">
                    {CAMPAIGN_LABELS[detailItem.CampaignType] ||
                      detailItem.CampaignType}{" "}
                    {detailItem.TemplateID ? `(#${detailItem.TemplateID})` : ""}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">
                    Khóa / Giáo viên
                  </span>
                  <span className="font-medium text-slate-800">
                    {detailItem.CourseName || "—"} •{" "}
                    {detailItem.TeacherName || "—"}
                  </span>
                </div>
              </div>

              {detailItem.ErrorDetail && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs border ${
                    detailItem.Status === "Thành công"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  <b>Kết quả:</b> {detailItem.ErrorDetail}
                </div>
              )}

              {parsedDetailVars && (
                <div className="space-y-1">
                  <span className="text-xs font-medium text-slate-600 block">
                    Tham số đã gửi lên Zalo
                  </span>
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 max-h-40 overflow-y-auto space-y-1 font-mono text-xs">
                    {Object.entries(parsedDetailVars).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3">
                        <span className="text-slate-500">{k}:</span>
                        <span className="text-slate-900 font-semibold text-right">
                          {String(v ?? "")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1 pt-1">
                <label className="text-xs font-medium text-slate-700 block">
                  Số điện thoại nhận (có thể sửa trước khi gửi lại)
                </label>
                <input
                  type="text"
                  value={overridePhone}
                  onChange={(e) => setOverridePhone(e.target.value)}
                  placeholder="Nhập SĐT..."
                  className="w-full h-9 px-3 border border-slate-200 rounded-lg font-mono text-sm"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleDeleteRow(detailItem)}
                className="h-9 px-3 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => handleResendSingle(detailItem, overridePhone)}
                  disabled={resendingId === detailItem.ID}
                  className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  {resendingId === detailItem.ID ? "Đang gửi..." : "Gửi lại ZNS"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
