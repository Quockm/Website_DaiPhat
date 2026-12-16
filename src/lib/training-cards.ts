import fs from "fs";
import os from "os";
import path from "path";
import sql from "mssql";
import sharp from "sharp";
import * as XLSX from "xlsx";
import { getDbConnection } from "@/lib/db";
import { withPooledNasSftp } from "@/lib/nas-explorer";

// Thư mục lưu đệm các ảnh .jpg đã chuyển đổi từ .jp2 (nằm ở tmpdir để không kích hoạt hot-reload dev)
const JPG_CACHE_ROOT = path.join(os.tmpdir(), "daiphat_training_cards_jpg");

const ANH_CM_REL_DIR = "GPLX_DATA/GPLX_ANH/CSDT/ANH_CM";
const BAO_CAO_MO_KHOA_DIRS = [
  "1. HỒ SƠ MỚI/3. BÁO CÁO MỞ KHÓA/Ô TÔ",
  "1. HỒ SƠ MỚI/3. BÁO CÁO MỞ KHÓA/MÔ TÔ",
  "1. HỒ SƠ MỚI/3. BÁO CÁO MỞ KHÓA/XE MÁY",
  "1. HỒ SƠ MỚI/3. BÁO CÁO MỞ KHÓA",
];
const STUDENT_EXCEL_DIRS = [
  "1. HỒ SƠ MỚI/9. DANH SÁCH",
  "KẾT XUẤT DANH SÁCH HỌC VIÊN/OTO",
  "KẾT XUẤT DANH SÁCH HỌC VIÊN/MOTO",
  "KẾT XUẤT DANH SÁCH HỌC VIÊN/MÔ TÔ",
  "KẾT XUẤT DANH SÁCH HỌC VIÊN",
];

function getBc1XmlDirs(
  isMoto: boolean
): Array<{ dir: string; maxDepth: number; priority: number }> {
  if (isMoto) {
    return [
      { dir: "9. KET XUAT BC1 MOTO MOI", maxDepth: 2, priority: 1 },
      { dir: "2. KET XUAT BC1/MOTO", maxDepth: 2, priority: 1 },
      { dir: "2. KET XUAT BC1/MÔ TÔ", maxDepth: 2, priority: 1 },
      { dir: "2. KET XUAT BC1", maxDepth: 2, priority: 2 },
      { dir: "4. KQDT MOTO", maxDepth: 2, priority: 2 },
      { dir: "10. KX BC1 FPT CŨ/MÔ TÔ", maxDepth: 2, priority: 2 },
      { dir: "10. KX BC1 FPT CŨ/MOTO", maxDepth: 2, priority: 2 },
      { dir: "10. KX BC1 FPT CŨ", maxDepth: 1, priority: 3 },
      { dir: "bc1-pm", maxDepth: 1, priority: 3 },
      { dir: "BC1 MAU", maxDepth: 1, priority: 3 },
      { dir: "7.KẾT XUẤT BC2 ĐI", maxDepth: 2, priority: 4 },
      { dir: "5. KẾT QUẢ BC2", maxDepth: 2, priority: 5 },
    ];
  }
  return [
    { dir: "2. KET XUAT BC1/OTO", maxDepth: 2, priority: 1 },
    { dir: "10. KX BC1 FPT CŨ/Ô TÔ", maxDepth: 2, priority: 2 },
    { dir: "10. KX BC1 FPT CŨ", maxDepth: 1, priority: 2 },
    { dir: "bc1-pm", maxDepth: 1, priority: 2 },
    { dir: "BC1 MAU", maxDepth: 1, priority: 3 },
    { dir: "7.KẾT XUẤT BC2 ĐI", maxDepth: 2, priority: 4 },
    { dir: "5. KẾT QUẢ BC2", maxDepth: 2, priority: 5 },
  ];
}

export function isRegistrationCodeLike(value?: string | null): boolean {
  const s = String(value || "").trim();
  if (!s) return true;
  // Mã đăng ký FPT: 79106-20261202-000007 hoặc 79029_2026... hoặc mã khóa 79106K26...
  if (/^\d{4,6}[-_]\d{6,8}[-_]\d{2,8}$/i.test(s)) return true;
  if (/^\d{5}K\d{2}[A-Z0-9_-]*$/i.test(s)) return true;
  return false;
}

export function decodeXmlBuffer(buf: Buffer): string {
  if (!buf || buf.length === 0) return "";
  // UTF-16LE BOM (FF FE)
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString("utf16le");
  }
  // UTF-16BE BOM (FE FF)
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.allocUnsafe(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString("utf16le");
  }
  // UTF-16LE không có BOM (VD: '<\0?\0x\0m\0l\0')
  if (buf.length >= 4 && buf[0] === 0x3c && buf[1] === 0x00 && buf[3] === 0x00) {
    return buf.toString("utf16le");
  }
  // UTF-8 BOM (EF BB BF)
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString("utf8");
  }
  return buf.toString("utf8");
}

/**
 * Kiểm tra hạng xe hoặc mã khóa có phải Mô tô (A1, A, A2, Am, A1m, A.03) hay không.
 */
export function isMotoCardHang(rawHang?: string | null): boolean {
  const up = String(rawHang || "").trim().toUpperCase();
  if (!up) return false;
  return (
    up === "A" ||
    up === "A1" ||
    up === "A2" ||
    up === "AM" ||
    up === "A1M" ||
    up === "A.03" ||
    up.startsWith("A")
  );
}

export function isMotoCardCourseOrFolder(
  rawHang?: string | null,
  maKhoaOrFolder?: string | null,
  tenKhoa?: string | null
): boolean {
  if (isMotoCardHang(rawHang)) return true;
  const code = String(maKhoaOrFolder || "").trim().toUpperCase();
  const name = String(tenKhoa || "").trim().toUpperCase();

  // Mã 79162K..., 79106K25A... / 79106K26A..., mã nội bộ DK26_A1... / A1_K... hoặc hậu tố -A1 / _A1 / -A là khóa Mô tô
  if (/^79162K/i.test(code)) return true;
  if (/^\d{5}K\d{2}A/i.test(code)) return true;
  if (/^DK\d+[-_]A1?\b/i.test(code)) return true;
  if (/\bA1?[-_]K\d+/i.test(code) || /\bA1?[-_]K\d+/i.test(name)) return true;
  if (/[-_](A1|A2|A|AM|A1M)$/i.test(code)) return true;
  if (/\b(MOTO|MÔ\s*TÔ|XE\s*MÁY|XE\s*MAY|A1)\b/i.test(name)) return true;
  return false;
}

export interface TrainingCardCourseOption {
  maKhoa: string;
  tenKhoa: string;
  nasFolderCode: string;
  hang: string;
  isMoto: boolean;
  trungTam: string;
  tinhTrang: string;
  ngayKhaiGiang: string;
  hasNasFolder: boolean;
}

export interface TrainingCardNasFolderOption {
  name: string;
  isMoto: boolean;
}

export interface TrainingCardStudentItem {
  stt: number;
  maDangKy: string;
  hoTen: string;
  cccd: string;
  ngaySinh: string;
  hang: string;
  hasPhoto: boolean;
  photoUrl: string | null;
  sourceExt: string;
  isUnresolvedName?: boolean;
}

export interface PreparedCourseCardsResult {
  maKhoa: string;
  tenKhoa: string;
  nasFolderCode: string;
  nasFolderPath: string;
  trungTam: string;
  defaultHeaderLine1: string;
  defaultHeaderLine2: string;
  hang: string;
  isMoto: boolean;
  xmlSourceFile: string | null;
  nasFolderFound: boolean;
  totalStudents: number;
  matchedPhotoCount: number;
  convertedNewCount: number;
  unresolvedNameCount: number;
  students: TrainingCardStudentItem[];
  unmatchedPhotoFiles: string[];
  warning?: string;
}

function getBackupRootRemote(): string {
  const raw = (process.env.NAS_BACKUP_DIR || "/Backup_Server_D").trim();
  return ("/" + raw.replace(/\\/g, "/")).replace(/\/+/g, "/").replace(/\/$/, "") || "/Backup_Server_D";
}

export function extractBaseNasCourseCode(maKhoa: string): string {
  const trimmed = String(maKhoa || "").trim();
  // Tách hậu tố hạng cả dấu gạch dưới (_) lẫn gạch ngang (-) (VD: 79162K260013-A1, 79162K260001_A1 -> 79162K260013)
  return trimmed.replace(/[-_](A1|A2|A|B01|B1|B2|B|C1|C)$/i, "");
}

export function getNasFolderCandidates(maKhoa: string): string[] {
  const trimmed = String(maKhoa || "").trim();
  if (!trimmed) return [];
  const base = extractBaseNasCourseCode(trimmed);
  const candidates = new Set<string>([trimmed, base]);

  // Xử lý mã bị gõ thiếu 1 số 0 ở cụm 4 chữ số cuối (VD: 79162K26011-A1 -> base 79162K26011 -> 79162K260011)
  const shortSeqMatch = base.match(/^(\d{5}K\d{2})(\d{3})$/i);
  if (shortSeqMatch) {
    candidates.add(`${shortSeqMatch[1]}0${shortSeqMatch[2]}`);
  }

  // Xử lý khóa gộp dấu '+' (VD: 79106K25A070+71 -> 79106K25A070)
  if (base.includes("+")) {
    const firstPart = base.split("+")[0]?.trim();
    if (firstPart) candidates.add(firstPart);
  }

  return Array.from(candidates).filter(Boolean);
}

export function normalizeCardHang(rawHang?: string | null, fallback = "B"): string {
  const h = String(rawHang || "").trim();
  const up = h.toUpperCase();
  if (!up) return fallback;
  if (up === "A1" || up === "A1M" || up === "A.03" || up.startsWith("A1")) {
    return "A1";
  }
  if (up === "A" || up === "AM" || up === "A2" || up.startsWith("A")) {
    return "A";
  }
  if (
    up === "B-TD" ||
    up === "BSTD" ||
    up === "B1" ||
    up === "B.01" ||
    up === "B.1" ||
    up === "B-01" ||
    up === "B_01"
  ) {
    return "B01";
  }
  if (up === "B-SS" || up === "BSS" || up === "B2") return "B";
  return up;
}

function inferDefaultCourseHang(
  rawHang?: string | null,
  maKhoa?: string | null,
  tenKhoa?: string | null,
  isMoto = false
): string {
  const raw = String(rawHang || "").trim();
  if (raw) {
    return normalizeCardHang(raw, isMoto ? "A1" : "B");
  }
  const combined = `${maKhoa || ""} ${tenKhoa || ""}`.trim().toUpperCase();
  if (isMoto) {
    if (/(?:^|[-_\s])(A1|A1M)(?:$|[-_\s])/i.test(combined) || combined.includes("A1")) {
      return "A1";
    }
    if (/(?:^|[-_\s])(A|AM|A2)(?:$|[-_\s])/i.test(combined)) {
      return "A";
    }
    return "A1";
  }
  const suffixMatch = String(maKhoa || "").match(/[-_](B01|B1|B2|B|C1|C)$/i);
  if (suffixMatch) return normalizeCardHang(suffixMatch[1], "B");
  if (/B01/i.test(combined)) return "B01";
  if (/C1/i.test(combined)) return "C1";
  return "B";
}

function sanitizeCacheSegment(seg: string): string {
  return String(seg || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function getCachedJpgPath(folderKey: string, studentPhotoKey: string): string {
  const safeFolder = sanitizeCacheSegment(folderKey);
  const safeFile = sanitizeCacheSegment(studentPhotoKey);
  const dir = path.join(JPG_CACHE_ROOT, safeFolder);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${safeFile}.jpg`);
}

/**
 * Giải mã đệm ảnh JPEG2000 (.jp2 / .j2k) hoặc ảnh thường sang chuẩn .JPG (sRGB, quality 92)
 */
export async function convertImageBufferToJpg(inputBuf: Buffer): Promise<Buffer> {
  if (!inputBuf || inputBuf.length < 4) {
    throw new Error("Dữ liệu ảnh rỗng hoặc bị hỏng.");
  }

  // Nếu đã là JPEG (FF D8) hoặc PNG (89 50 4E 47) hoặc WEBP (52 49 46 46) -> chuẩn hóa qua sharp
  const b0 = inputBuf[0];
  const b1 = inputBuf[1];
  const isJpeg = b0 === 0xff && b1 === 0xd8;
  const isPng = b0 === 0x89 && b1 === 0x50 && inputBuf[2] === 0x4e && inputBuf[3] === 0x47;
  const isRiff = b0 === 0x52 && b1 === 0x49 && inputBuf[2] === 0x46 && inputBuf[3] === 0x46;

  if (isJpeg || isPng || isRiff) {
    return await sharp(inputBuf)
      .rotate()
      .jpeg({ quality: 92, mozjpeg: true })
      .toBuffer();
  }

  // Định dạng JPEG 2000 (.jp2 / .j2k) -> giải mã bằng jpeg2000 (JpxImage) rồi xuất .jpg qua sharp
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { JpxImage } = require("jpeg2000");
  const jpx = new JpxImage();
  jpx.parse(inputBuf);

  const width: number = jpx.width;
  const height: number = jpx.height;
  const channels = (jpx.componentsCount || 3) as 1 | 2 | 3 | 4;

  if (!width || !height || !jpx.tiles || jpx.tiles.length === 0) {
    throw new Error("Không thể giải mã khung hình JPEG2000 (.jp2).");
  }

  let rawPixels: Uint8Array;
  if (jpx.tiles.length === 1) {
    rawPixels = Uint8Array.from(jpx.tiles[0].items);
  } else {
    rawPixels = new Uint8Array(width * height * channels);
    for (const tile of jpx.tiles) {
      const tw: number = tile.width;
      const th: number = tile.height;
      const tx: number = tile.left || 0;
      const ty: number = tile.top || 0;
      const items = tile.items;
      for (let row = 0; row < th; row++) {
        const dstY = ty + row;
        if (dstY >= height) break;
        for (let col = 0; col < tw; col++) {
          const dstX = tx + col;
          if (dstX >= width) break;
          const srcIdx = (row * tw + col) * channels;
          const dstIdx = (dstY * width + dstX) * channels;
          for (let c = 0; c < channels; c++) {
            rawPixels[dstIdx + c] = items[srcIdx + c];
          }
        }
      }
    }
  }

  return await sharp(Buffer.from(rawPixels), {
    raw: {
      width,
      height,
      channels,
    },
  })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

function extractXmlTag(xmlBlock: string, tagName: string): string {
  const re = new RegExp(`<${tagName}>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = xmlBlock.match(re);
  if (!m) return "";
  return m[1]
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

interface ParsedXmlStudent {
  stt: number;
  maDangKy: string;
  hoTen: string;
  cccd: string;
  ngaySinh: string;
  hang: string;
  embeddedBase64?: string;
}

function parseBc1XmlContent(xmlContent: string): {
  maKhoaHoc: string;
  courseHang: string;
  tenCsdt: string;
  students: ParsedXmlStudent[];
} {
  const khoaBlockMatch = xmlContent.match(/<KHOA_HOC>([\s\S]*?)<\/KHOA_HOC>/i);
  const khoaBlock = khoaBlockMatch ? khoaBlockMatch[1] : "";
  const maKhoaHoc = extractXmlTag(khoaBlock, "MA_KHOA_HOC").trim();
  const rawCourseHang =
    extractXmlTag(khoaBlock, "HANG_GPLX") ||
    extractXmlTag(khoaBlock, "MA_HANG_DAO_TAO") ||
    "";
  const courseHang = normalizeCardHang(rawCourseHang);
  const tenCsdt = extractXmlTag(khoaBlock, "TEN_CSDT");

  const students: ParsedXmlStudent[] = [];
  const studentRe = /<NGUOI_LX>([\s\S]*?)<\/NGUOI_LX>/gi;
  let match: RegExpExecArray | null;
  let fallbackIdx = 1;

  while ((match = studentRe.exec(xmlContent)) !== null) {
    const block = match[1];
    const sttRaw = parseInt(extractXmlTag(block, "SO_TT"), 10);
    const maDangKy =
      extractXmlTag(block, "MA_DANG_KY") || extractXmlTag(block, "MA_DK");
    const hoTen = (
      extractXmlTag(block, "HO_VA_TEN_IN") ||
      extractXmlTag(block, "HO_VA_TEN") ||
      extractXmlTag(block, "HO_TEN") ||
      `${extractXmlTag(block, "HO_TEN_DEM")} ${extractXmlTag(block, "TEN")}`
    )
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
    const cccd = extractXmlTag(block, "SO_CMT");
    const ngaySinhRaw = extractXmlTag(block, "NGAY_SINH");
    let ngaySinh = ngaySinhRaw;
    if (/^\d{8}$/.test(ngaySinhRaw)) {
      ngaySinh = `${ngaySinhRaw.slice(6, 8)}-${ngaySinhRaw.slice(4, 6)}-${ngaySinhRaw.slice(0, 4)}`;
    }

    const stHangRaw =
      extractXmlTag(block, "HANG_GPLX") ||
      extractXmlTag(block, "MA_HANG_DAO_TAO") ||
      rawCourseHang;

    const b64 = extractXmlTag(block, "ANH_CHAN_DUNG").replace(/\s+/g, "");

    if (maDangKy || hoTen) {
      students.push({
        stt: !isNaN(sttRaw) && sttRaw > 0 ? sttRaw : fallbackIdx,
        maDangKy,
        hoTen,
        cccd,
        ngaySinh,
        hang: normalizeCardHang(stHangRaw || courseHang),
        embeddedBase64: b64.length > 100 ? b64 : undefined,
      });
      fallbackIdx++;
    }
  }

  students.sort((a, b) => a.stt - b.stt);
  return { maKhoaHoc, courseHang, tenCsdt, students };
}

function normHeaderCell(val: unknown): string {
  return String(val ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeDobText(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(6, 8)}-${s.slice(4, 6)}-${s.slice(0, 4)}`;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    let [, dd, mm, yy] = dmy;
    if (yy.length === 2) yy = (Number(yy) > 40 ? "19" : "20") + yy;
    return `${dd.padStart(2, "0")}-${mm.padStart(2, "0")}-${yy}`;
  }
  const ymd = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const [, yy, mm, dd] = ymd;
    return `${dd.padStart(2, "0")}-${mm.padStart(2, "0")}-${yy}`;
  }
  return s;
}

function normalizeCccdText(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .replace(/^['`]+/, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned) return "";
  // Nếu Excel làm mất số 0 đầu của CCCD 12 số (còn 11 chữ số) -> bù lại số 0
  if (/^\d{11}$/.test(cleaned)) return `0${cleaned}`;
  return cleaned;
}

function normalizePhotoStem(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[_\s–—]+/g, "-");
}

function inferCourseHintsFromFileName(fileName?: string): {
  cleanTitle: string;
  hangHint: string;
  candidates: string[];
} {
  const rawBase = String(fileName || "")
    .replace(/\.(xlsx|xls|csv|xml)$/i, "")
    .replace(/^[.,;\s_-]+|[.,;\s_-]+$/g, "")
    .replace(/[.,;]+$/g, "")
    .trim();
  if (!rawBase) {
    return { cleanTitle: "", hangHint: "", candidates: [] };
  }

  const candidates = new Set<string>([rawBase]);
  const fptMatch = rawBase.match(/(\d{5}K\d{2}[A-Z0-9_-]*)/i);
  if (fptMatch?.[1]) {
    candidates.add(fptMatch[1].toUpperCase());
  }

  const parenMatch = rawBase.match(/\(([^)]+)\)/);
  if (parenMatch?.[1]) {
    const inside = parenMatch[1].replace(/^[.,;\s]+|[.,;\s]+$/g, "").trim();
    if (inside) candidates.add(inside);
  }

  const shortCourseMatch = rawBase.match(
    /\b(A1|A2|A|B01|B1|B2|B|C1|C|D2|D)[-_.\s]*(K\d{1,3})\b/i
  );
  let hangHint = "";
  let cleanTitle = rawBase;

  if (shortCourseMatch) {
    const rawHangPart = shortCourseMatch[1].toUpperCase();
    const kPart = shortCourseMatch[2].toUpperCase();
    hangHint = normalizeCardHang(rawHangPart, "");
    const stdPrefix = rawHangPart === "B1" ? "B01" : rawHangPart;
    const canonicalShort = `${stdPrefix}_${kPart}`;
    const rawShort = `${rawHangPart}_${kPart}`;
    cleanTitle = rawShort;
    candidates.add(rawShort);
    candidates.add(canonicalShort);
    candidates.add(`DK26_${canonicalShort}`);
    candidates.add(`DK26_${rawShort}`);
    candidates.add(`DK25_${canonicalShort}`);
  } else {
    const prefixHang = rawBase.match(/^(A1|A2|A|B01|B1|B2|B|C1|C|D2|D)(?:[-_\s]|$)/i);
    if (prefixHang?.[1]) {
      hangHint = normalizeCardHang(prefixHang[1], "");
    }
    if (!/^DK\d+_/i.test(rawBase)) {
      candidates.add(`DK26_${rawBase.replace(/\s+/g, "_")}`);
    }
  }

  return {
    cleanTitle,
    hangHint,
    candidates: Array.from(candidates).filter(Boolean),
  };
}

/**
 * Đọc tệp danh sách học viên (.xls, .xlsx, .csv) kết xuất từ phần mềm FPT (khi khóa chưa có XML BC1)
 * và ánh xạ theo cột "Mã đăng ký" (VD: 79106-20261202-000009) sang "Họ và tên", "Ngày sinh", "Số CMND/ HC".
 */
export function parseStudentListFileBuffer(
  buf: Buffer,
  fallbackHang = ""
): {
  maKhoaHoc: string;
  courseHang: string;
  tenCsdt: string;
  students: ParsedXmlStudent[];
} {
  if (!buf || buf.length === 0) {
    throw new Error("Tệp danh sách học viên rỗng hoặc không hợp lệ.");
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", codepage: 65001 });
  } catch {
    throw new Error(
      "Không thể đọc định dạng tệp. Vui lòng chọn tệp Excel (.xls, .xlsx) hoặc .csv hợp lệ."
    );
  }

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<any[]>(ws, {
      header: 1,
      raw: false,
      defval: "",
    });
    if (!rows || rows.length === 0) continue;

    let headerRowIdx = -1;
    let sttCol = -1;
    let maDkCol = -1;
    let hoTenCol = -1;
    let hoDemCol = -1;
    let tenCol = -1;
    let ngaySinhCol = -1;
    let cccdCol = -1;
    let hangCol = -1;
    let maKhoaCol = -1;

    const maxHeaderScan = Math.min(rows.length, 20);
    for (let r = 0; r < maxHeaderScan; r++) {
      const row = rows[r] || [];
      let foundMdk = -1;
      let foundName = -1;
      let foundHoDem = -1;
      let foundTen = -1;

      for (let c = 0; c < row.length; c++) {
        const h = normHeaderCell(row[c]);
        if (!h) continue;
        if (
          foundMdk === -1 &&
          (h === "ma dang ky" ||
            h === "madk" ||
            h === "ma dk" ||
            h === "ma hoc vien" ||
            h === "ma hv" ||
            h === "registration code" ||
            h.includes("ma dang ky"))
        ) {
          foundMdk = c;
        } else if (
          foundName === -1 &&
          (h === "ho va ten" ||
            h === "ho ten" ||
            h === "hoten" ||
            h === "ten hoc vien" ||
            h === "ten hv" ||
            h === "ho va ten hoc vien" ||
            h === "full name" ||
            h === "fullname")
        ) {
          foundName = c;
        } else if (
          foundHoDem === -1 &&
          (h === "ho va ten dem" || h === "ho ten dem" || h === "ho dem" || h === "ho lot")
        ) {
          foundHoDem = c;
        } else if (foundTen === -1 && h === "ten") {
          foundTen = c;
        }
      }

      if (foundMdk !== -1 && (foundName !== -1 || (foundHoDem !== -1 && foundTen !== -1))) {
        headerRowIdx = r;
        maDkCol = foundMdk;
        hoTenCol = foundName;
        hoDemCol = foundHoDem;
        tenCol = foundTen;

        for (let c = 0; c < row.length; c++) {
          const h = normHeaderCell(row[c]);
          if (!h) continue;
          if (sttCol === -1 && (h === "stt" || h === "so tt" || h === "tt")) sttCol = c;
          else if (ngaySinhCol === -1 && (h.includes("ngay sinh") || h === "nam sinh" || h === "dob"))
            ngaySinhCol = c;
          else if (
            cccdCol === -1 &&
            (h.includes("cmnd") ||
              h.includes("cccd") ||
              h.includes("so cmt") ||
              h.includes("can cuoc") ||
              h.includes("dinh danh"))
          )
            cccdCol = c;
          else if (hangCol === -1 && (h === "hang" || h.startsWith("hang "))) hangCol = c;
          else if (maKhoaCol === -1 && (h === "ma khoa" || h === "ma khoa hoc" || h === "khoa"))
            maKhoaCol = c;
        }
        break;
      }
    }

    // Fallback nếu file không có dòng tiêu đề nhưng cột chứa trực tiếp Mã ĐK dạng 79106-20261202-000009
    if (maDkCol === -1) {
      for (let r = 0; r < Math.min(rows.length, 10); r++) {
        const row = rows[r] || [];
        const mdkIdx = row.findIndex((cell) =>
          /^\d{4,6}[-_]\d{6,8}[-_]\d{2,8}$/i.test(String(cell ?? "").trim())
        );
        if (mdkIdx !== -1) {
          const nameIdx = row.findIndex((cell, idx) => {
            if (idx === mdkIdx) return false;
            const txt = String(cell ?? "").trim();
            return (
              txt.length >= 5 &&
              txt.includes(" ") &&
              !/\d/.test(txt) &&
              !["VIỆT NAM", "VIET NAM", "NAM", "NỮ", "NU"].includes(txt.toUpperCase())
            );
          });
          if (nameIdx !== -1) {
            headerRowIdx = r - 1;
            maDkCol = mdkIdx;
            hoTenCol = nameIdx;
            break;
          }
        }
      }
    }

    if (maDkCol === -1 || (hoTenCol === -1 && (hoDemCol === -1 || tenCol === -1))) {
      continue;
    }

    const students: ParsedXmlStudent[] = [];
    let detectedMaKhoa = "";
    let detectedHang = "";
    let fallbackIdx = 1;

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const maDangKy = String(row[maDkCol] ?? "").trim();
      const rawName =
        hoTenCol !== -1
          ? String(row[hoTenCol] ?? "")
          : `${String(row[hoDemCol] ?? "")} ${String(row[tenCol] ?? "")}`;
      const hoTen = rawName
        .normalize("NFC")
        .replace(/\s+/g, " ")
        .trim()
        .toUpperCase();

      if (!maDangKy || !hoTen || isRegistrationCodeLike(hoTen)) continue;

      const sttParsed = sttCol !== -1 ? parseInt(String(row[sttCol] ?? "").trim(), 10) : NaN;
      const ngaySinh = ngaySinhCol !== -1 ? normalizeDobText(row[ngaySinhCol]) : "";
      const cccd = cccdCol !== -1 ? normalizeCccdText(row[cccdCol]) : "";
      const rowHangRaw = hangCol !== -1 ? String(row[hangCol] ?? "").trim() : "";
      if (rowHangRaw && !detectedHang) {
        detectedHang = normalizeCardHang(rowHangRaw);
      }
      if (maKhoaCol !== -1 && !detectedMaKhoa) {
        const mk = String(row[maKhoaCol] ?? "").trim();
        if (mk) detectedMaKhoa = mk;
      }

      students.push({
        stt: !isNaN(sttParsed) && sttParsed > 0 ? sttParsed : fallbackIdx,
        maDangKy,
        hoTen,
        cccd,
        ngaySinh,
        hang: normalizeCardHang(rowHangRaw || fallbackHang || "B"),
      });
      fallbackIdx++;
    }

    if (students.length > 0) {
      students.sort((a, b) => a.stt - b.stt);
      return {
        maKhoaHoc: detectedMaKhoa,
        courseHang: detectedHang || (fallbackHang ? normalizeCardHang(fallbackHang) : ""),
        tenCsdt: "",
        students,
      };
    }
  }

  throw new Error(
    "Không tìm thấy cột 'Mã đăng ký' và 'Họ và tên' hợp lệ trong tệp tải lên. Vui lòng kiểm tra lại file danh sách học viên (.xls / .xlsx / .csv)."
  );
}

let trainingCardTablesEnsured = false;

async function ensureTrainingCardTables(pool: sql.ConnectionPool): Promise<void> {
  if (trainingCardTablesEnsured) return;
  await pool.request().query(`
    IF OBJECT_ID(N'dbo.App_TrainingCard_XmlMeta', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_TrainingCard_XmlMeta (
        NasFolderCode NVARCHAR(80) NOT NULL PRIMARY KEY,
        MaKhoa NVARCHAR(80) NULL,
        TenKhoa NVARCHAR(120) NULL,
        SourceFile NVARCHAR(260) NULL,
        CourseHang NVARCHAR(20) NULL,
        TenCsdt NVARCHAR(255) NULL,
        StudentCount INT NOT NULL DEFAULT 0,
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END
    ELSE IF COL_LENGTH('dbo.App_TrainingCard_XmlMeta', 'TenKhoa') IS NULL
    BEGIN
      ALTER TABLE dbo.App_TrainingCard_XmlMeta ADD TenKhoa NVARCHAR(120) NULL;
    END;

    IF OBJECT_ID(N'dbo.App_TrainingCard_StudentMap', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_TrainingCard_StudentMap (
        NasFolderCode NVARCHAR(80) NOT NULL,
        MaDK NVARCHAR(80) NOT NULL,
        SoTT INT NOT NULL DEFAULT 0,
        HoTen NVARCHAR(200) NOT NULL,
        CCCD NVARCHAR(40) NULL,
        NgaySinh NVARCHAR(40) NULL,
        Hang NVARCHAR(20) NULL,
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT PK_App_TrainingCard_StudentMap PRIMARY KEY (NasFolderCode, MaDK)
      );
      CREATE INDEX IX_App_TrainingCard_StudentMap_MaDK
        ON dbo.App_TrainingCard_StudentMap (MaDK);
    END;
  `);
  trainingCardTablesEnsured = true;
}

async function persistParsedStudentsToDb(params: {
  pool: sql.ConnectionPool;
  folderCodes: string[];
  maKhoa: string;
  tenKhoa?: string;
  sourceFile: string;
  courseHang: string;
  tenCsdt: string;
  students: ParsedXmlStudent[];
  isMotoCourse?: boolean;
}): Promise<void> {
  const validStudents = params.students.filter(
    (s) => s.maDangKy && s.hoTen && !isRegistrationCodeLike(s.hoTen)
  );
  if (validStudents.length === 0) return;

  await ensureTrainingCardTables(params.pool);

  const uniqueFolders = Array.from(
    new Set(
      params.folderCodes
        .map((c) => String(c || "").trim().toUpperCase())
        .filter(Boolean)
    )
  );

  for (const folderCode of uniqueFolders) {
    await params.pool
      .request()
      .input("NasFolderCode", sql.NVarChar(80), folderCode)
      .input("MaKhoa", sql.NVarChar(80), params.maKhoa)
      .input("TenKhoa", sql.NVarChar(120), params.tenKhoa || params.maKhoa)
      .input("SourceFile", sql.NVarChar(260), params.sourceFile)
      .input("CourseHang", sql.NVarChar(20), params.courseHang)
      .input("TenCsdt", sql.NVarChar(255), params.tenCsdt)
      .input("StudentCount", sql.Int, validStudents.length)
      .query(`
        MERGE dbo.App_TrainingCard_XmlMeta AS target
        USING (SELECT @NasFolderCode AS NasFolderCode) AS src
        ON target.NasFolderCode = src.NasFolderCode
        WHEN MATCHED THEN
          UPDATE SET
            MaKhoa = @MaKhoa,
            TenKhoa = CASE WHEN @TenKhoa <> N'' THEN @TenKhoa ELSE target.TenKhoa END,
            SourceFile = @SourceFile,
            CourseHang = @CourseHang,
            TenCsdt = @TenCsdt,
            StudentCount = @StudentCount,
            UpdatedAt = SYSDATETIME()
        WHEN NOT MATCHED THEN
          INSERT (NasFolderCode, MaKhoa, TenKhoa, SourceFile, CourseHang, TenCsdt, StudentCount, UpdatedAt)
          VALUES (@NasFolderCode, @MaKhoa, @TenKhoa, @SourceFile, @CourseHang, @TenCsdt, @StudentCount, SYSDATETIME());
      `);

    const BATCH = 25;
    for (let i = 0; i < validStudents.length; i += BATCH) {
      const slice = validStudents.slice(i, i + BATCH);
      const req = params.pool.request();
      req.input("FolderCode", sql.NVarChar(80), folderCode);
      const valueRows: string[] = [];
      slice.forEach((st, idx) => {
        req.input(`mdk${idx}`, sql.NVarChar(80), st.maDangKy.trim().toUpperCase());
        req.input(`stt${idx}`, sql.Int, st.stt || i + idx + 1);
        req.input(`ht${idx}`, sql.NVarChar(200), st.hoTen.trim().toUpperCase());
        req.input(`cccd${idx}`, sql.NVarChar(40), st.cccd || "");
        req.input(`ns${idx}`, sql.NVarChar(40), st.ngaySinh || "");
        req.input(`hang${idx}`, sql.NVarChar(20), st.hang || params.courseHang || (params.isMotoCourse ? "A1" : "B"));
        valueRows.push(`(@FolderCode, @mdk${idx}, @stt${idx}, @ht${idx}, @cccd${idx}, @ns${idx}, @hang${idx})`);
      });

      await req.query(`
        MERGE dbo.App_TrainingCard_StudentMap AS target
        USING (VALUES ${valueRows.join(",")}) AS src (NasFolderCode, MaDK, SoTT, HoTen, CCCD, NgaySinh, Hang)
        ON target.NasFolderCode = src.NasFolderCode AND target.MaDK = src.MaDK
        WHEN MATCHED THEN
          UPDATE SET
            SoTT = src.SoTT,
            HoTen = src.HoTen,
            CCCD = CASE WHEN src.CCCD <> N'' THEN src.CCCD ELSE target.CCCD END,
            NgaySinh = CASE WHEN src.NgaySinh <> N'' THEN src.NgaySinh ELSE target.NgaySinh END,
            Hang = CASE WHEN src.Hang <> N'' THEN src.Hang ELSE target.Hang END,
            UpdatedAt = SYSDATETIME()
        WHEN NOT MATCHED THEN
          INSERT (NasFolderCode, MaDK, SoTT, HoTen, CCCD, NgaySinh, Hang, UpdatedAt)
          VALUES (src.NasFolderCode, src.MaDK, src.SoTT, src.HoTen, src.CCCD, src.NgaySinh, src.Hang, SYSDATETIME());
      `);
    }
  }

  // Đồng bộ ngược MaDK vào App_HocVien_V2 theo CCCD cho các học viên chưa có MaDK
  const withCccd = validStudents.filter((s) => s.cccd && s.maDangKy);
  const CCCD_BATCH = 30;
  for (let i = 0; i < withCccd.length; i += CCCD_BATCH) {
    const slice = withCccd.slice(i, i + CCCD_BATCH);
    const req = params.pool.request();
    const rows: string[] = [];
    slice.forEach((st, idx) => {
      req.input(`c${idx}`, sql.NVarChar(40), st.cccd.trim());
      req.input(`m${idx}`, sql.NVarChar(80), st.maDangKy.trim());
      rows.push(`(@c${idx}, @m${idx})`);
    });
    const hangScopeClause = params.isMotoCourse
      ? "UPPER(ISNULL(LTRIM(RTRIM(hv.HangDangKy)), N'')) LIKE N'A%'"
      : "UPPER(ISNULL(LTRIM(RTRIM(hv.HangDangKy)), N'')) NOT LIKE N'A%'";
    await req.query(`
      UPDATE hv
      SET hv.MaDK = src.MaDK
      FROM dbo.App_HocVien_V2 hv
      INNER JOIN (VALUES ${rows.join(",")}) AS src (CCCD, MaDK)
        ON LTRIM(RTRIM(hv.CCCD)) = src.CCCD
      WHERE ${hangScopeClause}
        AND (
          ISNULL(LTRIM(RTRIM(hv.MaDK)), N'') = N''
          OR hv.MaDK LIKE N'WEB-%'
          OR hv.MaDK LIKE N'IMP-%'
          OR hv.MaDK LIKE N'TT-%'
        )
        AND NOT EXISTS (
          SELECT 1 FROM dbo.App_HocVien_V2 x WHERE x.MaDK = src.MaDK
        );
    `).catch(() => {});
  }
}

export async function saveManualStudentCardInfo(params: {
  folderCode: string;
  maDangKy: string;
  stt?: number;
  hoTen: string;
  hang?: string;
}): Promise<void> {
  const folderUpper = String(params.folderCode || "").trim().toUpperCase();
  const mdkUpper = String(params.maDangKy || "").trim().toUpperCase();
  const cleanName = String(params.hoTen || "").replace(/\s+/g, " ").trim().toUpperCase();
  if (!folderUpper || !mdkUpper || !cleanName || isRegistrationCodeLike(cleanName)) {
    return;
  }
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureTrainingCardTables(pool);
  const isMotoFallback = isMotoCardCourseOrFolder(params.hang, folderUpper, "");
  await pool
    .request()
    .input("NasFolderCode", sql.NVarChar(80), folderUpper)
    .input("MaDK", sql.NVarChar(80), mdkUpper)
    .input("SoTT", sql.Int, params.stt || 0)
    .input("HoTen", sql.NVarChar(200), cleanName)
    .input("Hang", sql.NVarChar(20), normalizeCardHang(params.hang, isMotoFallback ? "A1" : "B"))
    .query(`
      MERGE dbo.App_TrainingCard_StudentMap AS target
      USING (SELECT @NasFolderCode AS NasFolderCode, @MaDK AS MaDK) AS src
      ON target.NasFolderCode = src.NasFolderCode AND target.MaDK = src.MaDK
      WHEN MATCHED THEN
        UPDATE SET
          HoTen = @HoTen,
          Hang = CASE WHEN @Hang <> N'' THEN @Hang ELSE target.Hang END,
          UpdatedAt = SYSDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (NasFolderCode, MaDK, SoTT, HoTen, CCCD, NgaySinh, Hang, UpdatedAt)
        VALUES (@NasFolderCode, @MaDK, @SoTT, @HoTen, N'', N'', @Hang, SYSDATETIME());
    `);
}

interface LookupStudentRecord {
  maDangKy: string;
  hoTen: string;
  cccd: string;
  ngaySinh: string;
  hang: string;
  stt: number;
}

async function queryPersistedCourseMap(
  pool: sql.ConnectionPool,
  folderCodes: string[]
): Promise<{
  sourceFile: string | null;
  courseHang: string;
  students: LookupStudentRecord[];
}> {
  await ensureTrainingCardTables(pool);
  const codes = Array.from(
    new Set(folderCodes.map((c) => String(c || "").trim().toUpperCase()).filter(Boolean))
  );
  if (codes.length === 0) {
    return { sourceFile: null, courseHang: "", students: [] };
  }

  for (const code of codes) {
    const metaRes = await pool
      .request()
      .input("Code", sql.NVarChar(80), code)
      .query(`
        SELECT TOP 1 SourceFile, CourseHang
        FROM dbo.App_TrainingCard_XmlMeta
        WHERE NasFolderCode = @Code
      `);
    const rowsRes = await pool
      .request()
      .input("Code", sql.NVarChar(80), code)
      .query(`
        SELECT MaDK, SoTT, HoTen, ISNULL(CCCD, N'') AS CCCD, ISNULL(NgaySinh, N'') AS NgaySinh, ISNULL(Hang, N'') AS Hang
        FROM dbo.App_TrainingCard_StudentMap
        WHERE NasFolderCode = @Code
        ORDER BY CASE WHEN SoTT > 0 THEN SoTT ELSE 999999 END ASC, MaDK ASC
      `);
    if (rowsRes.recordset.length > 0) {
      const meta = metaRes.recordset[0];
      return {
        sourceFile: meta?.SourceFile ? `${meta.SourceFile} (Đã đồng bộ CSDL)` : "CSDL đồng bộ thẻ",
        courseHang: meta?.CourseHang ? normalizeCardHang(meta.CourseHang) : "",
        students: rowsRes.recordset.map((r: any, idx: number) => ({
          maDangKy: String(r.MaDK || "").trim(),
          hoTen: String(r.HoTen || "").trim().toUpperCase(),
          cccd: String(r.CCCD || "").trim(),
          ngaySinh: String(r.NgaySinh || "").trim(),
          hang: normalizeCardHang(r.Hang || meta?.CourseHang || "", ""),
          stt: Number(r.SoTT) > 0 ? Number(r.SoTT) : idx + 1,
        })),
      };
    }
  }

  return { sourceFile: null, courseHang: "", students: [] };
}

async function queryStudentsByMaDkStems(
  pool: sql.ConnectionPool,
  stemsUpper: string[]
): Promise<Map<string, LookupStudentRecord>> {
  const map = new Map<string, LookupStudentRecord>();
  const unique = Array.from(new Set(stemsUpper.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return map;

  await ensureTrainingCardTables(pool);

  const CHUNK = 60;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    const req1 = pool.request();
    const paramsList = slice.map((val, idx) => {
      req1.input(`k${idx}`, sql.NVarChar(80), val);
      return `@k${idx}`;
    });

    // 1. Tra trong App_TrainingCard_StudentMap (toàn hệ thống)
    const mapRes = await req1.query(`
      SELECT MaDK, SoTT, HoTen, ISNULL(CCCD, N'') AS CCCD, ISNULL(NgaySinh, N'') AS NgaySinh, ISNULL(Hang, N'') AS Hang
      FROM dbo.App_TrainingCard_StudentMap
      WHERE UPPER(LTRIM(RTRIM(MaDK))) IN (${paramsList.join(",")})
    `);
    for (const r of mapRes.recordset) {
      const key = String(r.MaDK || "").trim().toUpperCase();
      const name = String(r.HoTen || "").trim().toUpperCase();
      if (key && name && !isRegistrationCodeLike(name)) {
        map.set(key, {
          maDangKy: String(r.MaDK || "").trim(),
          hoTen: name,
          cccd: String(r.CCCD || "").trim(),
          ngaySinh: String(r.NgaySinh || "").trim(),
          hang: r.Hang ? normalizeCardHang(r.Hang, "") : "",
          stt: Number(r.SoTT) || 0,
        });
      }
    }

    // 2. Tra trong App_HocVien_V2 theo MaDK (kể cả khi khóa đang mang mã nội bộ DK26_...)
    const req2 = pool.request();
    slice.forEach((val, idx) => req2.input(`k${idx}`, sql.NVarChar(80), val));
    const hvRes = await req2.query(`
      SELECT
        LTRIM(RTRIM(MaDK)) AS MaDK,
        LTRIM(RTRIM(HoTen)) AS HoTen,
        ISNULL(LTRIM(RTRIM(CCCD)), N'') AS CCCD,
        ISNULL(LTRIM(RTRIM(NgaySinh)), N'') AS NgaySinh,
        ISNULL(LTRIM(RTRIM(HangDangKy)), N'') AS HangDangKy
      FROM dbo.App_HocVien_V2
      WHERE UPPER(LTRIM(RTRIM(MaDK))) IN (${paramsList.join(",")})
    `);
    for (const r of hvRes.recordset) {
      const key = String(r.MaDK || "").trim().toUpperCase();
      const name = String(r.HoTen || "").trim().toUpperCase();
      if (key && name && !isRegistrationCodeLike(name) && !map.has(key)) {
        map.set(key, {
          maDangKy: String(r.MaDK || "").trim(),
          hoTen: name,
          cccd: String(r.CCCD || "").trim(),
          ngaySinh: String(r.NgaySinh || "").trim(),
          hang: r.HangDangKy ? normalizeCardHang(r.HangDangKy, "") : "",
          stt: 0,
        });
      }
    }
  }

  return map;
}

function matchesXmlCourseCode(fileNameUpper: string, targetCodesUpper: string[]): boolean {
  if (!fileNameUpper.endsWith(".XML")) return false;
  if (
    fileNameUpper === "CLOSEDXML.XML" ||
    fileNameUpper === "LOG4NET.XML" ||
    fileNameUpper === "SPIRE.DATAEXPORT.XML"
  ) {
    return false;
  }
  for (const code of targetCodesUpper) {
    if (!code) continue;
    let searchFrom = 0;
    while (searchFrom < fileNameUpper.length) {
      const idx = fileNameUpper.indexOf(code, searchFrom);
      if (idx === -1) break;
      const prevChar = idx > 0 ? fileNameUpper[idx - 1] : "";
      const nextChar = fileNameUpper[idx + code.length] || "";
      if (!/[0-9A-Z]/.test(prevChar) && !/[0-9A-Z]/.test(nextChar)) {
        return true;
      }
      searchFrom = idx + 1;
    }
  }
  return false;
}

function shouldSkipXmlSubdir(dirName: string, isMoto = false): boolean {
  const up = dirName.trim().toUpperCase();
  if (!up || up.startsWith(".") || up.startsWith("#") || up === "@EADIR") return true;
  if (isMoto) {
    return up === "OTO" || up === "Ô TÔ" || up === "DKKH_OTO";
  }
  if (
    up === "MOTO" ||
    up === "MÔ TÔ" ||
    up === "XE MÁY" ||
    up === "XE MAY" ||
    up === "A" ||
    up === "A1" ||
    up.includes("MOTO") ||
    up.includes("MÔ TÔ") ||
    up.includes("XE MÁY")
  ) {
    return true;
  }
  return false;
}

async function readCourseCodeAliasesFromNas(sftp: any, backupRoot: string): Promise<Map<string, string>> {
  // Ánh xạ TenKhoa nội bộ (VD: "B01_K23", "A1_K10") -> Mã Sở FPT trên NAS (VD: "79106K260035")
  // dựa theo tên file trong "1. HỒ SƠ MỚI/3. BÁO CÁO MỞ KHÓA/..."
  const aliasMap = new Map<string, string>();
  for (const relDir of BAO_CAO_MO_KHOA_DIRS) {
    try {
      const dir = path.posix.join(backupRoot, relDir);
      if ((await sftp.exists(dir)) === "d") {
        const items = await sftp.list(dir);
        for (const item of items) {
          if (item.type !== "-" || item.name.includes("Copy")) continue;
          const m = item.name.match(/(\d{5}K\d{2}[A-Z0-9]+)\s*\(([^)]+)\)/i);
          if (m) {
            const fptCode = m[1].trim();
            const tenKhoaAlias = m[2].trim().toUpperCase();
            if (fptCode && tenKhoaAlias && !aliasMap.has(tenKhoaAlias)) {
              aliasMap.set(tenKhoaAlias, fptCode);
            }
          }
        }
      }
    } catch {
      // Bỏ qua nếu thư mục không tồn tại
    }
  }
  return aliasMap;
}

async function findBestXmlOnNas(params: {
  sftp: any;
  backupRoot: string;
  anhFolderRemote: string | null;
  targetCodes: string[];
  isMoto?: boolean;
}): Promise<{ remotePath: string; relLabel: string } | null> {
  const targetCodesUpper = Array.from(
    new Set(params.targetCodes.map((c) => String(c || "").trim().toUpperCase()).filter(Boolean))
  );
  if (targetCodesUpper.length === 0) return null;

  let best: { remotePath: string; relLabel: string; priority: number; mtime: number } | null = null;

  const considerFile = (remotePath: string, relLabel: string, priority: number, mtime: number) => {
    if (
      !best ||
      priority < best.priority ||
      (priority === best.priority && mtime >= best.mtime)
    ) {
      best = { remotePath, relLabel, priority, mtime };
    }
  };

  // Ưu tiên 0: Tệp .xml nằm ngay trong thư mục ANH_CM/<mã_khóa> (nếu có)
  if (params.anhFolderRemote) {
    try {
      const anhItems = await params.sftp.list(params.anhFolderRemote);
      for (const item of anhItems) {
        if (item.type === "-" && item.name.toLowerCase().endsWith(".xml")) {
          considerFile(
            path.posix.join(params.anhFolderRemote, item.name),
            `${ANH_CM_REL_DIR}/${path.posix.basename(params.anhFolderRemote)}/${item.name}`,
            0,
            item.modifyTime || 0
          );
        }
      }
    } catch {
      // ignore
    }
  }

  // Duyệt các thư mục BC1 / DKKH / BC2 (bao gồm cả các thư mục con cấp 1, cấp 2 như DKKH_OTO, 27.11.2026...)
  const walkDir = async (relDir: string, depth: number, maxDepth: number, priority: number) => {
    const fullDir = path.posix.join(params.backupRoot, relDir);
    let items: any[];
    try {
      items = await params.sftp.list(fullDir);
    } catch {
      return;
    }

    for (const item of items) {
      if (item.type === "-" && item.name.toLowerCase().endsWith(".xml")) {
        const upName = item.name.toUpperCase();
        if (matchesXmlCourseCode(upName, targetCodesUpper)) {
          // Ưu tiên file DKKH_ / BC1_ cao hơn BC2_ nếu nằm cùng thư mục
          const effectivePriority =
            upName.startsWith("DKKH_") || upName.startsWith("BC1_")
              ? priority
              : priority + 1;
          considerFile(
            path.posix.join(fullDir, item.name),
            `${relDir}/${item.name}`,
            effectivePriority,
            item.modifyTime || 0
          );
        }
      }
    }

    if (depth < maxDepth) {
      for (const item of items) {
        if (item.type === "d" && !shouldSkipXmlSubdir(item.name, Boolean(params.isMoto))) {
          await walkDir(`${relDir}/${item.name}`, depth + 1, maxDepth, priority);
        }
      }
    }
  };

  const xmlDirs = getBc1XmlDirs(Boolean(params.isMoto));
  for (const cfg of xmlDirs) {
    // Nếu đã tìm thấy đúng file BC1/DKKH chuẩn (priority <= 1), dừng sớm để tối ưu tốc độ
    if (best && (best as { priority: number }).priority <= 1 && cfg.priority > 2) {
      break;
    }
    await walkDir(cfg.dir, 0, cfg.maxDepth, cfg.priority);
  }

  return best ? { remotePath: (best as any).remotePath, relLabel: (best as any).relLabel } : null;
}

async function findBestStudentExcelOnNas(params: {
  sftp: any;
  backupRoot: string;
  anhFolderRemote: string | null;
  targetCodes: string[];
}): Promise<{ remotePath: string; relLabel: string } | null> {
  const codesUpper = Array.from(
    new Set(
      params.targetCodes
        .map((c) => String(c || "").trim().toUpperCase().replace(/^DK\d+_/, ""))
        .concat(params.targetCodes.map((c) => String(c || "").trim().toUpperCase()))
        .filter(Boolean)
    )
  );
  if (codesUpper.length === 0) return null;

  // 1. Kiểm tra file .xls / .xlsx nằm ngay trong thư mục ANH_CM/<mã_khóa>
  if (params.anhFolderRemote) {
    try {
      const items = await params.sftp.list(params.anhFolderRemote);
      for (const item of items) {
        const lower = item.name.toLowerCase();
        if (item.type === "-" && (lower.endsWith(".xls") || lower.endsWith(".xlsx") || lower.endsWith(".csv"))) {
          return {
            remotePath: path.posix.join(params.anhFolderRemote, item.name),
            relLabel: `${ANH_CM_REL_DIR}/${path.posix.basename(params.anhFolderRemote)}/${item.name}`,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  // 2. Kiểm tra trong "1. HỒ SƠ MỚI/9. DANH SÁCH" và "KẾT XUẤT DANH SÁCH HỌC VIÊN/OTO"
  let best: { remotePath: string; relLabel: string; mtime: number } | null = null;
  for (const relDir of STUDENT_EXCEL_DIRS) {
    const fullDir = path.posix.join(params.backupRoot, relDir);
    try {
      if ((await params.sftp.exists(fullDir)) !== "d") continue;
      const items = await params.sftp.list(fullDir);
      for (const item of items) {
        if (item.type !== "-") continue;
        const ext = path.posix.extname(item.name).toLowerCase();
        if (![".xls", ".xlsx", ".csv"].includes(ext)) continue;
        const stemUp = item.name.slice(0, -ext.length).trim().toUpperCase();
        const matched = codesUpper.some(
          (code) =>
            stemUp === code ||
            stemUp.replace(/[-_\s]/g, "") === code.replace(/[-_\s]/g, "")
        );
        if (matched) {
          const mtime = item.modifyTime || 0;
          if (!best || mtime >= best.mtime) {
            best = {
              remotePath: path.posix.join(fullDir, item.name),
              relLabel: `${relDir}/${item.name}`,
              mtime,
            };
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return best ? { remotePath: best.remotePath, relLabel: best.relLabel } : null;
}

function normalizePersonKey(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

export async function listCoursesForTrainingCards(): Promise<{
  courses: TrainingCardCourseOption[];
  nasOnlyFolders: string[];
  nasFolderItems: TrainingCardNasFolderOption[];
  nasOnline: boolean;
  nasError?: string;
}> {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureTrainingCardTables(pool);
  const [dbRes, metaRes] = await Promise.all([
    pool.request().query(`
      SELECT
        LTRIM(RTRIM(MaKhoa)) as MaKhoa,
        ISNULL(LTRIM(RTRIM(TenKhoa)), LTRIM(RTRIM(MaKhoa))) as TenKhoa,
        ISNULL(LTRIM(RTRIM(Hang)), N'') as Hang,
        ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') as TrungTam,
        ISNULL(LTRIM(RTRIM(TinhTrang)), N'') as TinhTrang,
        ISNULL(LTRIM(RTRIM(NgayKhaiGiang)), N'') as NgayKhaiGiang
      FROM App_Khoa
      WHERE LTRIM(RTRIM(MaKhoa)) != N'79106K26B00XX'
      ORDER BY Id DESC
    `),
    pool.request().query(`
      SELECT
        LTRIM(RTRIM(NasFolderCode)) AS NasFolderCode,
        ISNULL(LTRIM(RTRIM(MaKhoa)), N'') AS MaKhoa,
        ISNULL(LTRIM(RTRIM(TenKhoa)), N'') AS TenKhoa,
        ISNULL(LTRIM(RTRIM(CourseHang)), N'') AS CourseHang,
        StudentCount
      FROM dbo.App_TrainingCard_XmlMeta
      ORDER BY UpdatedAt DESC
    `),
  ]);

  const nasFoldersSet = new Set<string>();
  const nasFoldersByUpper = new Map<string, string>();
  let aliasByTenKhoa = new Map<string, string>();
  let nasOnline = false;
  let nasError: string | undefined;

  try {
    const backupRoot = getBackupRootRemote();
    const anhCmRemote = path.posix.join(backupRoot, ANH_CM_REL_DIR);
    await withPooledNasSftp(async (sftp) => {
      const exists = await sftp.exists(anhCmRemote);
      if (exists === "d") {
        const list = await sftp.list(anhCmRemote);
        for (const item of list) {
          if (item.type === "d" && item.name && !item.name.startsWith(".") && !item.name.startsWith("#")) {
            const clean = item.name.trim();
            nasFoldersSet.add(clean);
            nasFoldersByUpper.set(clean.toUpperCase(), clean);
          }
        }
      }
      aliasByTenKhoa = await readCourseCodeAliasesFromNas(sftp, backupRoot);
    });
    nasOnline = true;
  } catch (err: any) {
    nasError = err?.message || "Không thể kết nối tới thư mục ANH_CM trên NAS.";
  }

  // Bổ sung ánh xạ đã lưu từ các lần Nạp File Học Viên (.xls/.xlsx) / XML vào CSDL
  const metaFolderByKey = new Map<string, string>();
  for (const m of metaRes.recordset) {
    const folderUp = String(m.NasFolderCode || "").trim().toUpperCase();
    const actualNasFolder = nasFoldersByUpper.get(folderUp);
    if (!actualNasFolder) continue;
    const mkUp = String(m.MaKhoa || "").trim().toUpperCase();
    const tkUp = String(m.TenKhoa || "").trim().toUpperCase();
    if (mkUp && !metaFolderByKey.has(mkUp)) metaFolderByKey.set(mkUp, actualNasFolder);
    if (tkUp && !metaFolderByKey.has(tkUp)) metaFolderByKey.set(tkUp, actualNasFolder);
  }

  const referencedFolders = new Set<string>();
  const existingCourseCodesUpper = new Set<string>();
  const courses: TrainingCardCourseOption[] = [];

  for (const r of dbRes.recordset) {
    const maKhoa = String(r.MaKhoa || "").trim();
    const tenKhoa = String(r.TenKhoa || maKhoa);
    existingCourseCodesUpper.add(maKhoa.toUpperCase());
    existingCourseCodesUpper.add(tenKhoa.trim().toUpperCase());
    const isMoto = isMotoCardCourseOrFolder(r.Hang, maKhoa, tenKhoa);
    const aliasFpt =
      aliasByTenKhoa.get(tenKhoa.trim().toUpperCase()) ||
      metaFolderByKey.get(maKhoa.toUpperCase()) ||
      metaFolderByKey.get(tenKhoa.trim().toUpperCase());
    const candidates = Array.from(
      new Set([
        ...getNasFolderCandidates(maKhoa),
        ...(aliasFpt ? getNasFolderCandidates(aliasFpt) : []),
      ])
    );

    const matchedNasFolder = candidates
      .map((cand) => nasFoldersByUpper.get(cand.toUpperCase()) || (nasFoldersSet.has(cand) ? cand : ""))
      .find(Boolean);
    const hasNasFolder = Boolean(matchedNasFolder);
    const nasFolderCode = matchedNasFolder || extractBaseNasCourseCode(maKhoa);
    if (matchedNasFolder) {
      referencedFolders.add(matchedNasFolder);
    }
    courses.push({
      maKhoa,
      tenKhoa,
      nasFolderCode,
      hang: inferDefaultCourseHang(r.Hang, maKhoa, tenKhoa, isMoto),
      isMoto,
      trungTam: String(r.TrungTam || "Đại Phát"),
      tinhTrang: String(r.TinhTrang || ""),
      ngayKhaiGiang: String(r.NgayKhaiGiang || ""),
      hasNasFolder,
    });
  }

  // Hiển thị cả các khóa mới nạp từ File Excel (đã có thư mục ANH_CM trên NAS nhưng chưa tạo dòng trong App_Khoa, VD: B1_K24 -> 79106K260039)
  for (const m of metaRes.recordset) {
    const folderUp = String(m.NasFolderCode || "").trim().toUpperCase();
    const actualNasFolder = nasFoldersByUpper.get(folderUp);
    if (!actualNasFolder || referencedFolders.has(actualNasFolder)) continue;
    if (existingCourseCodesUpper.has(actualNasFolder.toUpperCase())) continue;

    const rawLabel = String(m.TenKhoa || m.MaKhoa || actualNasFolder).trim();
    const displayTen =
      rawLabel && rawLabel.toUpperCase() !== actualNasFolder.toUpperCase()
        ? `${rawLabel} (${actualNasFolder})`
        : actualNasFolder;
    const isMoto = isMotoCardCourseOrFolder(m.CourseHang, actualNasFolder, rawLabel);
    referencedFolders.add(actualNasFolder);
    existingCourseCodesUpper.add(actualNasFolder.toUpperCase());

    courses.push({
      maKhoa: actualNasFolder,
      tenKhoa: displayTen,
      nasFolderCode: actualNasFolder,
      hang: inferDefaultCourseHang(m.CourseHang, actualNasFolder, rawLabel, isMoto),
      isMoto,
      trungTam: actualNasFolder.startsWith("79029") ? "Tiến Thành" : "Đại Phát",
      tinhTrang: "Đã đồng bộ File HV",
      ngayKhaiGiang: "",
      hasNasFolder: true,
    });
  }

  // Ưu tiên đẩy các khóa có sẵn thư mục ảnh trên NAS lên đầu danh sách
  courses.sort((a, b) => {
    if (a.hasNasFolder !== b.hasNasFolder) return a.hasNasFolder ? -1 : 1;
    return b.maKhoa.localeCompare(a.maKhoa, "vi", { numeric: true });
  });

  const nonSystemFolders = Array.from(nasFoldersSet).filter(
    (name) =>
      !referencedFolders.has(name) &&
      !["BÁO CÁO 2", "GIAOVIEN", "KẾT XUẤT BC2", "KQSH", "XETAP"].includes(name.toUpperCase())
  );
  nonSystemFolders.sort((a, b) => b.localeCompare(a, "vi", { numeric: true }));

  const nasFolderItems: TrainingCardNasFolderOption[] = nonSystemFolders.map((name) => ({
    name,
    isMoto: isMotoCardCourseOrFolder("", name, ""),
  }));

  return {
    courses,
    nasOnlyFolders: nonSystemFolders,
    nasFolderItems,
    nasOnline,
    nasError,
  };
}

const SYSTEM_ANH_CM_FOLDERS = new Set([
  "BÁO CÁO 2",
  "GIAOVIEN",
  "KẾT XUẤT BC2",
  "KQSH",
  "XETAP",
]);

function populatePhotoMapFromFiles(
  targetMap: Map<string, { fileName: string; ext: string; remoteFile: string }>,
  candRemote: string,
  files: any[]
) {
  targetMap.clear();
  for (const f of files) {
    if (f.type !== "-") continue;
    const ext = path.posix.extname(f.name).toLowerCase();
    if (![".jp2", ".j2k", ".jpg", ".jpeg", ".png"].includes(ext)) continue;
    const stem = f.name.slice(0, -ext.length).trim();
    targetMap.set(stem.toUpperCase(), {
      fileName: f.name,
      ext,
      remoteFile: path.posix.join(candRemote, f.name),
    });
  }
}

function findPhotoEntryByStem(
  photoMap: Map<string, { fileName: string; ext: string; remoteFile: string }>,
  rawStem: string
) {
  const up = String(rawStem || "").trim().toUpperCase();
  if (!up) return undefined;
  return (
    photoMap.get(up) ||
    photoMap.get(normalizePhotoStem(up)) ||
    photoMap.get(up.replace(/-/g, "_"))
  );
}

async function autoDiscoverNasFolderByMaDks(params: {
  sftp: any;
  anhCmRemote: string;
  maDkList: string[];
}): Promise<{
  folderName: string;
  folderRemote: string;
  files: any[];
  matchedCount: number;
  allDirsSorted: Array<{ name: string; modifyTime: number }>;
} | null> {
  const normTargets = new Set(
    params.maDkList.map((m) => normalizePhotoStem(m)).filter(Boolean)
  );
  if (normTargets.size === 0) return null;

  let rootList: any[] = [];
  try {
    rootList = await params.sftp.list(params.anhCmRemote);
  } catch {
    return null;
  }

  const csdtPrefixes = new Set<string>();
  for (const m of normTargets) {
    const pm = m.match(/^(\d{5})-/);
    if (pm?.[1]) csdtPrefixes.add(pm[1]);
  }

  const dirs = rootList
    .filter(
      (item: any) =>
        item.type === "d" &&
        item.name &&
        !item.name.startsWith(".") &&
        !item.name.startsWith("#") &&
        !SYSTEM_ANH_CM_FOLDERS.has(item.name.trim().toUpperCase())
    )
    .map((item: any) => ({
      name: item.name.trim(),
      modifyTime: Number(item.modifyTime) || 0,
    }));

  dirs.sort((a, b) => {
    const aPref =
      csdtPrefixes.size > 0 &&
      Array.from(csdtPrefixes).some((p) => a.name.toUpperCase().startsWith(p))
        ? 1
        : 0;
    const bPref =
      csdtPrefixes.size > 0 &&
      Array.from(csdtPrefixes).some((p) => b.name.toUpperCase().startsWith(p))
        ? 1
        : 0;
    if (aPref !== bPref) return bPref - aPref;
    return b.modifyTime - a.modifyTime;
  });

  const maxScan = Math.min(dirs.length, 90);
  const strongThreshold = Math.max(
    1,
    Math.min(Math.ceil(normTargets.size * 0.45), Math.max(3, Math.floor(normTargets.size * 0.6)))
  );

  let best: {
    folderName: string;
    folderRemote: string;
    files: any[];
    matchedCount: number;
  } | null = null;

  const BATCH = 6;
  for (let i = 0; i < maxScan; i += BATCH) {
    const slice = dirs.slice(i, i + BATCH);
    const batchResults = await Promise.all(
      slice.map(async (d) => {
        const folderRemote = path.posix.join(params.anhCmRemote, d.name);
        try {
          const files = await params.sftp.list(folderRemote);
          let hits = 0;
          for (const f of files) {
            if (f.type !== "-") continue;
            const ext = path.posix.extname(f.name).toLowerCase();
            if (![".jp2", ".j2k", ".jpg", ".jpeg", ".png"].includes(ext)) continue;
            const stemNorm = normalizePhotoStem(f.name.slice(0, -ext.length));
            if (normTargets.has(stemNorm)) hits++;
          }
          return { folderName: d.name, folderRemote, files, matchedCount: hits };
        } catch {
          return null;
        }
      })
    );

    for (const r of batchResults) {
      if (!r || r.matchedCount === 0) continue;
      if (!best || r.matchedCount > best.matchedCount) {
        best = r;
      }
    }

    if (best && best.matchedCount >= strongThreshold) {
      break;
    }
  }

  return best ? { ...best, allDirsSorted: dirs } : null;
}

export async function prepareCourseTrainingCards(params: {
  maKhoa: string;
  forceRefresh?: boolean;
  uploadedXmlText?: string;
  uploadedStudentFile?: {
    buffer: Buffer;
    fileName: string;
  };
}): Promise<PreparedCourseCardsResult> {
  const rawInput = String(params.maKhoa || "").trim();
  const hasUploadedSource = Boolean(params.uploadedStudentFile || params.uploadedXmlText);
  if (!rawInput && !hasUploadedSource) {
    throw new Error("Vui lòng chọn khóa học hoặc nạp File Học Viên (.xls/.xlsx) cần tạo thẻ.");
  }

  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureTrainingCardTables(pool);

  const fileHints = inferCourseHintsFromFileName(params.uploadedStudentFile?.fileName);
  let xmlText = params.uploadedXmlText || "";
  const preParsedXml = xmlText ? parseBc1XmlContent(xmlText) : null;
  let parsedStudentFile = params.uploadedStudentFile
    ? parseStudentListFileBuffer(
        params.uploadedStudentFile.buffer,
        fileHints.hangHint || ""
      )
    : null;

  // Xây dựng danh sách mã ứng viên để ánh xạ về đúng khóa trong App_Khoa (hỗ trợ cả khi nạp trực tiếp từ nút ngoài chưa chọn khóa)
  const lookupCodes = Array.from(
    new Set(
      [
        rawInput,
        ...(rawInput ? [] : [parsedStudentFile?.maKhoaHoc || "", preParsedXml?.maKhoaHoc || ""]),
        ...(rawInput ? [] : fileHints.candidates),
      ]
        .map((s) => String(s || "").trim())
        .filter(Boolean)
    )
  );

  let courseRow: any = null;
  for (const codeCand of lookupCodes) {
    const courseRes = await pool
      .request()
      .input("InputCode", sql.NVarChar(100), codeCand)
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(MaKhoa)) as MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(TenKhoa)), N''), LTRIM(RTRIM(MaKhoa))) as TenKhoa,
          ISNULL(LTRIM(RTRIM(Hang)), N'') as Hang,
          ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') as TrungTam
        FROM App_Khoa
        WHERE LTRIM(RTRIM(MaKhoa)) = @InputCode
           OR LTRIM(RTRIM(TenKhoa)) = @InputCode
        ORDER BY
          CASE WHEN LTRIM(RTRIM(MaKhoa)) = @InputCode THEN 0 ELSE 1 END ASC,
          CASE WHEN LTRIM(RTRIM(MaKhoa)) LIKE N'79%' THEN 0 ELSE 1 END ASC,
          Id DESC
      `);
    if (courseRes.recordset[0]) {
      courseRow = courseRes.recordset[0];
      break;
    }
  }

  // Nếu nạp file từ nút ngoài và tên file chưa khớp trực tiếp App_Khoa -> thử đối chiếu theo CCCD trong App_HocVien_V2
  const sourceStudentsForMatch =
    parsedStudentFile?.students || preParsedXml?.students || [];
  if (!courseRow && !rawInput && sourceStudentsForMatch.length > 0) {
    const sampleCccds = Array.from(
      new Set(
        sourceStudentsForMatch
          .map((s) => String(s.cccd || "").trim())
          .filter((c) => c.length >= 9)
      )
    ).slice(0, 30);
    if (sampleCccds.length >= 3) {
      const hintIsMoto = isMotoCardCourseOrFolder(
        fileHints.hangHint || parsedStudentFile?.courseHang || preParsedXml?.courseHang,
        fileHints.cleanTitle,
        fileHints.cleanTitle
      );
      const reqHv = pool.request();
      const cccdParams = sampleCccds.map((val, idx) => {
        reqHv.input(`c${idx}`, sql.NVarChar(40), val);
        return `@c${idx}`;
      });
      const hvScope = hintIsMoto
        ? "UPPER(ISNULL(LTRIM(RTRIM(h.HangDangKy)), N'')) LIKE N'A%'"
        : "UPPER(ISNULL(LTRIM(RTRIM(h.HangDangKy)), N'')) NOT LIKE N'A%'";
      const hvCourseRes = await reqHv.query(`
        SELECT TOP 1
          LTRIM(RTRIM(k.MaKhoa)) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(k.MaKhoa))) AS TenKhoa,
          ISNULL(LTRIM(RTRIM(k.Hang)), N'') AS Hang,
          ISNULL(LTRIM(RTRIM(k.TrungTam)), N'Đại Phát') AS TrungTam,
          COUNT(*) AS HitCount
        FROM dbo.App_HocVien_V2 h
        INNER JOIN dbo.App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        WHERE LTRIM(RTRIM(h.CCCD)) IN (${cccdParams.join(",")})
          AND LTRIM(RTRIM(h.MaKhoa)) <> N'HANG_CHO'
          AND ${hvScope}
        GROUP BY k.MaKhoa, k.TenKhoa, k.Hang, k.TrungTam, k.Id
        HAVING COUNT(*) >= 3
        ORDER BY COUNT(*) DESC, k.Id DESC
      `);
      if (hvCourseRes.recordset[0]) {
        courseRow = hvCourseRes.recordset[0];
      }
    }
  }

  let maKhoa = courseRow
    ? String(courseRow.MaKhoa).trim()
    : rawInput ||
      parsedStudentFile?.maKhoaHoc ||
      preParsedXml?.maKhoaHoc ||
      fileHints.cleanTitle ||
      "KHOA_MOI";
  let tenKhoa = courseRow
    ? String(courseRow.TenKhoa)
    : fileHints.cleanTitle || maKhoa;
  let trungTam = courseRow
    ? String(courseRow.TrungTam || "Đại Phát")
    : maKhoa.startsWith("79029")
      ? "Tiến Thành"
      : "Đại Phát";
  let isMotoCourse = isMotoCardCourseOrFolder(
    courseRow?.Hang || fileHints.hangHint || parsedStudentFile?.courseHang || preParsedXml?.courseHang,
    maKhoa,
    tenKhoa
  );
  const dbCourseHang = courseRow?.Hang
    ? normalizeCardHang(courseRow.Hang, isMotoCourse ? "A1" : "B")
    : fileHints.hangHint
      ? normalizeCardHang(fileHints.hangHint, isMotoCourse ? "A1" : "B")
      : "";

  if (parsedStudentFile && dbCourseHang) {
    parsedStudentFile = parseStudentListFileBuffer(
      params.uploadedStudentFile!.buffer,
      dbCourseHang
    );
  }

  const hangFilterSql = isMotoCourse
    ? "(ISNULL(LTRIM(RTRIM(HangDangKy)), N'') = N'' OR UPPER(LTRIM(RTRIM(HangDangKy))) LIKE N'A%')"
    : "UPPER(LTRIM(RTRIM(ISNULL(HangDangKy, N'')))) NOT LIKE N'A%'";

  const dbStudentsRes = await pool
    .request()
    .input("MaKhoa", sql.NVarChar(100), maKhoa)
    .input("TenKhoa", sql.NVarChar(100), tenKhoa)
    .query(`
      SELECT
        LTRIM(RTRIM(MaDK)) as MaDK,
        LTRIM(RTRIM(HoTen)) as HoTen,
        ISNULL(LTRIM(RTRIM(CCCD)), N'') as CCCD,
        ISNULL(LTRIM(RTRIM(NgaySinh)), N'') as NgaySinh,
        ISNULL(LTRIM(RTRIM(HangDangKy)), N'') as HangDangKy
      FROM App_HocVien_V2
      WHERE (
        LTRIM(RTRIM(MaKhoa)) = @MaKhoa
        OR (@TenKhoa <> N'' AND LTRIM(RTRIM(MaKhoa)) = @TenKhoa)
      )
      AND ${hangFilterSql}
      ORDER BY HoTen ASC
    `);
  const dbStudents = dbStudentsRes.recordset;

  // Tra cứu thêm NasFolderCode đã lưu trước đó trong App_TrainingCard_XmlMeta (VD: DK26_C1_K16 -> 79106K260038)
  const savedMetaFoldersRes = await pool
    .request()
    .input("MaKhoa", sql.NVarChar(80), maKhoa)
    .input("TenKhoa", sql.NVarChar(120), tenKhoa)
    .query(`
      SELECT LTRIM(RTRIM(NasFolderCode)) AS NasFolderCode, ISNULL(LTRIM(RTRIM(TenKhoa)), N'') AS TenKhoa
      FROM dbo.App_TrainingCard_XmlMeta
      WHERE UPPER(LTRIM(RTRIM(MaKhoa))) = UPPER(@MaKhoa)
         OR (@TenKhoa <> N'' AND UPPER(LTRIM(RTRIM(TenKhoa))) = UPPER(@TenKhoa))
         OR UPPER(LTRIM(RTRIM(NasFolderCode))) = UPPER(@MaKhoa)
      ORDER BY CASE WHEN NasFolderCode LIKE N'79%' THEN 0 ELSE 1 END ASC, UpdatedAt DESC
    `);
  const savedMetaFolderCodes = savedMetaFoldersRes.recordset
    .map((r: any) => String(r.NasFolderCode || "").trim())
    .filter(Boolean);
  if (!courseRow && savedMetaFoldersRes.recordset[0]?.TenKhoa) {
    const savedTen = String(savedMetaFoldersRes.recordset[0].TenKhoa).trim();
    if (savedTen && savedTen.toUpperCase() !== maKhoa.toUpperCase()) {
      tenKhoa = savedTen;
    }
  }

  const nasCandidates = Array.from(
    new Set([
      ...savedMetaFolderCodes.flatMap((c: string) => getNasFolderCandidates(c)),
      ...getNasFolderCandidates(maKhoa),
    ])
  );
  const baseCode = extractBaseNasCourseCode(maKhoa);
  const backupRoot = getBackupRootRemote();

  // Nếu người dùng bấm Làm mới từ NAS -> xóa cache .jpg cũ của khóa này
  if (params.forceRefresh) {
    for (const cand of nasCandidates) {
      const cacheDir = path.join(JPG_CACHE_ROOT, sanitizeCacheSegment(cand));
      if (fs.existsSync(cacheDir)) {
        fs.rmSync(cacheDir, { recursive: true, force: true });
      }
    }
  }

  let resolvedNasFolder = savedMetaFolderCodes[0] || baseCode;
  let nasFolderFound = false;
  let xmlSourceFile: string | null = params.uploadedStudentFile
    ? `File HV: ${params.uploadedStudentFile.fileName}`
    : params.uploadedXmlText
      ? "XML tải lên thủ công"
      : null;

  // Map lưu thông tin file ảnh trên NAS theo stem (VD: "79106-20261106-000003")
  const nasPhotoFiles = new Map<
    string,
    { fileName: string; ext: string; remoteFile: string }
  >();

  try {
    await withPooledNasSftp(async (sftp) => {
      const anhCmRemote = path.posix.join(backupRoot, ANH_CM_REL_DIR);
      const aliasMap = await readCourseCodeAliasesFromNas(sftp, backupRoot);
      const aliasFpt =
        aliasMap.get(tenKhoa.trim().toUpperCase()) ||
        aliasMap.get(maKhoa.trim().toUpperCase()) ||
        "";
      const allCandidates = Array.from(
        new Set([
          ...nasCandidates,
          ...(aliasFpt ? getNasFolderCandidates(aliasFpt) : []),
        ])
      );

      if (params.forceRefresh) {
        for (const cand of allCandidates) {
          const cacheDir = path.join(JPG_CACHE_ROOT, sanitizeCacheSegment(cand));
          if (fs.existsSync(cacheDir)) {
            fs.rmSync(cacheDir, { recursive: true, force: true });
          }
        }
      }

      let matchedAnhRemote: string | null = null;
      // 1. Dò thư mục ảnh trong GPLX_DATA/GPLX_ANH/CSDT/ANH_CM theo Mã khóa & bí danh Báo cáo mở khóa
      for (const cand of allCandidates) {
        const candRemote = path.posix.join(anhCmRemote, cand);
        const kind = await sftp.exists(candRemote);
        if (kind === "d") {
          resolvedNasFolder = cand;
          nasFolderFound = true;
          matchedAnhRemote = candRemote;
          const files = await sftp.list(candRemote);
          populatePhotoMapFromFiles(nasPhotoFiles, candRemote, files);
          break;
        }
      }

      if (!nasFolderFound && aliasFpt) {
        resolvedNasFolder = aliasFpt;
      }

      // 1b. Tự động dò thư mục ảnh trên NAS theo danh sách Mã đăng ký (79106-...) khi khóa chưa xuất BC1 / Báo cáo mở khóa
      // hoặc khi nạp trực tiếp từ nút ngoài mà chưa chọn khóa!
      const uploadedSourceObj = parsedStudentFile || preParsedXml;
      const candidateMaDksForDiscovery = (
        uploadedSourceObj?.students.map((s) => s.maDangKy) ||
        dbStudents
          .map((s: any) => String(s.MaDK || "").trim())
          .filter((m: string) => /^\d{4,6}[-_]\d{6,8}[-_]\d{2,8}$/i.test(m))
      ).filter(Boolean);

      const initialMatchHits = uploadedSourceObj
        ? uploadedSourceObj.students.filter((st) =>
            Boolean(findPhotoEntryByStem(nasPhotoFiles, st.maDangKy))
          ).length
        : nasPhotoFiles.size;

      let cachedDirsSorted: Array<{ name: string; modifyTime: number }> | null = null;
      if (
        candidateMaDksForDiscovery.length > 0 &&
        (!nasFolderFound || (uploadedSourceObj && initialMatchHits === 0))
      ) {
        const discovered = await autoDiscoverNasFolderByMaDks({
          sftp,
          anhCmRemote,
          maDkList: candidateMaDksForDiscovery,
        });
        if (discovered && discovered.matchedCount > 0) {
          resolvedNasFolder = discovered.folderName;
          nasFolderFound = true;
          matchedAnhRemote = discovered.folderRemote;
          cachedDirsSorted = discovered.allDirsSorted;
          populatePhotoMapFromFiles(
            nasPhotoFiles,
            discovered.folderRemote,
            discovered.files
          );
          if (!courseRow && (!rawInput || maKhoa === "KHOA_MOI" || maKhoa === fileHints.cleanTitle)) {
            maKhoa = discovered.folderName;
            if (!tenKhoa || tenKhoa === "KHOA_MOI") {
              tenKhoa = fileHints.cleanTitle || discovered.folderName;
            }
            if (discovered.folderName.startsWith("79029")) {
              trungTam = "Tiến Thành";
            }
          }
        }
      }

      // 2. Nếu chưa truyền File HV hoặc XML thủ công -> tự động tìm file XML BC1/DKKH/BC2 hoặc file .xls/.xlsx DS học viên trên NAS
      if (!xmlText && !parsedStudentFile) {
        const bestMatch = await findBestXmlOnNas({
          sftp,
          backupRoot,
          anhFolderRemote: matchedAnhRemote,
          targetCodes: [resolvedNasFolder, ...allCandidates],
          isMoto: isMotoCourse,
        });

        if (bestMatch) {
          const rawBuf = await sftp.get(bestMatch.remotePath);
          const buf = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf as any);
          xmlText = decodeXmlBuffer(buf);
          xmlSourceFile = bestMatch.relLabel;
        } else {
          // Chưa có XML BC1 -> thử tìm file Excel danh sách học viên FPT (.xls / .xlsx) trên NAS
          const excelMatch = await findBestStudentExcelOnNas({
            sftp,
            backupRoot,
            anhFolderRemote: matchedAnhRemote,
            targetCodes: [resolvedNasFolder, tenKhoa, ...allCandidates],
          });
          if (excelMatch) {
            try {
              const rawExcel = await sftp.get(excelMatch.remotePath);
              const excelBuf = Buffer.isBuffer(rawExcel)
                ? rawExcel
                : Buffer.from(rawExcel as any);
              const candidateParsed = parseStudentListFileBuffer(excelBuf, dbCourseHang);
              if (candidateParsed.students.length > 0) {
                parsedStudentFile = candidateParsed;
                xmlSourceFile = excelMatch.relLabel;
              }
            } catch {
              // Bỏ qua nếu file Excel trên NAS không chứa cột Mã đăng ký
            }
          }
        }
      } else if (xmlText) {
        // Nếu người dùng nạp XML thủ công trên 1 máy -> lưu bản sao dự phòng lên NAS để chia sẻ vĩnh viễn
        try {
          const parsedUpload = parseBc1XmlContent(xmlText);
          const isMotoUpload =
            isMotoCourse ||
            isMotoCardHang(parsedUpload.courseHang) ||
            isMotoCardCourseOrFolder("", parsedUpload.maKhoaHoc, "");
          const candidateDirs = isMotoUpload
            ? ["2. KET XUAT BC1/MOTO", "9. KET XUAT BC1 MOTO MOI", "2. KET XUAT BC1/OTO"]
            : ["2. KET XUAT BC1/OTO"];
          let targetXmlDir = "";
          for (const rel of candidateDirs) {
            const full = path.posix.join(backupRoot, rel);
            if ((await sftp.exists(full)) === "d") {
              targetXmlDir = full;
              break;
            }
          }
          if (targetXmlDir) {
            const saveCode = sanitizeCacheSegment(
              parsedUpload.maKhoaHoc || resolvedNasFolder || baseCode
            );
            if (saveCode && parsedUpload.students.length > 0) {
              const backupXmlPath = path.posix.join(
                targetXmlDir,
                `DKKH_SYNC_${saveCode}.xml`
              );
              await sftp.put(Buffer.from(xmlText, "utf8"), backupXmlPath);
            }
          }
        } catch {
          // Không chặn luồng chính nếu NAS hạn chế quyền ghi ở thư mục backup
        }
      }

      // 3. Giải mã trước toàn bộ ảnh .jp2 -> .jpg cho các ảnh chưa có trong cache
      const parsedFromSource =
        parsedStudentFile || (xmlText ? parseBc1XmlContent(xmlText) : null);

      const conversionQueue: Array<{
        photoKey: string;
        remoteFile?: string;
        embeddedBase64?: string;
      }> = [];
      const queuedPhotoKeys = new Set<string>();

      if (parsedFromSource && parsedFromSource.students.length > 0) {
        const missingTransferStems = new Map<string, string>();
        for (const st of parsedFromSource.students) {
          const key = st.maDangKy.trim().toUpperCase();
          const normKey = normalizePhotoStem(st.maDangKy);
          if (!key) continue;
          const cachedJpg = getCachedJpgPath(resolvedNasFolder, st.maDangKy);
          if (fs.existsSync(cachedJpg) && fs.statSync(cachedJpg).size > 200) {
            queuedPhotoKeys.add(key);
            continue;
          }
          const nasFile = findPhotoEntryByStem(nasPhotoFiles, st.maDangKy);
          if (nasFile) {
            queuedPhotoKeys.add(key);
            conversionQueue.push({
              photoKey: st.maDangKy,
              remoteFile: nasFile.remoteFile,
            });
          } else if (st.embeddedBase64) {
            queuedPhotoKeys.add(key);
            conversionQueue.push({
              photoKey: st.maDangKy,
              embeddedBase64: st.embeddedBase64,
            });
          } else if (hasUploadedSource && /^\d{4,6}[-_]\d{6,8}[-_]\d{2,8}$/i.test(st.maDangKy)) {
            missingTransferStems.set(normKey, st.maDangKy);
          }
        }

        // Nếu khóa có vài học viên đăng ký từ đợt cũ ghép sang (ảnh .jp2 nằm ở thư mục ANH_CM đợt trước), tự động tìm bù
        if (nasFolderFound && missingTransferStems.size > 0 && missingTransferStems.size <= 10) {
          try {
            const dirsToSearch =
              cachedDirsSorted ||
              (await sftp.list(anhCmRemote))
                .filter(
                  (item: any) =>
                    item.type === "d" &&
                    item.name &&
                    !item.name.startsWith(".") &&
                    !item.name.startsWith("#") &&
                    !SYSTEM_ANH_CM_FOLDERS.has(item.name.trim().toUpperCase())
                )
                .map((item: any) => ({
                  name: item.name.trim(),
                  modifyTime: Number(item.modifyTime) || 0,
                }))
                .sort((a: any, b: any) => b.modifyTime - a.modifyTime);

            const prefixFilter = Array.from(missingTransferStems.keys())[0]?.split("-")[0] || "";
            const otherDirs = dirsToSearch
              .filter(
                (d) =>
                  d.name !== resolvedNasFolder &&
                  (!prefixFilter || d.name.toUpperCase().startsWith(prefixFilter))
              )
              .slice(0, 35);

            for (const d of otherDirs) {
              if (missingTransferStems.size === 0) break;
              const subRemote = path.posix.join(anhCmRemote, d.name);
              const subFiles = await sftp.list(subRemote).catch(() => []);
              for (const f of subFiles) {
                if (f.type !== "-") continue;
                const ext = path.posix.extname(f.name).toLowerCase();
                if (![".jp2", ".j2k", ".jpg", ".jpeg", ".png"].includes(ext)) continue;
                const stemNorm = normalizePhotoStem(f.name.slice(0, -ext.length));
                const origMdk = missingTransferStems.get(stemNorm);
                if (origMdk) {
                  const remoteFile = path.posix.join(subRemote, f.name);
                  nasPhotoFiles.set(origMdk.trim().toUpperCase(), {
                    fileName: f.name,
                    ext,
                    remoteFile,
                  });
                  queuedPhotoKeys.add(origMdk.trim().toUpperCase());
                  conversionQueue.push({
                    photoKey: origMdk,
                    remoteFile,
                  });
                  missingTransferStems.delete(stemNorm);
                }
              }
            }
          } catch {
            // ignore fallback scan errors
          }
        }
      }

      // Luôn chuyển đổi thêm các ảnh .jp2 còn lại trong thư mục khóa để sẵn sàng tra cứu
      for (const [stemKey, fInfo] of nasPhotoFiles.entries()) {
        if (queuedPhotoKeys.has(stemKey)) continue;
        const cachedJpg = getCachedJpgPath(resolvedNasFolder, stemKey);
        if (fs.existsSync(cachedJpg) && fs.statSync(cachedJpg).size > 200) {
          continue;
        }
        conversionQueue.push({
          photoKey: stemKey,
          remoteFile: fInfo.remoteFile,
        });
      }

      let convertedNewCount = 0;
      const BATCH_SIZE = 5;
      for (let i = 0; i < conversionQueue.length; i += BATCH_SIZE) {
        const batch = conversionQueue.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (job) => {
            try {
              let srcBuf: Buffer | null = null;
              if (job.remoteFile) {
                const dl = await sftp.get(job.remoteFile);
                srcBuf = Buffer.isBuffer(dl) ? dl : Buffer.from(dl as any);
              } else if (job.embeddedBase64) {
                srcBuf = Buffer.from(job.embeddedBase64, "base64");
              }
              if (!srcBuf) return;

              const jpgBuf = await convertImageBufferToJpg(srcBuf);
              const targetPath = getCachedJpgPath(resolvedNasFolder, job.photoKey);
              fs.writeFileSync(targetPath, jpgBuf);
              convertedNewCount++;
            } catch (convErr) {
              console.warn(
                `[TrainingCards] Lỗi chuyển đổi .jp2 -> .jpg cho ${job.photoKey}:`,
                convErr
              );
            }
          })
        );
      }

      (params as any).__convertedNewCount = convertedNewCount;
    });
  } catch (nasErr) {
    console.warn("[TrainingCards] Không kết nối được NAS SFTP, chuyển sang dữ liệu đồng bộ CSDL:", nasErr);
  }

  const convertedNewCount: number = (params as any).__convertedNewCount || 0;

  // 4. Tổng hợp danh sách học viên để tạo thẻ (chỉ nhận học viên Ô tô, chặn Mô tô)
  if (
    parsedStudentFile &&
    nasPhotoFiles.size > 0 &&
    parsedStudentFile.students.length > Math.max(nasPhotoFiles.size * 2, nasPhotoFiles.size + 40)
  ) {
    // Nếu người dùng tải lên 1 file Excel tổng hợp nhiều khóa, tự động lọc đúng các học viên có Mã ĐK thuộc thư mục ảnh khóa này
    const matchedSubset = parsedStudentFile.students.filter((st) =>
      nasPhotoFiles.has(st.maDangKy.trim().toUpperCase())
    );
    if (matchedSubset.length > 0) {
      parsedStudentFile = {
        ...parsedStudentFile,
        students: matchedSubset.map((st, idx) => ({ ...st, stt: idx + 1 })),
      };
    }
  }

  const parsedXml = parsedStudentFile || (xmlText ? parseBc1XmlContent(xmlText) : null);

  // Tải bảng ánh xạ đã lưu trong CSDL (hỗ trợ các máy khác khi XML từng được nạp hoặc khi NAS offline)
  const persistedCourse = await queryPersistedCourseMap(pool, [
    resolvedNasFolder,
    baseCode,
    maKhoa,
  ]);
  if (!xmlSourceFile && persistedCourse.sourceFile) {
    xmlSourceFile = persistedCourse.sourceFile;
  }

  isMotoCourse =
    isMotoCourse ||
    Boolean(parsedXml && isMotoCardHang(parsedXml.courseHang)) ||
    isMotoCardHang(persistedCourse.courseHang);

  // Lưu đồng bộ vĩnh viễn bảng ánh xạ (MaDK -> Họ tên, CCCD, Hạng) vào SQL Server để mọi máy khác đều có tên ngay
  if (parsedXml && parsedXml.students.length > 0) {
    await persistParsedStudentsToDb({
      pool,
      folderCodes: [resolvedNasFolder, baseCode, maKhoa, parsedXml.maKhoaHoc],
      maKhoa,
      tenKhoa,
      sourceFile: xmlSourceFile || "XML BC1",
      courseHang: dbCourseHang || parsedXml.courseHang,
      tenCsdt: parsedXml.tenCsdt,
      students: parsedXml.students,
      isMotoCourse,
    }).catch((e) => console.warn("[TrainingCards] Lỗi lưu đồng bộ XML vào CSDL:", e));
  }

  // Tra cứu toàn cục theo danh sách stem MaDK của ảnh (79106-...) trong cả App_TrainingCard_StudentMap & App_HocVien_V2
  const allStemCandidates = Array.from(
    new Set([
      ...Array.from(nasPhotoFiles.keys()),
      ...(parsedXml?.students.map((s) => s.maDangKy.trim().toUpperCase()) || []),
      ...persistedCourse.students.map((s) => s.maDangKy.trim().toUpperCase()),
    ])
  );
  const globalMaDkMap = await queryStudentsByMaDkStems(pool, allStemCandidates);

  // Map phụ từ dbStudents theo MaDK & CCCD để bù tên nếu XML bị rỗng trường tên
  const dbByMaDk = new Map<string, any>();
  const dbByCccd = new Map<string, any>();
  for (const s of dbStudents) {
    const mdk = String(s.MaDK || "").trim().toUpperCase();
    const cccd = String(s.CCCD || "").trim();
    if (mdk) dbByMaDk.set(mdk, s);
    if (cccd) dbByCccd.set(cccd, s);
  }

  const effectiveHang = inferDefaultCourseHang(
    dbCourseHang || parsedXml?.courseHang || persistedCourse.courseHang,
    maKhoa,
    tenKhoa,
    isMotoCourse
  );

  const resolveBestStudentName = (
    rawName: string,
    maDangKy: string,
    cccd?: string
  ): { hoTen: string; isUnresolved: boolean } => {
    const cleaned = String(rawName || "").replace(/\s+/g, " ").trim().toUpperCase();
    if (cleaned && !isRegistrationCodeLike(cleaned)) {
      return { hoTen: cleaned, isUnresolved: false };
    }
    const mdkUpper = String(maDangKy || "").trim().toUpperCase();
    const fromGlobal = mdkUpper ? globalMaDkMap.get(mdkUpper) : undefined;
    if (fromGlobal && fromGlobal.hoTen && !isRegistrationCodeLike(fromGlobal.hoTen)) {
      return { hoTen: fromGlobal.hoTen, isUnresolved: false };
    }
    const fromDbMdk = mdkUpper ? dbByMaDk.get(mdkUpper) : undefined;
    if (fromDbMdk?.HoTen && !isRegistrationCodeLike(fromDbMdk.HoTen)) {
      return {
        hoTen: String(fromDbMdk.HoTen).replace(/\s+/g, " ").trim().toUpperCase(),
        isUnresolved: false,
      };
    }
    const cleanCccd = String(cccd || "").trim();
    const fromDbCccd = cleanCccd ? dbByCccd.get(cleanCccd) : undefined;
    if (fromDbCccd?.HoTen && !isRegistrationCodeLike(fromDbCccd.HoTen)) {
      return {
        hoTen: String(fromDbCccd.HoTen).replace(/\s+/g, " ").trim().toUpperCase(),
        isUnresolved: false,
      };
    }
    return {
      hoTen: cleaned || String(maDangKy || "").trim(),
      isUnresolved: true,
    };
  };

  const usedPhotoStems = new Set<string>();
  const finalStudents: TrainingCardStudentItem[] = [];

  if (parsedXml && parsedXml.students.length > 0) {
    let xmlStudents = parsedXml.students.filter((st) =>
      isMotoCourse ? !st.hang || isMotoCardHang(st.hang) : !isMotoCardHang(st.hang)
    );
    if (xmlStudents.length === 0) {
      xmlStudents = parsedXml.students;
    }

    const isSplitCourse = maKhoa !== baseCode;
    if (isSplitCourse) {
      let filtered: ParsedXmlStudent[] = [];
      if (dbStudents.length > 0) {
        const dbCccds = new Set(
          dbStudents.map((s: any) => String(s.CCCD || "").trim()).filter(Boolean)
        );
        const dbNames = new Set(
          dbStudents.map((s: any) => normalizePersonKey(s.HoTen)).filter(Boolean)
        );
        filtered = xmlStudents.filter(
          (st) =>
            (st.cccd && dbCccds.has(st.cccd)) ||
            dbNames.has(normalizePersonKey(st.hoTen))
        );
      }
      if (filtered.length === 0 && effectiveHang) {
        filtered = xmlStudents.filter(
          (st) => normalizeCardHang(st.hang, effectiveHang) === effectiveHang
        );
      }
      if (filtered.length > 0) {
        xmlStudents = filtered;
      }
    }

    xmlStudents.forEach((st, idx) => {
      const stemUpper = st.maDangKy.trim().toUpperCase();
      usedPhotoStems.add(stemUpper);
      const nasFile = nasPhotoFiles.get(stemUpper);
      const cachedPath = getCachedJpgPath(resolvedNasFolder, st.maDangKy || stemUpper);
      const hasConvertedJpg = fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 200;

      // Cho phép lấy tên đã chỉnh tay trong App_TrainingCard_StudentMap nếu nhân viên từng sửa
      const manualOverride = globalMaDkMap.get(stemUpper);
      const resolvedName = resolveBestStudentName(
        manualOverride?.hoTen || st.hoTen,
        st.maDangKy,
        st.cccd
      );

      const photoKeyParam = st.maDangKy || stemUpper;
      finalStudents.push({
        stt: idx + 1,
        maDangKy: st.maDangKy,
        hoTen: resolvedName.hoTen,
        cccd: st.cccd,
        ngaySinh: st.ngaySinh,
        hang: dbCourseHang || manualOverride?.hang || st.hang || effectiveHang,
        hasPhoto: hasConvertedJpg,
        photoUrl: hasConvertedJpg
          ? `/api/training-cards/photo?folder=${encodeURIComponent(
            resolvedNasFolder
          )}&key=${encodeURIComponent(photoKeyParam)}`
          : null,
        sourceExt: nasFile?.ext || (st.embeddedBase64 ? ".xml-jp2" : ""),
        isUnresolvedName: resolvedName.isUnresolved,
      });
    });
  } else if (persistedCourse.students.length > 0) {
    // Khóa đã từng được nạp XML hoặc lưu đồng bộ trên CSDL -> mọi máy trạm đều lấy đúng Họ tên 100%
    persistedCourse.students.forEach((st, idx) => {
      const stemUpper = st.maDangKy.trim().toUpperCase();
      usedPhotoStems.add(stemUpper);
      const nasFile = nasPhotoFiles.get(stemUpper);
      const cachedPath = getCachedJpgPath(resolvedNasFolder, st.maDangKy || stemUpper);
      const hasConvertedJpg = fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 200;
      const resolvedName = resolveBestStudentName(st.hoTen, st.maDangKy, st.cccd);
      const photoKeyParam = st.maDangKy || stemUpper;

      finalStudents.push({
        stt: idx + 1,
        maDangKy: st.maDangKy,
        hoTen: resolvedName.hoTen,
        cccd: st.cccd,
        ngaySinh: st.ngaySinh,
        hang: dbCourseHang || st.hang || effectiveHang,
        hasPhoto: hasConvertedJpg,
        photoUrl: hasConvertedJpg
          ? `/api/training-cards/photo?folder=${encodeURIComponent(
            resolvedNasFolder
          )}&key=${encodeURIComponent(photoKeyParam)}`
          : null,
        sourceExt: nasFile?.ext || ".jpg",
        isUnresolvedName: resolvedName.isUnresolved,
      });
    });
  } else if (dbStudents.length > 0) {
    // Khóa chưa có file XML BC1 trên NAS -> hiển thị danh sách học viên từ DB và khớp theo MaDK / CCCD
    dbStudents.forEach((s: any, idx: number) => {
      const candKeys = [
        String(s.MaDK || "").trim(),
        String(s.CCCD || "").trim(),
      ].filter(Boolean);

      let matchedStem = "";
      let matchedExt = "";
      for (const ck of candKeys) {
        const up = ck.toUpperCase();
        const found = nasPhotoFiles.get(up);
        if (found) {
          matchedStem = up;
          matchedExt = found.ext;
          usedPhotoStems.add(up);
          break;
        }
      }

      const customCached = getCachedJpgPath(resolvedNasFolder, matchedStem || s.MaDK);
      const hasPhoto = Boolean(fs.existsSync(customCached) && fs.statSync(customCached).size > 200);
      const keyForUrl = matchedStem || String(s.MaDK || "").trim();
      const resolvedName = resolveBestStudentName(s.HoTen, s.MaDK, s.CCCD);

      finalStudents.push({
        stt: idx + 1,
        maDangKy: String(s.MaDK || ""),
        hoTen: resolvedName.hoTen,
        cccd: String(s.CCCD || ""),
        ngaySinh: String(s.NgaySinh || ""),
        hang: normalizeCardHang(s.HangDangKy || effectiveHang),
        hasPhoto,
        photoUrl: hasPhoto
          ? `/api/training-cards/photo?folder=${encodeURIComponent(
            resolvedNasFolder
          )}&key=${encodeURIComponent(keyForUrl)}`
          : null,
        sourceExt: matchedExt,
        isUnresolvedName: resolvedName.isUnresolved,
      });
    });
  } else if (nasPhotoFiles.size > 0) {
    // Thư mục ảnh trên NAS chưa có XML trên NAS: tra cứu MaDK toàn cục trong CSDL trước khi fallback
    const entries = Array.from(nasPhotoFiles.entries()).sort((a, b) => {
      const recA = globalMaDkMap.get(a[0]);
      const recB = globalMaDkMap.get(b[0]);
      if (recA?.stt && recB?.stt) return recA.stt - recB.stt;
      return a[0].localeCompare(b[0], "vi", { numeric: true });
    });

    let idx = 1;
    for (const [stemUpper, fInfo] of entries) {
      usedPhotoStems.add(stemUpper);
      const rawStem = fInfo.fileName.slice(0, -fInfo.ext.length);
      const cachedPath = getCachedJpgPath(resolvedNasFolder, stemUpper);
      const hasPhoto = fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 200;
      const globalMatch = globalMaDkMap.get(stemUpper);
      const resolvedName = resolveBestStudentName(
        globalMatch?.hoTen || "",
        rawStem,
        globalMatch?.cccd
      );

      finalStudents.push({
        stt: idx++,
        maDangKy: rawStem,
        hoTen: resolvedName.hoTen,
        cccd: globalMatch?.cccd || "",
        ngaySinh: globalMatch?.ngaySinh || "",
        hang: dbCourseHang || globalMatch?.hang || effectiveHang,
        hasPhoto,
        photoUrl: hasPhoto
          ? `/api/training-cards/photo?folder=${encodeURIComponent(
            resolvedNasFolder
          )}&key=${encodeURIComponent(stemUpper)}`
          : null,
        sourceExt: fInfo.ext,
        isUnresolvedName: resolvedName.isUnresolved,
      });
    }
  }

  const unmatchedPhotoFiles: string[] = [];
  for (const [stem, info] of nasPhotoFiles.entries()) {
    if (!usedPhotoStems.has(stem)) {
      unmatchedPhotoFiles.push(info.fileName);
    }
  }

  const matchedPhotoCount = finalStudents.filter((s) => s.hasPhoto).length;
  const unresolvedNameCount = finalStudents.filter(
    (s) => s.isUnresolvedName || isRegistrationCodeLike(s.hoTen)
  ).length;

  let warning: string | undefined;
  if (unresolvedNameCount > 0) {
    warning = `Khóa '${resolvedNasFolder}' đã có ${matchedPhotoCount}/${finalStudents.length} ảnh trên NAS nhưng còn ${unresolvedNameCount} thẻ đang hiển thị Mã ĐK FPT (79106-...) do chưa có BC1 trên NAS. Bạn chỉ cần bấm 'Nạp File Học Viên (.XLS/.XLSX)' hoặc 'Nạp XML BC1' 1 lần duy nhất — hệ thống sẽ ghép ảnh theo Mã ĐK và lưu đồng bộ Họ tên vào CSDL cho mọi máy khác cùng in!`;
  } else if (!nasFolderFound && !xmlSourceFile) {
    if (/^(DK|TT)\d+/i.test(maKhoa)) {
      warning = `Khóa ${tenKhoa} đang dùng mã nội bộ '${maKhoa}' (đang tuyển sinh / chưa kết xuất mã Sở 79106K... lên NAS ANH_CM). Bạn vẫn có thể in trước danh sách ${finalStudents.length} học viên từ CSDL hoặc nạp File Học Viên (.xls/.xlsx) / XML BC1 khi đã kết xuất.`;
    } else {
      warning = `Chưa tìm thấy thư mục ảnh theo mã khóa '${resolvedNasFolder}' trong GPLX_DATA/GPLX_ANH/CSDT/ANH_CM trên NAS. Bạn có thể tải ảnh .jpg bổ sung hoặc nạp File Học Viên (.xls/.xlsx) / XML Báo cáo 1 của khóa lên.`;
    }
  } else if (nasFolderFound && !xmlSourceFile && matchedPhotoCount === 0 && nasPhotoFiles.size > 0) {
    warning = `Đã tìm thấy ${nasPhotoFiles.size} ảnh .jp2 trong thư mục '${resolvedNasFolder}' trên NAS nhưng chưa khớp được với Mã ĐK học viên trong CSDL. Bạn hãy bấm 'Nạp File Học Viên (.XLS/.XLSX)' hoặc 'Nạp XML BC1' để khớp tự động 100%!`;
  }

  const isTienThanh = trungTam.toLowerCase().includes("tiến thành");
  const defaultHeaderLine1 = "SỞ XÂY DỰNG TP. HỒ CHÍ MINH";
  const defaultHeaderLine2 = isTienThanh
    ? "TRUNG TÂM GIÁO DỤC NGHỀ NGHIỆP TIẾN THÀNH"
    : "TRUNG TÂM GIÁO DỤC NGHỀ NGHIỆP ĐẠI PHÁT";

  return {
    maKhoa,
    tenKhoa,
    nasFolderCode: resolvedNasFolder,
    nasFolderPath: `${ANH_CM_REL_DIR}/${resolvedNasFolder}`,
    trungTam,
    defaultHeaderLine1,
    defaultHeaderLine2,
    hang: effectiveHang,
    isMoto: isMotoCourse,
    xmlSourceFile,
    nasFolderFound,
    totalStudents: finalStudents.length,
    matchedPhotoCount,
    convertedNewCount,
    unresolvedNameCount,
    students: finalStudents,
    unmatchedPhotoFiles,
    warning,
  };
}

export async function saveManualStudentJpg(
  folderCode: string,
  studentKey: string,
  fileBuffer: Buffer
): Promise<string> {
  const jpgBuf = await convertImageBufferToJpg(fileBuffer);
  const target = getCachedJpgPath(folderCode, studentKey);
  fs.writeFileSync(target, jpgBuf);
  return `/api/training-cards/photo?folder=${encodeURIComponent(
    folderCode
  )}&key=${encodeURIComponent(studentKey)}&v=${Date.now()}`;
}
