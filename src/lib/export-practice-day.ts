import { CarPracticeSchedule } from "@/actions/testing/car-practice.actions";
import { PracticeDay } from "@/actions/testing/practice-days.actions";
import { ExamCar } from "@/actions/testing/exam-resources.actions";
import { getRegistrantUniqueKey } from "@/components/exams/testing/practice-grid-utils";

export function normalizeHangForRate(hang?: string | null): string {
  const h = (hang || "").trim();
  if (!h) return "B";
  if (h === "B-TD" || h === "B01") return "B.01";
  if (h === "B-SS" || h === "B1" || h === "B2") return "B";
  return h;
}

export type RegistrantFeeRow = {
  key: string;
  name: string;
  typeLabel: string;
  bookingCount: number;
  totalHours: number;
  doneHours: number;
  pendingHours: number;
  hangSummary: string;
  slotSummary: string;
  fee: number;
  collectedFee: number;
};

export type ScheduleDetailRow = {
  id: number;
  tenSan: string;
  soXe: string;
  bienSo: string;
  hangXe: string;
  timeRange: string;
  hours: number;
  registrantName: string;
  typeLabel: string;
  status: string;
  unitPrice: number;
  amount: number;
};

export type PracticeDayReportData = {
  dateISO: string;
  dateDisplay: string;
  siteNames: string;
  rateSummaryText: string;
  registrantRows: RegistrantFeeRow[];
  scheduleRows: ScheduleDetailRow[];
  totals: {
    registrants: number;
    bookings: number;
    totalHours: number;
    doneHours: number;
    pendingHours: number;
    totalFee: number;
    collectedFee: number;
  };
};

export function buildPracticeDayReportData(params: {
  dateISO: string;
  dateDisplay: string;
  schedules: CarPracticeSchedule[];
  practiceDays: PracticeDay[];
  rateMap: Map<string, number>;
  registrantFilter?: string;
}): PracticeDayReportData {
  const { dateISO, dateDisplay, schedules, practiceDays, rateMap, registrantFilter } = params;

  const openSiteMap = new Map<number, PracticeDay>();
  for (const pd of practiceDays) {
    openSiteMap.set(pd.exam_site_id, pd);
  }

  const siteNames =
    practiceDays.length > 0 ? practiceDays.map((p) => `${p.ten_san} (${p.start_hour}H-${p.end_hour}H)`).join(", ") : "Chưa mở sân";

  const ratePairs: string[] = [];
  for (const [hang, price] of rateMap.entries()) {
    ratePairs.push(`Hạng ${hang}: ${Math.round(price).toLocaleString("vi-VN")}đ/giờ`);
  }
  const rateSummaryText = ratePairs.join(" | ");

  const validSchedules: Array<
    CarPracticeSchedule & {
      effStart: number;
      effEnd: number;
      effHours: number;
      unitPrice: number;
      itemFee: number;
      typeLabel: string;
    }
  > = [];

  for (const s of schedules) {
    if (s.status === "Đã hủy") continue;
    if (s.exam_site_id == null || !openSiteMap.has(s.exam_site_id)) continue;
    const pd = openSiteMap.get(s.exam_site_id)!;
    const effStart = Math.max(s.start_hour, pd.start_hour);
    const effEnd = Math.min(s.start_hour + s.duration_hours, pd.end_hour);
    const effHours = Math.max(0, effEnd - effStart);
    if (effHours <= 0) continue;

    if (registrantFilter && getRegistrantUniqueKey(s) !== registrantFilter) continue;

    const rawHang = s.hang_xe || "Khác";
    const rateKey = normalizeHangForRate(s.hang_xe);
    const unitPrice = rateMap.get(rawHang) ?? rateMap.get(rateKey) ?? 0;
    const itemFee = effHours * unitPrice;
    const typeLabel =
      s.registrant_type === "agent" ? "Đầu mối" : s.registrant_id > 0 ? "Giáo viên" : "GV (Link chia sẻ)";

    validSchedules.push({
      ...s,
      effStart,
      effEnd,
      effHours,
      unitPrice,
      itemFee,
      typeLabel,
    });
  }

  // Nhóm tổng hợp thu tiền theo người đăng ký
  const regMap = new Map<
    string,
    {
      key: string;
      name: string;
      typeLabel: string;
      bookingCount: number;
      totalHours: number;
      doneHours: number;
      pendingHours: number;
      byHang: Map<string, number>;
      slots: string[];
      fee: number;
      collectedFee: number;
    }
  >();

  for (const s of validSchedules) {
    const key = getRegistrantUniqueKey(s);
    if (!regMap.has(key)) {
      regMap.set(key, {
        key,
        name: s.registrant_name.trim(),
        typeLabel: s.typeLabel,
        bookingCount: 0,
        totalHours: 0,
        doneHours: 0,
        pendingHours: 0,
        byHang: new Map(),
        slots: [],
        fee: 0,
        collectedFee: 0,
      });
    }
    const entry = regMap.get(key)!;
    const rawHang = s.hang_xe || "Khác";
    entry.bookingCount += 1;
    entry.totalHours += s.effHours;
    if (s.status === "Đã tập") {
      entry.doneHours += s.effHours;
      entry.collectedFee += s.itemFee;
    } else {
      entry.pendingHours += s.effHours;
    }
    entry.byHang.set(rawHang, (entry.byHang.get(rawHang) || 0) + s.effHours);
    entry.slots.push(
      `${s.effStart}H-${s.effEnd}H (${s.so_xe ? `Xe ${s.so_xe}` : s.bien_so || rawHang}${s.status === "Đã tập" ? " - Đã tập" : ""})`
    );
    entry.fee += s.itemFee;
  }

  const registrantRows: RegistrantFeeRow[] = Array.from(regMap.values())
    .sort((a, b) => b.fee - a.fee || b.totalHours - a.totalHours || a.name.localeCompare(b.name))
    .map((r) => ({
      key: r.key,
      name: r.name,
      typeLabel: r.typeLabel,
      bookingCount: r.bookingCount,
      totalHours: r.totalHours,
      doneHours: r.doneHours,
      pendingHours: r.pendingHours,
      hangSummary: Array.from(r.byHang.entries())
        .map(([h, hrs]) => `Hạng ${h}: ${hrs}H`)
        .join(", "),
      slotSummary: r.slots.join("; "),
      fee: r.fee,
      collectedFee: r.collectedFee,
    }));

  const scheduleRows: ScheduleDetailRow[] = [...validSchedules]
    .sort(
      (a, b) =>
        (a.ten_san || "").localeCompare(b.ten_san || "") ||
        (a.so_xe || "").localeCompare(b.so_xe || "", undefined, { numeric: true }) ||
        a.effStart - b.effStart
    )
    .map((s) => ({
      id: s.id,
      tenSan: s.ten_san || "—",
      soXe: s.so_xe || "—",
      bienSo: s.bien_so || "—",
      hangXe: s.hang_xe || "—",
      timeRange: `${s.effStart}:00 - ${s.effEnd}:00`,
      hours: s.effHours,
      registrantName: s.registrant_name.trim(),
      typeLabel: s.typeLabel,
      status: s.status,
      unitPrice: s.unitPrice,
      amount: s.itemFee,
    }));

  const totals = registrantRows.reduce(
    (acc, r) => {
      acc.registrants += 1;
      acc.bookings += r.bookingCount;
      acc.totalHours += r.totalHours;
      acc.doneHours += r.doneHours;
      acc.pendingHours += r.pendingHours;
      acc.totalFee += r.fee;
      acc.collectedFee += r.collectedFee;
      return acc;
    },
    { registrants: 0, bookings: 0, totalHours: 0, doneHours: 0, pendingHours: 0, totalFee: 0, collectedFee: 0 }
  );

  return {
    dateISO,
    dateDisplay,
    siteNames,
    rateSummaryText,
    registrantRows,
    scheduleRows,
    totals,
  };
}

// ============================================================================
// 1. XUẤT FILE EXCEL (.xlsx) — Bảng lưới tập xe (màu sắc & gộp ô giống hệt trên Web) + Thu tiền
// ============================================================================
export async function exportPracticeDayExcel(params: {
  dateISO: string;
  dateDisplay: string;
  schedules: CarPracticeSchedule[];
  practiceDays: PracticeDay[];
  allCars: ExamCar[];
  rateMap: Map<string, number>;
  registrantFilter?: string;
}) {
  const ratesObj: Record<string, number> = {};
  for (const [k, v] of params.rateMap.entries()) {
    ratesObj[k] = v;
  }

  const res = await fetch("/api/export/practice/xlsx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dateISO: params.dateISO,
      dateDisplay: params.dateDisplay,
      schedules: params.schedules,
      practiceDays: params.practiceDays,
      allCars: params.allCars,
      rates: ratesObj,
      registrantFilter: params.registrantFilter,
    }),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    throw new Error(errJson?.error || "Không thể xuất file Excel!");
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `LichTapXe_ThuTien_${params.dateISO}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============================================================================
// 2. XUẤT FILE PDF (.pdf) — Nhúng font Arial Unicode tiếng Việt đầy đủ dấu
// ============================================================================
let cachedArialRegularB64: string | null = null;
let cachedArialBoldB64: string | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function ensureVietnameseFontsLoaded() {
  if (!cachedArialRegularB64) {
    const res = await fetch("/fonts/arial.ttf");
    if (res.ok) cachedArialRegularB64 = arrayBufferToBase64(await res.arrayBuffer());
  }
  if (!cachedArialBoldB64) {
    const res = await fetch("/fonts/arialbd.ttf");
    if (res.ok) cachedArialBoldB64 = arrayBufferToBase64(await res.arrayBuffer());
  }
}

function fmtVnd(n: number) {
  return Math.round(n).toLocaleString("vi-VN") + " đ";
}

export async function exportPracticeDayPdf(report: PracticeDayReportData) {
  const [{ jsPDF }, autoTableMod] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    ensureVietnameseFontsLoaded(),
  ]);
  const autoTable = autoTableMod.default;

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const fontName = cachedArialRegularB64 ? "ArialVN" : "helvetica";

  if (cachedArialRegularB64) {
    doc.addFileToVFS("arial.ttf", cachedArialRegularB64);
    doc.addFont("arial.ttf", "ArialVN", "normal");
  }
  if (cachedArialBoldB64) {
    doc.addFileToVFS("arialbd.ttf", cachedArialBoldB64);
    doc.addFont("arialbd.ttf", "ArialVN", "bold");
  } else if (cachedArialRegularB64) {
    doc.addFont("arial.ttf", "ArialVN", "bold");
  }

  const pageWidth = doc.internal.pageSize.getWidth();

  // Header quốc hiệu / đơn vị
  doc.setFont(fontName, "bold");
  doc.setFontSize(11);
  doc.setTextColor(30, 41, 59);
  doc.text("TRUNG TÂM ĐÀO TẠO & SÁT HẠCH LÁI XE ĐẠI PHÁT", 14, 14);

  doc.setFont(fontName, "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Ngày xuất báo cáo: ${new Date().toLocaleString("vi-VN")}`, pageWidth - 14, 14, { align: "right" });

  // Tiêu đề chính
  doc.setFont(fontName, "bold");
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text("BẢNG TỔNG HỢP LỊCH TẬP XE THIẾT BỊ & THU TIỀN", pageWidth / 2, 23, { align: "center" });

  doc.setFont(fontName, "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(67, 56, 202);
  doc.text(`Ngày tập: ${report.dateDisplay}   |   Sân mở: ${report.siteNames}`, pageWidth / 2, 29, { align: "center" });

  if (report.rateSummaryText) {
    doc.setFont(fontName, "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Đơn giá áp dụng: ${report.rateSummaryText}`, pageWidth / 2, 34.5, { align: "center" });
  }

  // Khung chỉ số tóm tắt
  const summaryY = 38;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, summaryY, pageWidth - 28, 11, 2, 2, "FD");

  doc.setFont(fontName, "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Số người đăng ký: ${report.totals.registrants} người (${report.totals.bookings} ca)     |     Tổng giờ: ${report.totals.totalHours}H (Đã tập: ${report.totals.doneHours}H - Chờ: ${report.totals.pendingHours}H)     |     Dự thu: ${fmtVnd(report.totals.totalFee)}     |     Thực thu (Đã tập): ${fmtVnd(report.totals.collectedFee)}`,
    pageWidth / 2,
    summaryY + 7,
    { align: "center" }
  );

  // Bảng I: Tổng hợp thu tiền theo Giáo viên / Đầu mối
  doc.setFont(fontName, "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text("I. TỔNG HỢP GIỜ TẬP & THU TIỀN THEO GIÁO VIÊN / ĐẦU MỐI", 14, 55);

  autoTable(doc, {
    startY: 58,
    margin: { left: 14, right: 14 },
    theme: "grid",
    styles: {
      font: fontName,
      fontSize: 8.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      font: fontName,
      fontStyle: "bold",
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      halign: "center",
    },
    footStyles: {
      font: fontName,
      fontStyle: "bold",
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 11 },
      1: { cellWidth: 44, fontStyle: "bold" },
      2: { cellWidth: 28 },
      3: { cellWidth: 32 },
      4: { cellWidth: "auto" },
      5: { halign: "center", cellWidth: 17 },
      6: { halign: "center", cellWidth: 17 },
      7: { halign: "right", cellWidth: 32, fontStyle: "bold" },
      8: { halign: "right", cellWidth: 32, fontStyle: "bold" },
    },
    head: [
      [
        "STT",
        "Giáo viên / Đầu mối",
        "Phân loại",
        "Hạng xe & Giờ",
        "Chi tiết các ca đăng ký",
        "Tổng giờ",
        "Đã tập",
        "Dự thu (VNĐ)",
        "Thực thu (Đã tập)",
      ],
    ],
    body:
      report.registrantRows.length > 0
        ? report.registrantRows.map((r, i) => [
            i + 1,
            r.name,
            r.typeLabel,
            r.hangSummary,
            r.slotSummary,
            `${r.totalHours}H`,
            `${r.doneHours}H`,
            fmtVnd(r.fee),
            fmtVnd(r.collectedFee),
          ])
        : [["—", "Chưa có lượt đăng ký hợp lệ trong ngày", "", "", "", "0H", "0H", "0 đ", "0 đ"]],
    foot: [
      [
        "",
        `TỔNG CỘNG (${report.totals.registrants} người)`,
        `${report.totals.bookings} ca`,
        "",
        "",
        `${report.totals.totalHours}H`,
        `${report.totals.doneHours}H`,
        fmtVnd(report.totals.totalFee),
        fmtVnd(report.totals.collectedFee),
      ],
    ],
  });

  // Bảng II: Chi tiết lịch tập xe theo khung giờ
  const afterFirstTableY = ((doc as any).lastAutoTable?.finalY || 90) + 8;
  const pageHeight = doc.internal.pageSize.getHeight();
  let startSecondY = afterFirstTableY;
  if (startSecondY > pageHeight - 40) {
    doc.addPage();
    startSecondY = 16;
  }

  doc.setFont(fontName, "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text("II. CHI TIẾT LỊCH TẬP XE THEO SÂN & KHUNG GIỜ", 14, startSecondY);

  autoTable(doc, {
    startY: startSecondY + 3,
    margin: { left: 14, right: 14 },
    theme: "grid",
    styles: {
      font: fontName,
      fontSize: 8.5,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      font: fontName,
      fontStyle: "bold",
      fillColor: [51, 65, 85],
      textColor: [255, 255, 255],
      halign: "center",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 11 },
      1: { cellWidth: 38 },
      2: { halign: "center", cellWidth: 18, fontStyle: "bold" },
      3: { halign: "center", cellWidth: 26 },
      4: { halign: "center", cellWidth: 18 },
      5: { halign: "center", cellWidth: 28, fontStyle: "bold" },
      6: { halign: "center", cellWidth: 16 },
      7: { cellWidth: "auto", fontStyle: "bold" },
      8: { halign: "center", cellWidth: 26 },
      9: { halign: "right", cellWidth: 28 },
      10: { halign: "right", cellWidth: 30, fontStyle: "bold" },
    },
    head: [
      [
        "STT",
        "Sân thi",
        "Số xe",
        "Biển số",
        "Hạng",
        "Khung giờ",
        "Số giờ",
        "Người đăng ký",
        "Trạng thái",
        "Đơn giá/giờ",
        "Thành tiền",
      ],
    ],
    body:
      report.scheduleRows.length > 0
        ? report.scheduleRows.map((s, i) => [
            i + 1,
            s.tenSan,
            s.soXe,
            s.bienSo,
            s.hangXe,
            s.timeRange,
            `${s.hours}H`,
            s.registrantName,
            s.status,
            fmtVnd(s.unitPrice),
            fmtVnd(s.amount),
          ])
        : [["—", "Chưa có ca tập nào", "", "", "", "", "", "", "", "", ""]],
  });

  // Chữ ký cuối báo cáo
  let signY = ((doc as any).lastAutoTable?.finalY || 140) + 10;
  if (signY > pageHeight - 32) {
    doc.addPage();
    signY = 20;
  }

  doc.setFont(fontName, "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text("NGƯỜI LẬP BIỂU", 55, signY, { align: "center" });
  doc.text("THỦ QUỸ / THU NGÂN", pageWidth / 2, signY, { align: "center" });
  doc.text("BAN GIÁM ĐỐC", pageWidth - 55, signY, { align: "center" });

  doc.setFont(fontName, "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text("(Ký, ghi rõ họ tên)", 55, signY + 5, { align: "center" });
  doc.text("(Ký, ghi rõ họ tên)", pageWidth / 2, signY + 5, { align: "center" });
  doc.text("(Ký, ghi rõ họ tên)", pageWidth - 55, signY + 5, { align: "center" });

  doc.save(`LichTapXe_ThuTien_${report.dateISO}.pdf`);
}
