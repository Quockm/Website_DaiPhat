/**
 * Bộ tiện ích chuẩn hóa Ngày tháng toàn hệ thống:
 * - Trên giao diện (UI Input): Thống nhất nhập và hiển thị theo định dạng dd-mm-yyyy (VD: 27-11-2026)
 * - Khi ghi vào CSDL (Database): Chuyển đổi chính xác theo định dạng từng bảng yêu cầu:
 *   + SQL DATE / ISO VARCHAR (exam_schedules, practice_date...): yyyy-mm-dd
 *   + Bảng khóa học / hạn xe (App_Khoa, App_DieuChinh_Khoa, HanGPTL, HanPhiDAT): dd-mm-yyyy
 *   + Bảng hồ sơ / giáo viên / học viên (App_HocVien_V2, App_GiaoVien, absent_records_inventory...): dd/mm/yyyy
 */

export interface ParsedDateParts {
  day: number;
  month: number;
  year: number;
  dd: string;
  mm: string;
  yyyy: string;
}

function isValidCalendarDate(day: number, month: number, year: number): boolean {
  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year)
  ) {
    return false;
  }
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  const maxDay = new Date(year, month, 0).getDate();
  return day >= 1 && day <= maxDay;
}

/**
 * Phân tích linh hoạt mọi chuỗi ngày (dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd, ddmmyyyy, Date)
 * Tuyệt đối không dùng new Date("12/08/2026") để tránh lỗi đảo ngày/tháng kiểu Mỹ (mm/dd/yyyy).
 */
export function parseDateParts(
  input: string | Date | null | undefined
): ParsedDateParts | null {
  if (!input) return null;

  if (input instanceof Date) {
    if (isNaN(input.getTime())) return null;
    const day = input.getDate();
    const month = input.getMonth() + 1;
    const year = input.getFullYear();
    if (!isValidCalendarDate(day, month, year)) return null;
    return {
      day,
      month,
      year,
      dd: String(day).padStart(2, "0"),
      mm: String(month).padStart(2, "0"),
      yyyy: String(year),
    };
  }

  const raw = String(input).trim();
  if (!raw || raw === "-") return null;

  // Hỗ trợ chuỗi JS Date.toString() (VD: "Wed Jan 01 2025 07:00:00 GMT+0700 (Giờ Đông Dương)")
  const MONTHS_EN: Record<string, number> = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12,
  };
  const jsDateMatch = raw.match(
    /^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})\b/i
  );
  if (jsDateMatch) {
    const m = MONTHS_EN[jsDateMatch[1].toLowerCase()];
    const d = parseInt(jsDateMatch[2], 10);
    const y = parseInt(jsDateMatch[3], 10);
    if (m && isValidCalendarDate(d, m, y)) {
      return {
        day: d,
        month: m,
        year: y,
        dd: String(d).padStart(2, "0"),
        mm: String(m).padStart(2, "0"),
        yyyy: String(y),
      };
    }
    if (y < 1900) return null;
  }

  // Bỏ phần giờ phía sau nếu là ISO datetime (VD: "2026-08-20T00:00:00.000Z")
  const dateToken = raw.split(/[T\s]/)[0].trim();

  // 1. Dạng gõ liền 8 chữ số ddmmyyyy (VD: "28031998")
  if (/^\d{8}$/.test(dateToken)) {
    const d = parseInt(dateToken.slice(0, 2), 10);
    const m = parseInt(dateToken.slice(2, 4), 10);
    const y = parseInt(dateToken.slice(4, 8), 10);
    if (isValidCalendarDate(d, m, y)) {
      return {
        day: d,
        month: m,
        year: y,
        dd: String(d).padStart(2, "0"),
        mm: String(m).padStart(2, "0"),
        yyyy: String(y),
      };
    }
  }

  // 2. Dạng có dấu phân cách (-, /, //, .)
  const parts = dateToken.split(/[-/.]+/);
  if (parts.length === 3) {
    // yyyy-mm-dd
    if (parts[0].length === 4) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      if (isValidCalendarDate(d, m, y)) {
        return {
          day: d,
          month: m,
          year: y,
          dd: String(d).padStart(2, "0"),
          mm: String(m).padStart(2, "0"),
          yyyy: String(y),
        };
      }
    }
    // dd-mm-yyyy hoặc d/m/yyyy
    if (parts[2].length === 4) {
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const y = parseInt(parts[2], 10);
      if (isValidCalendarDate(d, m, y)) {
        return {
          day: d,
          month: m,
          year: y,
          dd: String(d).padStart(2, "0"),
          mm: String(m).padStart(2, "0"),
          yyyy: String(y),
        };
      }
    }
  }

  return null;
}

/**
 * Chuẩn hiển thị trên toàn bộ Input UI & chuẩn lưu DB dạng dd-mm-yyyy (VD: "27-11-2026")
 * Nếu giá trị không phải ngày đầy đủ (VD chỉ nhập năm sinh "1990" hoặc "Không thời hạn"), giữ nguyên chuỗi gốc đã trim.
 */
export function toDmyDash(
  input: string | Date | null | undefined,
  preserveNonDate = true
): string {
  if (input === null || input === undefined) return "";
  const parsed = parseDateParts(input);
  if (parsed) return `${parsed.dd}-${parsed.mm}-${parsed.yyyy}`;
  return preserveNonDate ? String(input).trim() : "";
}

/**
 * Chuẩn lưu vào các bảng DB dùng dấu gạch chéo dd/mm/yyyy (VD: "27/11/2026")
 */
export function toDmySlash(
  input: string | Date | null | undefined,
  preserveNonDate = true
): string {
  if (input === null || input === undefined) return "";
  const parsed = parseDateParts(input);
  if (parsed) return `${parsed.dd}/${parsed.mm}/${parsed.yyyy}`;
  return preserveNonDate ? String(input).trim() : "";
}

/**
 * Chuẩn lưu vào cột SQL DATE hoặc bảng lưu ISO yyyy-mm-dd (VD: "2026-11-27")
 */
export function toIsoYmd(
  input: string | Date | null | undefined,
  preserveNonDate = false
): string {
  if (input === null || input === undefined) return "";
  const parsed = parseDateParts(input);
  if (parsed) return `${parsed.yyyy}-${parsed.mm}-${parsed.dd}`;
  return preserveNonDate ? String(input).trim() : "";
}

/**
 * Tự động định dạng mượt mà khi người dùng gõ tay trên ô Input chuẩn dd-mm-yyyy:
 * - Chuyển dấu "/" hoặc "." thành "-"
 * - Nếu gõ liền chữ số (VD "27112026"), tự chèn dấu "-" thành "27-11-2026"
 * - Cho phép xóa lùi (Backspace) tự nhiên không bị kẹt dấu "-"
 */
export function autoMaskDmyDash(raw: string, prevValue = ""): string {
  const trimmed = raw.replace(/[/.]+/g, "-").replace(/-+/g, "-");

  // Nếu người dùng đang bấm Backspace xóa bớt ký tự -> không tự chèn thêm dấu "-" gây kẹt
  if (prevValue && trimmed.length < prevValue.length) {
    return trimmed;
  }

  // Nếu dán chuỗi ISO yyyy-mm-dd -> chuyển ngay sang dd-mm-yyyy
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) {
    const p = parseDateParts(trimmed);
    if (p) return `${p.dd}-${p.mm}-${p.yyyy}`;
  }

  // Nếu chỉ chứa chữ số và dấu "-"
  if (/^[\d-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/\D/g, "").slice(0, 8);
    if (!trimmed.includes("-")) {
      if (digits.length <= 2) return digits;
      if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
      return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
    }
  }

  return trimmed.slice(0, 10);
}
