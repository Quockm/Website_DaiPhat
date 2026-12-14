import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import JSZip from "jszip";
import sharp from "sharp";
import { parseDateParts, toDmySlash } from "@/lib/date-utils";
import {
  DEFAULT_THEORY_MAX_SCORES,
  normalizeDisplayHangForMinutes,
  resolveTheoryMaxScoreForHang,
  sanitizeTheoryMaxScoreConfig,
  type CourseLabelMode,
  type GraduationMinutesDocType,
  type GraduationMinutesOutputFormat,
  type TheoryMaxScoreConfig,
} from "@/lib/graduation-minutes-config";

export {
  DEFAULT_THEORY_MAX_SCORES,
  normalizeDisplayHangForMinutes,
  resolveTheoryMaxScoreForHang,
  sanitizeTheoryMaxScoreConfig,
  type CourseLabelMode,
  type GraduationMinutesDocType,
  type GraduationMinutesOutputFormat,
  type TheoryMaxScoreConfig,
};

export interface GraduationMinutesStudentInput {
  stt: number;
  cccd: string;
  maDk: string;
  hoTen: string;
  ngaySinh: string;
  hang: string;
  maKhoa: string;
  tenKhoa: string;
  trungTam: string;
  giaoVien: string;
  sbd: string;
  examDate: string;
  photoBuffer?: Buffer | null;
}

export interface GraduationMinutesRenderOptions {
  docType: GraduationMinutesDocType;
  examDateDmy?: string;
  fillTeacher?: boolean;
  autoNumberSbd?: boolean;
  courseLabelMode?: CourseLabelMode;
  theoryMaxScores?: Partial<TheoryMaxScoreConfig>;
}

const TEMPLATE_DIR = path.join(
  process.cwd(),
  "public",
  "templates",
  "graduation"
);
const TEMPLATE_TONG_HOP = path.join(
  TEMPLATE_DIR,
  "Bien_Ban_Tot_Nghiep_2_Tong_Hop.docx"
);
const TEMPLATE_THUC_HANH = path.join(
  TEMPLATE_DIR,
  "Bien_Ban_Tot_Nghiep_1_Thuc_Hanh.docx"
);

function xmlEscape(val: string): string {
  return String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatCourseLabel(
  st: GraduationMinutesStudentInput,
  mode: CourseLabelMode
): string {
  const mk = (st.maKhoa || "").trim();
  const tk = (st.tenKhoa || "").trim();
  if (mode === "MA_KHOA") return mk || tk;
  if (mode === "TEN_KHOA") return tk || mk;
  if (mk && tk && mk !== tk) return `${mk} (${tk})`;
  return mk || tk;
}

export async function preparePortrait3x4Jpeg(
  rawBuf: Buffer
): Promise<Buffer | null> {
  try {
    if (!rawBuf || rawBuf.length < 100) return null;
    return await sharp(rawBuf)
      .rotate()
      .resize(360, 480, { fit: "cover", position: "attention" })
      .jpeg({ quality: 92, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * Tạo khối XML <w:drawing><wp:anchor ...> đặt ảnh 3x4 vào đúng tọa độ khung ảnh gốc của Mẫu 2
 * (posOffset H = -342900 relativeFrom="column", posOffset V = 191770 relativeFrom="paragraph",
 *  extent cx="1114425" cy="1428750" ~ 3.1cm x 4.0cm, viền đen mảnh 0.5pt)
 */
function buildFloating3x4PhotoDrawingXml(
  relId: string,
  uniqueIdNum: number
): string {
  const anchorHex = (0x70000000 + uniqueIdNum)
    .toString(16)
    .toUpperCase()
    .slice(0, 8);
  const editHex = (0x40000000 + uniqueIdNum)
    .toString(16)
    .toUpperCase()
    .slice(0, 8);

  return (
    `<w:drawing>` +
    `<wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1" wp14:anchorId="${anchorHex}" wp14:editId="${editHex}">` +
    `<wp:simplePos x="0" y="0"/>` +
    `<wp:positionH relativeFrom="column"><wp:posOffset>-342900</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="paragraph"><wp:posOffset>191770</wp:posOffset></wp:positionV>` +
    `<wp:extent cx="1114425" cy="1428750"/>` +
    `<wp:effectExtent l="0" t="0" r="19050" b="19050"/>` +
    `<wp:wrapNone/>` +
    `<wp:docPr id="${uniqueIdNum}" name="AnhThe3x4_${uniqueIdNum}"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
    `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:nvPicPr><pic:cNvPr id="${uniqueIdNum}" name="photo_${uniqueIdNum}.jpg"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr>` +
    `<a:xfrm><a:off x="0" y="0"/><a:ext cx="1114425" cy="1428750"/></a:xfrm>` +
    `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
    `<a:ln w="6350"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln>` +
    `</pic:spPr>` +
    `</pic:pic>` +
    `</a:graphicData>` +
    `</a:graphic>` +
    `</wp:anchor>` +
    `</w:drawing>`
  );
}

/**
 * Thay thế toàn bộ cụm MERGEFIELD phức tạp (<w:fldChar begin>...MERGEFIELD X...<w:fldChar end>)
 * bằng 1 run chữ in đậm giữ nguyên định dạng <w:rPr> gốc của trường đó.
 */
function replaceMergeFieldsInXml(
  xml: string,
  values: Record<string, string>
): string {
  const complexFieldRegex =
    /<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:fldChar\s+w:fldCharType="begin"\s*\/>[\s\S]*?<w:instrText[^>]*>([\s\S]*?)<\/w:instrText>[\s\S]*?<w:fldChar\s+w:fldCharType="end"\s*\/>\s*<\/w:r>/g;

  return xml.replace(complexFieldRegex, (fullMatch, instrRaw: string) => {
    const cleanedInstr = instrRaw
      .replace(/&quot;/g, "")
      .replace(/"/g, "")
      .trim();
    const fieldMatch = cleanedInstr.match(/MERGEFIELD\s+([^\s\\]+)/i);
    if (!fieldMatch) return fullMatch;

    const fieldKey = fieldMatch[1].trim();
    const val =
      values[fieldKey] ??
      values[fieldKey.toUpperCase()] ??
      values[fieldKey.toLowerCase()];
    if (val === undefined) return fullMatch;

    const rPrMatch = fullMatch.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    const rPr =
      rPrMatch?.[0] ||
      `<w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/><w:sz w:val="24"/></w:rPr>`;

    return `<w:r>${rPr}<w:t xml:space="preserve">${xmlEscape(val)}</w:t></w:r>`;
  });
}

/**
 * Chuẩn hóa ID hình vẽ/khung chữ khi nhân bản nhiều học viên vào chung 1 file Word
 */
function deduplicateDrawingIds(
  bodyChunk: string,
  studentIndex: number,
  keepShapetype: boolean
): string {
  let localCounter = 1;
  const baseId = (studentIndex + 1) * 10000;
  let out = bodyChunk;

  if (!keepShapetype) {
    out = out.replace(/<v:shapetype\b[\s\S]*?<\/v:shapetype>/g, "");
  }

  out = out.replace(
    /<wp:docPr\s+id="(\d+)"/g,
    () => `<wp:docPr id="${baseId + localCounter++}"`
  );

  out = out.replace(/wp14:anchorId="([0-9A-Fa-f]{8})"/g, () => {
    const hex = ((0x30000000 + baseId + localCounter++) >>> 0)
      .toString(16)
      .toUpperCase()
      .padStart(8, "0")
      .slice(0, 8);
    return `wp14:anchorId="${hex}"`;
  });

  out = out.replace(
    /<v:shape\b([^>]*?)\sid="([^"]+)"/g,
    (_m, attrs) => `<v:shape${attrs} id="_x0000_s${baseId + localCounter++}"`
  );

  return out;
}

const FIXED_GRADUATION_SECTION_TITLES: Record<string, string> = {
  "KẾT QUẢ KIỂM TRA LÝ THUYẾT": "I. KẾT QUẢ KIỂM TRA LÝ THUYẾT",
  "KẾT QUẢ KIỂM TRA BẰNG PHẦN MỀM MÔ PHỎNG CÁC TÌNH HUỐNG GIAO THÔNG":
    "II. KẾT QUẢ KIỂM TRA BẰNG PHẦN MỀM MÔ PHỎNG CÁC TÌNH HUỐNG GIAO THÔNG",
  "KẾT QUẢ KIỂM TRA THỰC HÀNH LÁI XE HÌNH CHỮ CHI":
    "III. KẾT QUẢ KIỂM TRA THỰC HÀNH LÁI XE HÌNH CHỮ CHI",
  "KẾT QUẢ KIỂM TRA THỰC HÀNH LÁI XE TRONG HÌNH":
    "IV. KẾT QUẢ KIỂM TRA THỰC HÀNH LÁI XE TRONG HÌNH",
  "KẾT QUẢ KIỂM TRA THỰC HÀNH LÁI XE TRÊN ĐƯỜNG":
    "V. KẾT QUẢ KIỂM TRA THỰC HÀNH LÁI XE TRÊN ĐƯỜNG",
};

/**
 * Cố định chữ số La Mã I, II, III, IV, V vào 5 tiêu đề phần thi trên Biên bản Tổng hợp,
 * loại bỏ hoàn toàn <w:numPr> để không bị Word tự tăng số (VI, VII...) khi gộp nhiều học viên.
 */
function lockFixedGraduationSectionHeadings(bodyXml: string): string {
  return bodyXml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paraXml) => {
    const plainNorm = paraXml
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase()
      .replace(/^(?:I|II|III|IV|V)\.\s*/, "");

    const fixedTitle = FIXED_GRADUATION_SECTION_TITLES[plainNorm];
    if (!fixedTitle) return paraXml;

    const openTag = paraXml.match(/^<w:p\b[^>]*>/)?.[0] || "<w:p>";
    let pPr = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "<w:pPr/>";
    pPr = pPr.replace(/<w:numPr>[\s\S]*?<\/w:numPr>/g, "");
    pPr = pPr.replace(/<w:pStyle\b[^>]*\/>/g, "");
    if (/<w:ind\b[^>]*\/>/.test(pPr)) {
      pPr = pPr.replace(
        /<w:ind\b[^>]*\/>/,
        '<w:ind w:left="-360" w:right="-360"/>'
      );
    } else if (pPr === "<w:pPr/>") {
      pPr = '<w:pPr><w:ind w:left="-360" w:right="-360"/></w:pPr>';
    } else {
      pPr = pPr.replace(
        "</w:pPr>",
        '<w:ind w:left="-360" w:right="-360"/></w:pPr>'
      );
    }

    return (
      `${openTag}${pPr}` +
      `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/></w:rPr>` +
      `<w:t>${xmlEscape(fixedTitle)}</w:t></w:r></w:p>`
    );
  });
}

/**
 * Biến đổi các dòng đặc thù (Số BD, Giáo viên, Tên Trung tâm, Ngày tháng năm, Khung ảnh 3x4)
 */
function customizeStudentBodyXml(params: {
  templateBodyXml: string;
  student: GraduationMinutesStudentInput;
  studentIndex: number;
  options: GraduationMinutesRenderOptions;
  photoRelId: string | null;
  isSummaryTemplate: boolean;
}): string {
  const {
    student,
    studentIndex,
    options,
    photoRelId,
    isSummaryTemplate,
  } = params;
  let xml = params.templateBodyXml;

  const displayHang = normalizeDisplayHangForMinutes(
    student.hang,
    student.maKhoa
  );
  const dobDisplay = toDmySlash(student.ngaySinh || "") || student.ngaySinh || "";
  const courseDisplay = formatCourseLabel(
    student,
    options.courseLabelMode || "CA_HAI"
  );

  // 1. Điền các trường MERGEFIELD chính
  xml = replaceMergeFieldsInXml(xml, {
    Họ_và_tên: (student.hoTen || "").trim().toUpperCase(),
    HỌ_VÀ_TÊN: (student.hoTen || "").trim().toUpperCase(),
    Năm_Sinh: dobDisplay,
    Ngày_sinh: dobDisplay,
    CCCD: (student.cccd || "").trim(),
    HẠNG: displayHang,
    Hạng: displayHang,
    Mã_khóa: courseDisplay,
  });

  // 2. Nhúng ảnh 3x4 vào khung "Ảnh màu 3cm x 4cm" trên Biên bản Tổng hợp (Mẫu 2)
  if (isSummaryTemplate && photoRelId) {
    const idx3cm = xml.indexOf("3cm");
    if (idx3cm !== -1) {
      const acStart = xml.lastIndexOf("<mc:AlternateContent", idx3cm);
      const acEndTag = "</mc:AlternateContent>";
      const acEndIdx = xml.indexOf(acEndTag, idx3cm);
      if (acStart !== -1 && acEndIdx !== -1) {
        const drawingXml = buildFloating3x4PhotoDrawingXml(
          photoRelId,
          900000 + studentIndex + 1
        );
        xml =
          xml.slice(0, acStart) +
          drawingXml +
          xml.slice(acEndIdx + acEndTag.length);
      }
    }
  }

  // 2b. Điền "Số điểm tối đa" phần thi Lý thuyết theo từng Hạng trên Biên bản Tổng hợp (Mẫu 2)
  if (isSummaryTemplate) {
    const theoryMax = resolveTheoryMaxScoreForHang(
      student.hang,
      student.maKhoa,
      options.theoryMaxScores
    );
    const theoryRunXml =
      `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/></w:rPr>` +
      `<w:t>${xmlEscape(String(theoryMax))}</w:t></w:r>`;

    if (xml.includes('w14:paraId="3621C25D"')) {
      xml = xml.replace(
        /(<w:p\b[^>]*w14:paraId="3621C25D"[^>]*>[\s\S]*?)(<\/w:p>)/,
        `$1${theoryRunXml}$2`
      );
    } else {
      // Fallback an toàn: tìm bảng đầu tiên có tiêu đề "Số điểm tối đa" ngay sau dòng "KẾT QUẢ KIỂM TRA LÝ THUYẾT"
      const ltHeadingIdx = xml.indexOf("LÝ THUYẾT");
      if (ltHeadingIdx !== -1) {
        const tblStart = xml.indexOf("<w:tbl>", ltHeadingIdx);
        const tblEnd = xml.indexOf("</w:tbl>", tblStart);
        if (tblStart !== -1 && tblEnd !== -1) {
          const tblXml = xml.slice(tblStart, tblEnd + "</w:tbl>".length);
          const trList = tblXml.match(/<w:tr[\s>][\s\S]*?<\/w:tr>/g);
          if (trList && trList.length >= 2) {
            const secondRowFixed = trList[1].replace(
              /(<w:tc>[\s\S]*?<w:p\b[^>]*>[\s\S]*?)(<\/w:p>)/,
              `$1${theoryRunXml}$2`
            );
            const updatedTbl = tblXml.replace(trList[1], secondRowFixed);
            xml =
              xml.slice(0, tblStart) +
              updatedTbl +
              xml.slice(tblEnd + "</w:tbl>".length);
          }
        }
      }
    }
  }

  // 3. Phân tích ngày thi nếu người dùng có chọn Ngày thi Tốt nghiệp
  const effectiveExamDate = (
    options.examDateDmy ||
    student.examDate ||
    ""
  ).trim();
  const parsedExamDate = effectiveExamDate
    ? parseDateParts(effectiveExamDate)
    : null;

  const effectiveSbd =
    (student.sbd || "").trim() ||
    (options.autoNumberSbd ? String(studentIndex + 1).padStart(3, "0") : "");

  const isTienThanh = (student.trungTam || "")
    .toLowerCase()
    .includes("tiến thành");
  const teacherName = options.fillTeacher ? (student.giaoVien || "").trim() : "";

  // 4. Xử lý cấp độ từng đoạn <w:p> không chứa khung vẽ phức tạp (<mc:AlternateContent> / <w:drawing>)
  xml = xml.replace(/<w:p[\s>][\s\S]*?<\/w:p>/g, (paraXml) => {
    const hasDrawing =
      paraXml.includes("<mc:AlternateContent") ||
      paraXml.includes("<w:drawing") ||
      paraXml.includes("<w:pict");

    const plain = paraXml.replace(/<[^>]+>/g, "").trim();
    if (!plain) return paraXml;

    // 4a. Điền Số BD (nếu có SBD hoặc bật đánh SBD tự động)
    if (!hasDrawing && effectiveSbd && /^Số\s*BD\s*:\s*$/i.test(plain)) {
      const pPr = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "";
      return (
        `<w:p>${pPr}` +
        `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>` +
        `<w:t xml:space="preserve">Số BD: ${xmlEscape(effectiveSbd)}</w:t></w:r></w:p>`
      );
    }

    // 4b. Điền Họ và tên giáo viên trong Mẫu 1 Thực hành (nếu bật tùy chọn và HV đã phân công GV)
    if (
      !hasDrawing &&
      teacherName &&
      /^Họ\s+và\s+tên\s+giáo\s+viên\s*:/i.test(plain)
    ) {
      const pPr = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "";
      return (
        `<w:p>${pPr}` +
        `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/></w:rPr>` +
        `<w:t xml:space="preserve">Họ và tên giáo viên: </w:t></w:r>` +
        `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/><w:sz w:val="24"/></w:rPr>` +
        `<w:t>${xmlEscape(teacherName)}</w:t></w:r></w:p>`
      );
    }

    // 4c. Đổi tên Trung tâm sang Tiến Thành nếu học viên thuộc Tiến Thành
    if (!hasDrawing && isTienThanh) {
      if (plain === "TT GDNN Đại Phát") {
        const pPr = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "";
        return (
          `<w:p>${pPr}` +
          `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:bCs/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>` +
          `<w:t>TT GDNN Tiến Thành</w:t></w:r></w:p>`
        );
      }
      if (plain === "TRUNG TÂM GDNN ĐẠI PHÁT") {
        return paraXml.replace(
          "TRUNG TÂM GDNN ĐẠI PHÁT",
          "TRUNG TÂM GDNN TIẾN THÀNH"
        );
      }
      if (/^Học lái xe tại cơ sở đào tạo:/i.test(plain)) {
        const pPr = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "";
        return (
          `<w:p>${pPr}` +
          `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/></w:rPr>` +
          `<w:t>Học lái xe tại cơ sở đào tạo: Trung tâm GDNN Tiến Thành</w:t></w:r></w:p>`
        );
      }
    }

    // 4d. Điền ngày tháng năm thi (áp dụng cho cả đoạn văn thường lẫn đoạn trong Text Box chữ ký Chủ tịch HĐ)
    if (
      !hasDrawing &&
      parsedExamDate &&
      /Hồ\s*Chí\s*Minh,\s*ngày\s*[….]+/i.test(plain)
    ) {
      const pPr = paraXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "";
      const prefix = plain.startsWith("Tp.") ? "Tp." : "TP.";
      return (
        `<w:p>${pPr}` +
        `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:i/><w:iCs/></w:rPr>` +
        `<w:t>${prefix} Hồ Chí Minh, ngày ${parsedExamDate.dd} tháng ${parsedExamDate.mm} năm ${parsedExamDate.yyyy}</w:t></w:r></w:p>`
      );
    }

    return paraXml;
  });

  // 4e. Điền ngày tháng năm nằm bên trong <w:txbxContent> của khung chữ ký Chủ tịch HĐ (Mẫu 2)
  if (parsedExamDate) {
    xml = xml.replace(
      /(<w:txbxContent>[\s\S]*?)(<w:p[\s>][\s\S]*?<\/w:p>)([\s\S]*?<\/w:txbxContent>)/g,
      (fullTxbx) =>
        fullTxbx.replace(/<w:p[\s>][\s\S]*?<\/w:p>/g, (innerP) => {
          const innerPlain = innerP.replace(/<[^>]+>/g, "").trim();
          if (!/Hồ\s*Chí\s*Minh,\s*ngày\s*[….]+/i.test(innerPlain)) {
            return innerP;
          }
          const pPr = innerP.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0] || "";
          return (
            `<w:p>${pPr}` +
            `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:i/><w:iCs/></w:rPr>` +
            `<w:t>TP. Hồ Chí Minh, ngày ${parsedExamDate.dd} tháng ${parsedExamDate.mm} năm ${parsedExamDate.yyyy}</w:t></w:r></w:p>`
          );
        })
    );
  }

  return deduplicateDrawingIds(xml, studentIndex, studentIndex === 0);
}

/**
 * Tạo nội dung XML Header góc trên bên trái in đậm số STT ở đầu mỗi hồ sơ (y hệt [[tt]] trên Biên bản Sát hạch)
 * Đặt trong vùng Header độc lập nên tuyệt đối không đẩy nội dung trang xuống hay sinh trang trắng.
 */
function buildStudentSttHeaderXml(sttNum: number | string): string {
  const cleanStt = String(sttNum || "").trim();
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:p>` +
    `<w:pPr>` +
    `<w:ind w:hanging="720"/>` +
    `<w:spacing w:before="0" w:after="0" w:line="220" w:lineRule="auto"/>` +
    `</w:pPr>` +
    `<w:r>` +
    `<w:rPr>` +
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/>` +
    `<w:b/><w:bCs/>` +
    `<w:sz w:val="22"/><w:szCs w:val="22"/>` +
    `</w:rPr>` +
    `<w:t>${xmlEscape(cleanStt)}</w:t>` +
    `</w:r>` +
    `</w:p>` +
    `</w:hdr>`
  );
}

/**
 * Gắn <w:headerReference w:type="default" r:id="..."/> vào <w:sectPr> của từng học viên
 * và đặt khoảng cách lề header sát mép trên (w:header="160") giống Biên bản Sát hạch.
 */
function injectHeaderRefIntoSectPr(sectPrXml: string, headerRelId: string): string {
  let out = sectPrXml.replace(/<w:headerReference\b[^>]*\/>/g, "");
  out = out.replace(
    /<w:sectPr\b[^>]*>/,
    (openTag) => `${openTag}<w:headerReference w:type="default" r:id="${headerRelId}"/>`
  );
  if (/<w:pgMar\b/.test(out)) {
    out = out.replace(/<w:pgMar\b([^>]*?)\/>/, (_m, attrs: string) => {
      const updatedAttrs = /\bw:header="/.test(attrs)
        ? attrs.replace(/\bw:header="\d+"/, 'w:header="160"')
        : `${attrs} w:header="160"`;
      return `<w:pgMar${updatedAttrs}/>`;
    });
  }
  return out;
}

/**
 * Sinh 1 file Word (.docx) duy nhất chứa 1 hoặc N học viên (ngắt trang chuẩn giữa các học viên
 * và in riêng số STT lên đầu trang Header của từng học viên y hệt Biên bản Sát hạch)
 */
export async function buildMergedTemplateDocx(params: {
  templateKind: "TONG_HOP" | "THUC_HANH";
  students: GraduationMinutesStudentInput[];
  options: GraduationMinutesRenderOptions;
}): Promise<Buffer> {
  const { templateKind, students, options } = params;
  const templatePath =
    templateKind === "TONG_HOP" ? TEMPLATE_TONG_HOP : TEMPLATE_THUC_HANH;

  if (!fs.existsSync(templatePath)) {
    throw new Error(`Không tìm thấy biểu mẫu gốc: ${path.basename(templatePath)}`);
  }

  const rawTemplate = fs.readFileSync(templatePath);
  const zip = new PizZip(rawTemplate);

  // Gỡ liên kết Mail Merge Excel cục bộ trong settings.xml để Word mở file không hiện hộp thoại SQL cảnh báo
  const settingsFile = zip.file("word/settings.xml");
  if (settingsFile) {
    const cleanSettings = settingsFile
      .asText()
      .replace(/<w:mailMerge[\s\S]*?<\/w:mailMerge>/g, "");
    zip.file("word/settings.xml", cleanSettings);
  }
  if (zip.file("word/_rels/settings.xml.rels")) {
    zip.remove("word/_rels/settings.xml.rels");
  }

  const docXml = zip.file("word/document.xml")?.asText() || "";
  const bodyOpenMatch = docXml.match(/<w:body[^>]*>/);
  if (!bodyOpenMatch || bodyOpenMatch.index === undefined) {
    throw new Error("Cấu trúc biểu mẫu Word không hợp lệ (thiếu w:body).");
  }
  const bodyContentStart = bodyOpenMatch.index + bodyOpenMatch[0].length;
  const bodyCloseIdx = docXml.lastIndexOf("</w:body>");
  const bodyAllInner = docXml.slice(bodyContentStart, bodyCloseIdx);

  const lastSectIdx = bodyAllInner.lastIndexOf("<w:sectPr");
  const rawBaseBodyChunk =
    lastSectIdx !== -1 ? bodyAllInner.slice(0, lastSectIdx) : bodyAllInner;
  const baseBodyChunk =
    templateKind === "TONG_HOP"
      ? lockFixedGraduationSectionHeadings(rawBaseBodyChunk)
      : rawBaseBodyChunk;
  const sectPrXml =
    lastSectIdx !== -1 ? bodyAllInner.slice(lastSectIdx) : "<w:sectPr/>";

  let relsXml = zip.file("word/_rels/document.xml.rels")?.asText() || "";
  let contentTypesXml = zip.file("[Content_Types].xml")?.asText() || "";
  let hasEmbeddedAnyJpg = false;

  const renderedChunks: string[] = [];
  const studentSectPrs: string[] = [];

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    const effectiveStt = Number(st.stt) > 0 ? Number(st.stt) : i + 1;
    let photoRelId: string | null = null;

    if (templateKind === "TONG_HOP" && st.photoBuffer) {
      const formattedJpg = await preparePortrait3x4Jpeg(st.photoBuffer);
      if (formattedJpg) {
        const mediaFileName = `stu_photo_${i + 1}.jpg`;
        photoRelId = `rIdStuPhoto${i + 1}`;
        zip.file(`word/media/${mediaFileName}`, formattedJpg);
        relsXml = relsXml.replace(
          "</Relationships>",
          `<Relationship Id="${photoRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${mediaFileName}"/></Relationships>`
        );
        hasEmbeddedAnyJpg = true;
      }
    }

    // Tạo Header riêng chứa số STT góc trên đầu hồ sơ cho học viên thứ i (như Biên bản Sát hạch)
    const hdrFileName = `header_grad_stt_${i + 1}.xml`;
    const hdrRelId = `rIdGradSttHdr${i + 1}`;
    zip.file(`word/${hdrFileName}`, buildStudentSttHeaderXml(effectiveStt));
    relsXml = relsXml.replace(
      "</Relationships>",
      `<Relationship Id="${hdrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="${hdrFileName}"/></Relationships>`
    );
    if (!contentTypesXml.includes(`/word/${hdrFileName}`)) {
      contentTypesXml = contentTypesXml.replace(
        "</Types>",
        `<Override PartName="/word/${hdrFileName}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>`
      );
    }
    studentSectPrs.push(injectHeaderRefIntoSectPr(sectPrXml, hdrRelId));

    const chunk = customizeStudentBodyXml({
      templateBodyXml: baseBodyChunk,
      student: { ...st, stt: effectiveStt },
      studentIndex: i,
      options,
      photoRelId,
      isSummaryTemplate: templateKind === "TONG_HOP",
    });

    renderedChunks.push(chunk);
  }

  if (
    hasEmbeddedAnyJpg &&
    !/Extension="jpg"/i.test(contentTypesXml)
  ) {
    contentTypesXml = contentTypesXml.replace(
      "</Types>",
      `<Default Extension="jpg" ContentType="image/jpeg"/></Types>`
    );
  }
  zip.file("[Content_Types].xml", contentTypesXml);

  zip.file("word/_rels/document.xml.rels", relsXml);

  // Giữa mỗi học viên dùng Section Break riêng để mỗi học viên giữ đúng số STT trên đầu trang của mình
  let finalBodyInner = "";
  for (let i = 0; i < renderedChunks.length; i++) {
    finalBodyInner += renderedChunks[i];
    if (i < renderedChunks.length - 1) {
      finalBodyInner += `<w:p><w:pPr>${studentSectPrs[i]}</w:pPr></w:p>`;
    } else {
      finalBodyInner += studentSectPrs[i];
    }
  }

  const finalDocXml =
    docXml.slice(0, bodyContentStart) +
    finalBodyInner +
    docXml.slice(bodyCloseIdx);

  zip.file("word/document.xml", finalDocXml);

  return zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
}

function sanitizeFileSlug(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

/**
 * Đóng gói .ZIP chứa cả file Word gộp in nhanh (00_GOP_IN_...) lẫn các file Word lẻ từng học viên
 */
export async function buildGraduationMinutesZipPackage(params: {
  students: GraduationMinutesStudentInput[];
  options: GraduationMinutesRenderOptions;
}): Promise<Buffer> {
  const { students, options } = params;
  const archive = new JSZip();
  const includeTongHop =
    options.docType === "TONG_HOP" || options.docType === "CA_HAI";
  const includeThucHanh =
    options.docType === "THUC_HANH" || options.docType === "CA_HAI";

  if (includeTongHop) {
    const mergedTh = await buildMergedTemplateDocx({
      templateKind: "TONG_HOP",
      students,
      options,
    });
    archive.file(
      `00_GOP_IN_BIEN_BAN_TONG_HOP_CO_HINH_(${students.length}_HV).docx`,
      mergedTh
    );
  }

  if (includeThucHanh) {
    const mergedPr = await buildMergedTemplateDocx({
      templateKind: "THUC_HANH",
      students,
      options,
    });
    archive.file(
      `00_GOP_IN_3_BIEN_BAN_THUC_HANH_(${students.length}_HV).docx`,
      mergedPr
    );
  }

  const subFolderTongHop = includeTongHop
    ? archive.folder("1_Bien_Ban_Tong_Hop_Co_Hinh_Tung_HV")
    : null;
  const subFolderThucHanh = includeThucHanh
    ? archive.folder("2_Bien_Ban_Thuc_Hanh_Tung_HV")
    : null;

  for (let i = 0; i < students.length; i++) {
    const st = students[i];
    const effectiveStt = Number(st.stt) > 0 ? Number(st.stt) : i + 1;
    const num = String(effectiveStt).padStart(3, "0");
    const slug = sanitizeFileSlug(st.hoTen || st.cccd || `HV_${num}`);
    const singleOpts: GraduationMinutesRenderOptions = {
      ...options,
      autoNumberSbd: false,
    };
    const stWithSbd: GraduationMinutesStudentInput = {
      ...st,
      stt: effectiveStt,
      sbd:
        st.sbd ||
        (options.autoNumberSbd ? String(effectiveStt).padStart(3, "0") : ""),
    };

    if (subFolderTongHop) {
      const buf = await buildMergedTemplateDocx({
        templateKind: "TONG_HOP",
        students: [stWithSbd],
        options: singleOpts,
      });
      subFolderTongHop.file(`${num}_${slug}_${st.cccd}_BB_TongHop.docx`, buf);
    }

    if (subFolderThucHanh) {
      const buf = await buildMergedTemplateDocx({
        templateKind: "THUC_HANH",
        students: [stWithSbd],
        options: singleOpts,
      });
      subFolderThucHanh.file(`${num}_${slug}_${st.cccd}_BB_ThucHanh.docx`, buf);
    }
  }

  return await archive.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
}
