import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/auth";
import { YardPracticeSchedule } from "@/actions/yard-practice/yard-schedules.actions";
import { YardDayView } from "@/actions/yard-practice/yard-overrides.actions";
import { YardCar } from "@/actions/yard-practice/yard-resources.actions";
import {
  groupYardCarsByHang,
  getRegistrantUniqueKey,
  formatMinutesHumanVN,
} from "@/components/yard-practice/yard-grid-utils";
import { buildYardPracticeReportData } from "@/lib/export-yard-practice";

const EXCEL_PALETTE: Array<{ bg: string; fg: string; border: string }> = [
  { bg: "FFDBEAFE", fg: "FF1E40AF", border: "FF93C5FD" },
  { bg: "FFEDE9FE", fg: "FF5B21B6", border: "FFC4B5FD" },
  { bg: "FFFCE7F3", fg: "FF9D174D", border: "FFF9A8D4" },
  { bg: "FFFEF3C7", fg: "FF92400E", border: "FFFCD34D" },
  { bg: "FFCCFBF1", fg: "FF115E59", border: "FF5EEAD4" },
  { bg: "FFCFFAFE", fg: "FF155E75", border: "FF67E8F9" },
  { bg: "FFECFCCB", fg: "FF3F6212", border: "FFBEF264" },
  { bg: "FFFFEDD5", fg: "FF9A3412", border: "FFFDBA74" },
];

function paletteForKey(key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return EXCEL_PALETTE[hash % EXCEL_PALETTE.length];
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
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
      yardDays = [],
      allCars = [],
      rates = {},
      registrantFilter,
    }: {
      dateISO: string;
      dateDisplay: string;
      schedules: YardPracticeSchedule[];
      yardDays: YardDayView[];
      allCars: YardCar[];
      rates: Record<string, number>;
      registrantFilter?: string;
    } = body;

    const rateMap = new Map<string, number>();
    for (const [k, v] of Object.entries(rates || {})) {
      if (v != null && !Number.isNaN(Number(v))) rateMap.set(k, Number(v));
    }

    const report = buildYardPracticeReportData({
      dateLabel: dateDisplay,
      schedules,
      yardDays,
      rateMap,
      registrantFilter,
    });

    const wb = new ExcelJS.Workbook();
    wb.creator = "Đại Phát - Quản lý Đào tạo";
    wb.created = new Date();

    // =========================================================================
    // SHEET 1: BẢNG LƯỚI LỊCH TẬP TRONG SÂN (KHI XUẤT THEO NGÀY)
    // =========================================================================
    if (yardDays.length > 0) {
      const wsGrid = wb.addWorksheet("Lịch tập sân (Bảng lưới)", {
        pageSetup: {
          orientation: "landscape",
          paperSize: 9,
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      });

      const maxSpan = Math.max(...yardDays.map((d) => Math.max(1, d.end_hour - d.start_hour)));
      const totalCols = 2 + maxSpan;
      wsGrid.getColumn(1).width = 13;
      wsGrid.getColumn(2).width = 15;
      for (let c = 3; c <= totalCols; c++) wsGrid.getColumn(c).width = 12;

      wsGrid.mergeCells(1, 1, 1, totalCols);
      wsGrid.getCell(1, 1).value = "TRUNG TÂM ĐÀO TẠO & SÁT HẠCH LÁI XE ĐẠI PHÁT";
      wsGrid.getCell(1, 1).font = { name: "Arial", size: 10, bold: true, color: { argb: "FF475569" } };

      wsGrid.mergeCells(2, 1, 2, totalCols);
      wsGrid.getCell(2, 1).value = `LỊCH THUÊ XE TẬP TRONG SÂN — ${dateDisplay.toUpperCase()}`;
      wsGrid.getCell(2, 1).font = { name: "Arial", size: 14, bold: true, color: { argb: "FF0F172A" } };
      wsGrid.getCell(2, 1).alignment = { horizontal: "center", vertical: "middle" };
      wsGrid.getRow(2).height = 26;

      let rIdx = 4;
      for (const yd of yardDays) {
        const siteCars = allCars.filter((c) => c.is_active && c.yard_site_id === yd.yard_site_id);
        const cutSet = new Set(yd.disabled_car_ids);
        const hours = Array.from({ length: Math.max(0, yd.end_hour - yd.start_hour) }, (_, i) => yd.start_hour + i);
        const cols = 2 + hours.length;

        wsGrid.mergeCells(rIdx, 1, rIdx, cols);
        const banner = wsGrid.getCell(rIdx, 1);
        banner.value = `  ${yd.ten_san.toUpperCase()} (${yd.start_hour}H-${yd.end_hour}H)`;
        banner.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
        banner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
        wsGrid.getRow(rIdx).height = 24;
        rIdx += 1;

        wsGrid.getCell(rIdx, 1).value = "SỐ XE";
        wsGrid.getCell(rIdx, 2).value = "BIỂN SỐ";
        [1, 2].forEach((cIdx) => {
          const cell = wsGrid.getCell(rIdx, cIdx);
          cell.font = { name: "Arial", size: 9, bold: true };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.border = THIN_BORDER;
        });
        hours.forEach((h, i) => {
          const hc = wsGrid.getCell(rIdx, 3 + i);
          hc.value = `${h}H-${h + 1}H`;
          hc.font = { name: "Arial", size: 9, bold: true };
          hc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          hc.alignment = { horizontal: "center", vertical: "middle" };
          hc.border = THIN_BORDER;
        });
        wsGrid.getRow(rIdx).height = 22;
        rIdx += 1;

        for (const [hang, carsInHang] of groupYardCarsByHang(siteCars)) {
          wsGrid.mergeCells(rIdx, 1, rIdx, cols);
          const hRow = wsGrid.getCell(rIdx, 1);
          hRow.value = `  HẠNG ${hang}`;
          hRow.font = { name: "Arial", size: 9.5, bold: true, color: { argb: "FF334155" } };
          hRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
          wsGrid.getRow(rIdx).height = 20;
          rIdx += 1;

          for (const car of carsInHang) {
            wsGrid.getRow(rIdx).height = 34;
            const c1 = wsGrid.getCell(rIdx, 1);
            c1.value = car.so_xe ? `Số ${car.so_xe}` : "—";
            c1.font = { name: "Arial", size: 9, bold: true };
            c1.alignment = { horizontal: "center", vertical: "middle" };
            c1.border = THIN_BORDER;

            const c2 = wsGrid.getCell(rIdx, 2);
            c2.value = car.bien_so;
            c2.font = { name: "Arial", size: 8.5 };
            c2.alignment = { horizontal: "center", vertical: "middle" };
            c2.border = THIN_BORDER;

            if (cutSet.has(car.id)) {
              if (hours.length > 1) wsGrid.mergeCells(rIdx, 3, rIdx, 2 + hours.length);
              const cutCell = wsGrid.getCell(rIdx, 3);
              cutCell.value = "ĐÃ CẮT XE NGHỈ TRONG NGÀY";
              cutCell.font = { name: "Arial", size: 9, italic: true, color: { argb: "FFBE123C" } };
              cutCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF1F2" } };
              cutCell.alignment = { horizontal: "center", vertical: "middle" };
              for (let k = 3; k <= 2 + hours.length; k++) wsGrid.getCell(rIdx, k).border = THIN_BORDER;
              rIdx += 1;
              continue;
            }

            const carBookings = schedules
              .filter((s) => s.yard_car_id === car.id && s.status !== "Đã hủy")
              .sort((a, b) => a.start_hour - b.start_hour);

            let h = yd.start_hour;
            while (h < yd.end_hour) {
              const bk = carBookings.find((b) => b.start_hour <= h && h < b.start_hour + b.duration_hours);
              const startCol = 3 + (h - yd.start_hour);
              if (bk) {
                const span = Math.max(1, Math.min(bk.start_hour + bk.duration_hours - h, yd.end_hour - h));
                const endCol = startCol + span - 1;
                if (span > 1) wsGrid.mergeCells(rIdx, startCol, rIdx, endCol);

                const pal = paletteForKey(getRegistrantUniqueKey(bk));
                const cell = wsGrid.getCell(rIdx, startCol);
                const prefix = bk.status === "Đã tập" ? "✓ " : bk.status === "Đang tập" ? "● " : "";
                const subLine =
                  bk.check_in_hm && bk.check_out_hm
                    ? `${bk.check_in_hm}-${bk.check_out_hm} (${formatMinutesHumanVN(bk.actual_minutes)})`
                    : `${h}H-${h + span}H`;
                cell.value = `${prefix}${bk.registrant_name}\n${subLine}`;
                cell.font = { name: "Arial", size: 8.5, bold: true, color: { argb: pal.fg } };
                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: pal.bg } };
                cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
                for (let k = startCol; k <= endCol; k++) wsGrid.getCell(rIdx, k).border = THIN_BORDER;
                h += span;
              } else {
                wsGrid.getCell(rIdx, startCol).border = THIN_BORDER;
                h += 1;
              }
            }
            rIdx += 1;
          }
        }
        rIdx += 2;
      }
    }

    // =========================================================================
    // SHEET 2: TỔNG HỢP THU TIỀN THEO GIÁO VIÊN / ĐẦU MỐI
    // =========================================================================
    const wsFee = wb.addWorksheet("Tổng hợp Thu tiền", {
      pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    const feeWidths = [7, 26, 18, 22, 46, 14, 14, 14, 22, 22];
    feeWidths.forEach((w, idx) => (wsFee.getColumn(idx + 1).width = w));

    wsFee.mergeCells(1, 1, 1, 10);
    wsFee.getCell(1, 1).value = `BẢNG KÊ THU TIỀN THUÊ XE TẬP SÂN — ${report.dateLabel.toUpperCase()}`;
    wsFee.getCell(1, 1).font = { name: "Arial", size: 13, bold: true };
    wsFee.getCell(1, 1).alignment = { horizontal: "center", vertical: "middle" };
    wsFee.getRow(1).height = 26;

    const feeHeaders = [
      "STT",
      "Giáo viên / Đầu mối",
      "Phân loại",
      "Giờ theo hạng",
      "Chi tiết ca & Giờ quét QR",
      "Tổng giờ",
      "Đã tập (H)",
      "Thực tập QR",
      "Dự thu (VNĐ)",
      "Thực thu - Đã tập (VNĐ)",
    ];
    feeHeaders.forEach((title, idx) => {
      const c = wsFee.getCell(3, idx + 1);
      c.value = title;
      c.font = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.border = THIN_BORDER;
    });
    wsFee.getRow(3).height = 24;

    let fRow = 4;
    report.registrantRows.forEach((r, idx) => {
      const vals: (string | number)[] = [
        idx + 1,
        r.name,
        r.typeLabel,
        r.hangSummary,
        r.slotSummary,
        r.totalHours,
        r.doneHours,
        formatMinutesHumanVN(r.totalActualMinutes),
        r.fee,
        r.collectedFee,
      ];
      vals.forEach((v, cIdx) => {
        const cell = wsFee.getCell(fRow, cIdx + 1);
        cell.value = v;
        cell.font = { name: "Arial", size: 9.5, bold: cIdx === 1 || cIdx >= 8 };
        cell.alignment = {
          vertical: "middle",
          horizontal: cIdx === 0 || (cIdx >= 5 && cIdx <= 7) ? "center" : cIdx >= 8 ? "right" : "left",
          wrapText: true,
        };
        if (cIdx >= 8) cell.numFmt = '#,##0 "đ"';
        cell.border = THIN_BORDER;
      });
      wsFee.getRow(fRow).height = 24;
      fRow += 1;
    });

    const totalVals: (string | number)[] = [
      "",
      `TỔNG CỘNG (${report.totals.registrants} người)`,
      `${report.totals.bookings} ca`,
      "",
      "",
      report.totals.totalHours,
      report.totals.doneHours,
      formatMinutesHumanVN(report.totals.totalActualMinutes),
      report.totals.totalFee,
      report.totals.collectedFee,
    ];
    totalVals.forEach((v, cIdx) => {
      const cell = wsFee.getCell(fRow, cIdx + 1);
      cell.value = v;
      cell.font = { name: "Arial", size: 10, bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEF2FF" } };
      if (cIdx >= 8) cell.numFmt = '#,##0 "đ"';
      cell.border = THIN_BORDER;
    });

    // =========================================================================
    // SHEET 3: NHẬT KÝ CHECK-IN / CHECK-OUT QR CHI TIẾT TỪNG CA
    // =========================================================================
    const wsLog = wb.addWorksheet("Nhật ký Quét QR Chi tiết");
    const logWidths = [12, 20, 12, 14, 10, 24, 15, 16, 12, 12, 15, 16, 18];
    logWidths.forEach((w, idx) => (wsLog.getColumn(idx + 1).width = w));

    const logHeaders = [
      "Ngày tập",
      "Sân tập",
      "Số xe",
      "Biển số",
      "Hạng",
      "Người tập",
      "Khung lịch",
      "Giờ quét QR",
      "Thực tập",
      "Giờ tính tiền",
      "Trạng thái",
      "Đơn giá/giờ",
      "Thành tiền",
    ];
    logHeaders.forEach((h, idx) => {
      const c = wsLog.getCell(1, idx + 1);
      c.value = h;
      c.font = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
      c.alignment = { horizontal: "center", vertical: "middle" };
      c.border = THIN_BORDER;
    });
    wsLog.getRow(1).height = 24;

    report.scheduleRows.forEach((row, i) => {
      const r = i + 2;
      const vals: (string | number)[] = [
        row.practiceDate,
        row.tenSan,
        row.soXe,
        row.bienSo,
        row.hangXe,
        row.registrantName,
        row.gridTimeRange,
        row.qrTimeRange,
        row.actualMinutesText,
        row.billedHours,
        row.status,
        row.unitPrice,
        row.amount,
      ];
      vals.forEach((v, cIdx) => {
        const cell = wsLog.getCell(r, cIdx + 1);
        cell.value = v;
        cell.font = { name: "Arial", size: 9.5 };
        if (cIdx >= 11) cell.numFmt = '#,##0 "đ"';
        cell.border = THIN_BORDER;
      });
    });

    const buffer = await wb.xlsx.writeBuffer();
    return new NextResponse(buffer as any, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="ThueXeTapSan_${dateISO}.xlsx"`,
      },
    });
  } catch (error: any) {
    console.error("Lỗi xuất Excel thuê xe tập sân:", error);
    return NextResponse.json({ error: error?.message || "Lỗi xuất Excel" }, { status: 500 });
  }
}
