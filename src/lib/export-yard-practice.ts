import { YardPracticeSchedule } from "@/actions/yard-practice/yard-schedules.actions";
import { YardDayView } from "@/actions/yard-practice/yard-overrides.actions";
import { YardCar } from "@/actions/yard-practice/yard-resources.actions";
import { getRegistrantUniqueKey, formatMinutesHumanVN } from "@/components/yard-practice/yard-grid-utils";

export function normalizeYardHangForRate(hang?: string | null): string {
  const h = (hang || "").trim();
  if (!h) return "B SS";
  if (h === "B-TD" || h === "B01" || h === "B.01") return "B STD";
  if (h === "B-SS" || h === "B1" || h === "B2" || h === "B") return "B SS";
  return h;
}

export type YardRegistrantFeeRow = {
  key: string;
  name: string;
  typeLabel: string;
  bookingCount: number;
  totalHours: number;
  doneHours: number;
  liveHours: number;
  pendingHours: number;
  totalActualMinutes: number;
  hangSummary: string;
  slotSummary: string;
  fee: number;
  collectedFee: number;
};

export type YardScheduleDetailRow = {
  id: number;
  practiceDate: string;
  tenSan: string;
  soXe: string;
  bienSo: string;
  hangXe: string;
  gridTimeRange: string;
  qrTimeRange: string;
  actualMinutesText: string;
  billedHours: number;
  registrantName: string;
  typeLabel: string;
  status: string;
  unitPrice: number;
  amount: number;
};

export type YardPracticeReportData = {
  dateLabel: string;
  siteNames: string;
  rateSummaryText: string;
  registrantRows: YardRegistrantFeeRow[];
  scheduleRows: YardScheduleDetailRow[];
  totals: {
    registrants: number;
    bookings: number;
    totalHours: number;
    doneHours: number;
    liveHours: number;
    pendingHours: number;
    totalActualMinutes: number;
    totalFee: number;
    collectedFee: number;
  };
};

export function buildYardPracticeReportData(params: {
  dateLabel: string;
  schedules: YardPracticeSchedule[];
  yardDays?: YardDayView[];
  rateMap: Map<string, number>;
  registrantFilter?: string;
}): YardPracticeReportData {
  const { dateLabel, schedules, yardDays = [], rateMap, registrantFilter } = params;

  const siteNames =
    yardDays.length > 0
      ? yardDays
          .filter((d) => !d.is_closed)
          .map((d) => `${d.ten_san} (${d.start_hour}H-${d.end_hour}H)`)
          .join(", ") || "Đóng sân"
      : "Tất cả sân tập";

  const ratePairs: string[] = [];
  for (const [hang, price] of rateMap.entries()) {
    ratePairs.push(`Hạng ${hang}: ${Math.round(price).toLocaleString("vi-VN")}đ/giờ`);
  }
  const rateSummaryText = ratePairs.join(" | ");

  const regMap = new Map<
    string,
    {
      key: string;
      name: string;
      typeLabel: string;
      bookingCount: number;
      totalHours: number;
      doneHours: number;
      liveHours: number;
      pendingHours: number;
      totalActualMinutes: number;
      byHang: Map<string, number>;
      slots: string[];
      fee: number;
      collectedFee: number;
    }
  >();

  const scheduleRows: YardScheduleDetailRow[] = [];

  for (const s of schedules) {
    if (s.status === "Đã hủy") continue;
    if (registrantFilter && getRegistrantUniqueKey(s) !== registrantFilter) continue;

    // Ưu tiên số giờ đã chốt thực tế (billed_hours), nếu chưa Check-out thì tính theo duration_hours
    const effHours =
      s.billed_hours != null && Number(s.billed_hours) > 0
        ? Math.round(Number(s.billed_hours) * 100) / 100
        : Number(s.duration_hours);
    if (effHours <= 0) continue;

    const rawHang = s.hang_xe || "Khác";
    const rateKey = normalizeYardHangForRate(s.hang_xe);
    const unitPrice = rateMap.get(rawHang) ?? rateMap.get(rateKey) ?? 0;
    const itemFee = Math.round(effHours * unitPrice);

    const typeLabel =
      s.registrant_type === "agent"
        ? "Đầu mối"
        : s.booking_source === "qr_walkin"
        ? "GV (Quét QR xe)"
        : s.booking_source === "share_link" || s.registrant_id <= 0
        ? "GV (Link chia sẻ)"
        : "Giáo viên";

    const gridRange = `${s.start_hour}H-${s.start_hour + s.duration_hours}H`;
    const qrRange =
      s.check_in_hm || s.check_out_hm ? `${s.check_in_hm || "—"} → ${s.check_out_hm || "Đang tập"}` : "—";

    scheduleRows.push({
      id: s.id,
      practiceDate: s.practice_date,
      tenSan: s.ten_san || "—",
      soXe: s.so_xe ? `Số ${s.so_xe}` : "—",
      bienSo: s.bien_so || "—",
      hangXe: rawHang,
      gridTimeRange: gridRange,
      qrTimeRange: qrRange,
      actualMinutesText: formatMinutesHumanVN(s.actual_minutes),
      billedHours: effHours,
      registrantName: s.registrant_name,
      typeLabel,
      status: s.status,
      unitPrice,
      amount: itemFee,
    });

    const key = getRegistrantUniqueKey(s);
    if (!regMap.has(key)) {
      regMap.set(key, {
        key,
        name: s.registrant_name.trim(),
        typeLabel,
        bookingCount: 0,
        totalHours: 0,
        doneHours: 0,
        liveHours: 0,
        pendingHours: 0,
        totalActualMinutes: 0,
        byHang: new Map(),
        slots: [],
        fee: 0,
        collectedFee: 0,
      });
    }
    const entry = regMap.get(key)!;
    entry.bookingCount += 1;
    entry.totalHours = Math.round((entry.totalHours + effHours) * 100) / 100;
    entry.totalActualMinutes += s.actual_minutes || 0;

    if (s.status === "Đã tập") {
      entry.doneHours = Math.round((entry.doneHours + effHours) * 100) / 100;
      entry.collectedFee += itemFee;
    } else if (s.status === "Đang tập") {
      entry.liveHours = Math.round((entry.liveHours + effHours) * 100) / 100;
    } else {
      entry.pendingHours = Math.round((entry.pendingHours + effHours) * 100) / 100;
    }

    entry.byHang.set(rawHang, Math.round(((entry.byHang.get(rawHang) || 0) + effHours) * 100) / 100);
    const qrInfo = s.check_in_hm ? ` [${s.check_in_hm}→${s.check_out_hm || "..."}]` : "";
    entry.slots.push(
      `${gridRange}${qrInfo} (${s.so_xe ? `Xe ${s.so_xe}` : s.bien_so || rawHang} · ${effHours}h)`
    );
    entry.fee += itemFee;
  }

  const registrantRows: YardRegistrantFeeRow[] = Array.from(regMap.values())
    .sort((a, b) => b.fee - a.fee || b.totalHours - a.totalHours || a.name.localeCompare(b.name))
    .map((r) => ({
      key: r.key,
      name: r.name,
      typeLabel: r.typeLabel,
      bookingCount: r.bookingCount,
      totalHours: r.totalHours,
      doneHours: r.doneHours,
      liveHours: r.liveHours,
      pendingHours: r.pendingHours,
      totalActualMinutes: r.totalActualMinutes,
      hangSummary: Array.from(r.byHang.entries())
        .map(([h, hrs]) => `Hạng ${h}: ${hrs}h`)
        .join(", "),
      slotSummary: r.slots.join("; "),
      fee: r.fee,
      collectedFee: r.collectedFee,
    }));

  const totals = registrantRows.reduce(
    (acc, r) => {
      acc.registrants += 1;
      acc.bookings += r.bookingCount;
      acc.totalHours = Math.round((acc.totalHours + r.totalHours) * 100) / 100;
      acc.doneHours = Math.round((acc.doneHours + r.doneHours) * 100) / 100;
      acc.liveHours = Math.round((acc.liveHours + r.liveHours) * 100) / 100;
      acc.pendingHours = Math.round((acc.pendingHours + r.pendingHours) * 100) / 100;
      acc.totalActualMinutes += r.totalActualMinutes;
      acc.totalFee += r.fee;
      acc.collectedFee += r.collectedFee;
      return acc;
    },
    {
      registrants: 0,
      bookings: 0,
      totalHours: 0,
      doneHours: 0,
      liveHours: 0,
      pendingHours: 0,
      totalActualMinutes: 0,
      totalFee: 0,
      collectedFee: 0,
    }
  );

  return {
    dateLabel,
    siteNames,
    rateSummaryText,
    registrantRows,
    scheduleRows,
    totals,
  };
}

export async function downloadYardPracticeExcel(payload: {
  dateISO: string;
  dateDisplay: string;
  schedules: YardPracticeSchedule[];
  yardDays: YardDayView[];
  allCars: YardCar[];
  rates: Record<string, number>;
  registrantFilter?: string;
}) {
  const res = await fetch("/api/export/yard-practice/xlsx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new Error(err?.error || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ThueXeTapSan_${payload.dateISO}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
