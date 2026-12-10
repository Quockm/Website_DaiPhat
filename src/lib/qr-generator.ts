import crypto from "crypto";
import fs from "fs";
import path from "path";
import sql from "mssql";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import PizZip from "pizzip";
import sharp from "sharp";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import { getDbConnection } from "@/lib/db";
import {
  computeSessionLabel,
  extractSoTienQr,
  extractThongTinSh,
  formatTienVnd,
  isValidVietQrString,
  normalizeQrCccd,
  parseVndDigitsToInt,
  sortDateStringsVn,
  titleCaseTeacherName,
  type QrFeeStudentRow,
  type QrStep1AuditStats,
} from "@/lib/qr-generator-utils";

export interface UploadedFilePayload {
  filename: string;
  buffer: Buffer;
}

const FONTS_DIR = path.join(
  process.cwd(),
  "public",
  "templates",
  "testing-minutes",
  "fonts"
);

let cachedArialRegularBase64: string | null = null;
let cachedArialBoldBase64: string | null = null;

function loadBundledArialBase64(): { regular: string; bold: string } {
  if (!cachedArialRegularBase64) {
    const regCandidates = [
      path.join(FONTS_DIR, "arial.ttf"),
      "C:\\Windows\\Fonts\\arial.ttf",
      "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
      "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ];
    const foundReg = regCandidates.find((p) => fs.existsSync(p));
    if (!foundReg) {
      throw new Error("Không tìm thấy file font tiếng Việt (arial.ttf) để tạo PDF!");
    }
    cachedArialRegularBase64 = fs.readFileSync(foundReg).toString("base64");
  }

  if (!cachedArialBoldBase64) {
    const boldCandidates = [
      path.join(FONTS_DIR, "arialbd.ttf"),
      "C:\\Windows\\Fonts\\arialbd.ttf",
      "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
      "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ];
    const foundBold = boldCandidates.find((p) => fs.existsSync(p));
    cachedArialBoldBase64 = foundBold
      ? fs.readFileSync(foundBold).toString("base64")
      : cachedArialRegularBase64;
  }

  return {
    regular: cachedArialRegularBase64,
    bold: cachedArialBoldBase64,
  };
}

let schemaEnsured = false;
let schemaEnsurePromise: Promise<void> | null = null;

export async function ensureQrGeneratorSchema(
  existingPool?: sql.ConnectionPool
): Promise<sql.ConnectionPool> {
  const pool = existingPool || (await getDbConnection("DP_SH_System"));
  if (schemaEnsured) return pool;

  if (!schemaEnsurePromise) {
    schemaEnsurePromise = (async () => {
      await pool.request().query(`
        IF OBJECT_ID('dbo.qr_fee_students', 'U') IS NULL
        BEGIN TRY
          CREATE TABLE dbo.qr_fee_students (
            id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            cccd VARCHAR(30) NOT NULL,
            exam_date NVARCHAR(50) NOT NULL DEFAULT N'',
            stt NVARCHAR(50) NOT NULL DEFAULT N'',
            full_name NVARCHAR(255) NOT NULL DEFAULT N'',
            dob NVARCHAR(50) NOT NULL DEFAULT N'',
            hang NVARCHAR(50) NOT NULL DEFAULT N'',
            phone NVARCHAR(50) NOT NULL DEFAULT N'',
            total_fee NVARCHAR(100) NOT NULL DEFAULT N'',
            teacher NVARCHAR(255) NOT NULL DEFAULT N'',
            qr_vietcode NVARCHAR(MAX) NOT NULL DEFAULT N'',
            zns_status NVARCHAR(100) NOT NULL DEFAULT N'Chưa gửi',
            bot_status NVARCHAR(100) NOT NULL DEFAULT N'Chưa tương tác',
            payment_status NVARCHAR(100) NOT NULL DEFAULT N'Chưa nạp',
            updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
          );
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() <> 2714 THROW;
        END CATCH;

        IF NOT EXISTS (
          SELECT 1 FROM sys.indexes
          WHERE name = 'UX_qr_fee_students_cccd_date'
            AND object_id = OBJECT_ID('dbo.qr_fee_students')
        )
        BEGIN TRY
          CREATE UNIQUE INDEX UX_qr_fee_students_cccd_date
            ON dbo.qr_fee_students (cccd, exam_date);
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() NOT IN (1913, 2714) THROW;
        END CATCH;

        IF OBJECT_ID('dbo.qr_fee_share_links', 'U') IS NULL
        BEGIN TRY
          CREATE TABLE dbo.qr_fee_share_links (
            token VARCHAR(48) NOT NULL PRIMARY KEY,
            teacher NVARCHAR(255) NOT NULL DEFAULT N'',
            exam_session NVARCHAR(100) NOT NULL DEFAULT N'',
            file_name NVARCHAR(255) NOT NULL,
            student_count INT NOT NULL DEFAULT 0,
            total_qr_amount BIGINT NOT NULL DEFAULT 0,
            pdf_bytes VARBINARY(MAX) NOT NULL,
            created_by NVARCHAR(120) NULL,
            created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
          );
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() <> 2714 THROW;
        END CATCH;
      `);
      schemaEnsured = true;
    })().finally(() => {
      schemaEnsurePromise = null;
    });
  }

  await schemaEnsurePromise;
  return pool;
}

/**
 * Tự động chọn đúng sheet chính nếu file Excel có nhiều sheet phụ cũ.
 * Khớp 1:1 với _chon_sheet_tot_nhat trong logic.py.
 */
function chooseBestSheetName(sheetNames: string[], filename: string): string {
  if (sheetNames.length <= 1) return sheetNames[0] || "";
  const base = path.basename(filename || "");
  const m = base.match(/(\d{1,2})[-._](\d{1,2})[-._](\d{2,4})/);
  if (m) {
    const dPad = m[1].padStart(2, "0");
    const moPad = m[2].padStart(2, "0");
    const dInt = String(parseInt(m[1], 10));
    const moInt = String(parseInt(m[2], 10));
    const patterns = [`${dPad}.${moPad}`, `${dPad}-${moPad}`, `${dPad}_${moPad}`, `${dInt}.${moInt}`];
    for (const sh of sheetNames) {
      const shLow = sh.toLowerCase().trim();
      if (patterns.some((p) => shLow.includes(p))) {
        return sh;
      }
    }
  }

  for (const sh of sheetNames) {
    const up = sh.toUpperCase().trim();
    if (["TỔNG", "TONG", "DANH SÁCH", "DANH SACH", "DS"].includes(up)) {
      return sh;
    }
  }
  return sheetNames[0];
}

function cellObjectToRawString(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.t === "z") return "";
  if (cell.t === "d" && cell.v instanceof Date) {
    // Cộng 12 giờ trước khi đọc UTC để chống lệch múi giờ lịch sử Asia/Saigon (+07:06:40) trong SheetJS
    const safe = new Date(cell.v.getTime() + 12 * 3600 * 1000);
    const yyyy = safe.getUTCFullYear();
    const mm = String(safe.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(safe.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  if (cell.t === "n") {
    return cell.v === undefined || cell.v === null ? "" : String(cell.v);
  }
  if (cell.v !== undefined && cell.v !== null) {
    return String(cell.v);
  }
  return cell.w ? String(cell.w) : "";
}

function readWorksheetMatrix(ws: XLSX.WorkSheet): string[][] {
  const ref = ws["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: string[][] = [];
  const maxCols = Math.min(range.e.c - range.s.c + 1, 120);
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = [];
    let hasNonEmpty = false;
    for (let c = 0; c < maxCols; c++) {
      const addr = XLSX.utils.encode_cell({ r, c: range.s.c + c });
      const val = cellObjectToRawString(ws[addr]);
      if (val.trim() !== "") hasNonEmpty = true;
      row.push(val);
    }
    if (hasNonEmpty || rows.length > 0) {
      rows.push(row);
    }
  }
  return rows;
}

function cleanSdt(val: unknown): string {
  if (val === null || val === undefined) return "";
  let s = String(val).trim().replace(/^'+/, "");
  if (!s || ["nan", "none", "null", "undefined"].includes(s.toLowerCase())) {
    return "";
  }
  if (s.endsWith(".0")) s = s.slice(0, -2);
  s = s.replace(/[\s.\-()]/g, "");
  if (s.startsWith("+84")) {
    s = "0" + s.slice(3);
  } else if (s.startsWith("84") && s.length === 11) {
    s = "0" + s.slice(2);
  }
  if (!s || s === "0" || s.length < 8) return "";
  if (/^\d+$/.test(s) && s.length === 9) {
    s = "0" + s;
  }
  return s;
}

function mapStandardColumnName(rawHeader: string): string {
  const collapsed = String(rawHeader || "")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cUp = collapsed.toUpperCase();

  if (cUp === "STT" || cUp.startsWith("STT ") || cUp.startsWith("STT(")) {
    return "STT";
  }
  if (["CCCD", "CMND", "CĂN CƯỚC", "SỐ ĐỊNH DANH"].some((k) => cUp.includes(k))) {
    return "CCCD";
  }
  if (cUp.includes("NGÀY SINH") || cUp.includes("NĂM SINH")) {
    return "Ngày sinh";
  }
  if (
    cUp.includes("HẠNG") &&
    !cUp.includes("ĐÃ CÓ") &&
    !cUp.includes("KỲ SÁT HẠCH") &&
    !cUp.includes("MÃ KHÓA")
  ) {
    return "Hạng";
  }
  if (["SĐT", "SDT", "ĐIỆN THOẠI", "PHONE"].some((k) => cUp.includes(k))) {
    return "SĐT";
  }
  if (cUp.includes("ĐẦU MỐI") || cUp === "GV" || cUp.includes("GIÁO VIÊN")) {
    return "Giáo viên";
  }
  if (["THÀNH TIỀN", "TỔNG TIỀN", "TỔNG SỐ TIỀN", "SỐ TIỀN"].some((k) => cUp.includes(k))) {
    return "Thành tiền";
  }
  if (
    ["HỌ TÊN", "HỌ VÀ TÊN", "HỌ TÊN HỌC VIÊN", "TÊN HỌC VIÊN", "HỌ TÊN THÍ SINH"].some((k) =>
      cUp.includes(k)
    )
  ) {
    return "Họ tên";
  }
  if ((cUp.startsWith("HỌ ") || cUp.startsWith("HỌ(") || cUp === "HỌ") && !cUp.includes("TÊN")) {
    return "HỌ";
  }
  if ((cUp.startsWith("TÊN ") || cUp.startsWith("TÊN(") || cUp === "TÊN") && !cUp.includes("HỌ")) {
    return "TÊN";
  }
  if (
    (cUp.includes("SHLX") || cUp.includes("NGÀY THI") || cUp.includes("NGÀY SÁT HẠCH")) &&
    !cUp.includes("GHI CHÚ")
  ) {
    return "Ngày thi";
  }
  return collapsed;
}

interface ParsedSmartTable {
  columns: Set<string>;
  rows: Array<Record<string, string>>;
}

/**
 * Đọc thông minh file Excel / CSV bất kỳ, tự chọn sheet đúng ngày, tự dò dòng tiêu đề trong 15 dòng đầu,
 * chuẩn hóa tên cột, nối HỌ + TÊN, làm sạch CCCD & SĐT.
 * Khớp 1:1 với doc_file_data_thong_minh trong logic.py.
 */
export function parseSmartRosterBuffer(buffer: Buffer, filename: string): ParsedSmartTable {
  const isCsv = filename.toLowerCase().endsWith(".csv");
  let wb: XLSX.WorkBook;

  if (isCsv) {
    const utf8Text = buffer.toString("utf-8").replace(/^\uFEFF/, "");
    wb = XLSX.read(utf8Text, { type: "string", raw: true });
  } else {
    wb = XLSX.read(buffer, { type: "buffer", cellDates: true });
  }

  const bestSheet = chooseBestSheetName(wb.SheetNames, filename);
  const ws = wb.Sheets[bestSheet];
  if (!ws) {
    return { columns: new Set(), rows: [] };
  }

  const matrix = readWorksheetMatrix(ws);
  if (matrix.length === 0) {
    return { columns: new Set(), rows: [] };
  }

  const rowHasHeaderKey = (cells: string[]) =>
    cells.some((c) => {
      const up = String(c || "").toUpperCase().trim();
      return (
        up.includes("STT") ||
        up.includes("CCCD") ||
        up.includes("CMND") ||
        up.includes("CĂN CƯỚC") ||
        up.includes("SỐ ĐỊNH DANH")
      );
    });

  let headerRowIdx = 0;
  if (!rowHasHeaderKey(matrix[0])) {
    const scanLimit = Math.min(16, matrix.length);
    for (let idx = 1; idx < scanLimit; idx++) {
      if (rowHasHeaderKey(matrix[idx])) {
        headerRowIdx = idx;
        break;
      }
    }
  }

  const rawHeaders = matrix[headerRowIdx];
  const dataMatrix = matrix.slice(headerRowIdx + 1);

  // Ánh xạ tên cột và bỏ các cột trùng tên sau khi chuẩn hóa (giữ cột đầu tiên như df.loc[:, ~df.columns.duplicated()])
  const colIndexToName = new Map<number, string>();
  const columns = new Set<string>();
  rawHeaders.forEach((rawH, idx) => {
    const mapped = mapStandardColumnName(rawH);
    if (!mapped) return;
    if (!columns.has(mapped)) {
      columns.add(mapped);
      colIndexToName.set(idx, mapped);
    }
  });

  const needMergeHoTen = !columns.has("Họ tên") && columns.has("HỌ") && columns.has("TÊN");
  if (needMergeHoTen) {
    columns.add("Họ tên");
    columns.delete("HỌ");
    columns.delete("TÊN");
  }

  const rows: Array<Record<string, string>> = [];
  for (const rawCells of dataMatrix) {
    const rec: Record<string, string> = {};
    for (const [colIdx, colName] of colIndexToName.entries()) {
      rec[colName] = colIdx < rawCells.length ? String(rawCells[colIdx] ?? "").trim() : "";
    }
    if (needMergeHoTen) {
      const ho = String(rec["HỌ"] || "").trim();
      const ten = String(rec["TÊN"] || "").trim();
      rec["Họ tên"] = `${ho} ${ten}`.trim();
      delete rec["HỌ"];
      delete rec["TÊN"];
    }
    if (columns.has("CCCD")) {
      rec["CCCD"] = normalizeQrCccd(rec["CCCD"]);
    }
    if (columns.has("SĐT")) {
      rec["SĐT"] = cleanSdt(rec["SĐT"]);
    }
    rows.push(rec);
  }

  return { columns, rows };
}

function isValidStudentNameRow(rawName: unknown): boolean {
  const n = String(rawName ?? "").trim().toLowerCase();
  if (!n || ["nan", "none", "null", "undefined"].includes(n)) return false;
  if (n.startsWith("tổng") || n.startsWith("tong")) return false;
  return true;
}

function formatDateVn(val: unknown): string {
  if (val === null || val === undefined) return "";
  const raw = String(val).trim();
  if (!raw || ["nan", "none", "nat", "null", "undefined"].includes(raw.toLowerCase())) {
    return "";
  }
  const token = raw.split(/\s+/)[0];

  // Excel serial date number (ví dụ 46349 cho năm 2026) nếu cột ngày ở dạng số
  if (/^\d{5}(\.\d+)?$/.test(token)) {
    const serial = Math.floor(parseFloat(token));
    if (serial >= 15000 && serial <= 65000) {
      const utcMs = Date.UTC(1899, 11, 30) + serial * 86400 * 1000;
      const dt = new Date(utcMs);
      const dd = String(dt.getUTCDate()).padStart(2, "0");
      const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
      const yyyy = dt.getUTCFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
  }

  // YYYY-MM-DD hoặc YYYY/MM/DD
  const iso = token.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    const yyyy = parseInt(iso[1], 10);
    const mm = parseInt(iso[2], 10);
    const dd = parseInt(iso[3], 10);
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      return `${String(dd).padStart(2, "0")}/${String(mm).padStart(2, "0")}/${yyyy}`;
    }
  }

  // DD/MM/YYYY hoặc DD-MM-YYYY hoặc DD.MM.YYYY (dayfirst=True như logic.py)
  const dmy = token.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmy) {
    let p1 = parseInt(dmy[1], 10);
    let p2 = parseInt(dmy[2], 10);
    let yyyy = parseInt(dmy[3], 10);
    if (yyyy < 100) {
      yyyy += yyyy >= 40 ? 1900 : 2000;
    }
    // Nếu p2 > 12 và p1 <= 12 thì file gốc lưu MM/DD/YYYY
    if (p1 <= 12 && p2 > 12) {
      const tmp = p1;
      p1 = p2;
      p2 = tmp;
    }
    if (p1 >= 1 && p1 <= 31 && p2 >= 1 && p2 <= 12) {
      return `${String(p1).padStart(2, "0")}/${String(p2).padStart(2, "0")}/${yyyy}`;
    }
  }

  return token;
}

/**
 * Giải mã ảnh QR với 3 tầng xử lý ảnh (giữ nguyên gốc + resize chuẩn hóa + nhị phân hóa tương phản cao như Otsu).
 */
async function decodeQrImageMultiPass(imageBytes: Buffer): Promise<string> {
  // Tầng 1: Nguyên kích thước (thu gọn nếu > 700px giống logic.py) + viền trắng 36px
  try {
    const meta = await sharp(imageBytes).metadata();
    let pipeline = sharp(imageBytes).flatten({ background: "#ffffff" });
    if ((meta.width && meta.width > 700) || (meta.height && meta.height > 700)) {
      pipeline = pipeline.resize({
        width: 550,
        height: 550,
        fit: "inside",
      });
    }
    const pass1 = await pipeline
      .extend({ top: 36, bottom: 36, left: 36, right: 36, background: "#ffffff" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const code1 = jsQR(
      new Uint8ClampedArray(pass1.data),
      pass1.info.width,
      pass1.info.height,
      { inversionAttempts: "attemptBoth" }
    );
    if (code1?.data) return code1.data;
  } catch {
    // tiếp tục tầng 2
  }

  // Tầng 2: Resize nearest 480px + viền trắng
  try {
    const pass2 = await sharp(imageBytes)
      .flatten({ background: "#ffffff" })
      .resize({ width: 480, kernel: "nearest" })
      .extend({ top: 36, bottom: 36, left: 36, right: 36, background: "#ffffff" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const code2 = jsQR(
      new Uint8ClampedArray(pass2.data),
      pass2.info.width,
      pass2.info.height,
      { inversionAttempts: "attemptBoth" }
    );
    if (code2?.data) return code2.data;
  } catch {
    // tiếp tục tầng 3
  }

  // Tầng 3: Grayscale + Normalize + Threshold nhị phân (tương đương cv2.THRESH_OTSU trong logic.py)
  try {
    const pass3 = await sharp(imageBytes)
      .flatten({ background: "#ffffff" })
      .greyscale()
      .normalise()
      .threshold(145)
      .extend({ top: 40, bottom: 40, left: 40, right: 40, background: "#ffffff" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const code3 = jsQR(
      new Uint8ClampedArray(pass3.data),
      pass3.info.width,
      pass3.info.height,
      { inversionAttempts: "attemptBoth" }
    );
    if (code3?.data) return code3.data;
  } catch {
    // ignore
  }

  return "";
}

async function extractDocxBuffersFromUploads(
  wordFiles: UploadedFilePayload[]
): Promise<UploadedFilePayload[]> {
  const docxList: UploadedFilePayload[] = [];
  for (const f of wordFiles) {
    const base = path.basename(f.filename || "");
    if (!base || base.startsWith("~$")) continue;
    const low = base.toLowerCase();
    if (low.endsWith(".docx")) {
      docxList.push({ filename: base, buffer: f.buffer });
    } else if (low.endsWith(".zip")) {
      const z = await JSZip.loadAsync(f.buffer);
      for (const [entryPath, entry] of Object.entries(z.files)) {
        if (entry.dir) continue;
        const entryBase = path.posix.basename(entryPath);
        if (!entryBase.startsWith("~$") && entryBase.toLowerCase().endsWith(".docx")) {
          const buf = await entry.async("nodebuffer");
          docxList.push({ filename: entryBase, buffer: buf });
        }
      }
    }
  }
  return docxList;
}

/**
 * Trích xuất toàn bộ chuỗi VietQR từ 1 hoặc nhiều file Word (.docx / .zip).
 * Khớp 1:1 với lay_danh_sach_qr_tu_word trong logic.py (có xử lý song song theo lô để tăng tốc).
 */
export async function extractVietQrListFromWordUploads(
  wordFiles: UploadedFilePayload[]
): Promise<string[]> {
  const docxFiles = await extractDocxBuffersFromUploads(wordFiles);
  const qrList: string[] = [];

  for (const docx of docxFiles) {
    let zip: PizZip;
    try {
      zip = new PizZip(docx.buffer);
    } catch (err: any) {
      throw new Error(
        `Không thể đọc file Word chứa mã QR (${docx.filename}): ${err?.message || String(err)}`
      );
    }

    const mediaEntries = Object.keys(zip.files).filter((entryName) => {
      const low = entryName.toLowerCase();
      return (
        low.includes("media") &&
        (low.endsWith(".png") ||
          low.endsWith(".jpg") ||
          low.endsWith(".jpeg") ||
          low.endsWith(".bmp"))
      );
    });

    const CONCURRENCY = 12;
    for (let i = 0; i < mediaEntries.length; i += CONCURRENCY) {
      const batch = mediaEntries.slice(i, i + CONCURRENCY);
      const decodedBatch = await Promise.all(
        batch.map(async (entryName) => {
          try {
            const imgObj = zip.file(entryName);
            if (!imgObj) return "";
            const buf = imgObj.asNodeBuffer();
            return await decodeQrImageMultiPass(buf);
          } catch {
            return "";
          }
        })
      );
      for (const txt of decodedBatch) {
        if (txt) qrList.push(txt);
      }
    }
  }

  return qrList;
}

/**
 * Ghép chuỗi VietQR tương ứng với số CCCD.
 * Khớp 1:1 với tim_ma_qr_cho_cccd trong logic.py.
 */
export function findVietQrForCccd(cccd: string, qrList: string[]): string {
  const cccdClean = String(cccd || "").trim().toUpperCase();
  if (!cccdClean || ["NAN", "NONE"].includes(cccdClean)) {
    return "❌ LỖI TRỐNG CCCD";
  }
  const cccdNoZero = cccdClean.replace(/^0+/, "");

  for (const qrStr of qrList) {
    const qNorm = qrStr.replace(/\s+/g, "").toUpperCase();
    if (qNorm.includes(cccdClean)) {
      return qrStr;
    }
  }
  if (cccdNoZero.length >= 9) {
    for (const qrStr of qrList) {
      const qNorm = qrStr.replace(/\s+/g, "").toUpperCase();
      if (qNorm.includes(cccdNoZero)) {
        return qrStr;
      }
    }
  }
  return "❌ KHÔNG TÌM THẤY QR";
}

export function computeStep1AuditStats(
  rows: QrFeeStudentRow[],
  extra?: { swappedFiles?: boolean; decodedQrImagesCount?: number }
): QrStep1AuditStats {
  let full = 0;
  let missingGv = 0;
  let missingQr = 0;
  const dateSet = new Set<string>();

  for (const r of rows) {
    if (r.examDate) dateSet.add(r.examDate);
    const noGv = !String(r.teacher || "").trim();
    const noQr = !isValidVietQrString(r.qrVietcode);
    if (noGv) missingGv += 1;
    if (noQr) missingQr += 1;
    if (!noGv && !noQr) full += 1;
  }

  return {
    total: rows.length,
    full,
    missingGv,
    missingQr,
    dates: ["Tất cả", ...sortDateStringsVn(Array.from(dateSet))],
    swappedFiles: extra?.swappedFiles,
    decodedQrImagesCount: extra?.decodedQrImagesCount,
  };
}

/**
 * Bước 1: Đọc & Ghép DS Đầu Vào (Lệ phí) + DS Sát Hạch (Giáo viên / Đầu mối / SĐT) + File Word VietQR (tùy chọn).
 * Khớp 100% logic xu_ly_du_lieu trong logic.py.
 */
export async function processStep1Files(params: {
  file1: UploadedFilePayload;
  file2: UploadedFilePayload;
  wordFiles?: UploadedFilePayload[];
}): Promise<{
  rows: QrFeeStudentRow[];
  stats: QrStep1AuditStats;
}> {
  let tableChung = parseSmartRosterBuffer(params.file1.buffer, params.file1.filename);
  let tablePhu = parseSmartRosterBuffer(params.file2.buffer, params.file2.filename);

  if (!tableChung.columns.has("CCCD") || !tablePhu.columns.has("CCCD")) {
    throw new Error("Cả 2 file Excel/CSV BẮT BUỘC phải có cột Căn Cước / CCCD!");
  }

  // Tự động đảo chiều nếu người dùng chọn nhầm vị trí File 1 và File 2
  let swappedFiles = false;
  if (
    (!tableChung.columns.has("Ngày thi") && tablePhu.columns.has("Ngày thi")) ||
    (!tableChung.columns.has("Thành tiền") && tablePhu.columns.has("Thành tiền"))
  ) {
    const tmp = tableChung;
    tableChung = tablePhu;
    tablePhu = tmp;
    swappedFiles = true;
  }

  let chungRows = tableChung.rows.map((r, idx) => {
    const sttRaw = tableChung.columns.has("STT")
      ? String(r["STT"] || "").replace(/\.0$/, "").trim()
      : String(idx + 1);
    return {
      ...r,
      STT: sttRaw,
    };
  });

  if (tableChung.columns.has("Họ tên")) {
    chungRows = chungRows.filter((r) => isValidStudentNameRow(r["Họ tên"]));
  }

  // Lập từ điển tra cứu từ file phụ (drop_duplicates keep='last' theo CCCD)
  const phuByCccd = new Map<string, Record<string, string>>();
  for (const r of tablePhu.rows) {
    const cccd = String(r["CCCD"] || "").trim();
    if (!cccd) continue;
    phuByCccd.set(cccd, r);
  }

  // Giải mã file Word chứa ảnh VietQR (nếu có)
  const wordUploads = (params.wordFiles || []).filter((f) => f.buffer && f.buffer.length > 0);
  const qrList =
    wordUploads.length > 0 ? await extractVietQrListFromWordUploads(wordUploads) : [];

  // Fallback Ngày thi từ tên file nếu cả 2 file Excel đều không có cột Ngày thi
  let fallbackDateFromFilename = "";
  const filenameCandidates = [
    params.file1.filename,
    params.file2.filename,
    ...wordUploads.map((w) => w.filename),
  ];
  for (const cand of filenameCandidates) {
    const base = path.basename(cand || "");
    const mDate = base.match(/(\d{1,2})[-._](\d{1,2})[-._](\d{4})/);
    if (mDate) {
      fallbackDateFromFilename = `${mDate[1].padStart(2, "0")}/${mDate[2].padStart(2, "0")}/${mDate[3]}`;
      break;
    }
  }

  const mergedRows: QrFeeStudentRow[] = [];
  for (const rChung of chungRows) {
    const cccd = String(rChung["CCCD"] || "").trim();
    const rPhu = cccd ? phuByCccd.get(cccd) : undefined;

    const pickField = (field: string): string => {
      const v1 = String(rChung[field] || "").trim();
      if (v1 && !["nan", "none"].includes(v1.toLowerCase())) return v1;
      const v2 = rPhu ? String(rPhu[field] || "").trim() : "";
      if (v2 && !["nan", "none"].includes(v2.toLowerCase())) return v2;
      return "";
    };

    const fullName = pickField("Họ tên");
    if (!isValidStudentNameRow(fullName)) continue;

    const dobRaw = pickField("Ngày sinh");
    const dob = formatDateVn(dobRaw);

    let examDate = formatDateVn(pickField("Ngày thi"));
    if (!examDate && fallbackDateFromFilename) {
      examDate = fallbackDateFromFilename;
    }

    const hang = pickField("Hạng");
    const phone = pickField("SĐT");
    const teacher = titleCaseTeacherName(pickField("Giáo viên"));
    const totalFee = formatTienVnd(rChung["Thành tiền"] ?? rPhu?.["Thành tiền"] ?? "");
    const qrVietcode = wordUploads.length > 0 ? findVietQrForCccd(cccd, qrList) : "";

    mergedRows.push({
      stt: String(rChung["STT"] || "").trim(),
      examDate,
      fullName,
      dob,
      cccd,
      hang,
      phone,
      totalFee,
      teacher,
      qrVietcode,
      znsStatus: "Chưa gửi",
      botStatus: "Chưa tương tác",
      paymentStatus: "Chưa nạp",
      sessionLabel: computeSessionLabel(examDate, hang),
    });
  }

  return {
    rows: mergedRows,
    stats: computeStep1AuditStats(mergedRows, {
      swappedFiles,
      decodedQrImagesCount: qrList.length,
    }),
  };
}

/**
 * Lưu / Đồng bộ danh sách Bước 1 vào bảng dbo.qr_fee_students trên SQL Server (DP_SH_System),
 * bảo toàn mã VietQR cũ (nếu lượt lưu mới chưa đính kèm file Word) và bảo toàn trạng thái Bỏ qua / ZNS / Thanh toán.
 */
export async function syncStep1RowsToDb(rows: QrFeeStudentRow[]): Promise<{
  savedCount: number;
}> {
  if (!rows || rows.length === 0) {
    throw new Error("Bạn chưa nạp dữ liệu ở Bước 1!");
  }
  const pool = await ensureQrGeneratorSchema();

  // Lọc hồ sơ có CCCD hợp lệ và chống trùng khóa (cccd, examDate) keep="last"
  const dedupMap = new Map<string, QrFeeStudentRow>();
  for (const r of rows) {
    const cccd = normalizeQrCccd(r.cccd);
    if (!cccd) continue;
    const examDate = String(r.examDate || "").trim();
    dedupMap.set(`${cccd}||${examDate}`, {
      ...r,
      cccd,
      examDate,
      teacher: titleCaseTeacherName(r.teacher),
      totalFee: formatTienVnd(r.totalFee),
    });
  }

  const validRows = Array.from(dedupMap.values());
  if (validRows.length === 0) {
    throw new Error("Không có hồ sơ nào có số CCCD hợp lệ để lưu!");
  }

  // Đọc dữ liệu cũ để bảo toàn Mã QR & trạng thái ZNS / Bỏ qua
  const existingRes = await pool.request().query(`
    SELECT cccd, exam_date, qr_vietcode, zns_status, bot_status, payment_status
    FROM dbo.qr_fee_students
  `);

  const validZnsSet = new Set(["Chưa gửi", "Thành công", "Thất bại", "Bỏ qua"]);
  const oldByExactKey = new Map<
    string,
    { qr: string; zns: string; bot: string; pay: string }
  >();
  const oldByCccdFallback = new Map<
    string,
    { qr: string; zns: string; bot: string; pay: string }
  >();

  for (const row of existingRes.recordset) {
    const c = String(row.cccd || "").trim();
    const d = String(row.exam_date || "").trim();
    if (!c) continue;
    const rawZns = String(row.zns_status || "").trim();
    const rawBot = String(row.bot_status || "").trim();
    const rawPay = String(row.payment_status || "").trim();

    const cleanEntry = {
      qr: String(row.qr_vietcode || "").trim(),
      zns: validZnsSet.has(rawZns) ? rawZns : "Chưa gửi",
      bot: rawBot.toLowerCase().includes("tương tác") ? rawBot : "Chưa tương tác",
      pay: ["nạp", "toán", "quét"].some((w) => rawPay.toLowerCase().includes(w))
        ? rawPay
        : "Chưa nạp",
    };

    oldByExactKey.set(`${c}||${d}`, cleanEntry);
    if (!oldByCccdFallback.has(c) || isValidVietQrString(cleanEntry.qr)) {
      oldByCccdFallback.set(c, cleanEntry);
    }
  }

  const allIncomingQrBlank = validRows.every((r) => !String(r.qrVietcode || "").trim());

  const prepared = validRows.map((r) => {
    const exactOld = oldByExactKey.get(`${r.cccd}||${r.examDate}`);
    const fallbackOld = oldByCccdFallback.get(r.cccd);
    let qrVietcode = String(r.qrVietcode || "").trim();
    if ((allIncomingQrBlank || !qrVietcode) && exactOld?.qr) {
      qrVietcode = exactOld.qr;
    } else if (allIncomingQrBlank && !qrVietcode && fallbackOld?.qr) {
      qrVietcode = fallbackOld.qr;
    }

    return {
      ...r,
      qrVietcode,
      znsStatus: exactOld?.zns || "Chưa gửi",
      botStatus: exactOld?.bot || "Chưa tương tác",
      paymentStatus: exactOld?.pay || "Chưa nạp",
    };
  });

  const BATCH_SIZE = 50;
  for (let start = 0; start < prepared.length; start += BATCH_SIZE) {
    const chunk = prepared.slice(start, start + BATCH_SIZE);
    const req = pool.request();
    const valuesSql: string[] = [];

    chunk.forEach((item, idx) => {
      req.input(`cccd_${idx}`, sql.VarChar(30), item.cccd.slice(0, 30));
      req.input(`ed_${idx}`, sql.NVarChar(50), item.examDate.slice(0, 50));
      req.input(`stt_${idx}`, sql.NVarChar(50), String(item.stt || "").slice(0, 50));
      req.input(`fn_${idx}`, sql.NVarChar(255), String(item.fullName || "").slice(0, 255));
      req.input(`dob_${idx}`, sql.NVarChar(50), String(item.dob || "").slice(0, 50));
      req.input(`hang_${idx}`, sql.NVarChar(50), String(item.hang || "").slice(0, 50));
      req.input(`ph_${idx}`, sql.NVarChar(50), String(item.phone || "").slice(0, 50));
      req.input(`fee_${idx}`, sql.NVarChar(100), String(item.totalFee || "").slice(0, 100));
      req.input(`gv_${idx}`, sql.NVarChar(255), String(item.teacher || "").slice(0, 255));
      req.input(`qr_${idx}`, sql.NVarChar(sql.MAX), String(item.qrVietcode || ""));
      req.input(`zns_${idx}`, sql.NVarChar(100), String(item.znsStatus || "Chưa gửi").slice(0, 100));
      req.input(
        `bot_${idx}`,
        sql.NVarChar(100),
        String(item.botStatus || "Chưa tương tác").slice(0, 100)
      );
      req.input(
        `pay_${idx}`,
        sql.NVarChar(100),
        String(item.paymentStatus || "Chưa nạp").slice(0, 100)
      );

      valuesSql.push(
        `(@cccd_${idx}, @ed_${idx}, @stt_${idx}, @fn_${idx}, @dob_${idx}, @hang_${idx}, @ph_${idx}, @fee_${idx}, @gv_${idx}, @qr_${idx}, @zns_${idx}, @bot_${idx}, @pay_${idx})`
      );
    });

    await req.query(`
      MERGE dbo.qr_fee_students AS target
      USING (
        VALUES ${valuesSql.join(",\n")}
      ) AS src (
        cccd, exam_date, stt, full_name, dob, hang, phone, total_fee, teacher, qr_vietcode, zns_status, bot_status, payment_status
      )
      ON target.cccd = src.cccd AND target.exam_date = src.exam_date
      WHEN MATCHED THEN
        UPDATE SET
          stt = src.stt,
          full_name = src.full_name,
          dob = src.dob,
          hang = src.hang,
          phone = src.phone,
          total_fee = src.total_fee,
          teacher = src.teacher,
          qr_vietcode = src.qr_vietcode,
          zns_status = src.zns_status,
          bot_status = src.bot_status,
          payment_status = src.payment_status,
          updated_at = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (
          cccd, exam_date, stt, full_name, dob, hang, phone, total_fee, teacher, qr_vietcode, zns_status, bot_status, payment_status, updated_at
        )
        VALUES (
          src.cccd, src.exam_date, src.stt, src.full_name, src.dob, src.hang, src.phone, src.total_fee, src.teacher, src.qr_vietcode, src.zns_status, src.bot_status, src.payment_status, SYSUTCDATETIME()
        );
    `);
  }

  return { savedCount: prepared.length };
}

/**
 * Nạp bổ sung ảnh mã VietQR từ file Word (.docx / .zip) trực tiếp vào CSDL ở Bước 2.
 * Khớp 1:1 với cap_nhat_qr_vao_db trong logic.py (hỗ trợ tùy chọn lọc theo Kỳ sát hạch đang chọn).
 */
export async function appendWordQrToDb(params: {
  wordFiles: UploadedFilePayload[];
  examSessionFilter?: string;
}): Promise<{
  updatedCount: number;
  decodedImagesCount: number;
}> {
  const pool = await ensureQrGeneratorSchema();
  const qrList = await extractVietQrListFromWordUploads(params.wordFiles);
  if (qrList.length === 0) {
    return { updatedCount: 0, decodedImagesCount: 0 };
  }

  const dbRes = await pool.request().query(`
    SELECT id, cccd, exam_date, hang
    FROM dbo.qr_fee_students
  `);

  const sessionFilter = String(params.examSessionFilter || "").trim();
  const updates: Array<{ id: number; qr: string }> = [];

  for (const r of dbRes.recordset) {
    const id = Number(r.id);
    const cccd = String(r.cccd || "").trim();
    if (!cccd) continue;
    if (sessionFilter && sessionFilter !== "Tất cả") {
      const lbl = computeSessionLabel(String(r.exam_date || ""), String(r.hang || ""));
      if (lbl !== sessionFilter) continue;
    }
    const matched = findVietQrForCccd(cccd, qrList);
    if (!matched.includes("❌")) {
      updates.push({ id, qr: matched });
    }
  }

  const BATCH_SIZE = 60;
  for (let start = 0; start < updates.length; start += BATCH_SIZE) {
    const chunk = updates.slice(start, start + BATCH_SIZE);
    const req = pool.request();
    const valuesSql: string[] = [];
    chunk.forEach((u, idx) => {
      req.input(`id_${idx}`, sql.Int, u.id);
      req.input(`qr_${idx}`, sql.NVarChar(sql.MAX), u.qr);
      valuesSql.push(`(@id_${idx}, @qr_${idx})`);
    });

    await req.query(`
      UPDATE t
      SET t.qr_vietcode = v.qr,
          t.updated_at = SYSUTCDATETIME()
      FROM dbo.qr_fee_students AS t
      INNER JOIN (VALUES ${valuesSql.join(",\n")}) AS v(id, qr)
        ON t.id = v.id;
    `);
  }

  return {
    updatedCount: updates.length,
    decodedImagesCount: qrList.length,
  };
}

/**
 * Tải toàn bộ danh sách hồ sơ đã lưu trên SQL Server cho Bước 2.
 * Khớp với auto_load_db & _prepare_df_tab2 trong logic.py.
 */
export async function loadQrGeneratorDbSnapshot(): Promise<{
  connected: boolean;
  dbHost: string;
  total: number;
  sessions: string[];
  rows: QrFeeStudentRow[];
  errorMessage?: string;
}> {
  const rawHost = (process.env.SQL_SERVER_NAME || "SQL Server").split(",")[0];
  try {
    const pool = await ensureQrGeneratorSchema();
    const res = await pool.request().query(`
      SELECT
        id, stt, exam_date, full_name, dob, cccd, hang, phone,
        total_fee, teacher, qr_vietcode, zns_status, bot_status, payment_status
      FROM dbo.qr_fee_students
      ORDER BY id ASC
    `);

    const dedup = new Map<string, QrFeeStudentRow>();
    for (const r of res.recordset) {
      const fullName = String(r.full_name || "").trim();
      if (!isValidStudentNameRow(fullName)) continue;
      const cccd = String(r.cccd || "").trim();
      const examDate = String(r.exam_date || "").trim();
      const hang = String(r.hang || "").trim();
      const teacher = titleCaseTeacherName(r.teacher);
      const sessionLabel = computeSessionLabel(examDate, hang);

      dedup.set(`${cccd}||${examDate}`, {
        id: Number(r.id),
        stt: String(r.stt || "").trim(),
        examDate,
        fullName,
        dob: String(r.dob || "").trim(),
        cccd,
        hang,
        phone: String(r.phone || "").trim(),
        totalFee: formatTienVnd(r.total_fee),
        teacher,
        qrVietcode: String(r.qr_vietcode || "").trim(),
        znsStatus: String(r.zns_status || "Chưa gửi").trim() || "Chưa gửi",
        botStatus: String(r.bot_status || "Chưa tương tác").trim() || "Chưa tương tác",
        paymentStatus: String(r.payment_status || "Chưa nạp").trim() || "Chưa nạp",
        sessionLabel,
      });
    }

    const rows = Array.from(dedup.values());
    const sessionSet = new Set<string>();
    for (const row of rows) {
      if (row.sessionLabel) sessionSet.add(row.sessionLabel);
    }

    return {
      connected: true,
      dbHost: `${rawHost} (DP_SH_System)`,
      total: rows.length,
      sessions: ["Tất cả", ...sortDateStringsVn(Array.from(sessionSet))],
      rows,
    };
  } catch (err: any) {
    return {
      connected: false,
      dbHost: rawHost,
      total: 0,
      sessions: ["Tất cả"],
      rows: [],
      errorMessage: err?.message || String(err),
    };
  }
}

/**
 * Đánh dấu Bỏ qua / Khôi phục cho danh sách học viên được chọn ở Bước 2.
 */
export async function updateQrStudentsSkipStatus(params: {
  targets: Array<{ cccd: string; examDate?: string }>;
  skipped: boolean;
}): Promise<{ updatedCount: number }> {
  if (!params.targets || params.targets.length === 0) {
    return { updatedCount: 0 };
  }
  const pool = await ensureQrGeneratorSchema();
  const nextStatus = params.skipped ? "Bỏ qua" : "Chưa gửi";
  let updatedCount = 0;

  for (const t of params.targets) {
    const cccd = normalizeQrCccd(t.cccd);
    if (!cccd) continue;
    const examDate = t.examDate !== undefined ? String(t.examDate).trim() : null;
    const req = pool
      .request()
      .input("st", sql.NVarChar(100), nextStatus)
      .input("c", sql.VarChar(30), cccd);

    if (examDate !== null) {
      req.input("ed", sql.NVarChar(50), examDate);
      const r = await req.query(`
        UPDATE dbo.qr_fee_students
        SET zns_status = @st, updated_at = SYSUTCDATETIME()
        WHERE cccd = @c AND exam_date = @ed
      `);
      updatedCount += r.rowsAffected[0] || 0;
    } else {
      const r = await req.query(`
        UPDATE dbo.qr_fee_students
        SET zns_status = @st, updated_at = SYSUTCDATETIME()
        WHERE cccd = @c
      `);
      updatedCount += r.rowsAffected[0] || 0;
    }
  }

  return { updatedCount };
}

function fitPdfText(doc: jsPDF, rawText: string, maxWidthMm: number): string {
  let s = String(rawText || "").trim();
  if (!s) return "";
  const limit = maxWidthMm - 2.5;
  if (doc.getTextWidth(s) <= limit) return s;
  while (s.length > 1 && doc.getTextWidth(s + "...") > limit) {
    s = s.slice(0, -1);
  }
  return s + "...";
}

function sanitizeFileSlug(raw: string): string {
  return String(raw || "DanhSach")
    .trim()
    .replace(/[\\/*?:"<>|]/g, "_")
    .replace(/\s+/g, "_");
}

/**
 * Xuất PDF A4 Ngang (297mm x 210mm) danh sách học viên & mã VietQR.
 * Khớp 1:1 bố cục, kích thước cột, tổng tiền QR và mã QR nhúng với tao_pdf_danh_sach trong logic.py.
 */
export async function generateTeacherRosterPdfBuffer(params: {
  rows: QrFeeStudentRow[];
  teacherLabel: string;
  examSession: string;
}): Promise<{
  buffer: Buffer;
  fileName: string;
  totalQrAmount: number;
}> {
  if (!params.rows || params.rows.length === 0) {
    throw new Error("Danh sách in đang trống!");
  }

  const fonts = loadBundledArialBase64();
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  doc.addFileToVFS("ArialVN-Regular.ttf", fonts.regular);
  doc.addFileToVFS("ArialVN-Bold.ttf", fonts.bold);
  doc.addFont("ArialVN-Regular.ttf", "ArialVN", "normal");
  doc.addFont("ArialVN-Bold.ttf", "ArialVN", "bold");

  // Tính tổng tiền quét QR của danh sách in
  let totalQrAmount = 0;
  for (const r of params.rows) {
    const qAmt = extractSoTienQr(r.qrVietcode);
    const rawAmt = qAmt || formatTienVnd(r.totalFee);
    totalQrAmount += parseVndDigitsToInt(rawAmt);
  }
  const totalQrStr = totalQrAmount > 0 ? formatTienVnd(totalQrAmount) : "0";

  const teacherDisplay = String(params.teacherLabel || "Tất cả").trim() || "Tất cả";
  const sessionDisplay = String(params.examSession || "").trim();
  const tdNgay =
    sessionDisplay && sessionDisplay !== "Tất cả" ? ` | Kỳ thi: ${sessionDisplay}` : "";

  doc.setFont("ArialVN", "bold");
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text("DANH SÁCH HỌC VIÊN SÁT HẠCH LÁI XE & MÃ VIETQR", 297 / 2, 14, {
    align: "center",
  });

  doc.setFont("ArialVN", "normal");
  doc.setFontSize(11);
  doc.text(
    `Đầu mối: ${teacherDisplay}${tdNgay} | Số hồ sơ: ${params.rows.length} | Tổng tiền quét QR đợt này: ${totalQrStr} đ`,
    297 / 2,
    22,
    { align: "center" }
  );

  // Tổng chiều rộng 265mm / 297mm (lề trái phải 16mm) — khớp 1:1 logic.py
  const colW = [11, 52, 24, 31, 14, 35, 27, 27, 44];
  const totalW = colW.reduce((a, b) => a + b, 0);
  const ml = (297 - totalW) / 2;
  const headers = [
    "STT",
    "Họ và tên",
    "Ngày sinh",
    "CCCD",
    "Hạng",
    "Nội dung thu",
    "Tiền quét QR",
    "Tổng lệ phí",
    "Mã QR (VietQR)",
  ];

  let curY = 28;
  const headerH = 9;
  const rowH = 34;

  const drawTableHeader = (startY: number) => {
    doc.setFont("ArialVN", "bold");
    doc.setFontSize(9.5);
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.25);

    let cx = ml;
    for (let i = 0; i < headers.length; i++) {
      doc.setFillColor(232, 237, 242);
      doc.rect(cx, startY, colW[i], headerH, "FD");
      doc.setTextColor(15, 23, 42);
      doc.text(headers[i], cx + colW[i] / 2, startY + headerH / 2, {
        align: "center",
        baseline: "middle",
      });
      cx += colW[i];
    }
    doc.setFont("ArialVN", "normal");
    return startY + headerH;
  };

  curY = drawTableHeader(curY);

  // Sắp xếp STT tăng dần khi xuất PDF
  const sortedRows = [...params.rows].sort((a, b) => {
    const na = /^\d+$/.test(String(a.stt || "").trim())
      ? parseInt(String(a.stt).trim(), 10)
      : 999999;
    const nb = /^\d+$/.test(String(b.stt || "").trim())
      ? parseInt(String(b.stt).trim(), 10)
      : 999999;
    return na - nb;
  });

  // Render sẵn toàn bộ ảnh PNG QR song song để xuất PDF nhanh tức thì
  const qrDataUrls = await Promise.all(
    sortedRows.map(async (r) => {
      const qrText = String(r.qrVietcode || "").trim();
      if (!isValidVietQrString(qrText)) return "";
      try {
        return await QRCode.toDataURL(qrText, {
          errorCorrectionLevel: "M",
          margin: 1,
          width: 280,
          color: { dark: "#000000", light: "#FFFFFF" },
        });
      } catch {
        return "__ERROR__";
      }
    })
  );

  for (let idx = 0; idx < sortedRows.length; idx++) {
    const row = sortedRows[idx];
    if (curY + rowH > 196) {
      doc.addPage();
      curY = drawTableHeader(14);
    }

    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.22);
    let cx = ml;
    for (const w of colW) {
      doc.rect(cx, curY, w, rowH, "S");
      cx += w;
    }

    doc.setFont("ArialVN", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(0, 0, 0);

    const sttVal = String(row.stt || "").trim() || String(idx + 1);
    const hoten = fitPdfText(doc, row.fullName, colW[1]);
    const ngaysinh = fitPdfText(doc, row.dob, colW[2]);
    const cccd = fitPdfText(doc, row.cccd, colW[3]);
    const hang = fitPdfText(doc, row.hang, colW[4]);

    const qrText = String(row.qrVietcode || "").trim();
    const noiDungThu = fitPdfText(doc, extractThongTinSh(qrText), colW[5]);
    let tienQr = extractSoTienQr(qrText);
    const tongPhi = formatTienVnd(row.totalFee);
    if (!tienQr && isValidVietQrString(qrText)) {
      tienQr = tongPhi;
    }

    const textCells = [sttVal, hoten, ngaysinh, cccd, hang, noiDungThu, tienQr, tongPhi];
    const midY = curY + rowH / 2;

    let cellX = ml;
    for (let cIdx = 0; cIdx < textCells.length; cIdx++) {
      const valTxt = textCells[cIdx];
      if (cIdx === 6 && valTxt) {
        doc.setFont("ArialVN", "bold");
      } else {
        doc.setFont("ArialVN", "normal");
      }
      if (cIdx === 1) {
        doc.text(valTxt, cellX + 1.8, midY, {
          align: "left",
          baseline: "middle",
        });
      } else {
        doc.text(valTxt, cellX + colW[cIdx] / 2, midY, {
          align: "center",
          baseline: "middle",
        });
      }
      cellX += colW[cIdx];
    }

    // Cột 9: Mã QR (VietQR) 28x28mm căn giữa ô 44x34mm
    const qrColX = ml + colW.slice(0, 8).reduce((a, b) => a + b, 0);
    const sizeQr = 28;
    const offsetX = (colW[8] - sizeQr) / 2;
    const offsetY = (rowH - sizeQr) / 2;
    const dataUrl = qrDataUrls[idx];

    if (dataUrl && dataUrl !== "__ERROR__") {
      doc.addImage(dataUrl, "PNG", qrColX + offsetX, curY + offsetY, sizeQr, sizeQr);
    } else if (dataUrl === "__ERROR__") {
      doc.setFont("ArialVN", "normal");
      doc.setTextColor(200, 0, 0);
      doc.text("Lỗi vẽ QR", qrColX + colW[8] / 2, midY, {
        align: "center",
        baseline: "middle",
      });
      doc.setTextColor(0, 0, 0);
    } else {
      doc.setFont("ArialVN", "bold");
      doc.setTextColor(200, 0, 0);
      doc.text("Thiếu QR", qrColX + colW[8] / 2, midY, {
        align: "center",
        baseline: "middle",
      });
      doc.setTextColor(0, 0, 0);
    }

    curY += rowH;
  }

  // Đánh số trang nhẹ ở chân trang A4 Ngang
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("ArialVN", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Trang ${p} / ${totalPages}`, 297 - ml, 204, { align: "right" });
  }

  const pdfArrayBuf = doc.output("arraybuffer");
  const safeGv = sanitizeFileSlug(teacherDisplay);
  const safeSession =
    sessionDisplay && sessionDisplay !== "Tất cả"
      ? `_${sanitizeFileSlug(sessionDisplay.replace(/[()]/g, ""))}`
      : "";

  return {
    buffer: Buffer.from(pdfArrayBuf),
    fileName: `DanhSach_${safeGv}${safeSession}.pdf`,
    totalQrAmount,
  };
}

/**
 * Xuất hàng loạt tất cả file PDF tách riêng theo từng Giáo viên / Đầu mối trong 1 Kỳ sát hạch, đóng gói thành 1 file .ZIP.
 * Khớp 1:1 với ui_xuat_tat_ca_pdf_theo_ngay trong ui.py (tự loại bỏ các học viên đã đánh dấu "Bỏ qua").
 */
export async function generateAllTeachersPdfZipBuffer(params: {
  rows: QrFeeStudentRow[];
  examSession: string;
}): Promise<{
  buffer: Buffer;
  fileName: string;
  teacherPdfCount: number;
  studentCount: number;
}> {
  const session = String(params.examSession || "").trim();
  if (!session || session === "Tất cả") {
    throw new Error("Vui lòng chọn 1 Kỳ sát hạch (Ngày thi) cụ thể trước khi xuất PDF theo Giáo viên!");
  }

  const activeRows = (params.rows || []).filter((r) => {
    const lbl = r.sessionLabel || computeSessionLabel(r.examDate, r.hang);
    if (lbl !== session) return false;
    if (String(r.znsStatus || "").trim() === "Bỏ qua") return false;
    return true;
  });

  if (activeRows.length === 0) {
    throw new Error("Không có hồ sơ hợp lệ nào (chưa bị Bỏ qua) trong kỳ sát hạch này.");
  }

  const byTeacher = new Map<string, { fileBase: string; title: string; rows: QrFeeStudentRow[] }>();
  for (const row of activeRows) {
    const rawGv = String(row.teacher || "").trim();
    const key = rawGv || "__UNASSIGNED__";
    let group = byTeacher.get(key);
    if (!group) {
      group = {
        fileBase: rawGv ? sanitizeFileSlug(rawGv) : "KhongXacDinh",
        title: rawGv || "Chưa phân Giáo viên",
        rows: [],
      };
      byTeacher.set(key, group);
    }
    group.rows.push(row);
  }

  const safeSession = sanitizeFileSlug(
    session.replace(/\//g, "_").replace(/-/g, "_").replace(" (", "_").replace(")", "")
  );
  const zip = new JSZip();
  const folder = zip.folder(`DanhSach_${safeSession}`) || zip;

  let teacherPdfCount = 0;
  for (const grp of byTeacher.values()) {
    if (grp.rows.length === 0) continue;
    const pdfRes = await generateTeacherRosterPdfBuffer({
      rows: grp.rows,
      teacherLabel: grp.title,
      examSession: session,
    });
    folder.file(`DanhSach_${grp.fileBase}.pdf`, pdfRes.buffer);
    teacherPdfCount += 1;
  }

  const zipBuf = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });

  return {
    buffer: zipBuf,
    fileName: `DanhSach_${safeSession}_(${teacherPdfCount}_GiaoVien).zip`,
    teacherPdfCount,
    studentCount: activeRows.length,
  };
}

/**
 * Xuất Excel danh sách đang chọn ở Bước 2 (giữ nguyên định dạng Text '@' cho cột CCCD để không mất số 0 đầu).
 * Khớp 1:1 với ui_xuat_excel_tab2 trong ui.py.
 */
export async function generateSelectedExcelBuffer(params: {
  rows: QrFeeStudentRow[];
  teacherLabel: string;
  examSession?: string;
}): Promise<{
  buffer: Buffer;
  fileName: string;
}> {
  if (!params.rows || params.rows.length === 0) {
    throw new Error("Danh sách chọn đang trống!");
  }

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("DanhSach_VietQR");

  const headers = [
    "STT",
    "Ngày thi",
    "Họ tên",
    "Ngày sinh",
    "CCCD",
    "Hạng",
    "Nội dung thu",
    "Tiền quét QR",
    "Tổng lệ phí",
    "Giáo viên",
    "MÃ QR (VIETCODE)",
  ];
  const widths = [8, 13, 28, 13, 17, 9, 18, 15, 15, 24, 52];

  const headerRow = ws.getRow(1);
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: "Arial", size: 10.5, bold: true };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE8EDF2" },
    };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
    ws.getColumn(idx + 1).width = widths[idx];
  });
  headerRow.height = 24;

  params.rows.forEach((row, rIdx) => {
    const exRow = ws.getRow(2 + rIdx);
    const vals = [
      row.stt || String(rIdx + 1),
      row.examDate || "",
      row.fullName || "",
      row.dob || "",
      row.cccd || "",
      row.hang || "",
      extractThongTinSh(row.qrVietcode),
      extractSoTienQr(row.qrVietcode),
      formatTienVnd(row.totalFee),
      row.teacher || "",
      row.qrVietcode || "",
    ];

    vals.forEach((v, cIdx) => {
      const cell = exRow.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: "Arial", size: 10 };
      if (cIdx === 4) {
        cell.numFmt = "@";
      }
      cell.alignment = {
        vertical: "middle",
        horizontal: [0, 1, 3, 4, 5].includes(cIdx)
          ? "center"
          : [7, 8].includes(cIdx)
          ? "right"
          : "left",
      };
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });
  });

  const out = Buffer.from(await wb.xlsx.writeBuffer());
  const safeGv = sanitizeFileSlug(params.teacherLabel || "Tat_ca");
  return {
    buffer: out,
    fileName: `DanhSach_${safeGv}.xlsx`,
  };
}

/**
 * Tạo Link Chia Sẻ PDF trực tiếp trên Web (/share/qr/[token]) thay thế cho Google Drive cục bộ,
 * giúp Giáo viên / Đầu mối mở xem hoặc tải ngay file PDF trên Zalo mà không cần đăng nhập.
 */
export async function createQrTeacherShareLink(params: {
  rows: QrFeeStudentRow[];
  teacherLabel: string;
  examSession: string;
  createdBy?: string;
}): Promise<{
  token: string;
  sharePath: string;
  fileName: string;
  totalQrAmount: number;
}> {
  const pool = await ensureQrGeneratorSchema();
  const pdf = await generateTeacherRosterPdfBuffer({
    rows: params.rows,
    teacherLabel: params.teacherLabel,
    examSession: params.examSession,
  });

  const token = crypto.randomBytes(16).toString("hex");
  await pool
    .request()
    .input("tok", sql.VarChar(48), token)
    .input("gv", sql.NVarChar(255), String(params.teacherLabel || "Tất cả").slice(0, 255))
    .input("es", sql.NVarChar(100), String(params.examSession || "").slice(0, 100))
    .input("fn", sql.NVarChar(255), pdf.fileName.slice(0, 255))
    .input("cnt", sql.Int, params.rows.length)
    .input("amt", sql.BigInt, pdf.totalQrAmount)
    .input("pdf", sql.VarBinary(sql.MAX), pdf.buffer)
    .input("by", sql.NVarChar(120), String(params.createdBy || "Hệ thống").slice(0, 120))
    .query(`
      INSERT INTO dbo.qr_fee_share_links (
        token, teacher, exam_session, file_name, student_count, total_qr_amount, pdf_bytes, created_by
      )
      VALUES (@tok, @gv, @es, @fn, @cnt, @amt, @pdf, @by);
    `);

  return {
    token,
    sharePath: `/share/qr/${token}`,
    fileName: pdf.fileName,
    totalQrAmount: pdf.totalQrAmount,
  };
}

export async function getQrSharePdfByToken(token: string): Promise<{
  fileName: string;
  teacher: string;
  examSession: string;
  buffer: Buffer;
} | null> {
  const cleanTok = String(token || "").trim();
  if (!/^[a-f0-9]{16,48}$/i.test(cleanTok)) return null;

  const pool = await ensureQrGeneratorSchema();
  const res = await pool
    .request()
    .input("tok", sql.VarChar(48), cleanTok)
    .query(`
      SELECT file_name, teacher, exam_session, pdf_bytes
      FROM dbo.qr_fee_share_links
      WHERE token = @tok
    `);

  if (res.recordset.length === 0) return null;
  const row = res.recordset[0];
  const buf = Buffer.isBuffer(row.pdf_bytes)
    ? row.pdf_bytes
    : Buffer.from(row.pdf_bytes);
  return {
    fileName: String(row.file_name || "DanhSach_VietQR.pdf"),
    teacher: String(row.teacher || ""),
    examSession: String(row.exam_session || ""),
    buffer: buf,
  };
}
