export type TestingSubsystemFilter = "ALL" | "MOTO" | "OTO";
export type TestingSubsystemTab = "MOTO" | "OTO";
export type TestingPrintType = "docs" | "cards" | "both";
export type TestingCardColor = "white" | "blue";
export type TestingPrintSort = "gv" | "mau6";
export type TestingCatalogType = "DON_VI" | "SAN_THI";
export type TestingArchiveType =
  | "BIEN_BAN"
  | "THE_THI"
  | "TRON_BO"
  | "IN_LE"
  | "DANH_SACH_THI"
  | "FILE_QR_WORD"
  | "HO_SO_UPLOAD";

export const DEFAULT_DON_VI_ITEMS: Array<{ name: string; shortName: string }> = [
  { name: "TRUNG TÂM GDNN ĐẠI PHÁT", shortName: "Đại Phát" },
  { name: "TRUNG TÂM GDNN TIẾN THÀNH", shortName: "Tiến Thành" },
];

export const DEFAULT_TTSH_ITEMS: Array<{ name: string; shortName: string }> = [
  { name: "TTSH Hóc Môn", shortName: "TTSH Hóc Môn" },
  { name: "TTSH CĐGTVT", shortName: "TTSH CĐGTVT" },
  { name: "TTSH CĐN Số 21", shortName: "TTSH CĐN Số 21" },
  { name: "Trường Cao Đẳng GTVT TW III", shortName: "CĐ GTVT TW III" },
];

export const DON_VI_OPTIONS = DEFAULT_DON_VI_ITEMS.map((x) => x.name);
export const TTSH_OPTIONS = DEFAULT_TTSH_ITEMS.map((x) => x.name);

export const DEFAULT_CCCD_MERGES: Record<string, string> = {
  "06409800761": "064098000761",
  "035096009641": "035096009461",
  "051308900250": "051308002500",
  "05206017810": "052206017810",
  "5206017810": "052206017810",
  "005206017810": "052206017810",
};

export interface TestingCatalogItem {
  id: number;
  catalogType: TestingCatalogType;
  name: string;
  shortName: string;
  isDefault: boolean;
}

export interface TestingSourceFileInfo {
  fileName: string;
  fileExt: string;
  examDatesCsv: string;
  studentCount: number;
  uploadedAt: string;
}

export interface TestingArchiveRecord {
  id: number;
  artifactType: TestingArchiveType;
  examDate: string;
  school: string;
  ttSh: string;
  subsystem: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  studentCount: number;
  summaryReport: string;
  hasFile: boolean;
  createdBy: string;
  createdAt: string;
}

export interface TestingStudentQrItem {
  key: "hinh" | "duong" | "gplx" | "lt";
  label: string;
  qrString: string;
  amount: number;
  amountDisplay: string;
  isDerived: boolean;
  isRequiredByNdsh: boolean;
}

export interface TestingMinutesStudentRow {
  cccd: string;
  stt: string;
  sbd: string;
  name: string;
  dob: string;
  school: string;
  shortSchool: string;
  hang: string;
  isMoto: boolean;
  examDate: string;
  ndsh: string;
  pet: string;
  ghep: string;
  gv: string;
  note: string;
  dauLuat: string;
  dauHinh: string;
  hasPortrait: boolean;
  qrReady: boolean;
  missingQrLabels: string[];
  qrItems: TestingStudentQrItem[];
}

export interface TestingSystemStatus {
  status: "success" | "error";
  message?: string;
  db_host: string;
  total_students: number;
  sbd_count: number;
  qr_count: number;
  portrait_count: number;
  archive_count: number;
  source_files: string[];
  source_file_details: TestingSourceFileInfo[];
}

export interface TestingExamDateOption {
  value: string;
  label: string;
  date: string;
  school: string;
  totalCount: number;
  motoCount: number;
  otoCount: number;
}

export interface TestingUnmatchedStudent {
  cccd: string;
  name: string;
  sbd: string;
  stt: string;
  hang: string;
  ndsh: string;
  school: string;
  missing_qr: boolean;
  missing_qr_desc: string;
  missing_gv: boolean;
  label: string;
}

export interface TestingShortCccdCandidate {
  source_cccd: string;
  display_cccd: string;
  variant_cccds: string[];
  qr_name: string;
  gv: string;
  stt: string;
  qr_types: string[];
  is_short: boolean;
  suggested_target_cccd: string;
}

export interface TestingCheckExamResult {
  status: "success" | "error";
  message?: string;
  exam_date?: string;
  school_filter?: string;
  school_breakdown?: string[];
  total?: number;
  sbd_count?: number;
  qr_count?: number;
  qr_gplx_count?: number;
  qr_hinh_count?: number;
  qr_duong_count?: number;
  gv_count?: number;
  missing_sbd?: string[];
  missing_qr?: string[];
  missing_gv?: string[];
  unmatched_students?: TestingUnmatchedStudent[];
  short_cccd_candidates?: TestingShortCccdCandidate[];
}

export interface TestingPrintConfig {
  day: string;
  month: string;
  don_vi: string;
  don_vi_short?: string;
  preserve_student_school?: boolean;
  tt_sh: string;
  stt_by_order: "true" | "false" | boolean;
  card_color: TestingCardColor;
  print_sort: TestingPrintSort;
  subsystem?: TestingSubsystemFilter;
  selected_cccds?: string[];
  exam_date?: string;
  sbd_font_size?: string;
  tt_font_size?: string;
}

export function stripLeadingZeros(val: string): string {
  return String(val || "").replace(/^0+/, "");
}

export function cleanCode(code: unknown): string {
  if (code === null || code === undefined) return "";
  let s = String(code).trim().toUpperCase();
  if (s.endsWith(".0")) s = s.slice(0, -2);
  if (s === "06409800761") return "064098000761";
  if (s === "035096009641") return "035096009461";
  return s;
}

export function cleanCccdWithMap(
  val: unknown,
  mergeMap: Record<string, string> = DEFAULT_CCCD_MERGES
): string {
  if (val === null || val === undefined) return "";
  let v = String(val).trim();
  if (v.endsWith(".0")) v = v.slice(0, -2);
  const c = v.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!c) return "";
  if (mergeMap[c]) return mergeMap[c];
  if (/^\d+$/.test(c)) {
    const noZero = stripLeadingZeros(c);
    if (noZero && mergeMap[noZero]) return mergeMap[noZero];
  }
  return c;
}

export function deriveShortTrainingUnitName(
  fullName: string,
  catalogMap?: Record<string, string>
): string {
  const raw = String(fullName || "").trim();
  if (!raw) return "";
  const up = raw.toUpperCase();
  if (catalogMap && catalogMap[up]) return catalogMap[up];
  if (up.includes("ĐẠI PHÁT") || up.includes("DAI PHAT")) return "Đại Phát";
  if (up.includes("TIẾN THÀNH") || up.includes("TIEN THANH")) return "Tiến Thành";

  const stripped = raw
    .replace(
      /^(?:TRUNG\s*TÂM\s*GDNN|TRUNG\s*TÂM\s*ĐÀO\s*TẠO|TRUNG\s*TÂM|TRƯỜNG\s*TRUNG\s*CẤP|TRƯỜNG\s*CAO\s*ĐẲNG|CSĐT)(?:\s*(?:&|VÀ|-)?\s*(?:SÁT\s*HẠCH|SHLX|ĐÀO\s*TẠO))?(?:\s*LÁI\s*XE)?\s+/i,
      ""
    )
    .replace(/^(?:&|VÀ|-)\s*(?:SÁT\s*HẠCH|SHLX)(?:\s*LÁI\s*XE)?\s+/i, "")
    .trim();

  const candidate = stripped || raw;
  // Nếu chuỗi đang VIẾT HOA TOÀN BỘ, chuyển sang Title Case tiếng Việt đẹp như "Đại Phát", "Tân Phú"
  if (candidate === candidate.toUpperCase() && candidate !== candidate.toLowerCase()) {
    const keepUpper = new Set(["GDNN", "GTVT", "SHLX", "TTSH", "CSĐT", "TW", "II", "III", "IV"]);
    return candidate
      .split(/\s+/)
      .map((w) => {
        const wUp = w.toUpperCase();
        if (keepUpper.has(wUp) || /\d/.test(w)) return wUp;
        const lower = w.toLocaleLowerCase("vi-VN");
        return lower.charAt(0).toLocaleUpperCase("vi-VN") + lower.slice(1);
      })
      .join(" ");
  }
  return candidate;
}

export function isMotoHang(hang: unknown): boolean {
  const s = String(hang || "").trim().toUpperCase();
  return Boolean(s && s.startsWith("A"));
}

export function removeAccentsUpper(s: unknown): string {
  if (!s) return "";
  const t = String(s)
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return t.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function normalizeNdsh(ndsh: unknown): string {
  if (!ndsh) return "";
  return String(ndsh)
    .trim()
    .normalize("NFC")
    .replace(/\u00d0/g, "\u0110")
    .replace(/\u00f0/g, "\u0111")
    .toUpperCase();
}

export function extractNdshSubjects(ndsh: unknown): string {
  const norm = normalizeNdsh(ndsh);
  if (!norm || norm.includes("GPLX")) return "";
  let s = norm;
  const keywords = [
    "SÁT HẠCH",
    "SAT HACH",
    "LẦN ĐẦU",
    "LAN DAU",
    "SÁTHẠCH",
    "SATHACH",
    "LẦNĐẦU",
    "LANDAU",
    "SHLẠI",
    "SHLAI",
    "SH",
    "LẠI",
    "LAI",
    "MỚI",
    "MOI",
  ];
  for (const kw of keywords) {
    s = s.split(kw).join(" ");
  }
  s = s
    .replace(/LÝ THUYẾT|LY THUYET|LUẬT|LUAT|LT/g, "L")
    .replace(/THỰC HÀNH|THUC HANH|HÌNH|HINH|TH/g, "H")
    .replace(/ĐƯỜNG|DUONG/g, "Đ");
  return s.replace(/\s+/g, "");
}

export function fixDateXml(dateStr: unknown): string {
  if (!dateStr) return "";
  let s = String(dateStr).trim().split("T")[0].split(" ")[0];
  if (!s || s.toLowerCase() === "nan" || s.toLowerCase() === "null") return "";
  if (s.length === 8 && /^\d{8}$/.test(s)) {
    return `${s.slice(6, 8)}-${s.slice(4, 6)}-${s.slice(0, 4)}`;
  }
  s = s.replace(/[/.]/g, "-");
  const parts = s.split("-");
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[0]}`;
    }
    if (parts[2].length === 4) {
      return `${parts[0].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[2]}`;
    }
  }
  return s;
}

export function normalizeExamDateKey(dateStr: unknown): string {
  return fixDateXml(dateStr);
}

export function formatDobForExcel(dobVal: unknown): string {
  if (!dobVal) return "";
  const raw = String(dobVal).trim();
  if (!raw || raw.toLowerCase() === "nan" || raw.toLowerCase() === "none") {
    return "";
  }
  const fixed = fixDateXml(raw);
  return fixed ? fixed.replace(/-/g, "/") : raw;
}

export function normalizeRank(rankStr: unknown): string {
  if (!rankStr) return "";
  const r = String(rankStr).trim();
  if (r.toLowerCase() === "nan") return "";
  if (r === "Am") return "A";
  if (r === "A.03" || r === "A1m") return "A1";
  return r;
}
