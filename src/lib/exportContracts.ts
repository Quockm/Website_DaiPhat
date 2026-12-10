import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import { parseDateParts, toDmySlash } from "@/lib/date-utils";

const DIGITS_VI = [
  "không",
  "một",
  "hai",
  "ba",
  "bốn",
  "năm",
  "sáu",
  "bảy",
  "tám",
  "chín",
];

function readThreeDigitsVi(num: number, fullLeadingZero: boolean): string {
  const tram = Math.floor(num / 100);
  const chuc = Math.floor((num % 100) / 10);
  const donvi = num % 10;
  const parts: string[] = [];

  if (tram > 0 || fullLeadingZero) {
    parts.push(`${DIGITS_VI[tram]} trăm`);
  }

  if (chuc > 1) {
    parts.push(`${DIGITS_VI[chuc]} mươi`);
    if (donvi === 1) parts.push("mốt");
    else if (donvi === 4) parts.push("tư");
    else if (donvi === 5) parts.push("lăm");
    else if (donvi > 0) parts.push(DIGITS_VI[donvi]);
  } else if (chuc === 1) {
    parts.push("mười");
    if (donvi === 5) parts.push("lăm");
    else if (donvi > 0) parts.push(DIGITS_VI[donvi]);
  } else if (chuc === 0 && donvi > 0) {
    if (tram > 0 || fullLeadingZero) parts.push("lẻ");
    parts.push(DIGITS_VI[donvi]);
  }

  return parts.join(" ").trim();
}

/**
 * Đọc số tiền VNĐ sang chữ tiếng Việt chuẩn kế toán (VD: 10000000 -> "Mười triệu đồng./.")
 */
export function numberToVietnameseMoneyWords(amount: number): string {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (n === 0) return "Không đồng./.";

  const units = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ"];
  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    const isTop = i === groups.length - 1;
    const chunk = readThreeDigitsVi(g, !isTop);
    if (chunk) {
      words.push(units[i] ? `${chunk} ${units[i]}` : chunk);
    }
  }

  const sentence = words.join(" ").replace(/\s+/g, " ").trim();
  if (!sentence) return "Không đồng./.";
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + " đồng./.";
}

function xmlEscape(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export interface ContractRenderInput {
  template: string;
  student: {
    MaDK?: string;
    HoTen?: string;
    NgaySinh?: string;
    CCCD?: string;
    SDT?: string;
    DiaChi?: string;
    HocPhi?: number;
    MaKhoa?: string;
  };
  extraData?: {
    courseName?: string;
    hangXe?: string;
    stt?: number | string;
    soHopDong?: string;
    soVaoSo?: string;
    ngayKy?: string; // dd/mm/yyyy hoặc dd-mm-yyyy
    ngayHopDongGoc?: string;
    ngayKhaiGiang?: string;
    ngayBeGiang?: string;
    hocPhiBangChu?: string;
  };
}

/**
 * Bổ sung dữ liệu trực tiếp vào các đoạn XML của Phiếu thu (2.1/2.2) và Biên bản thanh lý (2/3)
 * nơi file Word gốc để dòng trống hoặc dấu chấm "......." mà chưa gắn MERGEFIELD.
 */
function enrichPlainLabelsInContractXml(
  docXml: string,
  params: {
    templateLower: string;
    hoTen: string;
    ngaySinh: string;
    cccd: string;
    diaChi: string;
    maKhoa: string;
    hangXe: string;
    soHopDong: string;
    dd: string;
    mm: string;
    yyyy: string;
    ngayHopDongSlash: string;
    hocPhiNum: number;
    hocPhiBangChu: string;
  }
): string {
  let out = docXml;
  const {
    templateLower,
    hoTen,
    ngaySinh,
    maKhoa,
    hangXe,
    soHopDong,
    dd,
    mm,
    yyyy,
    ngayHopDongSlash,
    hocPhiNum,
    hocPhiBangChu,
  } = params;

  const isPhieuThu = templateLower.includes("phiếu thu") || templateLower.includes("phieu thu");
  const isThanhLy = templateLower.includes("thanh lý") || templateLower.includes("bbtl");

  if (isPhieuThu || isThanhLy) {
    // Điền các đoạn văn theo từng <w:p> để không làm vỡ cấu trúc XML
    out = out.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (pBlock) => {
      const plain = pBlock.replace(/<[^>]+>/g, "").trim();

      if (isPhieuThu) {
        if (/^Họ và tên người nộp:\s*$/i.test(plain) && hoTen) {
          return pBlock.replace(
            /<\/w:p>$/,
            `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve"> ${xmlEscape(hoTen)}</w:t></w:r></w:p>`
          );
        }
        if (/^Ngày sinh:\s*$/i.test(plain) && ngaySinh) {
          return pBlock.replace(
            /<\/w:p>$/,
            `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve"> ${xmlEscape(ngaySinh)}</w:t></w:r></w:p>`
          );
        }
        if (/^Khoá đào tạo:\s*$/i.test(plain) && maKhoa) {
          return pBlock.replace(
            /<\/w:p>$/,
            `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve"> ${xmlEscape(maKhoa)}</w:t></w:r></w:p>`
          );
        }
        if (/^Kèm theo:\s*Hợp đồng đào tạo số:\s*$/i.test(plain) && soHopDong) {
          return pBlock.replace(
            /<\/w:p>$/,
            `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve"> ${xmlEscape(soHopDong)}</w:t></w:r></w:p>`
          );
        }
        if (/^Ngày\s*\.{3,}/i.test(plain)) {
          return pBlock
            .replace(/Ngày\s*\.{2,}/i, `Ngày ${dd} `)
            .replace(/tháng\s*\.{2,}/i, `tháng ${mm} `)
            .replace(/năm\s*(?:\.{2,}\s*)+/i, `năm ${yyyy} `);
        }
        if (hocPhiNum > 0 && /^Số tiền:/i.test(plain)) {
          return pBlock.replace(
            /\d{1,3}(?:\.\d{3})+\s*VNĐ/i,
            `${hocPhiNum.toLocaleString("vi-VN")} VNĐ`
          );
        }
        if (hocPhiNum > 0 && hocPhiBangChu && /^Viết bằng chữ:/i.test(plain)) {
          return pBlock.replace(
            /(Viết bằng chữ:\s*<\/w:t><\/w:r>)[\s\S]*?(<\/w:p>)$/i,
            `$1<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="24"/></w:rPr><w:t xml:space="preserve"> ${xmlEscape(hocPhiBangChu)}</w:t></w:r>$2`
          );
        }
      }

      if (isThanhLy) {
        let modified = pBlock;
        if (/ngày[.\u2026]{2,}/i.test(plain)) {
          modified = modified
            .replace(/ngày[.\u2026]+/i, `ngày ${dd}`)
            .replace(/tháng\s*[.\u2026]+/i, `tháng ${mm} `)
            .replace(/năm[.\u2026]+/i, `năm ${yyyy}`);
        }
        if (/hạng:\s*[.\u2026]{2,}/i.test(plain) && hangXe) {
          modified = modified.replace(
            /hạng:\s*[.\u2026]+/i,
            `hạng: ${xmlEscape(hangXe)}`
          );
        }
        if (/Ông\/Bà:\s*[.\u2026]{3,}/i.test(plain) && hoTen) {
          modified = modified.replace(
            /Ông\/Bà:\s*[.\u2026]+/i,
            `Ông/Bà: ${xmlEscape(hoTen)}`
          );
        }
        if (/ký ngày\s*[.\u2026/]+\d{0,4}/i.test(plain) && ngayHopDongSlash) {
          modified = modified.replace(
            /ký ngày\s*[.\u2026]+\/[.\u2026]+\/\d{4}/i,
            `ký ngày ${xmlEscape(ngayHopDongSlash)}`
          );
        }
        return modified;
      }

      return pBlock;
    });
  }

  return out;
}

export function renderContractDocxBuffer(input: ContractRenderInput): Buffer {
  const templatesDir = path.join(
    process.cwd(),
    "public",
    "templates",
    "contracts"
  );
  const cleanName = path.basename(input.template || "");
  const templatePath = path.join(templatesDir, cleanName);
  if (!cleanName || !fs.existsSync(templatePath)) {
    throw new Error(`Không tìm thấy file biểu mẫu: ${cleanName}`);
  }

  const templateContent = fs.readFileSync(templatePath, "binary");
  const zip = new PizZip(templateContent);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("Không tìm thấy word/document.xml trong biểu mẫu hợp đồng.");
  }

  let xml = docFile.asText();
  // Ngắt lệnh MERGEFIELD để Word không tự ghi đè lại giá trị đã điền
  xml = xml.replace(/MERGEFIELD\s+[^<]*<\/w:instrText>/gi, "</w:instrText>");
  zip.file("word/document.xml", xml);

  const student = input.student || {};
  const extra = input.extraData || {};
  const now = new Date();
  const signParts = parseDateParts(extra.ngayKy) || {
    dd: String(now.getDate()).padStart(2, "0"),
    mm: String(now.getMonth() + 1).padStart(2, "0"),
    yyyy: String(now.getFullYear()),
  };

  const hocPhiNum = Math.max(0, Math.round(Number(student.HocPhi) || 0));
  const hocPhiFormatted = hocPhiNum > 0 ? hocPhiNum.toLocaleString("vi-VN") : "";
  const hocPhiBangChu =
    (extra.hocPhiBangChu || "").trim() ||
    (hocPhiNum > 0 ? numberToVietnameseMoneyWords(hocPhiNum) : "");

  const maKhoaVal = student.MaKhoa || extra.courseName || "";
  const soHopDongVal = extra.soHopDong || student.MaDK || "";
  const sttVal = extra.stt ? String(extra.stt) : "1";
  const soVaoSoVal = extra.soVaoSo || sttVal;
  const hoTenVal = student.HoTen || "";
  const ngaySinhVal = toDmySlash(student.NgaySinh) || student.NgaySinh || "";
  const cccdVal = student.CCCD || "";
  const diaChiVal = student.DiaChi || "";
  const hangXeVal = extra.hangXe || "";
  const kgVal = toDmySlash(extra.ngayKhaiGiang) || extra.ngayKhaiGiang || "";
  const bgVal = toDmySlash(extra.ngayBeGiang) || extra.ngayBeGiang || "";
  const ngayHopDongSlash =
    toDmySlash(extra.ngayHopDongGoc || extra.ngayKy) ||
    `${signParts.dd}/${signParts.mm}/${signParts.yyyy}`;

  const context: Record<string, string> = {
    Số_HỢP_ĐỒNG: soHopDongVal,
    So_HOP_DONG: soHopDongVal,
    SỐ_VÀO_SỔ: soVaoSoVal,
    SO_VAO_SO: soVaoSoVal,
    Ho_Ten: hoTenVal,
    Họ_Tên: hoTenVal,
    Họ_và_tên: hoTenVal,
    HoTen: hoTenVal,
    NgaySinh: ngaySinhVal,
    Ngày_sinh: ngaySinhVal,
    CCCD: cccdVal,
    CMND: cccdVal,
    F6: cccdVal,
    SDT: student.SDT || "",
    SĐT: student.SDT || "",
    DiaChi: diaChiVal,
    Địa_chỉ: diaChiVal,
    Nơi_cư_trú: diaChiVal,
    HocPhi: hocPhiFormatted,
    Học_phí: hocPhiFormatted,
    HocPhiBangChu: hocPhiBangChu,
    MaKhoa: maKhoaVal,
    Mã_Khóa: maKhoaVal,
    "Mã Khóa": maKhoaVal,
    NGÀY_KHAI_GIẢNG: kgVal,
    NGÀY_BẾ_GIẢNG: bgVal,
    Hạng: hangXeVal,
    Năm: signParts.yyyy,
    Nam: signParts.yyyy,
    N: signParts.dd,
    T: signParts.mm,
    STT: sttVal,
  };

  let currentZip = zip;
  try {
    const nullGetter = () => "";
    const doc1 = new Docxtemplater(currentZip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter,
    });
    doc1.render(context);

    const zip2 = new PizZip(doc1.getZip().generate({ type: "nodebuffer" }));
    const doc2 = new Docxtemplater(zip2, {
      paragraphLoop: true,
      linebreaks: true,
      delimiters: { start: "«", end: "»" },
      nullGetter,
    });
    doc2.render(context);

    const zip3 = new PizZip(doc2.getZip().generate({ type: "nodebuffer" }));
    const doc3 = new Docxtemplater(zip3, {
      paragraphLoop: true,
      linebreaks: true,
      delimiters: { start: "[", end: "]" },
      nullGetter,
    });
    doc3.render(context);
    currentZip = doc3.getZip();
  } catch (err) {
    console.error("Contract Docxtemplater warning:", err);
  }

  // Hậu xử lý các mẫu Phiếu thu / Thanh lý để điền đủ dòng trống
  const finalXml = currentZip.file("word/document.xml")?.asText() || "";
  if (finalXml) {
    const enriched = enrichPlainLabelsInContractXml(finalXml, {
      templateLower: cleanName.toLowerCase(),
      hoTen: hoTenVal,
      ngaySinh: ngaySinhVal,
      cccd: cccdVal,
      diaChi: diaChiVal,
      maKhoa: maKhoaVal,
      hangXe: hangXeVal,
      soHopDong: soHopDongVal,
      dd: signParts.dd,
      mm: signParts.mm,
      yyyy: signParts.yyyy,
      ngayHopDongSlash,
      hocPhiNum,
      hocPhiBangChu,
    });
    currentZip.file("word/document.xml", enriched);
  }

  return currentZip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
}
