import PizZip from "pizzip";
import { parseDateParts, toDmySlash } from "@/lib/date-utils";

export interface CourseDecisionAllocationRow {
  stt: number;
  bienSoXe: string;
  maGv?: string;
  giaoVien: string;
  chiTieu: number;
}

export interface CourseDecisionPayload {
  maKhoa: string; // VD: "79029K262042"
  tenKhoa: string; // VD: "B_K35" hoặc "K35"
  khoaShort: string; // VD: "K35"
  trungTam: string; // "Đại Phát" | "Tiến Thành"
  hangRaw: string; // VD: "B-SS", "B-TD", "C1"
  hangCodeForNumber: string; // VD: "B", "B01", "C1" (dùng trong Số: .../QĐKHĐT/HẠNG/KHOÁ/TT.NĂM)
  hangDisplay: string; // VD: "B", "B.01", "C1" (dùng trong V/v & Điều 1)
  soThuTuQd: string; // VD: "....." hoặc "01"
  soQuyetDinhFull?: string; // Nếu truyền sẵn thì ưu tiên, ngược lại tự ghép chuẩn
  diaDanh: string; // VD: "TP.Hồ Chí Minh"
  ngayKy: string; // dd/mm/yyyy hoặc dd-mm-yyyy
  namKeHoach: string; // VD: "2026"
  ngayKhaiGiang: string; // dd/mm/yyyy
  ngayBeGiang: string; // dd/mm/yyyy (nếu trống in dòng chấm ".................................")
  luuLuong: number; // VD: 20
  nguoiLap: string; // VD: "Nguyễn Thị Lánh"
  nguoiPheDuyet: string; // VD: "Nguyễn Thị Thúy Bình"
  allocations: CourseDecisionAllocationRow[];
}

function xmlEscape(val: string | number | null | undefined): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Rút gọn mã hạng để hiển thị trên văn bản Quyết định:
 * - B-SS / B2 / B -> "B"
 * - B-TD / B01 / B.01 / B11 -> hangDisplay="B.01" (hoặc "B01" trên dòng Số: ...)
 */
export function normalizeCourseDecisionHang(rawHang: string): {
  hangCodeForNumber: string;
  hangDisplay: string;
  isMoto: boolean;
} {
  const h = String(rawHang || "B")
    .trim()
    .toUpperCase();
  if (h === "A1" || h === "A" || h === "A2") {
    return { hangCodeForNumber: h, hangDisplay: h, isMoto: true };
  }
  if (["B-TD", "BSTD", "B01", "B.01", "B1", "B11"].includes(h)) {
    return { hangCodeForNumber: "B01", hangDisplay: "B.01", isMoto: false };
  }
  if (["B-SS", "BSS", "B2", "B"].includes(h)) {
    return { hangCodeForNumber: "B", hangDisplay: "B", isMoto: false };
  }
  return { hangCodeForNumber: h, hangDisplay: h, isMoto: false };
}

/**
 * Rút gọn tên khóa cho phần tiêu đề & Số QĐ (VD: "B_K35" -> "K35", "B01-K06" -> "K06", "79029K262042" -> "K262042")
 */
export function extractShortCourseLabel(
  tenKhoa: string,
  maKhoa: string
): string {
  const tk = String(tenKhoa || "").trim();
  const mk = String(maKhoa || "").trim();

  // Tìm hậu tố dạng K35, K06, K12B... ở TenKhoa trước
  if (tk && tk !== mk) {
    const kMatch = tk.match(/(?:^|[_\-\s])(K\d+[A-Za-z0-9]*)$/i);
    if (kMatch) return kMatch[1].toUpperCase();
    return tk;
  }

  if (mk) {
    const kMatch = mk.match(/(K\d+[A-Za-z0-9]*)$/i);
    if (kMatch) return kMatch[1].toUpperCase();
    return mk;
  }
  return "K01";
}

export function getCenterAbbreviation(trungTam: string): {
  upperName: string;
  shortCode: string;
} {
  const norm = String(trungTam || "Đại Phát")
    .trim()
    .toLowerCase();
  if (norm.includes("tiến thành") || norm.includes("tien thanh") || norm === "tt") {
    return { upperName: "TIẾN THÀNH", shortCode: "TT" };
  }
  return { upperName: "ĐẠI PHÁT", shortCode: "ĐP" };
}

export function buildDecisionNumberString(params: {
  soThuTuQd?: string;
  hangCodeForNumber: string;
  khoaShort: string;
  trungTam: string;
  nam: string;
}): string {
  const seq = String(params.soThuTuQd || "").trim() || ".....";
  const { shortCode } = getCenterAbbreviation(params.trungTam);
  const hang = String(params.hangCodeForNumber || "B").trim().toUpperCase();
  const khoa = String(params.khoaShort || "K01").trim().toUpperCase();
  const nam = String(params.nam || new Date().getFullYear()).trim();
  return `${seq}/QĐKHĐT/${hang}/${khoa}/${shortCode}.${nam}`;
}

export function formatSigningDateLine(
  diaDanh: string,
  ngayKy: string
): { line: string; year: string } {
  const place = String(diaDanh || "TP.Hồ Chí Minh").trim();
  const parsed = parseDateParts(ngayKy) || parseDateParts(new Date());
  if (!parsed) {
    const y = String(new Date().getFullYear());
    return {
      line: `${place}, ngày .... tháng .... năm ${y}`,
      year: y,
    };
  }
  return {
    line: `${place}, ngày ${parsed.dd} tháng ${parsed.mm} năm ${parsed.yyyy}`,
    year: parsed.yyyy,
  };
}

function runXml(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    sizeHalfPt?: number;
  }
): string {
  const sz = opts?.sizeHalfPt || 26; // 13pt chuẩn hành chính
  const rPr =
    `<w:rPr>` +
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>` +
    (opts?.bold ? `<w:b/><w:bCs/>` : "") +
    (opts?.italic ? `<w:i/><w:iCs/>` : "") +
    (opts?.underline ? `<w:u w:val="single"/>` : "") +
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` +
    `</w:rPr>`;
  return `<w:r>${rPr}<w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
}

function pXml(
  runsXml: string,
  opts?: {
    align?: "left" | "center" | "right" | "both";
    beforeTwips?: number;
    afterTwips?: number;
    lineTwips?: number;
    leftIndentTwips?: number;
    hangingTwips?: number;
    keepNext?: boolean;
  }
): string {
  const jc = opts?.align ? `<w:jc w:val="${opts.align}"/>` : "";
  const before = opts?.beforeTwips ?? 0;
  const after = opts?.afterTwips ?? 110;
  const line = opts?.lineTwips ?? 300; // 1.25x line spacing
  const ind =
    opts?.leftIndentTwips || opts?.hangingTwips
      ? `<w:ind w:left="${opts?.leftIndentTwips || 0}"${
          opts?.hangingTwips ? ` w:hanging="${opts.hangingTwips}"` : ""
        }/>`
      : "";
  const keep = opts?.keepNext ? `<w:keepNext/>` : "";
  return `<w:p><w:pPr>${keep}<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="auto"/>${ind}${jc}</w:pPr>${runsXml}</w:p>`;
}

function bulletParagraphXml(runsXml: string, afterTwips = 100): string {
  const bulletRun = runXml("•\t", { bold: false });
  return (
    `<w:p>` +
    `<w:pPr>` +
    `<w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs>` +
    `<w:spacing w:before="0" w:after="${afterTwips}" w:line="310" w:lineRule="auto"/>` +
    `<w:ind w:left="720" w:hanging="360"/>` +
    `<w:jc w:val="both"/>` +
    `</w:pPr>` +
    bulletRun +
    runsXml +
    `</w:p>`
  );
}

/**
 * Sinh file Word (.docx) chuẩn OOXML khớp 100% với mẫu Quyết định mở khóa 2 trang của Trung tâm
 */
export function generateCourseDecisionDocxBuffer(
  payload: CourseDecisionPayload
): Buffer {
  const centerInfo = getCenterAbbreviation(payload.trungTam);
  const hangNorm = normalizeCourseDecisionHang(payload.hangRaw);
  const displayHang = payload.hangDisplay || hangNorm.hangDisplay;
  const hangForNo = payload.hangCodeForNumber || hangNorm.hangCodeForNumber;
  const khoaShort =
    payload.khoaShort ||
    extractShortCourseLabel(payload.tenKhoa, payload.maKhoa);

  const signing = formatSigningDateLine(payload.diaDanh, payload.ngayKy);
  const kgParts = parseDateParts(payload.ngayKhaiGiang);
  const namKeHoach =
    payload.namKeHoach || kgParts?.yyyy || signing.year || "2026";

  const soQdFull =
    (payload.soQuyetDinhFull || "").trim() ||
    buildDecisionNumberString({
      soThuTuQd: payload.soThuTuQd,
      hangCodeForNumber: hangForNo,
      khoaShort,
      trungTam: payload.trungTam,
      nam: namKeHoach,
    });

  const kgSlash = toDmySlash(payload.ngayKhaiGiang) || payload.ngayKhaiGiang || "...................";
  const bgSlash =
    toDmySlash(payload.ngayBeGiang) ||
    (payload.ngayBeGiang && payload.ngayBeGiang !== "-"
      ? payload.ngayBeGiang
      : ".................................");

  const loaiXeText = hangNorm.isMoto ? "mô tô" : "ô tô";

  // 1. Bảng Quốc hiệu - Tiêu ngữ (2 cột không viền)
  const headerTableXml =
    `<w:tbl>` +
    `<w:tblPr>` +
    `<w:tblW w:w="9500" w:type="dxa"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `</w:tblBorders>` +
    `</w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="4150"/><w:gridCol w:w="5350"/></w:tblGrid>` +
    `<w:tr>` +
    // Cột trái
    `<w:tc><w:tcPr><w:tcW w:w="4150" w:type="dxa"/></w:tcPr>` +
    pXml(runXml("TRUNG TÂM GDNN", { bold: true, sizeHalfPt: 25 }), {
      align: "center",
      afterTwips: 50,
      lineTwips: 260,
    }) +
    pXml(runXml(centerInfo.upperName, { bold: true, sizeHalfPt: 25 }), {
      align: "center",
      afterTwips: 90,
      lineTwips: 260,
    }) +
    pXml(runXml(`Số:${soQdFull}`, { sizeHalfPt: 25 }), {
      align: "center",
      afterTwips: 40,
      lineTwips: 260,
    }) +
    `</w:tc>` +
    // Cột phải
    `<w:tc><w:tcPr><w:tcW w:w="5350" w:type="dxa"/></w:tcPr>` +
    pXml(
      runXml("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", {
        bold: true,
        sizeHalfPt: 25,
      }),
      { align: "center", afterTwips: 50, lineTwips: 260 }
    ) +
    pXml(
      runXml("Độc lập - Tự do - Hạnh phúc", {
        bold: true,
        sizeHalfPt: 26,
      }),
      { align: "center", afterTwips: 90, lineTwips: 260 }
    ) +
    pXml(runXml(signing.line, { italic: true, sizeHalfPt: 25 }), {
      align: "center",
      afterTwips: 40,
      lineTwips: 260,
    }) +
    `</w:tc>` +
    `</w:tr>` +
    `</w:tbl>`;

  // 2. Bảng Điều 2: Phân bổ chỉ tiêu đào tạo (4 cột có viền đen)
  const allocationRowsXml = (
    payload.allocations.length > 0
      ? payload.allocations
      : [{ stt: 1, bienSoXe: "---", giaoVien: "---", chiTieu: payload.luuLuong || 0 }]
  )
    .map((row, idx) => {
      const sttStr = String(row.stt || idx + 1);
      const chiTieuStr =
        row.chiTieu > 0 && row.chiTieu < 10
          ? `0${row.chiTieu}`
          : String(row.chiTieu || 0);
      return (
        `<w:tr>` +
        `<w:trPr><w:cantSplit/><w:trHeight w:val="460" w:hRule="atLeast"/></w:trPr>` +
        `<w:tc><w:tcPr><w:tcW w:w="1150" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
        pXml(runXml(sttStr, { sizeHalfPt: 25 }), {
          align: "center",
          beforeTwips: 60,
          afterTwips: 60,
          lineTwips: 260,
        }) +
        `</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:w="2350" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
        pXml(runXml(row.bienSoXe || "", { sizeHalfPt: 25 }), {
          align: "center",
          beforeTwips: 60,
          afterTwips: 60,
          lineTwips: 260,
        }) +
        `</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:w="4100" w:type="dxa"/><w:vAlign w:val="center"/><w:tcMar><w:left w:w="160" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>` +
        pXml(runXml(row.giaoVien || "", { sizeHalfPt: 25 }), {
          align: "left",
          beforeTwips: 60,
          afterTwips: 60,
          lineTwips: 260,
        }) +
        `</w:tc>` +
        `<w:tc><w:tcPr><w:tcW w:w="1800" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
        pXml(runXml(chiTieuStr, { sizeHalfPt: 25 }), {
          align: "center",
          beforeTwips: 60,
          afterTwips: 60,
          lineTwips: 260,
        }) +
        `</w:tc>` +
        `</w:tr>`
      );
    })
    .join("");

  const allocationTableXml =
    `<w:tbl>` +
    `<w:tblPr>` +
    `<w:tblW w:w="9400" w:type="dxa"/>` +
    `<w:jc w:val="center"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/>` +
    `<w:left w:val="single" w:sz="6" w:space="0" w:color="000000"/>` +
    `<w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/>` +
    `<w:right w:val="single" w:sz="6" w:space="0" w:color="000000"/>` +
    `<w:insideH w:val="single" w:sz="6" w:space="0" w:color="000000"/>` +
    `<w:insideV w:val="single" w:sz="6" w:space="0" w:color="000000"/>` +
    `</w:tblBorders>` +
    `</w:tblPr>` +
    `<w:tblGrid>` +
    `<w:gridCol w:w="1150"/>` +
    `<w:gridCol w:w="2350"/>` +
    `<w:gridCol w:w="4100"/>` +
    `<w:gridCol w:w="1800"/>` +
    `</w:tblGrid>` +
    // Header row
    `<w:tr>` +
    `<w:trPr><w:tblHeader/><w:cantSplit/><w:trHeight w:val="620" w:hRule="atLeast"/></w:trPr>` +
    `<w:tc><w:tcPr><w:tcW w:w="1150" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:vAlign w:val="center"/></w:tcPr>` +
    pXml(runXml("STT", { bold: true, sizeHalfPt: 25 }), {
      align: "center",
      beforeTwips: 60,
      afterTwips: 60,
      lineTwips: 260,
    }) +
    `</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="2350" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:vAlign w:val="center"/></w:tcPr>` +
    pXml(runXml("Biển số xe", { bold: true, sizeHalfPt: 25 }), {
      align: "center",
      beforeTwips: 60,
      afterTwips: 60,
      lineTwips: 260,
    }) +
    `</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="4100" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:vAlign w:val="center"/></w:tcPr>` +
    pXml(runXml("Giáo viên giảng dạy", { bold: true, sizeHalfPt: 25 }), {
      align: "center",
      beforeTwips: 60,
      afterTwips: 60,
      lineTwips: 260,
    }) +
    `</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="1800" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:vAlign w:val="center"/></w:tcPr>` +
    pXml(runXml("Chỉ tiêu", { bold: true, sizeHalfPt: 25 }), {
      align: "center",
      beforeTwips: 40,
      afterTwips: 20,
      lineTwips: 250,
    }) +
    pXml(runXml("(Hồ sơ)", { bold: true, sizeHalfPt: 25 }), {
      align: "center",
      beforeTwips: 0,
      afterTwips: 40,
      lineTwips: 250,
    }) +
    `</w:tc>` +
    `</w:tr>` +
    allocationRowsXml +
    `</w:tbl>`;

  // 3. Bảng Chữ ký (2 cột không viền)
  const signatureTableXml =
    `<w:tbl>` +
    `<w:tblPr>` +
    `<w:tblW w:w="9400" w:type="dxa"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
    `</w:tblBorders>` +
    `</w:tblPr>` +
    `<w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4900"/></w:tblGrid>` +
    `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
    `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>` +
    pXml(runXml("Người lập", { bold: true }), {
      align: "center",
      beforeTwips: 80,
      afterTwips: 20,
      lineTwips: 260,
    }) +
    pXml(runXml("(Trình ký)", { bold: true }), {
      align: "center",
      afterTwips: 20,
      lineTwips: 260,
    }) +
    pXml(runXml("(Ký, ghi rõ họ tên)", { italic: true }), {
      align: "center",
      afterTwips: 1150,
      lineTwips: 260,
    }) +
    pXml(runXml(payload.nguoiLap || "", { bold: true }), {
      align: "center",
      afterTwips: 60,
      lineTwips: 260,
    }) +
    `</w:tc>` +
    `<w:tc><w:tcPr><w:tcW w:w="4900" w:type="dxa"/></w:tcPr>` +
    pXml(runXml("Đại diện trung tâm", { bold: true }), {
      align: "center",
      beforeTwips: 80,
      afterTwips: 20,
      lineTwips: 260,
    }) +
    pXml(runXml("(Người phê duyệt)", { bold: true }), {
      align: "center",
      afterTwips: 20,
      lineTwips: 260,
    }) +
    pXml(runXml("(Ký, đóng dấu, ghi rõ họ tên)", { italic: true }), {
      align: "center",
      afterTwips: 1150,
      lineTwips: 260,
    }) +
    pXml(runXml(payload.nguoiPheDuyet || "", { bold: true }), {
      align: "center",
      afterTwips: 60,
      lineTwips: 260,
    }) +
    `</w:tc>` +
    `</w:tr>` +
    `</w:tbl>`;

  const bodyXml =
    headerTableXml +
    pXml(runXml("QUYẾT ĐỊNH", { bold: true, sizeHalfPt: 30 }), {
      align: "center",
      beforeTwips: 260,
      afterTwips: 70,
      lineTwips: 280,
    }) +
    pXml(
      runXml(
        `(V/v: Ban hành kế hoạch tổ chức đào tạo lái xe hạng ${displayHang} – khóa ${khoaShort})`,
        { italic: true }
      ),
      { align: "center", afterTwips: 100, lineTwips: 280 }
    ) +
    pXml(
      runXml(`BAN LÃNH ĐẠO TRUNG TÂM GDNN ${centerInfo.upperName}`, {
        bold: true,
      }),
      { align: "center", afterTwips: 160, lineTwips: 280 }
    ) +
    // 3 Căn cứ
    bulletParagraphXml(
      runXml(
        "Căn cứ chức năng, nhiệm vụ và quyền hạn của ban lãnh đạo Trung Tâm;",
        { italic: true }
      ),
      90
    ) +
    bulletParagraphXml(
      runXml(
        `Căn cứ vào kế hoạch đào tạo năm ${namKeHoach} đã được phê duyệt;`,
        { italic: true }
      ),
      90
    ) +
    bulletParagraphXml(
      runXml(
        `Xét đề nghị của Phòng Đào tạo về việc tổ chức lớp đào tạo lái xe ${loaiXeText};`,
        { italic: true }
      ),
      130
    ) +
    // Điều 1
    pXml(
      runXml("Điều 1. ", { bold: true }) +
        runXml(
          `Phê duyệt kế hoạch tổ chức đào tạo lái xe hạng ${displayHang} chi tiết như sau:`
        ),
      { align: "both", afterTwips: 100, lineTwips: 300 }
    ) +
    bulletParagraphXml(
      runXml("Tên khóa học: ") +
        runXml(payload.maKhoa || payload.tenKhoa, { bold: true }),
      90
    ) +
    bulletParagraphXml(
      runXml("Dự kiến khai giảng: ") + runXml(kgSlash, { bold: true }),
      90
    ) +
    bulletParagraphXml(
      runXml("Dự kiến bế giảng: ") + runXml(bgSlash, { bold: true }),
      90
    ) +
    bulletParagraphXml(
      runXml("Dự kiến số lượng học viên: ") +
        runXml(`${payload.luuLuong} học viên`, { bold: true }),
      130
    ) +
    // Điều 2
    pXml(
      runXml("Điều 2. ", { bold: true }) +
        runXml("Phân bổ chỉ tiêu đào tạo:"),
      { align: "both", afterTwips: 80, lineTwips: 300 }
    ) +
    pXml(
      runXml(
        "Phòng Đào tạo phối hợp với các giáo viên thực hiện công tác giảng dạy theo phân bổ sau:"
      ),
      { align: "both", afterTwips: 120, lineTwips: 300 }
    ) +
    allocationTableXml +
    // Điều 3
    pXml(runXml("Điều 3. Trách nhiệm thực hiện:", { bold: true }), {
      align: "both",
      beforeTwips: 180,
      afterTwips: 100,
      lineTwips: 300,
    }) +
    bulletParagraphXml(
      runXml(
        "Phòng Đào tạo: Cam kết chịu trách nhiệm về kế hoạch đào tạo theo quy định của Sở xây dựng. Sau khi kế hoạch được Ban lãnh đạo phê duyệt, Phòng Đào tạo sẽ chuyển dữ liệu đầy đủ sang bộ phận Tuyển sinh."
      ),
      110
    ) +
    bulletParagraphXml(
      runXml(
        "Bộ phận Tuyển sinh: Căn cứ trên dữ liệu đã được phê duyệt từ Phòng Đào tạo, bộ phận Tuyển sinh thực hiện soạn thảo và đăng tải thông báo tuyển sinh công khai, đảm bảo công tác chiêu sinh diễn ra kịp thời và đúng tiến độ của Trung tâm."
      ),
      140
    ) +
    // Điều 4
    pXml(
      runXml("Điều 4. ", { bold: true }) +
        runXml(
          "Quyết định này có hiệu lực kể từ ngày ký. Các phòng ban, bộ phận và cá nhân liên quan chịu trách nhiệm thi hành Quyết định này./."
        ),
      { align: "both", afterTwips: 220, lineTwips: 300, keepNext: true }
    ) +
    signatureTableXml;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<w:body>` +
    bodyXml +
    `<w:sectPr>` +
    `<w:pgSz w:w="11906" w:h="16838"/>` + // A4 chuẩn (210mm x 297mm)
    `<w:pgMar w:top="1134" w:right="1020" w:bottom="1134" w:left="1418" w:header="720" w:footer="720" w:gutter="0"/>` +
    `</w:sectPr>` +
    `</w:body>` +
    `</w:document>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults>` +
    `<w:rPrDefault><w:rPr>` +
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>` +
    `<w:sz w:val="26"/><w:szCs w:val="26"/>` +
    `<w:lang w:val="vi-VN"/>` +
    `</w:rPr></w:rPrDefault>` +
    `</w:docDefaults>` +
    `</w:styles>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const docRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `</Relationships>`;

  const zip = new PizZip();
  zip.file("[Content_Types].xml", contentTypesXml);
  zip.file("_rels/.rels", rootRelsXml);
  zip.file("word/document.xml", documentXml);
  zip.file("word/styles.xml", stylesXml);
  zip.file("word/_rels/document.xml.rels", docRelsXml);

  return zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
}
