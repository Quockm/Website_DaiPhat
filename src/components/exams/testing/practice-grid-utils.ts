import { ExamCar } from "@/actions/testing/exam-resources.actions";

export const STATUS_STYLES: Record<string, string> = {
  "Đã đăng ký": "bg-blue-100 text-blue-700 border-blue-300",
  "Đã tập": "bg-emerald-100 text-emerald-700 border-emerald-300",
  "Đã hủy": "bg-slate-100 text-slate-400 border-slate-200 line-through",
};

export const WEEKDAY_NAMES = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

export const HANG_XE_ORDER = ["B", "B.01", "C1", "C", "D2"];

export function groupCarsByHang(cars: ExamCar[]): [string, ExamCar[]][] {
  const map = new Map<string, ExamCar[]>();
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

// Bảng màu để phân biệt trực quan từng hạng xe (B, B.01, C1, C, D2, ...)
export const HANG_XE_BADGE_COLORS: Record<string, string> = {
  B: "bg-blue-100 text-blue-700 border-blue-300",
  "B.01": "bg-sky-100 text-sky-700 border-sky-300",
  C1: "bg-violet-100 text-violet-700 border-violet-300",
  C: "bg-amber-100 text-amber-700 border-amber-300",
  D2: "bg-rose-100 text-rose-700 border-rose-300",
};

export function hangBadgeColor(hangXe: string) {
  return HANG_XE_BADGE_COLORS[hangXe] || "bg-slate-100 text-slate-700 border-slate-300";
}

// Bảng màu để phân biệt trực quan các giáo viên/đầu mối khác nhau trong lịch
export const REGISTRANT_COLORS = [
  "bg-blue-100 text-blue-800 border-blue-300",
  "bg-violet-100 text-violet-800 border-violet-300",
  "bg-pink-100 text-pink-800 border-pink-300",
  "bg-amber-100 text-amber-800 border-amber-300",
  "bg-teal-100 text-teal-800 border-teal-300",
  "bg-cyan-100 text-cyan-800 border-cyan-300",
  "bg-lime-100 text-lime-800 border-lime-300",
  "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300",
  "bg-orange-100 text-orange-800 border-orange-300",
  "bg-indigo-100 text-indigo-800 border-indigo-300",
  "bg-rose-100 text-rose-800 border-rose-300",
  "bg-sky-100 text-sky-800 border-sky-300",
];

export function colorForRegistrant(key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return REGISTRANT_COLORS[hash % REGISTRANT_COLORS.length];
}

// Bảng màu dạng thẻ hiện đại (kiểu Google Calendar: nền dịu sáng, chữ đậm rõ nét, vạch màu trái 4px nổi bật)
export const REGISTRANT_CARD_COLORS = [
  "bg-blue-50/95 text-blue-950 border-blue-200 border-l-blue-600 hover:bg-blue-100/80",
  "bg-violet-50/95 text-violet-950 border-violet-200 border-l-violet-600 hover:bg-violet-100/80",
  "bg-pink-50/95 text-pink-950 border-pink-200 border-l-pink-600 hover:bg-pink-100/80",
  "bg-amber-50/95 text-amber-950 border-amber-200 border-l-amber-500 hover:bg-amber-100/80",
  "bg-teal-50/95 text-teal-950 border-teal-200 border-l-teal-600 hover:bg-teal-100/80",
  "bg-cyan-50/95 text-cyan-950 border-cyan-200 border-l-cyan-600 hover:bg-cyan-100/80",
  "bg-lime-50/95 text-lime-950 border-lime-200 border-l-lime-600 hover:bg-lime-100/80",
  "bg-fuchsia-50/95 text-fuchsia-950 border-fuchsia-200 border-l-fuchsia-600 hover:bg-fuchsia-100/80",
  "bg-orange-50/95 text-orange-950 border-orange-200 border-l-orange-500 hover:bg-orange-100/80",
  "bg-indigo-50/95 text-indigo-950 border-indigo-200 border-l-indigo-600 hover:bg-indigo-100/80",
  "bg-rose-50/95 text-rose-950 border-rose-200 border-l-rose-600 hover:bg-rose-100/80",
  "bg-sky-50/95 text-sky-950 border-sky-200 border-l-sky-600 hover:bg-sky-100/80",
];

export function cardColorForRegistrant(key: string) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return REGISTRANT_CARD_COLORS[hash % REGISTRANT_CARD_COLORS.length];
}

// Tạo khóa định danh duy nhất cho người đăng ký (tách riêng các giáo viên tự đăng ký qua link chia sẻ có registrant_id = -1)
export function getRegistrantUniqueKey(item: {
  registrant_type: string;
  registrant_id: number;
  registrant_name: string;
}) {
  if (item.registrant_id && item.registrant_id > 0) {
    return `${item.registrant_type}-${item.registrant_id}`;
  }
  const normalizedName = (item.registrant_name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  return `${item.registrant_type}-ext-${normalizedName}`;
}

// Viết tắt họ + tên đệm, giữ nguyên tên gọi (từ cuối) để vẫn nhận ra được giáo viên khi ô quá hẹp
export function abbreviateRegistrantName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName;
  const given = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => p[0]?.toUpperCase() + ".")
    .join("");
  return `${initials} ${given}`;
}

export function formatDateISO(d: Date) {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, "0");
  const dd = d.getDate().toString().padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export function formatDateDisplayFull(d: Date) {
  return `${WEEKDAY_NAMES[d.getDay()]}, ${d.getDate().toString().padStart(2, "0")}/${(d.getMonth() + 1)
    .toString()
    .padStart(2, "0")}/${d.getFullYear()}`;
}

const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export function formatDateShortVN(dateISO: string) {
  const [y, m, d] = dateISO.split("-").map(Number);
  if (!y || !m || !d) return dateISO;
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAY_SHORT[dt.getDay()]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

export function formatDateFullVN(dateISO: string) {
  const [y, m, d] = dateISO.split("-").map(Number);
  if (!y || !m || !d) return dateISO;
  const dt = new Date(y, m - 1, d);
  return `${WEEKDAY_NAMES[dt.getDay()]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

// Lọc danh sách xe được phép tập trong ngày (nếu allowed_car_ids === null thì mặc định mở toàn bộ xe của sân)
export function filterCarsForPracticeDay(
  siteCars: ExamCar[],
  allowedCarIds?: number[] | null
): ExamCar[] {
  if (!allowedCarIds) return siteCars;
  const allowedSet = new Set(allowedCarIds);
  return siteCars.filter((c) => allowedSet.has(c.id));
}
