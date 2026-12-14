import { YardCar } from "@/actions/yard-practice/yard-resources.actions";
import {
  WEEKDAY_NAMES,
  colorForRegistrant,
  cardColorForRegistrant,
  getRegistrantUniqueKey,
  abbreviateRegistrantName,
  formatDateISO,
  formatDateDisplayFull,
  formatDateShortVN,
  formatDateFullVN,
} from "@/components/exams/testing/practice-grid-utils";

export const HANG_XE_ORDER = ["B STD", "B SS", "C1", "C", "D2", "A1", "A"];

const YARD_HANG_BADGE_COLORS: Record<string, string> = {
  "B STD": "bg-sky-100 text-sky-700 border-sky-300",
  "B.01": "bg-sky-100 text-sky-700 border-sky-300",
  "B SS": "bg-blue-100 text-blue-700 border-blue-300",
  B: "bg-blue-100 text-blue-700 border-blue-300",
  C1: "bg-violet-100 text-violet-700 border-violet-300",
  C: "bg-amber-100 text-amber-700 border-amber-300",
  D2: "bg-rose-100 text-rose-700 border-rose-300",
  A1: "bg-emerald-100 text-emerald-800 border-emerald-300",
  A: "bg-teal-100 text-teal-800 border-teal-300",
};

export function hangBadgeColor(hangXe: string) {
  return YARD_HANG_BADGE_COLORS[hangXe] || "bg-slate-100 text-slate-700 border-slate-300";
}

export {
  WEEKDAY_NAMES,
  colorForRegistrant,
  cardColorForRegistrant,
  getRegistrantUniqueKey,
  abbreviateRegistrantName,
  formatDateISO,
  formatDateDisplayFull,
  formatDateShortVN,
  formatDateFullVN,
};

export const YARD_STATUS_STYLES: Record<string, string> = {
  "Đã đăng ký": "bg-blue-100 text-blue-700 border-blue-300",
  "Đang tập": "bg-amber-100 text-amber-800 border-amber-300",
  "Đã tập": "bg-emerald-100 text-emerald-700 border-emerald-300",
  "Đã hủy": "bg-slate-100 text-slate-400 border-slate-200 line-through",
};

export function groupYardCarsByHang(cars: YardCar[]): [string, YardCar[]][] {
  const map = new Map<string, YardCar[]>();
  for (const c of cars) {
    const key = c.hang_xe || "Khác";
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(c);
  }
  return Array.from(map.entries()).sort((a, b) => {
    const ia = HANG_XE_ORDER.indexOf(a[0]);
    const ib = HANG_XE_ORDER.indexOf(b[0]);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a[0].localeCompare(b[0], "vi");
  });
}

export function addDaysISO(baseISO: string, offsetDays: number): string {
  const [y, m, d] = baseISO.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + offsetDays);
  return formatDateISO(dt);
}

export function buildDateRangeISO(startISO: string, countDays: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < countDays; i++) {
    out.push(addDaysISO(startISO, i));
  }
  return out;
}

export function expandBetweenDatesISO(fromISO: string, toISO: string, maxDays = 90): string[] {
  if (!fromISO || !toISO || toISO < fromISO) return [];
  const out: string[] = [];
  let cur = fromISO;
  let guard = 0;
  while (cur <= toISO && guard < maxDays) {
    out.push(cur);
    cur = addDaysISO(cur, 1);
    guard += 1;
  }
  return out;
}

export function formatMinutesHumanVN(mins?: number | null): string {
  if (mins == null || mins <= 0) return "—";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}p`;
  if (m === 0) return `${h}g`;
  return `${h}g${String(m).padStart(2, "0")}p`;
}

export const ROUNDING_MODE_LABELS: Record<string, string> = {
  exact: "Tính chính xác theo phút thực tế",
  half_hour: "Làm tròn theo nấc 30 phút (0.5h)",
  hour: "Làm tròn theo nấc 1 giờ",
};
