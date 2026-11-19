import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/auth";
import { CarPracticeSchedule } from "@/actions/testing/car-practice.actions";
import { PracticeDay } from "@/actions/testing/practice-days.actions";
import { ExamCar } from "@/actions/testing/exam-resources.actions";
import {
  groupCarsByHang,
  getRegistrantUniqueKey,
  filterCarsForPracticeDay,
} from "@/components/exams/testing/practice-grid-utils";
import { buildPracticeDayReportData } from "@/lib/export-practice-day";

// Bảng màu ARGB đồng bộ 1-1 với REGISTRANT_COLORS trên giao diện web
const EXCEL_REGISTRANT_PALETTE: Array<{ bg: string; fg: string; border: string }> = [
  { bg: "FFDBEAFE", fg: "FF1E40AF", border: "FF93C5FD" }, // blue
  { bg: "FFEDE9FE", fg: "FF5B21B6", border: "FFC4B5FD" }, // violet
  { bg: "FFFCE7F3", fg: "FF9D174D", border: "FFF9A8D4" }, // pink
  { bg: "FFFEF3C7", fg: "FF92400E", border: "FFFCD34D" }, // amber
  { bg: "FFCCFBF1", fg: "FF115E59", border: "FF5EEAD4" }, // teal
  { bg: "FFCFFAFE", fg: "FF155E75", border: "FF67E8F9" }, // cyan
  { bg: "FFECFCCB", fg: "FF3F6212", border: "FFBEF264" }, // lime
  { bg: "FFFAE8FF", fg: "FF86198F", border: "FFF0ABFC" }, // fuchsia
  { bg: "FFFFEDD5", fg: "FF9A3412", border: "FFFDBA74" }, // orange
  { bg: "FFE0E7FF", fg: "FF3730A3", border: "FFA5B4FC" }, // indigo
  { bg: "FFFFE4E6", fg: "FF9F1239", border: "FFFDA4AF" }, // rose
  { bg: "FFE0F2FE", fg: "FF075985", border: "FF7DD3FC" }, // sky
];

function excelColorForRegistrant(key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return EXCEL_REGISTRANT_PALETTE[hash % EXCEL_REGISTRANT_PALETTE.length];
}

const THIN_SLATE_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      dateISO,
      dateDisplay,
      schedules = [],
      practiceDays = [],
      allCars = [],
      rates = {},
      registrantFilter,
    }: {
      dateISO: string;
      dateDisplay: string;
      schedules: CarPracticeSchedule[];
      practiceDays: PracticeDay[];
      allCars: ExamCar[];
      rates: Record<string, number>;
      registrantFilter?: string;
    } = body;

    const rateMap = new Map<string, number>();
    for (const [k, v] of Object.entries(rates || {})) {
      if (v != null && !Number.isNaN(Number(v))) {
        rateMap.set(k, Number(v));
      }
    }

    const report = buildPracticeDayReportData({
      dateISO,
      dateDisplay,
      schedules,
      practiceDays,
      rateMap,
      registrantFilter,
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = "Đại Phát - Quản lý Đào tạo";
    wb.created = new Date();

    // =========================================================================
    // SHEET 1: BẢNG LỊCH TẬP XE (GIỐNG GIAO DIỆN LƯỚI TRÊN WEB)
    // =========================================================================
    const wsGrid = wb.addWorksheet("Lịch tập xe (Bảng lưới)", {
      pageSetup: {
        orientation: "landscape",
        paperSize: 9, // A4
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
      },
    });

    // Tính số cột lớn nhất theo khung giờ dài nhất của các sân đang mở
    const maxHourSpan =
      practiceDays.length > 0
        ? Math.max(...practiceDays.map((pd) => Math.max(1, pd.end_hour - pd.start_hour)))
        : 16;
    const totalGridCols = 2 + maxHourSpan;

    wsGrid.getColumn(1).width = 12; // Số xe
    wsGrid.getColumn(2).width = 14; // Biển số
    for (let c = 3; c <= totalGridCols; c++) {
      wsGrid.getColumn(c).width = 11.5; // Cột từng khung giờ
    }

    // Header tiêu đề Sheet 1
    wsGrid.mergeCells(1, 1, 1, totalGridCols);
    const titleTop = wsGrid.getCell(1, 1);
    titleTop.value = "TRUNG TÂM ĐÀO TẠO & SÁT HẠCH LÁI XE ĐẠI PHÁT";
    titleTop.font = { name: "Arial", size: 10, bold: true, color: { argb: "FF475569" } };
    wsGrid.getRow(1).height = 18;

    wsGrid.mergeCells(2, 1, 2, totalGridCols);
    const titleMain = wsGrid.getCell(2, 1);
    titleMain.value = `LỊCH ĐĂNG KÝ XE & SÂN THI SÁT HẠCH — ${dateDisplay.toUpperCase()}`;
    titleMain.font = { name: "Arial", size: 14, bold: true, color: { argb: "FF0F172A" } };
    titleMain.alignment = { vertical: "middle", horizontal: "center" };
    wsGrid.getRow(2).height = 26;

    wsGrid.mergeCells(3, 1, 3, totalGridCols);
    const legendCell = wsGrid.getCell(3, 1);
    legendCell.value =
      "Chú thích: [✓ Tên] = Đã tập   |   [Tên] (Ô màu) = Đã đăng ký   |   Gạch ngang = Đã hủy   |   Ô trắng = Khung giờ trống";
    legendCell.font = { name: "Arial", size: 9, italic: true, color: { argb: "FF64748B" } };
    legendCell.alignment = { vertical: "middle", horizontal: "center" };
    wsGrid.getRow(3).height = 18;

    let currentRow = 5;

    // Nhóm xe theo sân
    const carsBySite = new Map<number, ExamCar[]>();
    for (const c of allCars) {
      if (!c.exam_site_id) continue;
      if (!carsBySite.has(c.exam_site_id)) carsBySite.set(c.exam_site_id, []);
      carsBySite.get(c.exam_site_id)!.push(c);
    }
    for (const list of carsBySite.values()) {
      list.sort(
        (a, b) =>
          (a.so_xe || "").localeCompare(b.so_xe || "", undefined, { numeric: true }) ||
          a.bien_so.localeCompare(b.bien_so)
      );
    }

    // Lọc danh sách lịch theo bộ lọc người đăng ký (nếu có)
    const filteredSchedules = registrantFilter
      ? schedules.filter((s) => getRegistrantUniqueKey(s) === registrantFilter)
      : schedules;

    for (const pd of practiceDays) {
      const rawSiteCars = carsBySite.get(pd.exam_site_id) || [];
      const siteCars = filterCarsForPracticeDay(rawSiteCars, pd.allowed_car_ids);
      const hours = Array.from({ length: Math.max(0, pd.end_hour - pd.start_hour) }, (_, i) => pd.start_hour + i);
      const siteTotalCols = 2 + hours.length;

      // 1. Thanh tiêu đề Sân thi (nền Slate-800 giống hệt trên web)
      wsGrid.mergeCells(currentRow, 1, currentRow, siteTotalCols);
      const siteBanner = wsGrid.getCell(currentRow, 1);
      siteBanner.value = `  SÂN THI ${pd.ten_san.toUpperCase()} (${pd.start_hour}H-${pd.end_hour}H · ${siteCars.length}/${rawSiteCars.length} xe mở tập)`;
      siteBanner.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      siteBanner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      siteBanner.alignment = { vertical: "middle", horizontal: "left" };
      wsGrid.getRow(currentRow).height = 26;
      currentRow += 1;

      if (siteCars.length === 0) {
        wsGrid.mergeCells(currentRow, 1, currentRow, Math.max(4, siteTotalCols));
        const emptyCell = wsGrid.getCell(currentRow, 1);
        emptyCell.value = "Chưa có xe nào mở tập tại sân này trong ngày đã chọn.";
        emptyCell.font = { name: "Arial", size: 9.5, italic: true, color: { argb: "FF64748B" } };
        emptyCell.alignment = { vertical: "middle", horizontal: "center" };
        wsGrid.getRow(currentRow).height = 24;
        currentRow += 2;
        continue;
      }

      // 2. Hàng tiêu đề các cột Khung giờ (Số xe | Biển số | 5H-6H | 6H-7H | ...)
      const headerRow = wsGrid.getRow(currentRow);
      headerRow.height = 24;

      const cSoXe = wsGrid.getCell(currentRow, 1);
      cSoXe.value = "SỐ XE";
      cSoXe.font = { name: "Arial", size: 9, bold: true, color: { argb: "FF334155" } };
      cSoXe.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      cSoXe.alignment = { vertical: "middle", horizontal: "center" };
      cSoXe.border = THIN_SLATE_BORDER;

      const cBienSo = wsGrid.getCell(currentRow, 2);
      cBienSo.value = "BIỂN SỐ";
      cBienSo.font = { name: "Arial", size: 9, bold: true, color: { argb: "FF334155" } };
      cBienSo.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      cBienSo.alignment = { vertical: "middle", horizontal: "center" };
      cBienSo.border = {
        ...THIN_SLATE_BORDER,
        right: { style: "medium", color: { argb: "FF94A3B8" } },
      };

      hours.forEach((h, idx) => {
        const hCell = wsGrid.getCell(currentRow, 3 + idx);
        hCell.value = `${h}H-${h + 1}H`;
        hCell.font = { name: "Arial", size: 9, bold: true, color: { argb: "FF334155" } };
        hCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        hCell.alignment = { vertical: "middle", horizontal: "center" };
        hCell.border = THIN_SLATE_BORDER;
      });
      currentRow += 1;

      // 3. Nhóm theo từng Hạng xe và vẽ từng dòng Xe + gộp ô (mergeCells) các ca nhiều giờ giống hệt trên web
      for (const [hangXe, carsInHang] of groupCarsByHang(siteCars)) {
        wsGrid.mergeCells(currentRow, 1, currentRow, siteTotalCols);
        const hangRowCell = wsGrid.getCell(currentRow, 1);
        hangRowCell.value = `  HẠNG ${hangXe}`;
        hangRowCell.font = { name: "Arial", size: 9.5, bold: true, color: { argb: "FF475569" } };
        hangRowCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        hangRowCell.alignment = { vertical: "middle", horizontal: "left" };
        for (let colIdx = 1; colIdx <= siteTotalCols; colIdx++) {
          wsGrid.getCell(currentRow, colIdx).border = THIN_SLATE_BORDER;
        }
        wsGrid.getRow(currentRow).height = 20;
        currentRow += 1;

        for (const car of carsInHang) {
          const row = wsGrid.getRow(currentRow);
          row.height = 34;

          const cellSo = wsGrid.getCell(currentRow, 1);
          cellSo.value = car.so_xe ? `Số ${car.so_xe}` : "—";
          cellSo.font = { name: "Arial", size: 9.5, bold: true, color: { argb: "FF1E293B" } };
          cellSo.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          cellSo.alignment = { vertical: "middle", horizontal: "center" };
          cellSo.border = THIN_SLATE_BORDER;

          const cellBien = wsGrid.getCell(currentRow, 2);
          cellBien.value = car.bien_so || "—";
          cellBien.font = { name: "Arial", size: 8.5, color: { argb: "FF64748B" } };
          cellBien.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          cellBien.alignment = { vertical: "middle", horizontal: "center" };
          cellBien.border = {
            ...THIN_SLATE_BORDER,
            right: { style: "medium", color: { argb: "FF94A3B8" } },
          };

          const carBookings = filteredSchedules
            .filter((s) => s.exam_car_id === car.id)
            .sort((a, b) => a.start_hour - b.start_hour);
          const carBlockedHours = new Set<number>(pd.blocked_car_hours?.[String(car.id)] || []);

          let h = pd.start_hour;
          while (h < pd.end_hour) {
            const activeBooking = carBookings.find(
              (b) => b.status !== "Đã hủy" && b.start_hour <= h && h < b.start_hour + b.duration_hours
            );
            const cancelledBooking = !activeBooking
              ? carBookings.find((b) => b.status === "Đã hủy" && b.start_hour === h)
              : undefined;
            const booking = activeBooking || cancelledBooking;

            const startCol = 3 + (h - pd.start_hour);

            if (booking) {
              const bookingEnd = booking.start_hour + booking.duration_hours;
              const span = Math.max(1, Math.min(bookingEnd - h, pd.end_hour - h));
              const endCol = startCol + span - 1;

              if (span > 1) {
                wsGrid.mergeCells(currentRow, startCol, currentRow, endCol);
              }

              const isCancelled = booking.status === "Đã hủy";
              const isDone = booking.status === "Đã tập";
              const palette = excelColorForRegistrant(getRegistrantUniqueKey(booking));

              const bCell = wsGrid.getCell(currentRow, startCol);
              const prefix = isDone ? "✓ " : "";
              bCell.value = `${prefix}${booking.registrant_name}\n${span}H (${h}H-${h + span}H)`;

              bCell.font = {
                name: "Arial",
                size: 8.5,
                bold: !isCancelled,
                strike: isCancelled,
                color: { argb: isCancelled ? "FF94A3B8" : palette.fg },
              };
              bCell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: isCancelled ? "FFF1F5F9" : palette.bg },
              };
              bCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };

              const cellBorder: Partial<ExcelJS.Borders> = {
                top: { style: "thin", color: { argb: isCancelled ? "FFE2E8F0" : palette.border } },
                bottom: { style: "thin", color: { argb: isCancelled ? "FFE2E8F0" : palette.border } },
                left: {
                  style: h === pd.start_hour ? "medium" : "thin",
                  color: { argb: h === pd.start_hour ? "FF94A3B8" : "FFFFFFFF" },
                },
                right: { style: "thin", color: { argb: "FFFFFFFF" } },
              };
              for (let cIdx = startCol; cIdx <= endCol; cIdx++) {
                wsGrid.getCell(currentRow, cIdx).border = cellBorder;
              }

              h += span;
            } else if (carBlockedHours.has(h)) {
              let blockSpan = 1;
              while (
                h + blockSpan < pd.end_hour &&
                carBlockedHours.has(h + blockSpan) &&
                !carBookings.some(
                  (b) =>
                    b.status !== "Đã hủy" &&
                    b.start_hour <= h + blockSpan &&
                    h + blockSpan < b.start_hour + b.duration_hours
                )
              ) {
                blockSpan += 1;
              }
              const endCol = startCol + blockSpan - 1;
              if (blockSpan > 1) {
                wsGrid.mergeCells(currentRow, startCol, currentRow, endCol);
              }
              const lockCell = wsGrid.getCell(currentRow, startCol);
              lockCell.value = `Đã cắt giờ\n(${h}H-${h + blockSpan}H)`;
              lockCell.font = { name: "Arial", size: 8, italic: true, color: { argb: "FFBE123C" } };
              lockCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF1F2" } };
              lockCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
              for (let cIdx = startCol; cIdx <= endCol; cIdx++) {
                wsGrid.getCell(currentRow, cIdx).border = THIN_SLATE_BORDER;
              }
              h += blockSpan;
            } else {
              const emptyHourCell = wsGrid.getCell(currentRow, startCol);
              emptyHourCell.value = "";
              emptyHourCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
              emptyHourCell.border = {
                top: { style: "thin", color: { argb: "FFE2E8F0" } },
                bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
                left: {
                  style: h === pd.start_hour ? "medium" : "thin",
                  color: { argb: h === pd.start_hour ? "FF94A3B8" : "FFE2E8F0" },
                },
                right: { style: "thin", color: { argb: "FFE2E8F0" } },
              };
              h += 1;
            }
          }

          currentRow += 1;
        }
      }

      currentRow += 2; // Khoảng cách giữa các sân thi
    }

    // =========================================================================
    // SHEET 2: THU TIỀN THEO NGÀY (TỔNG HỢP GIỜ & TIỀN THEO GIÁO VIÊN / ĐẦU MỐI)
    // =========================================================================
    const wsFee = wb.addWorksheet("Thu tiền theo ngày", {
      pageSetup: {
        orientation: "landscape",
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    const feeWidths = [7, 26, 18, 22, 44, 12, 12, 12, 22, 22];
    feeWidths.forEach((w, idx) => {
      wsFee.getColumn(idx + 1).width = w;
    });

    wsFee.mergeCells(1, 1, 1, 10);
    wsFee.getCell(1, 1).value = "TRUNG TÂM ĐÀO TẠO & SÁT HẠCH LÁI XE ĐẠI PHÁT";
    wsFee.getCell(1, 1).font = { name: "Arial", size: 10, bold: true, color: { argb: "FF475569" } };

    wsFee.mergeCells(2, 1, 2, 10);
    wsFee.getCell(2, 1).value = `BẢNG TỔNG HỢP LỊCH TẬP XE & THU TIỀN — ${report.dateDisplay.toUpperCase()}`;
    wsFee.getCell(2, 1).font = { name: "Arial", size: 14, bold: true, color: { argb: "FF0F172A" } };
    wsFee.getCell(2, 1).alignment = { vertical: "middle", horizontal: "center" };
    wsFee.getRow(2).height = 26;

    wsFee.mergeCells(3, 1, 3, 10);
    wsFee.getCell(3, 1).value = `Sân mở tập: ${report.siteNames}   |   Đơn giá: ${report.rateSummaryText || "Theo cấu hình"}`;
    wsFee.getCell(3, 1).font = { name: "Arial", size: 9.5, color: { argb: "FF334155" } };
    wsFee.getCell(3, 1).alignment = { vertical: "middle", horizontal: "center" };
    wsFee.getRow(3).height = 20;

    const feeHeaders = [
      "STT",
      "Giáo viên / Đầu mối",
      "Phân loại",
      "Giờ theo hạng xe",
      "Chi tiết khung giờ & Xe",
      "Tổng giờ",
      "Đã tập (H)",
      "Chờ tập (H)",
      "Dự thu (VNĐ)",
      "Thực thu - Đã tập (VNĐ)",
    ];

    const feeHeadRow = wsFee.getRow(5);
    feeHeadRow.height = 25;
    feeHeaders.forEach((title, idx) => {
      const c = wsFee.getCell(5, idx + 1);
      c.value = title;
      c.font = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      c.border = THIN_SLATE_BORDER;
    });

    let fRow = 6;
    if (report.registrantRows.length === 0) {
      wsFee.mergeCells(fRow, 1, fRow, 10);
      const emptyFee = wsFee.getCell(fRow, 1);
      emptyFee.value = "Chưa có lượt đăng ký tập xe hợp lệ trong ngày này.";
      emptyFee.font = { name: "Arial", size: 9.5, italic: true, color: { argb: "FF64748B" } };
      emptyFee.alignment = { vertical: "middle", horizontal: "center" };
      for (let colIdx = 1; colIdx <= 10; colIdx++) wsFee.getCell(fRow, colIdx).border = THIN_SLATE_BORDER;
      wsFee.getRow(fRow).height = 24;
      fRow += 1;
    } else {
      report.registrantRows.forEach((r, idx) => {
        const row = wsFee.getRow(fRow);
        row.height = 24;
        const vals: (string | number)[] = [
          idx + 1,
          r.name,
          r.typeLabel,
          r.hangSummary,
          r.slotSummary,
          r.totalHours,
          r.doneHours,
          r.pendingHours,
          r.fee,
          r.collectedFee,
        ];
        vals.forEach((val, cIdx) => {
          const cell = wsFee.getCell(fRow, cIdx + 1);
          cell.value = val;
          cell.font = {
            name: "Arial",
            size: 9.5,
            bold: cIdx === 1 || cIdx === 5 || cIdx >= 8,
            color: { argb: cIdx === 9 ? "FF047857" : cIdx === 8 ? "FF3730A3" : "FF1E293B" },
          };
          if (idx % 2 === 1) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          }
          cell.alignment = {
            vertical: "middle",
            horizontal: cIdx === 0 || (cIdx >= 5 && cIdx <= 7) ? "center" : cIdx >= 8 ? "right" : "left",
            wrapText: true,
          };
          if (cIdx >= 8) {
            cell.numFmt = '#,##0 "đ"';
          }
          cell.border = THIN_SLATE_BORDER;
        });
        fRow += 1;
      });
    }

    // Dòng Tổng cộng Sheet 2
    const totalRow = wsFee.getRow(fRow);
    totalRow.height = 26;
    const totalVals: (string | number)[] = [
      "",
      `TỔNG CỘNG (${report.totals.registrants} người)`,
      `${report.totals.bookings} ca`,
      "",
      "",
      report.totals.totalHours,
      report.totals.doneHours,
      report.totals.pendingHours,
      report.totals.totalFee,
      report.totals.collectedFee,
    ];
    totalVals.forEach((v, cIdx) => {
      const cell = wsFee.getCell(fRow, cIdx + 1);
      cell.value = v;
      cell.font = {
        name: "Arial",
        size: 10,
        bold: true,
        color: { argb: cIdx === 9 ? "FF047857" : cIdx === 8 ? "FF3730A3" : "FF0F172A" },
      };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
      cell.alignment = {
        vertical: "middle",
        horizontal: cIdx >= 5 && cIdx <= 7 ? "center" : cIdx >= 8 ? "right" : "left",
      };
      if (cIdx >= 8) {
        cell.numFmt = '#,##0 "đ"';
      }
      cell.border = THIN_SLATE_BORDER;
    });

    // Khối chữ ký cuối Sheet 2
    const signRowIdx = fRow + 3;
    wsFee.mergeCells(signRowIdx, 1, signRowIdx, 3);
    wsFee.getCell(signRowIdx, 1).value = "NGƯỜI LẬP BIỂU";
    wsFee.getCell(signRowIdx, 1).font = { name: "Arial", size: 9.5, bold: true };
    wsFee.getCell(signRowIdx, 1).alignment = { horizontal: "center" };

    wsFee.mergeCells(signRowIdx, 4, signRowIdx, 7);
    wsFee.getCell(signRowIdx, 4).value = "THỦ QUỸ / THU NGÂN";
    wsFee.getCell(signRowIdx, 4).font = { name: "Arial", size: 9.5, bold: true };
    wsFee.getCell(signRowIdx, 4).alignment = { horizontal: "center" };

    wsFee.mergeCells(signRowIdx, 8, signRowIdx, 10);
    wsFee.getCell(signRowIdx, 8).value = "BAN GIÁM ĐỐC";
    wsFee.getCell(signRowIdx, 8).font = { name: "Arial", size: 9.5, bold: true };
    wsFee.getCell(signRowIdx, 8).alignment = { horizontal: "center" };

    const buffer = await wb.xlsx.writeBuffer();

    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="LichTapXe_ThuTien_${dateISO}.xlsx"`,
      },
    });
  } catch (error: any) {
    console.error("Lỗi xuất Excel lịch tập xe:", error);
    return NextResponse.json({ error: error?.message || "Lỗi xuất file Excel" }, { status: 500 });
  }
}
