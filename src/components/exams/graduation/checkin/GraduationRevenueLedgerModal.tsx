"use client";

import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  Download,
  Edit3,
  FileSpreadsheet,
  Printer,
  ReceiptText,
  Search,
  X,
} from "lucide-react";
import type {
  GraduationCheckinSnapshotDto,
  GraduationCheckinStudentDto,
} from "@/lib/graduation-checkin-types";
import {
  formatPaymentMethodLabel,
  formatVnd,
} from "./GraduationThermalReceipt";

interface GraduationRevenueLedgerModalProps {
  open: boolean;
  snapshot: GraduationCheckinSnapshotDto;
  onClose: () => void;
  onReprintStudent: (student: GraduationCheckinStudentDto) => void;
  onEditStudentBill: (student: GraduationCheckinStudentDto) => void;
}

export function GraduationRevenueLedgerModal({
  open,
  snapshot,
  onClose,
  onReprintStudent,
  onEditStudentBill,
}: GraduationRevenueLedgerModalProps) {
  const [activeTab, setActiveTab] = useState<"SUMMARY" | "BILLS" | "LOGS">(
    "SUMMARY"
  );
  const [query, setQuery] = useState("");

  const billedStudents = useMemo(
    () =>
      snapshot.students
        .filter((s) => s.checkedIn || Boolean(s.billNo))
        .sort((a, b) => a.stt - b.stt),
    [snapshot.students]
  );

  const filteredBills = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return billedStudents;
    return billedStudents.filter(
      (s) =>
        String(s.stt) === q ||
        s.sttPadded.includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.cccd.includes(q) ||
        (s.billNo || "").toLowerCase().includes(q) ||
        (s.maKhoa || "").toLowerCase().includes(q) ||
        (s.gv || "").toLowerCase().includes(q)
    );
  }, [billedStudents, query]);

  const rankBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        hang: string;
        totalRoster: number;
        activeBills: number;
        cashAmount: number;
        transferAmount: number;
        exemptCount: number;
        cancelledCount: number;
        totalRevenue: number;
      }
    >();
    for (const s of snapshot.students) {
      const key = s.displayHang || s.hang || "Khác";
      const cur = map.get(key) || {
        hang: key,
        totalRoster: 0,
        activeBills: 0,
        cashAmount: 0,
        transferAmount: 0,
        exemptCount: 0,
        cancelledCount: 0,
        totalRevenue: 0,
      };
      cur.totalRoster += 1;
      if (s.checkedIn && s.billNo) {
        if (s.billCancelled) {
          cur.cancelledCount += 1;
        } else {
          cur.activeBills += 1;
          if (s.paymentMethod === "EXEMPT" || s.feeAmount === 0) {
            cur.exemptCount += 1;
          } else if (s.paymentMethod === "TRANSFER") {
            cur.transferAmount += s.feeAmount;
            cur.totalRevenue += s.feeAmount;
          } else {
            cur.cashAmount += s.feeAmount;
            cur.totalRevenue += s.feeAmount;
          }
        }
      }
      map.set(key, cur);
    }
    return Array.from(map.values());
  }, [snapshot.students]);

  const courseBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        maKhoa: string;
        hang: string;
        totalRoster: number;
        checkedIn: number;
        absent: number;
        totalRevenue: number;
      }
    >();
    for (const s of snapshot.students) {
      const key = s.maKhoa || s.tenKhoa || "Chưa gán khóa";
      const cur = map.get(key) || {
        maKhoa: key,
        hang: s.displayHang,
        totalRoster: 0,
        checkedIn: 0,
        absent: 0,
        totalRevenue: 0,
      };
      cur.totalRoster += 1;
      if (s.checkedIn) {
        cur.checkedIn += 1;
        if (!s.billCancelled) cur.totalRevenue += s.feeAmount || 0;
      } else {
        cur.absent += 1;
      }
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.maKhoa.localeCompare(b.maKhoa, "vi")
    );
  }, [snapshot.students]);

  if (!open) return null;

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows = [
      [
        `SỔ QUYẾT TOÁN THU TIỀN NGÀY THI TỐT NGHIỆP Ô TÔ ĐẠI PHÁT - KỲ THI ${snapshot.activeExamDateDisplay}`,
      ],
      [],
      ["CHỈ TIÊU", "GIÁ TRỊ"],
      ["Tổng sĩ số danh sách kỳ thi", snapshot.stats.totalStudents],
      ["Số học viên đã Check-in", snapshot.stats.checkedInCount],
      ["Số học viên vắng mặt", snapshot.stats.absentCount],
      ["Số Biên lai hợp lệ", snapshot.stats.activeBillsCount],
      ["Số Biên lai miễn thu (0 đ)", snapshot.stats.exemptCount],
      ["Số Biên lai đã hủy", snapshot.stats.cancelledBillsCount],
      ["Tổng thu Tiền mặt (VNĐ)", snapshot.stats.cashRevenue],
      ["Tổng thu Chuyển khoản (VNĐ)", snapshot.stats.transferRevenue],
      ["TỔNG THỰC THU NGÀY THI TN (VNĐ)", snapshot.stats.totalRevenue],
      [],
      [
        "HẠNG Ô TÔ",
        "SĨ SỐ",
        "SỐ BILL HỢP LỆ",
        "TIỀN MẶT (VNĐ)",
        "CHUYỂN KHOẢN (VNĐ)",
        "MIỄN THU",
        "BILL HỦY",
        "TỔNG THU (VNĐ)",
      ],
      ...rankBreakdown.map((r) => [
        r.hang,
        r.totalRoster,
        r.activeBills,
        r.cashAmount,
        r.transferAmount,
        r.exemptCount,
        r.cancelledCount,
        r.totalRevenue,
      ]),
    ];
    const ws1 = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, ws1, "1_Tong_Hop_Thu_Phi");

    const billRows = billedStudents.map((s) => ({
      STT: s.stt,
      "Số Biên Lai": s.billNo,
      "Giờ Check-in": s.checkinTime,
      "Họ và Tên": s.name,
      "Ngày Sinh": s.dob,
      "Số CCCD": s.cccd,
      "Hạng Xe": s.displayHang,
      "Loại Thi":
        s.candidateType === "FAILED"
          ? "Rớt (Miễn thu)"
          : s.candidateType === "ABSENT"
            ? "Vắng (Thi lại)"
            : "Hồ sơ mới",
      "Khóa Học": s.maKhoa || s.tenKhoa,
      "Giáo Viên": s.gv,
      "Số Tiền Thu (VNĐ)": s.billCancelled ? 0 : s.feeAmount,
      "Hình Thức TT": s.billCancelled
        ? "ĐÃ HỦY"
        : formatPaymentMethodLabel(s.paymentMethod),
      "Thu Ngân": s.cashierBy,
      "Số Lần In": s.billPrintedCount,
      "Duyệt Hồ Sơ": s.approveStatus,
      "Thi Luật": s.luatChecked ? "Đã vào Luật" : "",
      "Thi Hình": s.hinhChecked ? "Đã vào Hình" : "",
      "Ghi Chú": s.billNote || s.errorNote || "",
    }));
    const ws2 = XLSX.utils.json_to_sheet(
      billRows.length > 0
        ? billRows
        : [{ "Thông báo": "Chưa có biên lai nào trong kỳ thi này" }]
    );
    XLSX.utils.book_append_sheet(wb, ws2, "2_Danh_Sach_Bien_Lai");

    const logRows = snapshot.recentLogs.map((l) => ({
      "Thời Gian": l.createdAtDisplay,
      STT: l.stt || "",
      "Học Viên": l.studentName,
      "Số CCCD": l.cccd,
      "Thao Tác": l.actionType,
      "Chi Tiết": l.detail,
      "Biến Động Thu (VNĐ)": l.feeDelta,
      "Người Thực Hiện": l.actor,
    }));
    const ws3 = XLSX.utils.json_to_sheet(
      logRows.length > 0 ? logRows : [{ "Thông báo": "Chưa có nhật ký" }]
    );
    XLSX.utils.book_append_sheet(wb, ws3, "3_Nhat_Ky_Thu_Ngan");

    XLSX.writeFile(
      wb,
      `So_Thu_Tien_Tot_Nghiep_DaiPhat_${snapshot.activeExamDateIso || "KyThi"}.xlsx`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ReceiptText className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">
                Sổ Thu Tiền & Quyết Toán Biên Lai Ngày Thi Tốt Nghiệp Ô tô •{" "}
                {snapshot.activeExamDateDisplay || "Chưa chọn kỳ"}
              </h3>
              <p className="text-[11px] text-slate-300">
                Đối soát trực tiếp theo biên lai nhiệt xuất tại bàn quét CCCD
                (Không tính trùng khi quét/in lại)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Xuất Excel Quyết Toán (.xlsx)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 px-5 py-3 bg-slate-50 border-b border-slate-200">
          <div className="bg-white rounded-lg border border-emerald-200 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              Tổng thực thu ngày thi
            </div>
            <div className="text-base font-black text-emerald-700 font-mono">
              {formatVnd(snapshot.stats.totalRevenue)}
            </div>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              Thu Tiền mặt
            </div>
            <div className="text-sm font-extrabold text-slate-900 font-mono">
              {formatVnd(snapshot.stats.cashRevenue)}
            </div>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              Thu Chuyển khoản
            </div>
            <div className="text-sm font-extrabold text-indigo-700 font-mono">
              {formatVnd(snapshot.stats.transferRevenue)}
            </div>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              Số Bill hợp lệ / Sĩ số
            </div>
            <div className="text-sm font-extrabold text-slate-900">
              {snapshot.stats.activeBillsCount} / {snapshot.stats.totalStudents}{" "}
              HV
            </div>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 px-3 py-2">
            <div className="text-[11px] font-semibold text-slate-500">
              Miễn thu / Đã hủy
            </div>
            <div className="text-sm font-extrabold text-amber-700">
              {snapshot.stats.exemptCount} miễn •{" "}
              {snapshot.stats.cancelledBillsCount} hủy
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1">
            {(
              [
                { id: "SUMMARY", label: "Tổng hợp Hạng & Khóa" },
                {
                  id: "BILLS",
                  label: `Danh sách Biên lai (${billedStudents.length})`,
                },
                {
                  id: "LOGS",
                  label: `Nhật ký Thu ngân (${snapshot.recentLogs.length})`,
                },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3.5 py-2 text-xs font-bold border-b-2 transition ${
                  activeTab === t.id
                    ? "border-indigo-600 text-indigo-700"
                    : "border-transparent text-slate-600 hover:text-slate-900"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === "BILLS" && (
            <div className="relative mb-1.5">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Dò STT, Số Bill, Tên, CCCD, Khóa..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {activeTab === "SUMMARY" && (
            <>
              <div>
                <h4 className="text-xs font-extrabold uppercase text-slate-700 mb-2">
                  1. Tổng hợp doanh thu theo Hạng xe Ô tô Đại Phát
                </h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="px-3 py-2 text-left">Hạng Ô tô</th>
                        <th className="px-3 py-2 text-center">Sĩ số</th>
                        <th className="px-3 py-2 text-center">Số Bill</th>
                        <th className="px-3 py-2 text-right">Tiền mặt</th>
                        <th className="px-3 py-2 text-right">Chuyển khoản</th>
                        <th className="px-3 py-2 text-center">Miễn / Hủy</th>
                        <th className="px-3 py-2 text-right">Tổng thực thu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rankBreakdown.map((r) => (
                        <tr key={r.hang} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-bold text-slate-900">
                            Hạng {r.hang}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {r.totalRoster}
                          </td>
                          <td className="px-3 py-2 text-center font-bold text-indigo-700">
                            {r.activeBills}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {formatVnd(r.cashAmount)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {formatVnd(r.transferAmount)}
                          </td>
                          <td className="px-3 py-2 text-center text-slate-600">
                            {r.exemptCount} / {r.cancelledCount}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-extrabold text-emerald-700">
                            {formatVnd(r.totalRevenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-extrabold uppercase text-slate-700 mb-2">
                  2. Tổng hợp điểm danh & thu phí theo Khóa đào tạo
                </h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold">
                      <tr>
                        <th className="px-3 py-2 text-left">Khóa học</th>
                        <th className="px-3 py-2 text-center">Hạng</th>
                        <th className="px-3 py-2 text-center">Sĩ số kỳ thi</th>
                        <th className="px-3 py-2 text-center">Đã đến (Có Bill)</th>
                        <th className="px-3 py-2 text-center">Vắng mặt</th>
                        <th className="px-3 py-2 text-right">Tổng tiền thu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {courseBreakdown.map((c) => (
                        <tr key={c.maKhoa} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-bold text-slate-900">
                            {c.maKhoa}
                          </td>
                          <td className="px-3 py-2 text-center">{c.hang}</td>
                          <td className="px-3 py-2 text-center">
                            {c.totalRoster}
                          </td>
                          <td className="px-3 py-2 text-center font-bold text-emerald-700">
                            {c.checkedIn}
                          </td>
                          <td className="px-3 py-2 text-center font-semibold text-amber-700">
                            {c.absent}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                            {formatVnd(c.totalRevenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {activeTab === "BILLS" && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="px-2.5 py-2 text-center w-14">STT</th>
                    <th className="px-2.5 py-2 text-left">Số Bill / Giờ</th>
                    <th className="px-2.5 py-2 text-left">Học viên</th>
                    <th className="px-2.5 py-2 text-center">Khóa / Hạng</th>
                    <th className="px-2.5 py-2 text-right">Số tiền</th>
                    <th className="px-2.5 py-2 text-center">Hình thức</th>
                    <th className="px-2.5 py-2 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBills.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Chưa có biên lai nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredBills.map((s) => (
                      <tr
                        key={s.cccd}
                        className={`hover:bg-slate-50 ${
                          s.billCancelled ? "bg-red-50/40 text-slate-500" : ""
                        }`}
                      >
                        <td className="px-2.5 py-2 text-center font-mono font-black text-sm text-slate-900">
                          {s.stt}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-mono font-bold text-slate-900">
                            {s.billNo || "---"}
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            {s.checkinTime} • In {s.billPrintedCount} lần
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-bold text-slate-900">
                            {s.name}
                          </div>
                          <div className="text-[10.5px] font-mono text-slate-500">
                            {s.cccd} • {s.dob}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <span className="font-bold text-indigo-700">
                            {s.displayHang}
                          </span>{" "}
                          • {s.maKhoa}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono font-extrabold text-slate-900">
                          {s.billCancelled ? (
                            <span className="text-red-600 line-through">
                              Đã hủy
                            </span>
                          ) : (
                            formatVnd(s.feeAmount)
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-700">
                            {formatPaymentMethodLabel(s.paymentMethod)}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onReprintStudent(s)}
                              className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1"
                              title="In lại Bill bản sao"
                            >
                              <Printer className="w-3 h-3" />
                              In lại
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditStudentBill(s)}
                              className="px-2 py-1 rounded border border-indigo-200 hover:bg-indigo-50 text-indigo-700 font-semibold inline-flex items-center gap-1"
                              title="Sửa tiền / hình thức / hủy bill"
                            >
                              <Edit3 className="w-3 h-3" />
                              Sửa
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "LOGS" && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="px-3 py-2 text-left">Thời gian</th>
                    <th className="px-3 py-2 text-center">STT</th>
                    <th className="px-3 py-2 text-left">Học viên</th>
                    <th className="px-3 py-2 text-left">Chi tiết thao tác</th>
                    <th className="px-3 py-2 text-right">Biến động thu</th>
                    <th className="px-3 py-2 text-left">Người thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.recentLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        Chưa có lịch sử thao tác trong kỳ thi này.
                      </td>
                    </tr>
                  ) : (
                    snapshot.recentLogs.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {l.createdAtDisplay}
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-bold">
                          {l.stt || "-"}
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          {l.studentName || l.cccd}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{l.detail}</td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold ${
                            l.feeDelta > 0
                              ? "text-emerald-700"
                              : l.feeDelta < 0
                                ? "text-red-600"
                                : "text-slate-400"
                          }`}
                        >
                          {l.feeDelta > 0
                            ? `+${formatVnd(l.feeDelta)}`
                            : l.feeDelta < 0
                              ? formatVnd(l.feeDelta)
                              : "0 đ"}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{l.actor}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
