export interface QrFeeStudentRow {
  id?: number;
  stt: string;
  examDate: string;
  fullName: string;
  dob: string;
  cccd: string;
  hang: string;
  phone: string;
  totalFee: string;
  teacher: string;
  qrVietcode: string;
  znsStatus: string;
  botStatus: string;
  paymentStatus: string;
  /** Nhãn kỳ sát hạch phục vụ lọc ở Bước 2: ví dụ "23/11/2026 (Moto)" */
  sessionLabel?: string;
}

export interface QrStep1AuditStats {
  total: number;
  full: number;
  missingGv: number;
  missingQr: number;
  dates: string[];
  swappedFiles?: boolean;
  decodedQrImagesCount?: number;
}

export interface QrTeacherSummary {
  teacher: string;
  count: number;
  activeCount: number;
  skippedCount: number;
  missingQrCount: number;
}

export interface QrAuditIssue {
  cccd: string;
  fullName: string;
  teacher: string;
  reason: string;
}

function formatIntWithDots(num: number): string {
  const safe = Math.max(0, Math.round(num));
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Giải mã tuần tự cấu trúc Tag-Length-Value chuẩn EMVCo (VietQR).
 * Khớp 1:1 với parse_emvco_tlv trong logic.py.
 */
export function parseEmvcoTlv(qrStr: string | null | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (typeof qrStr !== "string" || !qrStr || qrStr.includes("❌")) {
    return result;
  }
  let i = 0;
  const n = qrStr.length;
  while (i + 4 <= n) {
    const tag = qrStr.slice(i, i + 2);
    const lenStr = qrStr.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(lenStr)) break;
    const length = parseInt(lenStr, 10);
    if (i + 4 + length > n) break;
    result[tag] = qrStr.slice(i + 4, i + 4 + length);
    i += 4 + length;
  }
  return result;
}

/**
 * Lấy nguyên văn chuỗi nội dung chuyển khoản bên trong Tag 62 -> Subtag 08 / 01 / 07.
 * Khớp 1:1 với extract_raw_msg_qr trong logic.py.
 */
export function extractRawMsgQr(qrStr: string | null | undefined): string {
  const tlv = parseEmvcoTlv(qrStr);
  const tag62 = tlv["62"] || "";
  if (!tag62) return "";
  const sub = parseEmvcoTlv(tag62);
  return (sub["08"] || sub["01"] || sub["07"] || "").trim();
}

/**
 * Định dạng tiền tệ VNĐ an toàn, chống lỗi nhân 10 khi dữ liệu có đuôi .0 / .00.
 * Khớp 1:1 với format_tien_vnd trong logic.py.
 */
export function formatTienVnd(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "";
    return formatIntWithDots(Math.abs(Math.round(val)));
  }
  const s = String(val).trim();
  if (!s || ["nan", "none", "nat", "null", "undefined", "-", "--"].includes(s.toLowerCase())) {
    return "";
  }
  const sClean = s.replace(/vnđ|vnd|đ|\s/gi, "");
  if (!sClean || sClean === "-" || sClean === "--") {
    return "";
  }
  // 1. Chuỗi đã định dạng chuẩn VN (ví dụ: 60.000, 245.000, 1.245.000)
  if (/^-?\d{1,3}(\.\d{3})+$/.test(sClean)) {
    const digits = sClean.replace(/\./g, "").replace(/^-/, "");
    const parsed = parseInt(digits, 10);
    return Number.isFinite(parsed) ? formatIntWithDots(parsed) : "";
  }
  // 2. Chuỗi định dạng dấu phẩy kiểu Anh/Mỹ kèm thập phân tùy chọn (ví dụ: 245,000 hoặc 245,000.00)
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(sClean)) {
    const intPart = sClean.split(".")[0].replace(/,/g, "").replace(/^-/, "");
    const parsed = parseInt(intPart, 10);
    return Number.isFinite(parsed) ? formatIntWithDots(parsed) : "";
  }
  // 3. Số nguyên hoặc số thực từ Excel/Pandas (ví dụ: 245000, 245000.0, 245000.00)
  if (/^-?\d+(\.\d+)?$/.test(sClean)) {
    const parsed = parseFloat(sClean);
    return Number.isFinite(parsed) ? formatIntWithDots(Math.abs(Math.round(parsed))) : "";
  }
  const digits = sClean.replace(/\D+/g, "");
  if (!digits) return "";
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) ? formatIntWithDots(parsed) : "";
}

/**
 * Trích xuất số tiền giao dịch thực tế nhúng trong Tag 54 của mã VietQR.
 */
export function extractSoTienQr(qrStr: string | null | undefined): string {
  const tlv = parseEmvcoTlv(qrStr);
  const amt = (tlv["54"] || "").trim();
  return amt ? formatTienVnd(amt) : "";
}

/**
 * Trích xuất số tiền nguyên (VNĐ) để cộng tổng tiền quét QR trên PDF / giao diện.
 */
export function parseVndDigitsToInt(formattedOrRaw: string | null | undefined): number {
  const formatted = formatTienVnd(formattedOrRaw);
  if (!formatted) return 0;
  const digits = formatted.replace(/\D+/g, "");
  if (!digits) return 0;
  const val = parseInt(digits, 10);
  return Number.isFinite(val) ? val : 0;
}

const FEE_SUBJECT_MAPPING: Record<string, string> = {
  LUAT: "Thi Luật",
  "THI LUAT": "Thi Luật",
  "THI LUẬT": "Thi Luật",
  "LY THUYET": "Thi Luật",
  LYTHUYET: "Thi Luật",
  HINH: "Thi Hình",
  "THI HINH": "Thi Hình",
  "THI HÌNH": "Thi Hình",
  "SA HINH": "Thi Hình",
  DUONG: "Thi Đường",
  "THI DUONG": "Thi Đường",
  "THI ĐƯỜNG": "Thi Đường",
  MOPHONG: "Mô phỏng",
  "MO PHONG": "Mô phỏng",
  MP: "Mô phỏng",
  GPLX: "Cấp GPLX",
  "CAP GPLX": "Cấp GPLX",
  CAPGPLX: "Cấp GPLX",
  LEPHI: "Lệ phí GPLX",
  "LE PHI": "Lệ phí GPLX",
  "LUAT HINH": "Luật + Hình",
  "LUAT+HINH": "Luật + Hình",
};

/**
 * Trích xuất ngắn gọn, chính xác Nội dung thu từ chuỗi VietQR (Tag 62 -> 08).
 * Khớp 1:1 với extract_thong_tin_sh trong logic.py.
 */
export function extractThongTinSh(qrStr: string | null | undefined): string {
  const msg = extractRawMsgQr(qrStr);
  if (!msg) return "";

  // 1. Xóa tiền tố "Nội dung thu:" nếu là mẫu QR cũ
  const msgClean = msg
    .replace(
      /^(?:n[oọòóõôộồốỗơợờớỡ]+i\s*d[uùúũụưừứữự]+ng\s*thu|noi\s*dung\s*thu)[\s:\-+]*/iu,
      ""
    )
    .trim();

  // 2. Mẫu CSGT mới: "<TENKHONGDAU> <CCCD> [YYYYMMDD] <MON_THI>"
  const m = msgClean.match(/\b\d{9,12}\b(?:\s+\b\d{8}\b)?\s+(.+)$/);
  const suffix = m ? m[1].trim() : msgClean;

  const sUp = suffix.toUpperCase().trim();
  if (FEE_SUBJECT_MAPPING[sUp]) {
    return FEE_SUBJECT_MAPPING[sUp];
  }
  if (suffix.toLowerCase() === "thi luật") return "Thi Luật";
  if (suffix.toLowerCase() === "thi hình") return "Thi Hình";
  return suffix;
}

/**
 * Sắp xếp danh sách chuỗi ngày 'dd/mm/yyyy...' đúng thứ tự thời gian.
 * Khớp 1:1 với sort_date_strings trong logic.py.
 */
export function sortDateStringsVn(dateList: string[]): string[] {
  const keyOf = (val: string): { bucket: number; ts: number; raw: string } => {
    const s = String(val || "").trim();
    const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) {
      const dd = parseInt(m[1], 10);
      const mm = parseInt(m[2], 10);
      const yyyy = parseInt(m[3], 10);
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 && yyyy >= 1900) {
        return { bucket: 0, ts: yyyy * 10000 + mm * 100 + dd, raw: s };
      }
    }
    return { bucket: 1, ts: 0, raw: s };
  };

  return [...dateList].sort((a, b) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (ka.bucket !== kb.bucket) return ka.bucket - kb.bucket;
    if (ka.ts !== kb.ts) return ka.ts - kb.ts;
    return ka.raw.localeCompare(kb.raw, "vi");
  });
}

export function getQrVehicleGroup(hang: string | null | undefined): "Moto" | "Oto" {
  return String(hang || "").trim().toUpperCase().startsWith("A") ? "Moto" : "Oto";
}

export function computeSessionLabel(
  examDate: string | null | undefined,
  hang: string | null | undefined
): string {
  const d = String(examDate || "").trim();
  const group = getQrVehicleGroup(hang);
  return d ? `${d} (${group})` : group;
}

export function titleCaseTeacherName(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const collapsed = String(raw).trim().replace(/\s+/g, " ");
  if (!collapsed || ["nan", "none", "null", "undefined"].includes(collapsed.toLowerCase())) {
    return "";
  }
  return collapsed
    .split(" ")
    .map((w) =>
      w.length > 0
        ? w[0].toLocaleUpperCase("vi-VN") + w.slice(1).toLocaleLowerCase("vi-VN")
        : ""
    )
    .join(" ");
}

export function normalizeQrCccd(val: unknown): string {
  if (val === null || val === undefined) return "";
  let s = String(val).trim().replace(/^'+/, "");
  if (s.endsWith(".0")) s = s.slice(0, -2);
  s = s.replace(/\s+/g, "");
  if (!s || s === "0" || ["nan", "none", "null", "undefined"].includes(s.toLowerCase())) {
    return "";
  }
  if (/^\d+$/.test(s)) {
    if (s.length === 10 || s.length === 11) {
      s = s.padStart(12, "0");
    } else if (s.length === 8) {
      s = s.padStart(9, "0");
    }
  }
  return s;
}

export function isValidVietQrString(qrStr: string | null | undefined): boolean {
  const s = String(qrStr || "").trim();
  return Boolean(s && !s.includes("❌"));
}

/**
 * Kiểm định mã VietQR của học viên có hợp lệ và nhúng đúng 100% số CCCD hay không.
 * Khớp 1:1 với ui_kiem_tra_qr_hang_loat trong ui.py.
 */
export function auditStudentVietQr(student: Pick<QrFeeStudentRow, "cccd" | "fullName" | "teacher" | "qrVietcode">): QrAuditIssue | null {
  const c = String(student.cccd || "").trim();
  const qr = String(student.qrVietcode || "").trim();
  if (!qr || qr.includes("❌")) {
    return {
      cccd: c,
      fullName: student.fullName,
      teacher: student.teacher,
      reason: "Trống / Thiếu mã QR",
    };
  }
  const qNorm = qr.replace(/\s+/g, "").toUpperCase();
  const cNorm = c.toUpperCase();
  const cNoZero = cNorm.replace(/^0+/, "");
  if (!qNorm.includes(cNorm) && (cNoZero.length < 9 || !qNorm.includes(cNoZero))) {
    return {
      cccd: c,
      fullName: student.fullName,
      teacher: student.teacher,
      reason: "Mã QR KHÔNG KHỚP số CCCD",
    };
  }
  return null;
}
