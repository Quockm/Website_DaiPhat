import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import JSZip from "jszip";
import sharp from "sharp";
import * as XLSX from "xlsx";
import {
  createCanvas,
  loadImage,
  registerFont,
  type CanvasRenderingContext2D,
} from "canvas";
import { jsPDF } from "jspdf";
import {
  cleanCode,
  cleanCccdWithMap,
  DEFAULT_CCCD_MERGES,
  deriveShortTrainingUnitName,
  fixDateXml,
  normalizeRank,
  stripLeadingZeros,
  type TestingPrintConfig,
} from "@/lib/testing-minutes-config";
import {
  formatVietQrAmountDisplay,
  generateQrPngBuffer,
} from "@/lib/testing-minutes-vietqr";

export interface SourceStudentRecord {
  name: string;
  cccd_raw: string;
  cccd_clean: string;
  ngay_sinh: string;
  dob: string;
  hang: string;
  rank: string;
  ndsh: string;
  hang_gplx_da_co: string;
  so_gplx_da_co: string;
  tt_xml: string;
  note: string;
  img_buffer?: Buffer | null;
}

export interface DbSbdMapEntry {
  sbd: string;
  stt: string;
  ndsh: string;
  school: string;
  dau_luat: string;
  dau_hinh: string;
  dau_duong: string;
  so_pet: string;
  hang_pet: string;
}

export interface DbQrMapEntry {
  hinh: string;
  duong: string;
  gplx: string;
}

export interface GeneratedDocsStats {
  printed_students: number;
  total_pages: number;
  total_sheets_2sided: number;
  moto_count: number;
  oto_count: number;
  printed_cccds: string[];
}

export interface GeneratedCardsStats {
  printed_students: number;
  total_pages: number;
  total_files: number;
  moto_count: number;
  oto_count: number;
  printed_cccds: string[];
}

const TEMPLATES_DIR = path.join(
  process.cwd(),
  "public",
  "templates",
  "testing-minutes"
);
const FONTS_DIR = path.join(TEMPLATES_DIR, "fonts");

let canvasFontsRegistered = false;
function ensureCanvasVietnameseFonts() {
  if (canvasFontsRegistered) return;
  canvasFontsRegistered = true;
  const defs: Array<{ file: string; family: string; weight: string }> = [
    { file: "times.ttf", family: "DP Times", weight: "normal" },
    { file: "timesbd.ttf", family: "DP Times", weight: "bold" },
    { file: "arial.ttf", family: "DP Arial", weight: "normal" },
    { file: "arialbd.ttf", family: "DP Arial", weight: "bold" },
  ];
  for (const d of defs) {
    const fp = path.join(FONTS_DIR, d.file);
    if (fs.existsSync(fp)) {
      try {
        registerFont(fp, { family: d.family, weight: d.weight });
      } catch {
        // ignore if already registered
      }
    }
  }
}

const BOLD_PLACEHOLDER_KEYS = new Set([
  "[[ten_hv]]",
  "[[hsh]]",
  "[hsh]",
  "[[sdt]]",
  "[[tt]]",
  "[[cccd]]",
  "[[SBD]]",
  "[[trungtam]]",
  "[[dau_luat]]",
  "[[so_pet]]",
  "[[So_PET]]",
  "[[SO_PET]]",
  "[[so_PET]]",
  "[[ndsh]]",
  "[[NDSH]]",
  "[ndsh]",
  "[NDSH]",
]);

function xmlEscape(val: string): string {
  return String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function xmlUnescape(val: string): string {
  return String(val || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function getTemplateForRank(rank: string, templatesDir = TEMPLATES_DIR): string {
  const rUpper = String(rank || "").toUpperCase();
  if (rUpper.includes("B")) return path.join(templatesDir, "B.docx");
  if (rUpper.includes("C")) return path.join(templatesDir, "C1.docx");
  return path.join(templatesDir, "A.docx");
}

/**
 * Chuyển đổi dữ liệu ảnh (JPEG/PNG/BMP/WebP/JP2) thành JPEG RGB chuẩn để nhúng Word & vẽ Thẻ dự thi
 */
export async function normalizePortraitToJpeg(
  rawInput: Buffer | string | null | undefined
): Promise<Buffer | null> {
  if (!rawInput) return null;
  try {
    const rawBuf =
      typeof rawInput === "string"
        ? Buffer.from(rawInput.replace(/\s+/g, ""), "base64")
        : rawInput;
    if (!rawBuf || rawBuf.length < 64) return null;

    // Kiểm tra header JPEG2000 (.jp2 / .j2k) từ phần mềm sát hạch cũ nếu có
    const isJp2 =
      (rawBuf.length > 12 &&
        rawBuf[0] === 0x00 &&
        rawBuf[1] === 0x00 &&
        rawBuf[2] === 0x00 &&
        rawBuf[3] === 0x0c &&
        rawBuf[4] === 0x6a &&
        rawBuf[5] === 0x50) ||
      (rawBuf[0] === 0xff && rawBuf[1] === 0x4f && rawBuf[2] === 0xff && rawBuf[3] === 0x51);

    if (isJp2) {
      try {
        const jp2Mod: any = await import("@li0ard/jp2");
        const decodeFn = jp2Mod.decode || jp2Mod.default?.decode;
        if (typeof decodeFn === "function") {
          const decoded = decodeFn(new Uint8Array(rawBuf));
          if (decoded?.data && decoded?.width && decoded?.height) {
            const channels = Math.max(
              1,
              Math.min(4, Math.round(decoded.data.length / (decoded.width * decoded.height)))
            ) as 1 | 2 | 3 | 4;
            return await sharp(Buffer.from(decoded.data), {
              raw: { width: decoded.width, height: decoded.height, channels },
            })
              .jpeg({ quality: 92 })
              .toBuffer();
          }
        }
      } catch {
        // fallback sharp
      }
    }

    return await sharp(rawBuf)
      .rotate()
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 92 })
      .toBuffer();
  } catch {
    return null;
  }
}

function getXmlTagValue(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(
      `<(?:[a-zA-Z0-9_]+:)?${escaped}\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${escaped}>`,
      "i"
    );
    const m = block.match(re);
    if (m && m[1] !== undefined) {
      return xmlUnescape(m[1].trim());
    }
  }
  return "";
}

/**
 * Đọc nhanh tối đa 30 mã CCCD mẫu từ file Hồ Sơ Gốc (.xml hoặc .xlsx)
 * Khớp 1:1 với _extract_sample_cccds_from_source trong main_gui.py
 */
export function extractSampleCccdsFromSourceBuffer(
  filename: string,
  buf: Buffer,
  mergeMap: Record<string, string> = DEFAULT_CCCD_MERGES
): string[] {
  const cccds: string[] = [];
  const lower = filename.toLowerCase();
  try {
    if (lower.endsWith(".xml")) {
      const text = buf.toString("utf-8");
      const re = /<(?:[a-zA-Z0-9_]+:)?SO_CMT\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?SO_CMT>/gi;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text)) !== null) {
        const c = cleanCccdWithMap(xmlUnescape(match[1]), mergeMap);
        if (c) cccds.push(c);
        if (cccds.length >= 30) break;
      }
    } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      const wb = XLSX.read(buf, { type: "buffer", sheetRows: 35, raw: false });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) return cccds;
      const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[sheetName], {
        header: 1,
        defval: "",
        raw: false,
      });
      if (rows.length < 2) return cccds;
      const headers = (rows[0] || []).map((h) => String(h || "").toUpperCase());
      const cccdCol = headers.findIndex((h) =>
        ["SO_CMT", "CCCD", "CMND"].some((k) => h.includes(k))
      );
      if (cccdCol !== -1) {
        for (let r = 1; r < rows.length && cccds.length < 30; r++) {
          const c = cleanCccdWithMap(rows[r]?.[cccdCol], mergeMap);
          if (c) cccds.push(c);
        }
      }
    }
  } catch {
    // ignore
  }
  return cccds;
}

/**
 * Phân tích file XML Hồ Sơ Gốc (BC1/BC2/DKKH) và lưu ảnh chân dung ra thư mục portraits
 * Khớp 1:1 với parse_xml_to_records trong doc_generator.py
 */
export async function parseXmlToRecords(
  xmlBuffer: Buffer,
  portraitsDir?: string
): Promise<SourceStudentRecord[]> {
  const xmlText = xmlBuffer.toString("utf-8");
  if (portraitsDir) {
    fs.mkdirSync(portraitsDir, { recursive: true });
  }

  let blocks =
    xmlText.match(
      /<(?:[a-zA-Z0-9_]+:)?NGUOI_LX\b[^>]*>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?NGUOI_LX>/gi
    ) || [];

  if (blocks.length === 0) {
    blocks =
      xmlText.match(
        /<(?:[a-zA-Z0-9_]+:)?(?:THI_SINH|HOC_VIEN)\b[^>]*>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?(?:THI_SINH|HOC_VIEN)>/gi
      ) || [];
  }

  const records: SourceStudentRecord[] = [];

  for (const block of blocks) {
    const name = getXmlTagValue(block, ["HO_VA_TEN_IN", "HO_VA_TEN"]).trim();
    if (!name) continue;

    const cccdRaw = getXmlTagValue(block, ["SO_CMT"]).trim();
    const cccdClean = cleanCode(cccdRaw);
    const ngaySinhRaw = getXmlTagValue(block, ["NGAY_SINH"]).trim();
    const dob = fixDateXml(ngaySinhRaw);
    const rank = normalizeRank(
      getXmlTagValue(block, ["HANG_DE_NGHi_SH", "HANG_DE_NGHI_SH", "HANG_GPLX"])
    );
    const hangDaCo = getXmlTagValue(block, ["HANG_GPLX_DA_CO"]).trim();
    let soDaCo = getXmlTagValue(block, ["SO_GPLX_DA_CO"]).split("|")[0].trim();
    if (soDaCo.endsWith(".0")) soDaCo = soDaCo.slice(0, -2);
    const ttXml = getXmlTagValue(block, ["TT", "STT"]).trim();
    const note = getXmlTagValue(block, ["GHI_CHU", "NOTE"]).trim();
    const anhB64 = getXmlTagValue(block, ["ANH_CHAN_DUNG"]);

    let jpgBuf: Buffer | null = null;
    if (anhB64) {
      jpgBuf = await normalizePortraitToJpeg(anhB64);
      if (jpgBuf && cccdClean && portraitsDir) {
        try {
          fs.writeFileSync(path.join(portraitsDir, `${cccdClean}.jpg`), jpgBuf);
        } catch {
          // ignore
        }
      }
    }

    records.push({
      name,
      cccd_raw: cccdRaw,
      cccd_clean: cccdClean,
      ngay_sinh: ngaySinhRaw,
      dob,
      hang: rank,
      rank,
      ndsh: "",
      hang_gplx_da_co: hangDaCo,
      so_gplx_da_co: soDaCo,
      tt_xml: ttXml,
      note,
      img_buffer: jpgBuf,
    });
  }

  return records;
}

/**
 * Trích xuất bản đồ ảnh nhúng trong sheet đầu tiên của file Excel (.xlsx)
 * Key: `${row0Based}:${col0Based}` và fallback `row:${row0Based}` -> Buffer
 */
function extractEmbeddedExcelImagesMap(excelBuffer: Buffer): Map<string, Buffer> {
  const imgMap = new Map<string, Buffer>();
  try {
    const zip = new PizZip(excelBuffer);
    const drawingFiles = Object.keys(zip.files).filter((f) =>
      /^xl\/drawings\/drawing\d+\.xml$/i.test(f)
    );

    for (const drawingPath of drawingFiles) {
      const drawingXml = zip.file(drawingPath)?.asText();
      if (!drawingXml) continue;

      const drawingBase = path.posix.basename(drawingPath);
      const relsPath = `xl/drawings/_rels/${drawingBase}.rels`;
      const relsXml = zip.file(relsPath)?.asText() || "";

      const relMap = new Map<string, string>();
      for (const rm of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
        const tag = rm[0];
        const id = tag.match(/\bId="([^"]+)"/)?.[1];
        const target = tag.match(/\bTarget="([^"]+)"/)?.[1];
        if (id && target) {
          let norm = target.replace(/^\/+/, "");
          if (norm.startsWith("../")) {
            norm = "xl/" + norm.slice(3);
          } else if (!norm.startsWith("xl/")) {
            norm = "xl/drawings/" + norm.replace(/^\.\//, "");
          }
          relMap.set(id, norm);
        }
      }

      const anchors =
        drawingXml.match(
          /<(?:[a-zA-Z0-9_]+:)?(?:oneCellAnchor|twoCellAnchor)\b[^>]*>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?(?:oneCellAnchor|twoCellAnchor)>/gi
        ) || [];

      for (const anc of anchors) {
        const fromBlock = anc.match(
          /<(?:[a-zA-Z0-9_]+:)?from\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_]+:)?from>/i
        )?.[1];
        if (!fromBlock) continue;

        const colStr = fromBlock.match(
          /<(?:[a-zA-Z0-9_]+:)?col\b[^>]*>(\d+)<\/(?:[a-zA-Z0-9_]+:)?col>/i
        )?.[1];
        const rowStr = fromBlock.match(
          /<(?:[a-zA-Z0-9_]+:)?row\b[^>]*>(\d+)<\/(?:[a-zA-Z0-9_]+:)?row>/i
        )?.[1];
        const rId = anc.match(/\br:embed="([^"]+)"/i)?.[1];

        if (rowStr !== undefined && rId) {
          const mediaPath = relMap.get(rId);
          const mediaEntry = mediaPath ? zip.file(mediaPath) : null;
          if (mediaEntry) {
            const buf = mediaEntry.asNodeBuffer();
            if (colStr !== undefined) {
              imgMap.set(`${rowStr}:${colStr}`, buf);
            }
            if (!imgMap.has(`row:${rowStr}`)) {
              imgMap.set(`row:${rowStr}`, buf);
            }
          }
        }
      }
    }
  } catch {
    // ignore if xls without ooxml zip
  }
  return imgMap;
}

/**
 * Phân tích file Excel Hồ Sơ Gốc (có ảnh nhúng ở cột V / ANH_TRONG_EXCEL)
 * Khớp 1:1 với parse_excel_to_records trong doc_generator.py
 */
export async function parseExcelToRecords(
  excelInput: Buffer | string,
  portraitsDir?: string
): Promise<SourceStudentRecord[]> {
  const excelBuf =
    typeof excelInput === "string" ? fs.readFileSync(excelInput) : excelInput;
  const baseDir =
    typeof excelInput === "string" ? path.dirname(excelInput) : null;

  if (portraitsDir) {
    fs.mkdirSync(portraitsDir, { recursive: true });
  }

  const wb = XLSX.read(excelBuf, { type: "buffer", raw: false });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];

  const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[firstSheetName], {
    header: 1,
    defval: "",
    raw: false,
  });
  if (rows.length < 2) return [];

  const headers = (rows[0] || []).map((h) => String(h || "").trim());
  const findCol = (possibleNames: string[]): number => {
    for (const p of possibleNames) {
      const pUp = p.toUpperCase();
      for (let i = 0; i < headers.length; i++) {
        if (headers[i].toUpperCase().includes(pUp)) return i;
      }
    }
    return -1;
  };

  const colName = findCol(["HO_VA_TEN_IN", "HO_VA_TEN", "HỌ VÀ TÊN"]);
  const colCccd = findCol(["SO_CMT", "CCCD"]);
  const colDob = findCol(["NGAY_SINH", "NGÀY SINH"]);
  const colRank = findCol(["HANG_DE_NGHI_SH", "HANG_GPLX", "HẠNG"]);
  const colImg = findCol(["ANH_TRONG_EXCEL", "ẢNH"]);
  const colImgPath = findCol(["DUONG_DAN_ANH", "ĐƯỜNG DẪN ẢNH"]);
  const colHangDaCo = findCol([
    "HANG_GPLX_DA_CO",
    "HẠNG GPLX ĐÃ CÓ",
    "HANG GPLX DA CO",
    "HẠNG PET",
    "HANG PET",
    "PET",
    "GHÉP",
    "GHEP",
  ]);
  const colSoDaCo = findCol([
    "SO_GPLX_DA_CO",
    "SỐ GPLX ĐÃ CÓ",
    "SO GPLX DA CO",
    "SỐ GPLX",
    "SO GPLX",
    "SỐ PET",
    "SO PET",
  ]);
  const colStt = findCol(["STT", "TT", "SỐ TT"]);
  const colNdsh = findCol(["DIENGIAI_SH", "NĐSH", "NDSH", "NỘI DUNG SH"]);

  if (colName === -1 || colCccd === -1) return [];

  const embeddedImgMap = extractEmbeddedExcelImagesMap(excelBuf);
  const records: SourceStudentRecord[] = [];

  for (let row0 = 1; row0 < rows.length; row0++) {
    const row = rows[row0] || [];
    const name = String(row[colName] || "").trim();
    if (!name || name.toLowerCase() === "nan") continue;

    const cccdRaw = String(row[colCccd] || "").trim();
    const cccdClean = cleanCode(cccdRaw);
    if (!cccdClean) continue;

    let dobRaw = colDob !== -1 ? String(row[colDob] || "").trim() : "";
    if (dobRaw.endsWith(" 00:00:00")) dobRaw = dobRaw.split(" ")[0];
    const dob = fixDateXml(dobRaw);

    let rank = colRank !== -1 ? String(row[colRank] || "").trim() : "";
    if (rank.toLowerCase() === "nan") rank = "";
    rank = normalizeRank(rank);

    let hangDaCo =
      colHangDaCo !== -1 ? String(row[colHangDaCo] || "").trim() : "";
    if (hangDaCo.toLowerCase() === "nan") hangDaCo = "";

    let soDaCo = colSoDaCo !== -1 ? String(row[colSoDaCo] || "").trim() : "";
    if (soDaCo.toLowerCase() === "nan") soDaCo = "";
    if (soDaCo.endsWith(".0")) soDaCo = soDaCo.slice(0, -2);
    if (soDaCo.includes("|")) soDaCo = soDaCo.split("|")[0].trim();

    let sttVal =
      colStt !== -1 && row[colStt]
        ? String(row[colStt]).trim()
        : String(row0);
    if (sttVal.endsWith(".0")) sttVal = sttVal.slice(0, -2);

    let ndshVal = colNdsh !== -1 ? String(row[colNdsh] || "").trim() : "";
    if (ndshVal.toLowerCase() === "nan") ndshVal = "";

    let rawImgBuf: Buffer | null = null;
    if (colImg !== -1 && embeddedImgMap.has(`${row0}:${colImg}`)) {
      rawImgBuf = embeddedImgMap.get(`${row0}:${colImg}`) || null;
    } else if (embeddedImgMap.has(`row:${row0}`)) {
      rawImgBuf = embeddedImgMap.get(`row:${row0}`) || null;
    } else if (baseDir && colImgPath !== -1 && row[colImgPath]) {
      const relImg = String(row[colImgPath]).trim();
      if (relImg && relImg.toLowerCase() !== "nan") {
        const candPath = path.join(baseDir, relImg);
        if (fs.existsSync(candPath)) {
          rawImgBuf = fs.readFileSync(candPath);
        }
      }
    }

    let jpgBuf: Buffer | null = null;
    if (rawImgBuf) {
      jpgBuf = await normalizePortraitToJpeg(rawImgBuf);
      if (jpgBuf && portraitsDir) {
        try {
          fs.writeFileSync(path.join(portraitsDir, `${cccdClean}.jpg`), jpgBuf);
        } catch {
          // ignore
        }
      }
    }

    records.push({
      name,
      cccd_raw: cccdRaw,
      cccd_clean: cccdClean,
      ngay_sinh: dobRaw,
      dob,
      hang: rank,
      rank,
      ndsh: ndshVal,
      hang_gplx_da_co: hangDaCo,
      so_gplx_da_co: soDaCo,
      tt_xml: sttVal,
      note: "",
      img_buffer: jpgBuf,
    });
  }

  return records;
}

interface CharRunStyle {
  fontName: string;
  szHalfPt: string | null;
  bold: boolean | null;
  italic: boolean | null;
  colorVal: string | null;
  underlineVal: string | null;
}

function parseRunStyle(rPrXml: string, defaultItalic: boolean | null): CharRunStyle {
  const asciiFont = rPrXml.match(/w:ascii="([^"]+)"/)?.[1];
  const sz = rPrXml.match(/<w:sz\s+w:val="(\d+)"/)?.[1] || null;
  const hasBoldOff = /<w:b\s+w:val="(?:0|false)"/i.test(rPrXml);
  const hasBoldOn = !hasBoldOff && /<w:b(?:\s|\/|>)/.test(rPrXml);
  const hasItalicOff = /<w:i\s+w:val="(?:0|false)"/i.test(rPrXml);
  const hasItalicOn = !hasItalicOff && /<w:i(?:\s|\/|>)/.test(rPrXml);
  const colorVal = rPrXml.match(/<w:color\s+w:val="([^"]+)"/)?.[1] || null;
  const underlineVal = rPrXml.match(/<w:u\s+w:val="([^"]+)"/)?.[1] || null;

  return {
    fontName: asciiFont || "Times New Roman",
    szHalfPt: sz,
    bold: hasBoldOff ? false : hasBoldOn ? true : null,
    italic: hasItalicOff ? false : hasItalicOn ? true : defaultItalic,
    colorVal,
    underlineVal,
  };
}

function buildRunXml(text: string, style: CharRunStyle): string {
  if (!text) return "";
  const lines = text.split("\n");
  const rPrParts: string[] = [
    `<w:rFonts w:ascii="${xmlEscape(style.fontName)}" w:hAnsi="${xmlEscape(
      style.fontName
    )}" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>`,
  ];
  if (style.bold === true) {
    rPrParts.push("<w:b/><w:bCs/>");
  } else if (style.bold === false) {
    rPrParts.push('<w:b w:val="0"/>');
  }
  if (style.italic === true) {
    rPrParts.push("<w:i/><w:iCs/>");
  } else if (style.italic === false) {
    rPrParts.push('<w:i w:val="0"/>');
  }
  if (style.szHalfPt) {
    rPrParts.push(
      `<w:sz w:val="${style.szHalfPt}"/><w:szCs w:val="${style.szHalfPt}"/>`
    );
  }
  if (style.colorVal) {
    rPrParts.push(`<w:color w:val="${xmlEscape(style.colorVal)}"/>`);
  }
  if (style.underlineVal) {
    rPrParts.push(`<w:u w:val="${xmlEscape(style.underlineVal)}"/>`);
  }

  const innerParts: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const seg = lines[i];
    const preserveSpace =
      seg.startsWith(" ") || seg.endsWith(" ") || seg.includes("  ")
        ? ' xml:space="preserve"'
        : "";
    innerParts.push(`<w:t${preserveSpace}>${xmlEscape(seg)}</w:t>`);
    if (i < lines.length - 1) {
      innerParts.push("<w:br/>");
    }
  }

  return `<w:r><w:rPr>${rPrParts.join("")}</w:rPr>${innerParts.join("")}</w:r>`;
}

function sameStyle(a: CharRunStyle, b: CharRunStyle): boolean {
  return (
    a.fontName === b.fontName &&
    a.szHalfPt === b.szHalfPt &&
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.colorVal === b.colorVal &&
    a.underlineVal === b.underlineVal
  );
}

/**
 * Thay thế 1 placeholder trên 1 đoạn <w:p>, bảo toàn định dạng từng ký tự
 * Khớp 1:1 với replace_text(paragraph, key, value, config) trong doc_generator.py
 */
function replaceKeyInParagraphXml(
  paraXml: string,
  key: string,
  value: string,
  config: TestingPrintConfig
): string {
  // Nếu đoạn có chứa hình vẽ (<w:drawing> / <w:pict>) và không chứa key dạng chữ thì bỏ qua để không mất hình đường kẻ
  const plainCheck = xmlUnescape(
    Array.from(paraXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
      .map((m) => m[1])
      .join("")
  );
  if (!plainCheck.includes(key)) return paraXml;

  if (/<w:drawing\b|<w:pict\b|<mc:AlternateContent\b/.test(paraXml)) {
    // Trường hợp hiếm: đoạn vừa có drawing vừa có text (ví dụ TextBox), chỉ thay bên trong các đoạn con hoặc giữ drawing
    return paraXml;
  }

  const openTagMatch = paraXml.match(/^<w:p\b[^>]*>/);
  if (!openTagMatch) return paraXml;
  const openTag = openTagMatch[0];
  const pPrXml = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "";
  const pPrHasItalic = /<w:rPr>[\s\S]*?<w:i(?:\s|\/|>)/.test(pPrXml);

  const runRegex = /<w:r\b[^>]*>[\s\S]*?<\/w:r>/g;
  const runs = paraXml.match(runRegex) || [];

  const charStyles: CharRunStyle[] = [];
  let fullText = "";
  let dominantStyle: CharRunStyle | null = null;

  for (const rXml of runs) {
    const rPr = rXml.match(/<w:rPr>[\s\S]*?<\/w:rPr>/)?.[0] || "";
    const style = parseRunStyle(rPr, pPrHasItalic ? true : null);
    const rText = xmlUnescape(
      Array.from(rXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
        .map((m) => m[1])
        .join("")
    );
    if (!dominantStyle && rText) dominantStyle = style;
    if (!rText) continue;
    fullText += rText;
    for (let c = 0; c < rText.length; c++) {
      charStyles.push(style);
    }
  }

  if (!fullText.includes(key)) return paraXml;
  const fallbackStyle: CharRunStyle = dominantStyle || {
    fontName: "Times New Roman",
    szHalfPt: null,
    bold: null,
    italic: pPrHasItalic ? true : null,
    colorVal: null,
    underlineVal: null,
  };

  const shouldBold = BOLD_PLACEHOLDER_KEYS.has(key);
  let customSzHalfPt: string | null = null;
  if (key === "[[SBD]]") {
    const pt = parseFloat(config.sbd_font_size || "12");
    if (Number.isFinite(pt)) customSzHalfPt = String(Math.round(pt * 2));
  } else if (key === "[[trungtam]]") {
    const pt = parseFloat(config.tt_font_size || "11");
    if (Number.isFinite(pt)) customSzHalfPt = String(Math.round(pt * 2));
  }

  const parts = fullText.split(key);
  const outRuns: string[] = [];
  let cursor = 0;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.length > 0) {
      const partStyles = charStyles.slice(cursor, cursor + part.length);
      let segStart = 0;
      for (let idxC = 1; idxC <= part.length; idxC++) {
        if (
          idxC === part.length ||
          !sameStyle(partStyles[idxC], partStyles[segStart])
        ) {
          const segText = part.slice(segStart, idxC);
          outRuns.push(buildRunXml(segText, partStyles[segStart] || fallbackStyle));
          segStart = idxC;
        }
      }
      cursor += part.length;
    }

    if (i < parts.length - 1) {
      const keyStyle = charStyles[cursor] || fallbackStyle;
      cursor += key.length;
      const valStyle: CharRunStyle = {
        ...keyStyle,
        fontName: keyStyle.fontName || "Times New Roman",
        bold: shouldBold ? true : keyStyle.bold,
        szHalfPt: customSzHalfPt || keyStyle.szHalfPt,
      };
      outRuns.push(buildRunXml(value ?? "", valStyle));
    }
  }

  return `${openTag}${pPrXml}${outRuns.join("")}</w:p>`;
}

function buildInlineImageDrawingXml(params: {
  relId: string;
  cx: number;
  cy: number;
  docPrId: number;
  fileName: string;
}): string {
  const { relId, cx, cy, docPrId, fileName } = params;
  return (
    `<w:drawing>` +
    `<wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="${docPrId}" name="Picture ${docPrId}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic>` +
    `<pic:nvPicPr><pic:cNvPr id="0" name="${xmlEscape(fileName)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic>` +
    `</a:graphicData></a:graphic>` +
    `</wp:inline>` +
    `</w:drawing>`
  );
}

/**
 * Thay thế toàn bộ dữ liệu + ảnh chân dung [[hinhhv]] trên XML phần thân hoặc header/footer
 */
function processXmlPartWithPlaceholders(
  xmlContent: string,
  dataMap: Record<string, string>,
  portraitRelId: string | null,
  docPrSeed: number,
  config: TestingPrintConfig
): string {
  let out = xmlContent;

  // 1. Thay thế ô bảng chứa [[hinhhv]] bằng ảnh chân dung 1.18 inch (cx=1078992, cy=1438656)
  out = out.replace(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g, (tcXml) => {
    // Bỏ qua nếu tcXml có bảng lồng bên trong để tránh nuốt bảng ngoài
    const innerWithoutFirstOpen = tcXml.slice(5);
    if (innerWithoutFirstOpen.includes("<w:tc>") || innerWithoutFirstOpen.includes("<w:tc ")) {
      return tcXml;
    }
    const plainCell = xmlUnescape(
      Array.from(tcXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
        .map((m) => m[1])
        .join("")
    );
    if (!plainCell.includes("[[hinhhv]]")) return tcXml;

    const openTc = tcXml.match(/^<w:tc\b[^>]*>/)?.[0] || "<w:tc>";
    const tcPr = tcXml.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/)?.[0] || "";
    const drawingRun = portraitRelId
      ? `<w:r>${buildInlineImageDrawingXml({
          relId: portraitRelId,
          cx: 1078992,
          cy: 1438656,
          docPrId: docPrSeed,
          fileName: "portrait.jpg",
        })}</w:r>`
      : `<w:r/>`;

    return `${openTc}${tcPr}<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${drawingRun}</w:p></w:tc>`;
  });

  // 2. Thay thế tất cả các placeholder text trong mọi đoạn <w:p>
  out = out.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paraXml) => {
    let updated = paraXml;
    for (const [k, v] of Object.entries(dataMap)) {
      updated = replaceKeyInParagraphXml(updated, k, v, config);
    }
    return updated;
  });

  return out;
}

/**
 * Xoá các đoạn <w:p> rỗng ở cuối body (sau bảng cuối cùng trên trang 1, trước <w:sectPr>) để không bị nhảy trang trắng
 * Khớp 1:1 với doc_generator.py lines 813-823
 */
function trimTrailingEmptyParagraphs(bodyInnerBeforeSectPr: string): string {
  let trimmed = bodyInnerBeforeSectPr.trimEnd();
  while (true) {
    const lastPIdx = trimmed.lastIndexOf("<w:p");
    const lastTblEnd = trimmed.lastIndexOf("</w:tbl>");
    if (lastPIdx === -1 || lastPIdx < lastTblEnd) break;
    const tail = trimmed.slice(lastPIdx);
    // Chỉ kiểm tra nếu tail đúng là 1 đoạn <w:p>...</w:p> duy nhất ở cuối
    if (!/^<w:p[\s>][\s\S]*<\/w:p>\s*$/.test(tail)) break;
    const hasDrawing = /<w:drawing\b|<w:pict\b/.test(tail);
    const plain = Array.from(tail.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
      .map((m) => m[1])
      .join("")
      .trim();
    if (!plain && !hasDrawing) {
      trimmed = trimmed.slice(0, lastPIdx).trimEnd();
      continue;
    }
    break;
  }
  return trimmed;
}

/**
 * Sinh khối OOXML cho Trang 2: MÃ QR THANH TOÁN VÀ XÁC NHẬN
 * Khớp 1:1 với doc_generator.py lines 825-967 & mẫu HOSO_133_VÕ QUỐC NHỰT_080208003610.docx
 */
function buildPage2QrXml(params: {
  name: string;
  dob: string;
  cccdRaw: string;
  sbdDisplay: string;
  ndsh: string;
  trungTamVal: string;
  ttSh?: string;
  docStt: number;
  sttQrRelId: string | null;
  paymentQrs: Array<{
    title: string;
    relId: string;
    amountStr: string;
  }>;
  dayStr: string;
  monthStr: string;
  yearNum: number;
  docPrBase: number;
}): string {
  const {
    name,
    dob,
    cccdRaw,
    sbdDisplay,
    ndsh,
    trungTamVal,
    ttSh,
    docStt,
    sttQrRelId,
    paymentQrs,
    dayStr,
    monthStr,
    yearNum,
    docPrBase,
  } = params;

  const sttDrawingXml = sttQrRelId
    ? `<w:r>${buildInlineImageDrawingXml({
        relId: sttQrRelId,
        cx: 731520, // 0.8 inch
        cy: 731520,
        docPrId: docPrBase + 1,
        fileName: "stt_qr.png",
      })}</w:r>`
    : "";

  let qrTableXml = "";
  if (paymentQrs.length > 0) {
    const rowsXml = paymentQrs.map((qr, idx) => {
      const amountPara = qr.amountStr
        ? `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:b/></w:rPr><w:t>${xmlEscape(
            `Số tiền: ${qr.amountStr}`
          )}</w:t></w:r></w:p>`
        : "";

      return (
        `<w:tr>` +
        `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="4513"/></w:tcPr>` +
        `<w:p><w:pPr><w:jc w:val="center"/></w:pPr>` +
        `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:b/></w:rPr><w:t>${xmlEscape(
          qr.title
        )}</w:t><w:br/></w:r>` +
        `<w:r>${buildInlineImageDrawingXml({
          relId: qr.relId,
          cx: 1371600, // 1.5 inch
          cy: 1371600,
          docPrId: docPrBase + 10 + idx,
          fileName: `qr_${idx + 1}.png`,
        })}</w:r>` +
        `</w:p>` +
        amountPara +
        `</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="4513"/></w:tcPr>` +
        `<w:p><w:pPr><w:jc w:val="center"/></w:pPr>` +
        `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:i/></w:rPr>` +
        `<w:t>${xmlEscape(
          `Ngày ${dayStr || "..."} tháng ${monthStr || "..."} năm ${yearNum}`
        )}</w:t><w:br/><w:br/><w:br/><w:br/></w:r>` +
        `</w:p></w:tc>` +
        `</w:tr>`
      );
    });

    qrTableXml =
      `<w:tbl>` +
      `<w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:type="auto" w:w="0"/>` +
      `<w:tblBorders>` +
      `<w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/>` +
      `<w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/>` +
      `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/>` +
      `<w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/>` +
      `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/>` +
      `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/>` +
      `</w:tblBorders>` +
      `<w:tblLook w:firstColumn="1" w:firstRow="1" w:lastColumn="0" w:lastRow="0" w:noHBand="0" w:noVBand="1" w:val="04A0"/></w:tblPr>` +
      `<w:tblGrid><w:gridCol w:w="4513"/><w:gridCol w:w="4513"/></w:tblGrid>` +
      `<w:tr>` +
      `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="4513"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:b/></w:rPr><w:t>THÔNG TIN THANH TOÁN</w:t></w:r></w:p></w:tc>` +
      `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="4513"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:b/></w:rPr><w:t>XÁC NHẬN ĐÓNG TIỀN</w:t></w:r></w:p></w:tc>` +
      `</w:tr>` +
      rowsXml.join("") +
      `</w:tbl>`;
  }

  return (
    `<w:p><w:r><w:br w:type="page"/></w:r></w:p>` +
    `<w:p><w:pPr><w:jc w:val="center"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr><w:t>MÃ QR THANH TOÁN VÀ XÁC NHẬN</w:t></w:r></w:p>` +
    `<w:tbl><w:tblPr><w:tblW w:type="auto" w:w="0"/><w:tblLook w:firstColumn="1" w:firstRow="1" w:lastColumn="0" w:lastRow="0" w:noHBand="0" w:noVBand="1" w:val="04A0"/></w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="4513"/><w:gridCol w:w="4513"/></w:tblGrid>` +
    `<w:tr>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="4513"/></w:tcPr><w:p>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:b/></w:rPr><w:t>${xmlEscape(
      `Học viên: ${name}`
    )}</w:t><w:br/></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/></w:rPr><w:t>${xmlEscape(
      `Ngày sinh: ${dob}`
    )}</w:t><w:br/></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/></w:rPr><w:t>${xmlEscape(
      `CCCD: ${cccdRaw}   |   SBD: ${sbdDisplay}`
    )}</w:t><w:br/></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/></w:rPr><w:t>${xmlEscape(
      `Nội dung SH: ${ndsh}`
    )}</w:t><w:br/></w:r>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/></w:rPr><w:t>${xmlEscape(
      `Trung tâm: ${trungTamVal}${ttSh ? `   |   Sân thi: ${ttSh}` : ""}`
    )}</w:t></w:r>` +
    `</w:p></w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="4513"/></w:tcPr><w:p><w:pPr><w:jc w:val="right"/></w:pPr>` +
    sttDrawingXml +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/></w:rPr><w:br/><w:t>${xmlEscape(
      `STT: ${docStt}`
    )}</w:t></w:r>` +
    `</w:p></w:tc>` +
    `</w:tr></w:tbl>` +
    `<w:p><w:r><w:br/></w:r></w:p>` +
    qrTableXml
  );
}

function ensureContentTypesForMedia(contentTypesXml: string): string {
  let out = contentTypesXml;
  if (!/Extension="jpg"/i.test(out)) {
    out = out.replace(
      "</Types>",
      `<Default Extension="jpg" ContentType="image/jpeg"/></Types>`
    );
  }
  if (!/Extension="png"/i.test(out)) {
    out = out.replace(
      "</Types>",
      `<Default Extension="png" ContentType="image/png"/></Types>`
    );
  }
  return out;
}

function deduplicateDocDrawingIds(bodyXml: string, seedOffset: number): string {
  let counter = seedOffset;
  return bodyXml
    .replace(/<wp:docPr\b([^>]*?)\bid="\d+"([^>]*?)>/g, (_m, p1, p2) => {
      counter += 1;
      return `<wp:docPr${p1}id="${counter}"${p2}>`;
    })
    .replace(/\bwp14:anchorId="[0-9A-Fa-f]+"/g, () => {
      counter += 1;
      return `wp14:anchorId="${(0x50000000 + counter)
        .toString(16)
        .toUpperCase()
        .slice(-8)}"`;
    })
    .replace(/\bwp14:editId="[0-9A-Fa-f]+"/g, () => {
      counter += 1;
      return `wp14:editId="${(0x30000000 + counter)
        .toString(16)
        .toUpperCase()
        .slice(-8)}"`;
    });
}

interface PreparedStudentDocItem {
  docStt: number;
  safeName: string;
  name: string;
  dob: string;
  rank: string;
  isMoto: boolean;
  cccdRaw: string;
  cccdClean: string;
  sbdDisplay: string;
  gvName: string;
  note: string;
  trungTamVal: string;
  ndsh: string;
  templatePath: string;
  dataMap: Record<string, string>;
  portraitJpg: Buffer | null;
  sttQrPng: Buffer;
  paymentQrItems: Array<{
    title: string;
    pngBuf: Buffer;
    amountStr: string;
  }>;
}

/**
 * Sinh 1 file Word (.docx) 2 trang cho 1 học viên
 */
function renderSingleStudentDocx(
  item: PreparedStudentDocItem,
  config: TestingPrintConfig
): Buffer {
  const rawTemplate = fs.readFileSync(item.templatePath);
  const zip = new PizZip(rawTemplate);

  let relsXml = zip.file("word/_rels/document.xml.rels")?.asText() || "";
  const contentTypesXml = ensureContentTypesForMedia(
    zip.file("[Content_Types].xml")?.asText() || ""
  );
  zip.file("[Content_Types].xml", contentTypesXml);

  let portraitRelId: string | null = null;
  if (item.portraitJpg) {
    portraitRelId = "rIdDpPortrait1";
    zip.file("word/media/dp_portrait.jpg", item.portraitJpg);
    relsXml = relsXml.replace(
      "</Relationships>",
      `<Relationship Id="${portraitRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/dp_portrait.jpg"/></Relationships>`
    );
  }

  const sttQrRelId = "rIdDpSttQr1";
  zip.file("word/media/dp_stt_qr.png", item.sttQrPng);
  relsXml = relsXml.replace(
    "</Relationships>",
    `<Relationship Id="${sttQrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/dp_stt_qr.png"/></Relationships>`
  );

  const paymentQrsWithRel = item.paymentQrItems.map((pq, idx) => {
    const relId = `rIdDpPayQr${idx + 1}`;
    const fname = `dp_pay_qr_${idx + 1}.png`;
    zip.file(`word/media/${fname}`, pq.pngBuf);
    relsXml = relsXml.replace(
      "</Relationships>",
      `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fname}"/></Relationships>`
    );
    return {
      title: pq.title,
      relId,
      amountStr: pq.amountStr,
    };
  });

  zip.file("word/_rels/document.xml.rels", relsXml);

  // Header & Footer placeholder replacement (đặc biệt là [[tt]] trên header)
  for (const fname of Object.keys(zip.files)) {
    if (/^word\/(?:header|footer)\d+\.xml$/i.test(fname)) {
      const hfXml = zip.file(fname)?.asText();
      if (hfXml) {
        zip.file(
          fname,
          processXmlPartWithPlaceholders(hfXml, item.dataMap, null, 9000, config)
        );
      }
    }
  }

  const docXml = zip.file("word/document.xml")?.asText() || "";
  const bodyOpenMatch = docXml.match(/<w:body[^>]*>/);
  if (!bodyOpenMatch || bodyOpenMatch.index === undefined) {
    throw new Error("Template Word thiếu thẻ <w:body>.");
  }
  const bodyStart = bodyOpenMatch.index + bodyOpenMatch[0].length;
  const bodyEnd = docXml.lastIndexOf("</w:body>");
  const bodyInner = docXml.slice(bodyStart, bodyEnd);
  const lastSectIdx = bodyInner.lastIndexOf("<w:sectPr");
  const page1Raw =
    lastSectIdx !== -1 ? bodyInner.slice(0, lastSectIdx) : bodyInner;
  const sectPrXml =
    lastSectIdx !== -1 ? bodyInner.slice(lastSectIdx) : "<w:sectPr/>";

  const page1Filled = trimTrailingEmptyParagraphs(
    processXmlPartWithPlaceholders(
      page1Raw,
      item.dataMap,
      portraitRelId,
      10000,
      config
    )
  );

  const page2Xml = buildPage2QrXml({
    name: item.name,
    dob: item.dob,
    cccdRaw: item.cccdRaw,
    sbdDisplay: item.sbdDisplay,
    ndsh: item.ndsh,
    trungTamVal: item.trungTamVal,
    ttSh: String(config.tt_sh || "").trim(),
    docStt: item.docStt,
    sttQrRelId,
    paymentQrs: paymentQrsWithRel,
    dayStr: config.day || "...",
    monthStr: config.month || "...",
    yearNum: new Date().getFullYear(),
    docPrBase: 20000,
  });

  const finalDocXml =
    docXml.slice(0, bodyStart) +
    page1Filled +
    page2Xml +
    sectPrXml +
    docXml.slice(bodyEnd);

  zip.file("word/document.xml", finalDocXml);

  return zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
}

/**
 * Gộp toàn bộ học viên cùng loại biểu mẫu (hoặc trộn Mô tô / Ô tô) thành 1 file Word (.docx) in 2 mặt liên tục,
 * mỗi học viên là 1 Section độc lập giữ nguyên header [[tt]] riêng của từng học viên!
 */
function renderMergedStudentsDocx(
  items: PreparedStudentDocItem[],
  config: TestingPrintConfig
): Buffer | null {
  if (items.length === 0) return null;
  if (items.length === 1) return renderSingleStudentDocx(items[0], config);

  const baseZip = new PizZip(fs.readFileSync(items[0].templatePath));
  let relsXml = baseZip.file("word/_rels/document.xml.rels")?.asText() || "";
  let contentTypesXml = ensureContentTypesForMedia(
    baseZip.file("[Content_Types].xml")?.asText() || ""
  );

  const baseDocXml = baseZip.file("word/document.xml")?.asText() || "";
  const baseBodyOpen = baseDocXml.match(/<w:body[^>]*>/);
  if (!baseBodyOpen || baseBodyOpen.index === undefined) return null;
  const baseBodyStart = baseBodyOpen.index + baseBodyOpen[0].length;
  const baseBodyEnd = baseDocXml.lastIndexOf("</w:body>");

  const sectionChunks: string[] = [];
  let finalSectPrXml = "<w:sectPr/>";

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const stuZip = new PizZip(fs.readFileSync(item.templatePath));
    const stuRels = stuZip.file("word/_rels/document.xml.rels")?.asText() || "";
    const stuDocXml = stuZip.file("word/document.xml")?.asText() || "";
    const stuBodyOpen = stuDocXml.match(/<w:body[^>]*>/);
    if (!stuBodyOpen || stuBodyOpen.index === undefined) continue;
    const stuStart = stuBodyOpen.index + stuBodyOpen[0].length;
    const stuEnd = stuDocXml.lastIndexOf("</w:body>");
    const stuInner = stuDocXml.slice(stuStart, stuEnd);
    const lastSectIdx = stuInner.lastIndexOf("<w:sectPr");
    const page1Raw =
      lastSectIdx !== -1 ? stuInner.slice(0, lastSectIdx) : stuInner;
    let stuSectPr =
      lastSectIdx !== -1 ? stuInner.slice(lastSectIdx) : "<w:sectPr/>";

    // Tạo bản sao riêng cho các header chứa [[tt]] để mỗi học viên có STT góc trên bên trái riêng biệt
    const headerRefRegex = /<w:headerReference\b[^>]*\br:id="([^"]+)"[^>]*>/g;
    for (const hm of Array.from(stuSectPr.matchAll(headerRefRegex))) {
      const oldRid = hm[1];
      const relTag = Array.from(stuRels.matchAll(/<Relationship\b[^>]*>/g))
        .map((m) => m[0])
        .find((t) => t.includes(`Id="${oldRid}"`));
      const targetHdr = relTag?.match(/\bTarget="([^"]+)"/)?.[1];
      if (!targetHdr) continue;
      const cleanHdrPath = targetHdr.startsWith("word/")
        ? targetHdr
        : `word/${targetHdr.replace(/^\.\//, "")}`;
      const hdrContent = stuZip.file(cleanHdrPath)?.asText();
      if (!hdrContent) continue;

      const newHdrFile = `header_stu_${idx + 1}_${oldRid}.xml`;
      const newHdrRid = `rIdStuHdr_${idx + 1}_${oldRid}`;
      const filledHdr = processXmlPartWithPlaceholders(
        hdrContent,
        item.dataMap,
        null,
        900000 + idx * 20,
        config
      );
      baseZip.file(`word/${newHdrFile}`, filledHdr);
      relsXml = relsXml.replace(
        "</Relationships>",
        `<Relationship Id="${newHdrRid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="${newHdrFile}"/></Relationships>`
      );
      contentTypesXml = contentTypesXml.replace(
        "</Types>",
        `<Override PartName="/word/${newHdrFile}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>`
      );
      stuSectPr = stuSectPr.replace(
        `r:id="${oldRid}"`,
        `r:id="${newHdrRid}"`
      );
    }

    // Nhúng ảnh chân dung & QR của học viên idx
    let portraitRelId: string | null = null;
    if (item.portraitJpg) {
      portraitRelId = `rIdMergedPor_${idx + 1}`;
      const porFile = `merged_por_${idx + 1}.jpg`;
      baseZip.file(`word/media/${porFile}`, item.portraitJpg);
      relsXml = relsXml.replace(
        "</Relationships>",
        `<Relationship Id="${portraitRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${porFile}"/></Relationships>`
      );
    }

    const sttQrRelId = `rIdMergedStt_${idx + 1}`;
    const sttFile = `merged_stt_${idx + 1}.png`;
    baseZip.file(`word/media/${sttFile}`, item.sttQrPng);
    relsXml = relsXml.replace(
      "</Relationships>",
      `<Relationship Id="${sttQrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${sttFile}"/></Relationships>`
    );

    const paymentQrsWithRel = item.paymentQrItems.map((pq, pIdx) => {
      const relId = `rIdMergedPay_${idx + 1}_${pIdx + 1}`;
      const fname = `merged_pay_${idx + 1}_${pIdx + 1}.png`;
      baseZip.file(`word/media/${fname}`, pq.pngBuf);
      relsXml = relsXml.replace(
        "</Relationships>",
        `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${fname}"/></Relationships>`
      );
      return {
        title: pq.title,
        relId,
        amountStr: pq.amountStr,
      };
    });

    const page1Filled = deduplicateDocDrawingIds(
      trimTrailingEmptyParagraphs(
        processXmlPartWithPlaceholders(
          page1Raw,
          item.dataMap,
          portraitRelId,
          100000 + idx * 50,
          config
        )
      ),
      200000 + idx * 50
    );

    const page2Xml = buildPage2QrXml({
      name: item.name,
      dob: item.dob,
      cccdRaw: item.cccdRaw,
      sbdDisplay: item.sbdDisplay,
      ndsh: item.ndsh,
      trungTamVal: item.trungTamVal,
      ttSh: String(config.tt_sh || "").trim(),
      docStt: item.docStt,
      sttQrRelId,
      paymentQrs: paymentQrsWithRel,
      dayStr: config.day || "...",
      monthStr: config.month || "...",
      yearNum: new Date().getFullYear(),
      docPrBase: 500000 + idx * 50,
    });

    if (idx < items.length - 1) {
      // Đảm bảo học viên tiếp theo bắt đầu ở trang mới (OddPage/NextPage)
      const sectWithNextPage = stuSectPr.includes("<w:type")
        ? stuSectPr
        : stuSectPr.replace(/<w:sectPr\b[^>]*>/, (m) => `${m}<w:type w:val="nextPage"/>`);
      sectionChunks.push(
        `${page1Filled}${page2Xml}<w:p><w:pPr>${sectWithNextPage}</w:pPr></w:p>`
      );
    } else {
      const lastSect = stuSectPr.includes("<w:type")
        ? stuSectPr
        : stuSectPr.replace(/<w:sectPr\b[^>]*>/, (m) => `${m}<w:type w:val="nextPage"/>`);
      sectionChunks.push(`${page1Filled}${page2Xml}`);
      finalSectPrXml = lastSect;
    }
  }

  baseZip.file("[Content_Types].xml", contentTypesXml);
  baseZip.file("word/_rels/document.xml.rels", relsXml);
  const mergedDocXml =
    baseDocXml.slice(0, baseBodyStart) +
    sectionChunks.join("") +
    finalSectPrXml +
    baseDocXml.slice(baseBodyEnd);
  baseZip.file("word/document.xml", mergedDocXml);

  return baseZip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
}

function resolvePortraitBuffer(
  item: SourceStudentRecord,
  portraitsDir?: string
): Promise<Buffer | null> {
  if (item.img_buffer) return Promise.resolve(item.img_buffer);
  if (portraitsDir && item.cccd_clean) {
    const candidates = [
      path.join(portraitsDir, `${item.cccd_clean}.jpg`),
      path.join(portraitsDir, `${stripLeadingZeros(item.cccd_clean)}.jpg`),
      path.join(portraitsDir, `0${stripLeadingZeros(item.cccd_clean)}.jpg`),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        return normalizePortraitToJpeg(fs.readFileSync(p));
      }
    }
  }
  return Promise.resolve(null);
}

function getSttSortKey(
  item: SourceStudentRecord,
  dbSbd: Record<string, DbSbdMapEntry>
): number {
  const key1 = item.cccd_clean;
  const key2 = stripLeadingZeros(item.cccd_clean);
  const sbdInfo = dbSbd[key1] || dbSbd[key2];
  const sttDb = String(sbdInfo?.stt || "").trim();
  if (sttDb && /^\d+$/.test(sttDb)) {
    return parseInt(sttDb, 10);
  }
  const sbd = String(sbdInfo?.sbd || "").trim();
  if (sbd && /^\d+$/.test(sbd)) {
    const modVal = parseInt(sbd, 10) % 1000;
    return modVal !== 0 ? modVal : 1000;
  }
  return 999999;
}

/**
 * Tạo gói Biên Bản Sát Hạch (BB_out_doc.zip)
 * Khớp 1:1 với generate_docs trong doc_generator.py
 */
export async function generateTestingDocsArchive(params: {
  records: SourceStudentRecord[];
  dbSbd: Record<string, DbSbdMapEntry>;
  dbGv: Record<string, string>;
  dbQrs: Record<string, DbQrMapEntry>;
  config: TestingPrintConfig;
  portraitsDir?: string;
  fallbackPortraitResolver?: (cccd: string) => Promise<Buffer | null>;
}): Promise<{
  zipBuffer: Buffer;
  mergedDocxBuffer: Buffer | null;
  singleDocxFileName?: string;
  stats: GeneratedDocsStats;
}> {
  const {
    records,
    dbSbd,
    dbGv,
    dbQrs,
    config,
    portraitsDir,
    fallbackPortraitResolver,
  } = params;

  const sttByOrder =
    String(config.stt_by_order ?? "false").toLowerCase() === "true";

  const sortedRecords = sttByOrder
    ? [...records]
    : [...records].sort(
        (a, b) => getSttSortKey(a, dbSbd) - getSttSortKey(b, dbSbd)
      );

  const archive = new JSZip();
  const tmpDocxFolder = archive.folder("tmp_docx");

  const preparedItems: PreparedStudentDocItem[] = [];
  const printedCccds = new Set<string>();
  let currentStt = 1;
  let motoCount = 0;
  let otoCount = 0;

  for (const item of sortedRecords) {
    let name = String(item.name || "").trim();
    if (name) {
      const words = name.split(/\s+/);
      if (words.length === 2 && words[0].toUpperCase() === words[1].toUpperCase()) {
        name = words[0];
      }
    }
    const dob = fixDateXml(item.dob || item.ngay_sinh || "");
    const rank = normalizeRank(item.rank || item.hang || "");

    const key1 = item.cccd_clean;
    const key2 = stripLeadingZeros(item.cccd_clean);
    const sbdInfo = dbSbd[key1] || dbSbd[key2];
    const sbd = sbdInfo?.sbd || "";
    const gvName = dbGv[key1] || dbGv[key2] || "KhongXacDinh";

    const sttDb = String(sbdInfo?.stt || "").trim();
    const ttXml = String(item.tt_xml || "").trim();
    let docStt = currentStt;
    if (sttByOrder) {
      docStt = ttXml && /^\d+$/.test(ttXml) ? parseInt(ttXml, 10) : currentStt;
    } else if (sttDb && /^\d+$/.test(sttDb)) {
      docStt = parseInt(sttDb, 10);
    } else if (sbd && /^\d+$/.test(sbd.trim())) {
      docStt = parseInt(sbd.trim(), 10) % 1000;
      if (docStt === 0) docStt = 1000;
    }

    const studentSchool = String(sbdInfo?.school || "").trim();
    let trungTamVal = "";
    if (config.preserve_student_school && studentSchool) {
      trungTamVal = deriveShortTrainingUnitName(studentSchool);
    } else if (config.don_vi_short) {
      trungTamVal = config.don_vi_short;
    } else {
      trungTamVal = deriveShortTrainingUnitName(
        config.don_vi || studentSchool || "Đại Phát"
      );
    }

    const templatePath = getTemplateForRank(rank);
    if (!fs.existsSync(templatePath)) continue;

    let soPetVal = sbdInfo ? sbdInfo.so_pet : item.so_gplx_da_co || "";
    let hangPetVal = sbdInfo ? sbdInfo.hang_pet : item.hang_gplx_da_co || "";
    let dauLuatVal = sbdInfo ? sbdInfo.dau_luat : "";

    if (soPetVal) {
      soPetVal = String(soPetVal).trim();
      if (soPetVal.includes("|")) soPetVal = soPetVal.split("|")[0].trim();
      if (soPetVal.endsWith(".0")) soPetVal = soPetVal.slice(0, -2);
      if (["nan", "none"].includes(soPetVal.toLowerCase())) soPetVal = "";
    }
    if (hangPetVal) {
      hangPetVal = String(hangPetVal).trim();
      if (["nan", "none"].includes(hangPetVal.toLowerCase())) hangPetVal = "";
      hangPetVal = hangPetVal.replace(/^(?:hạng|hang)\s*/i, "").trim();
    }

    const isMoto =
      String(rank).toUpperCase().startsWith("A") ||
      templatePath.endsWith("A.docx");
    if (isMoto) {
      if (soPetVal || hangPetVal) {
        dauLuatVal = hangPetVal ? `HV có PET hạng ${hangPetVal}` : "HV có PET";
      } else {
        soPetVal = "";
      }
    } else {
      soPetVal = "";
      hangPetVal = "";
    }

    let ndsh = sbdInfo?.ndsh || item.ndsh || "";
    if (!ndsh) {
      ndsh = item.hang_gplx_da_co ? "TH" : "LT, TH";
    }

    const motoSchoolDisplay = (() => {
      const rawDv = String(config.don_vi || "").trim();
      if (!rawDv) return "Trung tâm GDNN Đại Phát";
      const up = rawDv.toUpperCase();
      if (up.includes("ĐẠI PHÁT") || up.includes("DAI PHAT")) {
        return "Trung tâm GDNN Đại Phát";
      }
      if (up.includes("TIẾN THÀNH") || up.includes("TIEN THANH")) {
        return "Trung tâm GDNN Tiến Thành";
      }
      return rawDv;
    })();

    const dataMap: Record<string, string> = {
      "[[ten_hv]]": name,
      "[[ngaysinh]]": dob,
      "[[cccd]]": item.cccd_raw,
      "[[hsh]]": rank,
      "[hsh]": rank,
      "[n]": config.day || "",
      "[t]": config.month || "",
      "[[tt]]": String(docStt),
      "[[SBD]]": sbd,
      "[[trungtam]]": trungTamVal,
      "[[donvithi]]": config.don_vi || "",
      "[[ttsh]]": config.tt_sh || "",
      ...(isMoto && motoSchoolDisplay !== "Trung tâm GDNN Đại Phát"
        ? { "Trung tâm GDNN Đại Phát": motoSchoolDisplay }
        : {}),
      "[[dau_luat]]": dauLuatVal,
      "[[dau_hinh]]": sbdInfo?.dau_hinh || "",
      "[[dau_duong]]": sbdInfo?.dau_duong || "",
      "[[so_pet]]": soPetVal,
      "[[So_PET]]": soPetVal,
      "[[SO_PET]]": soPetVal,
      "[[so_PET]]": soPetVal,
      "[[ndsh]]": ndsh,
      "[[NDSH]]": ndsh,
      "[ndsh]": ndsh,
      "[NDSH]": ndsh,
    };

    let portraitJpg = await resolvePortraitBuffer(item, portraitsDir);
    if (!portraitJpg && fallbackPortraitResolver && item.cccd_clean) {
      const fb = await fallbackPortraitResolver(item.cccd_clean);
      if (fb) portraitJpg = await normalizePortraitToJpeg(fb);
    }

    const sttQrPng = await generateQrPngBuffer(String(docStt).padStart(3, "0"), {
      scale: 4,
      margin: 1,
    });

    const studentQrs = dbQrs[key1] || dbQrs[key2] || { hinh: "", duong: "", gplx: "" };
    const rawQrPairs: Array<[string, string]> = [];
    if (studentQrs.hinh) rawQrPairs.push(["MÃ QR THI HÌNH", studentQrs.hinh]);
    if (studentQrs.duong) rawQrPairs.push(["MÃ QR THI ĐƯỜNG", studentQrs.duong]);
    if (studentQrs.gplx) rawQrPairs.push(["MÃ QR CẤP GPLX", studentQrs.gplx]);

    const paymentQrItems: Array<{
      title: string;
      pngBuf: Buffer;
      amountStr: string;
    }> = [];

    for (const [qTitle, qUrl] of rawQrPairs) {
      const pngBuf = await generateQrPngBuffer(qUrl, { scale: 5, margin: 2 });
      const amountStr = formatVietQrAmountDisplay(qUrl);
      paymentQrItems.push({
        title: qTitle,
        pngBuf,
        amountStr,
      });
    }

    const safeName = name.replace(/[^\p{L}\p{N} ]/gu, "").trim();
    const prepared: PreparedStudentDocItem = {
      docStt,
      safeName,
      name,
      dob,
      rank,
      isMoto,
      cccdRaw: item.cccd_raw,
      cccdClean: item.cccd_clean || "N",
      sbdDisplay: sbd,
      gvName,
      note: item.note || "",
      trungTamVal,
      ndsh,
      templatePath,
      dataMap,
      portraitJpg,
      sttQrPng,
      paymentQrItems,
    };

    const singleBuf = renderSingleStudentDocx(prepared, config);
    const singleFileName = `HOSO_${docStt}_${safeName}_${prepared.cccdClean}.docx`;
    tmpDocxFolder?.file(singleFileName, singleBuf);

    preparedItems.push(prepared);
    printedCccds.add(stripLeadingZeros(prepared.cccdClean));
    if (isMoto) motoCount += 1;
    else otoCount += 1;
    currentStt += 1;
  }

  // Tạo bản Word gộp in nhanh cho toàn bộ đợt thi (in 2 mặt liên tục)
  const mergedDocxBuffer = renderMergedStudentsDocx(preparedItems, config);
  if (mergedDocxBuffer) {
    archive.file(
      `HoSo_BienBan_${config.day || ""}_${config.month || ""}.docx`,
      mergedDocxBuffer
    );
  }

  // Tạo file DanhSachHocVien_<day>_<month>.xlsx giống doc_generator.py lines 1030-1070
  if (preparedItems.length > 1) {
    const excelRows = preparedItems.map((it, idx) => ({
      STT: idx + 1,
      "HỌ VÀ TÊN": it.name,
      "NĂM SINH": it.dob,
      CCCD: it.cccdRaw,
      HẠNG: it.rank,
      "STT/SBD": it.sbdDisplay,
      "GIÁO VIÊN": it.gvName,
      "GHI CHÚ": it.note,
    }));
    const ws = XLSX.utils.json_to_sheet(excelRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DanhSachHocVien");
    const xlsxBuf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    archive.file(
      `DanhSachHocVien_${config.day || ""}_${config.month || ""}.xlsx`,
      xlsxBuf
    );
  }

  const singleDocxFileName =
    preparedItems.length === 1
      ? `HOSO_${preparedItems[0].docStt}_${preparedItems[0].safeName}_${preparedItems[0].cccdClean}.docx`
      : undefined;

  const totalPages = preparedItems.length * 2;
  const stats: GeneratedDocsStats = {
    printed_students: preparedItems.length,
    total_pages: totalPages,
    total_sheets_2sided: preparedItems.length,
    moto_count: motoCount,
    oto_count: otoCount,
    printed_cccds: Array.from(printedCccds),
  };

  const zipBuffer = await archive.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });

  return {
    zipBuffer,
    mergedDocxBuffer,
    singleDocxFileName,
    stats,
  };
}

function fitCanvasFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSizePx: number,
  fontFamily: string,
  isBold = true
): string {
  ensureCanvasVietnameseFonts();
  let size = maxSizePx;
  const weight = isBold ? "bold " : "";
  while (size > 12) {
    const fontStr = `${weight}${size}px "${fontFamily}", "Times New Roman", Arial, sans-serif`;
    ctx.font = fontStr;
    if (ctx.measureText(text).width <= maxWidth) {
      return fontStr;
    }
    size -= 2;
  }
  return `${weight}${size}px "${fontFamily}", "Times New Roman", Arial, sans-serif`;
}

/**
 * Vẽ 1 thẻ dự thi sát hạch kích thước 1118 x 661 px
 * Khớp 1:1 với generate_single_card trong doc_generator.py lines 354-447
 */
async function renderSingleExamCardCanvas(
  data: {
    name: string;
    dob: string;
    sbd: string;
    examDate: string;
    rank: string;
    portraitJpg: Buffer | null;
  },
  config: TestingPrintConfig
) {
  ensureCanvasVietnameseFonts();
  const width = 1118;
  const height = 661;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  const headerHeight = 140;
  const isBlue = config.card_color === "blue";

  // Header nền xanh hoặc trắng
  ctx.fillStyle = isBlue ? "#0070c0" : "#ffffff";
  ctx.fillRect(0, 0, width, headerHeight);

  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, headerHeight - 2);
  ctx.strokeRect(2, 2, width - 4, height - 4);

  const ttText = String(config.tt_sh || "").trim().toUpperCase();
  const dvText = String(config.don_vi || "").trim().toUpperCase();
  const headerTextColor = isBlue ? "#ffffff" : "#000000";

  ctx.fillStyle = headerTextColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = fitCanvasFont(ctx, ttText, width - 40, 48, "DP Times", true);
  ctx.fillText(ttText, width / 2, 52);

  ctx.font = fitCanvasFont(ctx, dvText, width - 40, 42, "DP Times", true);
  ctx.fillText(dvText, width / 2, 105);

  // Khung ảnh 3x4 bên trái
  const boxX = 15;
  const boxY = headerHeight + 15;
  const boxH = height - boxY - 15;
  const boxW = Math.floor(boxH * 0.75);

  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 2;
  ctx.strokeRect(boxX, boxY, boxW, boxH);

  if (data.portraitJpg) {
    try {
      const img = await loadImage(data.portraitJpg);
      ctx.drawImage(img, boxX + 2, boxY + 2, boxW - 4, boxH - 4);
    } catch {
      // ignore
    }
  }

  // Vùng thông tin học viên bên phải
  const textAreaX = boxX + boxW + 15;
  const textCenterX = textAreaX + (width - textAreaX) / 2;

  const y1 = headerHeight + 80;
  const y2 = y1 + 80;
  const y3 = y2 + 90;
  const y4 = y3 + 90;
  const y5 = y4 + 85;

  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = 'bold 52px "DP Arial", Arial, "Times New Roman", sans-serif';
  ctx.fillText("THẺ DỰ SÁT HẠCH", textCenterX, y1);

  ctx.font = '46px "DP Arial", Arial, "Times New Roman", sans-serif';
  ctx.fillText(`NGÀY THI: ${data.examDate}`, textCenterX, y2);

  const maxNameWidth = width - textAreaX - 30;
  ctx.font = fitCanvasFont(
    ctx,
    data.name,
    maxNameWidth,
    64,
    "DP Times",
    true
  );
  ctx.fillText(data.name, textCenterX, y3);

  ctx.font = '46px "DP Arial", Arial, "Times New Roman", sans-serif';
  ctx.fillText(`NGÀY SINH: ${data.dob}`, textCenterX, y4);

  // Dòng HẠNG + SBD canh giữa
  const fontNormal = '46px "DP Arial", Arial, "Times New Roman", sans-serif';
  const fontBold = 'bold 46px "DP Arial", Arial, "Times New Roman", sans-serif';
  const hangLbl = "HẠNG: ";
  const rankVal = data.rank || "";
  const spaceStr = "         ";
  const sbdLbl = "SBD: ";
  const sbdVal = data.sbd || "";

  ctx.font = fontNormal;
  const wHangLbl = ctx.measureText(hangLbl).width;
  const wSpace = ctx.measureText(spaceStr).width;
  const wSbdLbl = ctx.measureText(sbdLbl).width;

  ctx.font = fontBold;
  const wRankVal = ctx.measureText(rankVal).width;
  const wSbdVal = ctx.measureText(sbdVal).width;

  const totalW = wHangLbl + wRankVal + wSpace + wSbdLbl + wSbdVal;
  let startX = textCenterX - totalW / 2;

  ctx.textAlign = "left";
  ctx.font = fontNormal;
  ctx.fillText(hangLbl, startX, y5);
  startX += wHangLbl;

  ctx.font = fontBold;
  ctx.fillText(rankVal, startX, y5);
  startX += wRankVal + wSpace;

  ctx.font = fontNormal;
  ctx.fillText(sbdLbl, startX, y5);
  startX += wSbdLbl;

  ctx.font = fontBold;
  ctx.fillText(sbdVal, startX, y5);

  return canvas;
}

/**
 * Ghép danh sách thẻ (10 thẻ / trang A4: 2 cột x 5 hàng, 2480 x 3508 px) thành file PDF chuẩn A4
 * Khớp 1:1 với assemble_a4_pdf trong doc_generator.py lines 449-478
 */
function assembleCardsToA4PdfBuffer(
  cardCanvases: Array<ReturnType<typeof createCanvas>>
): { pdfBuffer: Buffer; pageCount: number } {
  const a4W = 2480;
  const a4H = 3508;
  const cardW = 1118;
  const cardH = 661;
  const marginX = 80;
  const marginY = 60;
  const spacingX = a4W - 2 * marginX - 2 * cardW;
  const spacingY = Math.floor((a4H - 2 * marginY - 5 * cardH) / 4);

  const totalPages = Math.max(1, Math.ceil(cardCanvases.length / 10));
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    if (pageIdx > 0) pdf.addPage("a4", "portrait");

    const pageCanvas = createCanvas(a4W, a4H);
    const pCtx = pageCanvas.getContext("2d");
    pCtx.fillStyle = "#ffffff";
    pCtx.fillRect(0, 0, a4W, a4H);

    const slice = cardCanvases.slice(pageIdx * 10, (pageIdx + 1) * 10);
    for (let pos = 0; pos < slice.length; pos++) {
      const col = pos % 2;
      const row = Math.floor(pos / 2);
      const x = marginX + col * (cardW + spacingX);
      const y = marginY + row * (cardH + spacingY);
      pCtx.drawImage(slice[pos], x, y, cardW, cardH);
    }

    const pageJpgBuf = pageCanvas.toBuffer("image/jpeg", { quality: 0.92 });
    const dataUri = `data:image/jpeg;base64,${pageJpgBuf.toString("base64")}`;
    pdf.addImage(dataUri, "JPEG", 0, 0, 210, 297, undefined, "FAST");
  }

  const arrayBuf = pdf.output("arraybuffer");
  return {
    pdfBuffer: Buffer.from(arrayBuf),
    pageCount: totalPages,
  };
}

/**
 * Tạo gói Thẻ Dự Sát Hạch (THE_out_card.zip) chia theo từng Giáo Viên hoặc gộp chung Mẫu 6
 * Khớp 1:1 với generate_cards_from_records trong doc_generator.py lines 1077-1229
 */
export async function generateTestingCardsArchive(params: {
  records: SourceStudentRecord[];
  dbSbd: Record<string, DbSbdMapEntry>;
  dbGv: Record<string, string>;
  config: TestingPrintConfig;
  portraitsDir?: string;
  fallbackPortraitResolver?: (cccd: string) => Promise<Buffer | null>;
}): Promise<{
  zipBuffer: Buffer;
  singlePdfBuffer?: Buffer;
  singlePdfFileName?: string;
  stats: GeneratedCardsStats;
}> {
  const {
    records,
    dbSbd,
    dbGv,
    config,
    portraitsDir,
    fallbackPortraitResolver,
  } = params;

  const groupByGv = new Map<string, SourceStudentRecord[]>();
  const printSort = config.print_sort || "gv";

  if (printSort === "mau6") {
    groupByGv.set("DS_THEO_MAU_6_TONG", [...records]);
  } else {
    for (const item of records) {
      const key1 = item.cccd_clean;
      const key2 = stripLeadingZeros(item.cccd_clean);
      const gvName = dbGv[key1] || dbGv[key2] || "KhongXacDinh";
      const list = groupByGv.get(gvName) || [];
      list.push(item);
      groupByGv.set(gvName, list);
    }
  }

  const archive = new JSZip();
  let cardPrintedStudents = 0;
  let cardTotalPages = 0;
  let cardTotalFiles = 0;
  let cardMotoCount = 0;
  let cardOtoCount = 0;
  const printedCccds = new Set<string>();
  const pdfFiles: Array<{ fileName: string; buffer: Buffer }> = [];

  for (const [gvName, rawItems] of groupByGv.entries()) {
    const safeGvName =
      gvName.replace(/[^\p{L}\p{N} ]/gu, "").trim() || "KhongXacDinh";
    const sortedItems = [...rawItems].sort(
      (a, b) => getSttSortKey(a, dbSbd) - getSttSortKey(b, dbSbd)
    );

    const cardCanvases: Array<ReturnType<typeof createCanvas>> = [];

    for (const item of sortedItems) {
      const name = String(item.name || "").trim();
      const dob = fixDateXml(item.dob || item.ngay_sinh || "");
      const rank = normalizeRank(item.rank || item.hang || "");
      const key1 = item.cccd_clean;
      const key2 = stripLeadingZeros(item.cccd_clean);
      const sbdInfo = dbSbd[key1] || dbSbd[key2];
      const sbd = sbdInfo?.sbd || "";

      let portraitJpg = await resolvePortraitBuffer(item, portraitsDir);
      if (!portraitJpg && fallbackPortraitResolver && item.cccd_clean) {
        const fb = await fallbackPortraitResolver(item.cccd_clean);
        if (fb) portraitJpg = await normalizePortraitToJpeg(fb);
      }

      let examDate = String(config.exam_date || "").trim();
      if (!examDate && config.day && config.month) {
        examDate = `${config.day}/${config.month}/${new Date().getFullYear()}`;
      }

      const cardCanvas = await renderSingleExamCardCanvas(
        {
          name,
          dob,
          sbd,
          examDate,
          rank,
          portraitJpg,
        },
        config
      );
      cardCanvases.push(cardCanvas);
      cardPrintedStudents += 1;
      printedCccds.add(stripLeadingZeros(item.cccd_clean));
      if (String(rank).toUpperCase().startsWith("A")) {
        cardMotoCount += 1;
      } else {
        cardOtoCount += 1;
      }
    }

    if (cardCanvases.length > 0) {
      const { pdfBuffer, pageCount } = assembleCardsToA4PdfBuffer(cardCanvases);
      const pdfFileName = `${safeGvName}_${sortedItems.length}.pdf`;
      archive.file(pdfFileName, pdfBuffer);
      pdfFiles.push({ fileName: pdfFileName, buffer: pdfBuffer });
      cardTotalPages += pageCount;
      cardTotalFiles += 1;
    }
  }

  const zipBuffer = await archive.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });

  return {
    zipBuffer,
    singlePdfBuffer: pdfFiles.length === 1 ? pdfFiles[0].buffer : undefined,
    singlePdfFileName: pdfFiles.length === 1 ? pdfFiles[0].fileName : undefined,
    stats: {
      printed_students: cardPrintedStudents,
      total_pages: cardTotalPages,
      total_files: cardTotalFiles,
      moto_count: cardMotoCount,
      oto_count: cardOtoCount,
      printed_cccds: Array.from(printedCccds),
    },
  };
}
