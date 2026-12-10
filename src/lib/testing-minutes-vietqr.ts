import PizZip from "pizzip";
import sharp from "sharp";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { cleanCccdWithMap, DEFAULT_CCCD_MERGES } from "@/lib/testing-minutes-config";

export interface ScannedDocxQrEntry {
  cccd: string;
  qrString: string;
  amount: number;
  qrType: "qr_hinh" | "qr_duong" | "qr_gplx" | "qr_lt" | null;
}

/**
 * CRC-16/CCITT-FALSE (polynomial 0x1021, initial 0xFFFF) chuẩn EMVCo / VietQR (Tag 6304)
 */
export function crc16Ccitt(data: string): string {
  let crc = 0xffff;
  const bytes = Buffer.from(data, "utf-8");
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Cập nhật Tag 54 (Số tiền giao dịch) trong chuỗi EMVCo VietQR và tính lại checksum CRC16 Tag 6304
 * Khớp 1:1 với doc_generator.update_vietqr_amount(qr_str, new_amount)
 */
export function updateVietQrAmount(qrStr: string, newAmount: number): string {
  if (!qrStr || qrStr.startsWith("http")) return qrStr;
  let updated = qrStr;
  let idx = 0;
  let replaced = false;

  try {
    while (idx + 4 <= updated.length) {
      const tag = updated.slice(idx, idx + 2);
      const length = parseInt(updated.slice(idx + 2, idx + 4), 10);
      if (!Number.isFinite(length) || length < 0) break;

      if (tag === "63") {
        // Nếu chuỗi gốc chưa có tag 54, chèn tag 54 ngay trước tag 63
        if (!replaced) {
          const newVal = String(Math.round(newAmount));
          const newLen = String(newVal.length).padStart(2, "0");
          updated =
            updated.slice(0, idx) +
            "54" +
            newLen +
            newVal +
            updated.slice(idx);
          replaced = true;
        }
        break;
      }
      if (tag === "54") {
        const newVal = String(Math.round(newAmount));
        const newLen = String(newVal.length).padStart(2, "0");
        updated =
          updated.slice(0, idx) +
          "54" +
          newLen +
          newVal +
          updated.slice(idx + 4 + length);
        replaced = true;
        break;
      }
      idx += 4 + length;
    }

    if (updated.length > 4) {
      const crcInput = updated.slice(0, -4);
      const crcVal = crc16Ccitt(crcInput);
      return crcInput + crcVal;
    }
  } catch {
    // Fallback giữ nguyên chuỗi nếu chuỗi không đúng chuẩn TLV
  }
  return updated;
}

/**
 * Trích xuất số tiền từ chuỗi VietQR và phân loại loại mã QR (Hình / Đường / GPLX / Lý thuyết)
 * Khớp 1:1 với main_gui.py lines 1181-1200
 */
export function extractVietQrAmount(qrString: string): number {
  if (!qrString) return 0;
  const amtMatch = qrString.match(/5405([0-9]{5})|5406([0-9]{6})/);
  let amt = 0;
  if (amtMatch) {
    const amtStr = amtMatch[1] || amtMatch[2];
    if (amtStr) amt = parseInt(amtStr, 10);
  }
  if (amt === 0) {
    if (qrString.includes("115000")) amt = 115000;
    else if (qrString.includes("350000")) amt = 350000;
    else if (qrString.includes("80000")) amt = 80000;
    else if (qrString.includes("100000")) amt = 100000;
    else if (qrString.includes("70000")) amt = 70000;
    else if (qrString.includes("60000")) amt = 60000;
  }
  return amt;
}

export function classifyVietQrField(
  amount: number
): "qr_hinh" | "qr_duong" | "qr_gplx" | "qr_lt" | null {
  if (amount === 350000 || amount === 70000) return "qr_hinh";
  if (amount === 80000) return "qr_duong";
  if (amount === 115000) return "qr_gplx";
  if (amount === 100000 || amount === 60000) return "qr_lt";
  return null;
}

/**
 * Hiển thị số tiền VNĐ bên dưới mã QR trên Trang 2 Biên bản Sát hạch
 * Khớp 1:1 với doc_generator.py lines 915-937
 */
export function formatVietQrAmountDisplay(qrUrl: string): string {
  if (!qrUrl) return "";
  try {
    if (qrUrl.startsWith("http://") || qrUrl.startsWith("https://")) {
      const parsed = new URL(qrUrl);
      const amountVal = parsed.searchParams.get("amount") || "";
      if (amountVal && /^\d+$/.test(amountVal)) {
        return Number(amountVal).toLocaleString("en-US") + " VNĐ";
      }
    } else {
      let idx = 0;
      while (idx + 4 <= qrUrl.length) {
        const tag = qrUrl.slice(idx, idx + 2);
        const length = parseInt(qrUrl.slice(idx + 2, idx + 4), 10);
        if (!Number.isFinite(length) || length < 0) break;
        const value = qrUrl.slice(idx + 4, idx + 4 + length);
        if (tag === "54" && /^\d+$/.test(value)) {
          return Number(value).toLocaleString("en-US") + " VNĐ";
        }
        if (tag === "63") break;
        idx += 4 + length;
      }
    }
  } catch {
    // ignore
  }
  return "";
}

/**
 * Tạo ảnh PNG của mã QR (dùng cho cả QRCode STT 3 chữ số và VietQR thanh toán trên Trang 2)
 */
export async function generateQrPngBuffer(
  content: string,
  options?: { scale?: number; margin?: number }
): Promise<Buffer> {
  return await QRCode.toBuffer(content, {
    type: "png",
    errorCorrectionLevel: "M",
    scale: options?.scale ?? 5,
    margin: options?.margin ?? 2,
    color: {
      dark: "#000000",
      light: "#FFFFFF",
    },
  });
}

async function decodeQrFromImageBuffer(imageBytes: Buffer): Promise<string | null> {
  // Lượt 1: Giải mã nguyên kích thước + viền trắng 24px (giúp jsQR đọc chuẩn các mã QR bị cắt sát viền trong Word)
  try {
    const pass1 = await sharp(imageBytes)
      .flatten({ background: "#ffffff" })
      .extend({
        top: 24,
        bottom: 24,
        left: 24,
        right: 24,
        background: "#ffffff",
      })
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
    // fallback pass 2
  }

  // Lượt 2: Phóng/thu chuẩn hóa 480px + sharpen nhẹ cho ảnh QR mờ hoặc quá lớn
  try {
    const pass2 = await sharp(imageBytes)
      .flatten({ background: "#ffffff" })
      .resize({ width: 480, kernel: "nearest" })
      .extend({
        top: 32,
        bottom: 32,
        left: 32,
        right: 32,
        background: "#ffffff",
      })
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
    // ignore
  }

  return null;
}

function unescapeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Quét toàn bộ đoạn văn & hình ảnh QR bên trong 1 file Word (.docx) từ CSGT/TTSH
 * Khớp 1:1 với upload_qr_folder trong main_gui.py lines 1148-1203
 */
export async function scanQrCodesFromDocxBuffer(
  docxBuffer: Buffer,
  mergeMap: Record<string, string> = DEFAULT_CCCD_MERGES
): Promise<ScannedDocxQrEntry[]> {
  const zip = new PizZip(docxBuffer);
  const docXml = zip.file("word/document.xml")?.asText();
  if (!docXml) return [];

  const relsXml = zip.file("word/_rels/document.xml.rels")?.asText() || "";
  const relIdToTarget = new Map<string, string>();
  for (const relMatch of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const tag = relMatch[0];
    const id = tag.match(/\bId="([^"]+)"/)?.[1];
    const target = tag.match(/\bTarget="([^"]+)"/)?.[1];
    if (id && target) {
      let cleanTarget = target.replace(/^\/+/, "");
      if (!cleanTarget.startsWith("word/")) {
        cleanTarget = "word/" + cleanTarget.replace(/^\.\//, "");
      }
      relIdToTarget.set(id, cleanTarget);
    }
  }

  // Duyệt tất cả các đoạn <w:p> theo đúng thứ tự xuất hiện (kể cả bên trong bảng nếu có)
  const paragraphs = docXml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) || [];
  let currentCccd = "";
  const results: ScannedDocxQrEntry[] = [];
  const decodeCache = new Map<string, string | null>();

  for (const paraXml of paragraphs) {
    const plainText = unescapeXmlEntities(
      Array.from(paraXml.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g))
        .map((m) => m[1])
        .join("")
        .trim()
    );

    if (plainText) {
      const match = plainText.match(/CCCD[^\w]*([A-Za-z0-9]+)/i);
      if (match && match[1]) {
        let cleaned = cleanCccdWithMap(match[1].trim().toUpperCase(), mergeMap);
        if (cleaned === "035096009641") cleaned = "035096009461";
        if (cleaned) currentCccd = cleaned;
      }
    }

    if (!currentCccd) continue;

    // Kiểm tra các ảnh <a:blip r:embed="rId..."/> trong đoạn hiện tại
    const blipMatches = Array.from(
      paraXml.matchAll(/<a:blip\b[^>]*\br:embed="([^"]+)"/g)
    );
    for (const bm of blipMatches) {
      const rId = bm[1];
      const targetPath = relIdToTarget.get(rId);
      if (!targetPath) continue;

      let qrString: string | null | undefined = decodeCache.get(targetPath);
      if (qrString === undefined) {
        const imgEntry = zip.file(targetPath);
        if (!imgEntry) {
          decodeCache.set(targetPath, null);
          continue;
        }
        qrString = await decodeQrFromImageBuffer(imgEntry.asNodeBuffer());
        decodeCache.set(targetPath, qrString);
      }

      if (qrString) {
        const amount = extractVietQrAmount(qrString);
        const qrType = classifyVietQrField(amount);
        results.push({
          cccd: currentCccd,
          qrString,
          amount,
          qrType,
        });
      }
    }
  }

  return results;
}
