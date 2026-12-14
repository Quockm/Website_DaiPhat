import * as XLSX from "xlsx";

export interface ParsedGraduationExcelStudent {
  cccd: string;
  stt: string;
  stt_goc: string;
  sbd: string;
  ma_dk: string;
  name: string;
  dob: string;
  dia_chi: string;
  hang: string;
  hang_gplx_da_co: string;
  ma_khoa: string;
  ten_khoa: string;
  nguoi_phu_trach: string;
  so_hop_dong: string;
  ngay_ky_hd: string;
  so_tlhd: string;
  ngay_ky_tlhd: string;
  exam_date?: string;
}

const OFFICIAL_COURSE_CODE_RE = /^\d{4,6}K\d{2}/i;

/**
 * Chuẩn hóa cặp (Khóa, Mã khóa) từ Excel:
 * - File thực tế hay đặt "Khóa" = "79106K260017" (mã Sở / tên thư mục ảnh trên NAS)
 *   và "Mã khóa" = "C1_K09" (tên khóa ngắn). Một số file khác có thể đặt ngược lại.
 * Hàm tự động nhận diện chuỗi khớp ^\d{4,6}K\d{2} làm `maKhoa`, chuỗi còn lại làm `tenKhoa`.
 */
export function resolveCourseCodePair(
  rawKhoa?: unknown,
  rawMaKhoa?: unknown
): { maKhoa: string; tenKhoa: string } {
  const a = String(rawKhoa ?? "").trim();
  const b = String(rawMaKhoa ?? "").trim();

  if (a && b) {
    const aIsOfficial = OFFICIAL_COURSE_CODE_RE.test(a);
    const bIsOfficial = OFFICIAL_COURSE_CODE_RE.test(b);
    if (aIsOfficial && !bIsOfficial) return { maKhoa: a, tenKhoa: b };
    if (bIsOfficial && !aIsOfficial) return { maKhoa: b, tenKhoa: a };
    // Nếu cả 2 đều khớp hoặc không khớp: ưu tiên b làm mã khóa, a làm tên khóa (hoặc tránh trùng)
    return { maKhoa: aIsOfficial ? a : b, tenKhoa: aIsOfficial ? b : a };
  }

  const single = a || b;
  if (!single) return { maKhoa: "", tenKhoa: "" };
  if (OFFICIAL_COURSE_CODE_RE.test(single)) {
    return { maKhoa: single, tenKhoa: "" };
  }
  return { maKhoa: single, tenKhoa: single };
}

/**
 * Chuẩn hóa CCCD: giữ chữ số, tự bù số 0 đầu nếu còn 11 số và không bắt đầu bằng 0.
 */
export function normalizeCccd12(raw?: unknown): string {
  const rawStr = String(raw ?? "").trim();
  if (!rawStr) return "";
  const digits = rawStr.replace(/\D/g, "");
  if (!digits) return rawStr;
  if (digits.length === 11 && !digits.startsWith("0")) {
    return `0${digits}`;
  }
  return digits;
}

/**
 * Chuẩn hóa giá trị ô ngày từ Excel về dd/mm/yyyy:
 * - Hỗ trợ serial number Excel qua XLSX.SSF.parse_date_code (tránh lỗi MM/DD).
 * - Hỗ trợ Date object hoặc chuỗi dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd, loại bỏ ký tự `*`.
 */
export function formatExcelCellDate(cell: unknown): string {
  if (cell === null || cell === undefined || cell === "") return "";

  if (typeof cell === "number" && cell > 1000 && cell < 100000) {
    const parsed = XLSX.SSF.parse_date_code(cell);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.d).padStart(2, "0")}/${String(parsed.m).padStart(
        2,
        "0"
      )}/${String(parsed.y).padStart(4, "0")}`;
    }
  }

  if (cell instanceof Date && !isNaN(cell.getTime())) {
    const d = String(cell.getDate()).padStart(2, "0");
    const m = String(cell.getMonth() + 1).padStart(2, "0");
    const y = String(cell.getFullYear()).padStart(4, "0");
    return `${d}/${m}/${y}`;
  }

  const s = String(cell).replace(/\*+$/g, "").trim();
  if (!s) return "";

  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s.*)?$/);
  if (dmy) {
    return `${dmy[1].padStart(2, "0")}/${dmy[2].padStart(2, "0")}/${dmy[3]}`;
  }

  const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    return `${ymd[3].padStart(2, "0")}/${ymd[2].padStart(2, "0")}/${ymd[1]}`;
  }

  return s;
}

function normHeader(h: unknown): string {
  return String(h ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function cleanStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

/**
 * Đọc toàn bộ 16 cột từ mảng dữ liệu Excel (`XLSX.utils.sheet_to_json(..., { header: 1 })`)
 * cho phân hệUpload Danh sách Tốt nghiệp.
 */
export function parseGraduationUploadWorkbookRows(
  jsonData: any[][],
  targetSchedule = ""
): ParsedGraduationExcelStudent[] {
  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(12, jsonData.length); i++) {
    const row = jsonData[i] as any[];
    if (
      row?.some((cell) => {
        const nh = normHeader(cell);
        return nh.includes("cccd") || nh.includes("cmnd") || nh.includes("can cuoc");
      })
    ) {
      headerRowIndex = i;
      break;
    }
  }

  const rawHeaders = (jsonData[headerRowIndex] as any[]) || [];
  const headers = rawHeaders.map(normHeader);

  const findCol = (predicate: (h: string, idx: number) => boolean) =>
    headers.findIndex((h, idx) => Boolean(h) && predicate(h, idx));

  const cccdIdx = findCol(
    (h) => h.includes("cccd") || h.includes("cmnd") || h.includes("can cuoc")
  );
  if (cccdIdx === -1) {
    throw new Error("Không tìm thấy cột 'CCCD' (hoặc 'CMND') trong file Excel.");
  }

  const sttIdx = findCol((h) => h === "stt" || h.startsWith("stt "));
  const sbdIdx = findCol((h) => h === "sbd" || h.includes("bao danh"));
  const maDkIdx = findCol(
    (h) =>
      h.includes("ma dang ky") ||
      h === "ma dk" ||
      h.includes("ma dk") ||
      h.includes("ma hoc vien") ||
      h === "ma hv" ||
      h === "madk"
  );
  const nameIdx = findCol(
    (h) => h.includes("ho va ten") || h.includes("ho ten") || h === "ten"
  );
  const dobIdx = findCol(
    (h) => h.includes("ngay sinh") || h.includes("nam sinh")
  );
  const diaChiIdx = findCol(
    (h) =>
      h.includes("noi cu tru") ||
      h.includes("dia chi") ||
      h.includes("thuong tru")
  );

  // Tìm "Hạng GPLX đã có" TRƯỚC để loại trừ khỏi cột "HẠNG"
  const hangGplxDaCoIdx = findCol(
    (h) =>
      h.includes("gplx da co") ||
      h.includes("hang da co") ||
      h.includes("bang da co")
  );
  const hangIdx = findCol(
    (h, idx) =>
      idx !== hangGplxDaCoIdx &&
      (h === "hang" || h.includes("hang dk") || h.includes("hang thi") || h.startsWith("hang "))
  );

  // Tìm cột "Mã khóa" & "Khóa" độc lập nhau
  const maKhoaColIdx = findCol(
    (h) => h === "ma khoa" || h.includes("ma khoa") || h === "ten khoa" || h.includes("ten khoa")
  );
  const khoaColIdx = findCol(
    (h, idx) => idx !== maKhoaColIdx && (h === "khoa" || h.includes("khoa dao tao"))
  );

  const nguoiPhuTrachIdx = findCol(
    (h) =>
      h.includes("nguoi phu trach") ||
      h.includes("phu trach") ||
      h.includes("giao vien") ||
      h.includes("dau moi")
  );

  // Tìm cột TLHĐ TRƯỚC để không nhầm với Hợp đồng
  const soTlhdIdx = findCol(
    (h) =>
      (h.includes("so tlhd") || h.includes("so thanh ly")) &&
      !h.includes("ngay")
  );
  const ngayKyTlhdIdx = findCol(
    (h) => h.includes("ngay ky tlhd") || h.includes("ngay thanh ly")
  );

  const soHopDongIdx = findCol(
    (h, idx) =>
      idx !== soTlhdIdx &&
      (h.includes("so hop dong") || h === "so hd" || h.includes("so hd")) &&
      !h.includes("ngay")
  );
  const ngayKyHdIdx = findCol(
    (h, idx) =>
      idx !== ngayKyTlhdIdx &&
      (h.includes("ngay ky hop dong") ||
        h.includes("ngay ky hd") ||
        h.includes("ngay hop dong"))
  );

  const parsed: ParsedGraduationExcelStudent[] = [];
  for (let i = headerRowIndex + 1; i < jsonData.length; i++) {
    const row = jsonData[i] as any[];
    if (!row || row.length === 0) continue;
    const rawCccd = cleanStr(row[cccdIdx]);
    if (!rawCccd) continue;
    const cccd = normalizeCccd12(rawCccd);
    if (!cccd) continue;

    const rawKhoaVal = khoaColIdx !== -1 ? cleanStr(row[khoaColIdx]) : "";
    const rawMaKhoaVal = maKhoaColIdx !== -1 ? cleanStr(row[maKhoaColIdx]) : "";
    const { maKhoa, tenKhoa } = resolveCourseCodePair(rawKhoaVal, rawMaKhoaVal);

    const sbdVal = sbdIdx !== -1 ? cleanStr(row[sbdIdx]) : "";
    const sttGocVal = sttIdx !== -1 ? cleanStr(row[sttIdx]) : "";
    const seqStr = String(parsed.length + 1);
    const sbdPosInt = parseInt(sbdVal, 10);
    const sttVal =
      targetSchedule && /^\d+$/.test(sbdVal) && sbdPosInt > 0
        ? String(sbdPosInt)
        : seqStr;

    parsed.push({
      cccd,
      stt: sttVal,
      stt_goc: sttGocVal,
      sbd: sbdVal,
      ma_dk: maDkIdx !== -1 ? cleanStr(row[maDkIdx]) : "",
      name: nameIdx !== -1 ? cleanStr(row[nameIdx]) : "",
      dob: dobIdx !== -1 ? formatExcelCellDate(row[dobIdx]) : "",
      dia_chi: diaChiIdx !== -1 ? cleanStr(row[diaChiIdx]) : "",
      hang: hangIdx !== -1 ? cleanStr(row[hangIdx]) : "",
      hang_gplx_da_co:
        hangGplxDaCoIdx !== -1 ? cleanStr(row[hangGplxDaCoIdx]) : "",
      ma_khoa: maKhoa,
      ten_khoa: tenKhoa,
      nguoi_phu_trach:
        nguoiPhuTrachIdx !== -1 ? cleanStr(row[nguoiPhuTrachIdx]) : "",
      so_hop_dong: soHopDongIdx !== -1 ? cleanStr(row[soHopDongIdx]) : "",
      ngay_ky_hd: ngayKyHdIdx !== -1 ? formatExcelCellDate(row[ngayKyHdIdx]) : "",
      so_tlhd: soTlhdIdx !== -1 ? cleanStr(row[soTlhdIdx]) : "",
      ngay_ky_tlhd:
        ngayKyTlhdIdx !== -1 ? formatExcelCellDate(row[ngayKyTlhdIdx]) : "",
      exam_date: targetSchedule,
    });
  }

  return parsed;
}
