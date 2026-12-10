import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import ExcelJS from "exceljs";
import { parseDateParts, toDmyDash } from "@/lib/date-utils";

function formatDocDate(val?: any): string {
  if (!val) return "";
  if (val instanceof Date) return toDmyDash(val, false);
  const s = String(val).trim();
  if (!s) return "";
  if (/1899|1900-01-00/i.test(s) && /GMT/i.test(s)) return "";
  return toDmyDash(s, true);
}

function toJsDate(val?: string | null): Date | null {
  const parts = parseDateParts(val);
  if (!parts) return null;
  // Dùng 07:00 giờ địa phương tương tự template Excel để không lệch ngày khi mở Excel
  const dt = new Date(
    Number(parts.yyyy),
    Number(parts.mm) - 1,
    Number(parts.dd),
    7,
    0,
    0
  );
  return isNaN(dt.getTime()) ? null : dt;
}

function readCellText(cell: ExcelJS.Cell): string {
  const v: any = cell?.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if ("richText" in v && Array.isArray(v.richText)) {
      return v.richText.map((rt: any) => rt.text || "").join("").trim();
    }
    if ("formula" in v || "sharedFormula" in v) {
      if (v.result instanceof Date) {
        return toDmyDash(v.result, false);
      }
      return v.result != null ? String(v.result).trim() : "";
    }
    if (v instanceof Date) {
      return toDmyDash(v, false);
    }
  }
  return String(v).trim();
}

function hasFormula(cell: ExcelJS.Cell): boolean {
  const v: any = cell?.value;
  return Boolean(
    v && typeof v === "object" && ("formula" in v || "sharedFormula" in v)
  );
}

function setMasterValue(cell: ExcelJS.Cell, value: any) {
  const target = cell.master || cell;
  if (!hasFormula(target)) {
    target.value = value;
  }
}

export function buildOtoDocxBuffer(data: any): Buffer {
  const templateName = data.template;
  if (!templateName || typeof templateName !== "string") {
    throw new Error("Missing template name");
  }

  const templatesDir = path.join(
    process.cwd(),
    "public",
    "templates",
    "lesson-plans"
  );
  const templatePath = path.join(templatesDir, path.basename(templateName));
  if (
    path.extname(templatePath).toLowerCase() !== ".docx" ||
    !templatePath.startsWith(templatesDir + path.sep)
  ) {
    throw new Error("Invalid template name");
  }
  if (!fs.existsSync(templatePath)) {
    throw new Error("Template not found");
  }

  const content = fs.readFileSync(templatePath, "binary");
  const zip = new PizZip(content);

  const docXml = zip.files["word/document.xml"]?.asText() || "";
  const isDouble =
    docXml.includes("{{") ||
    />\{<\/w:t>[\s\S]{0,200}>\{<\/w:t>/.test(docXml);

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => "",
    ...(isDouble ? { delimiters: { start: "{{", end: "}}" } } : {}),
  });

  const now = new Date();
  const c1Bd = formatDocDate(data.c1?.bd);
  const c1Kt = formatDocDate(data.c1?.kt);
  const c2Bd = formatDocDate(data.c2?.bd);
  const c2Kt = formatDocDate(data.c2?.kt);
  const c3Bd = formatDocDate(data.c3?.bd);
  const c3Kt = formatDocDate(data.c3?.kt);

  // Giáo án thực hành Ô tô thực hiện từ chặng Thực hành (c2.bd hoặc c1.bd) đến kết thúc DAT (c3.kt), cho phép ghi đè trực tiếp từ màn hình Preview
  const tuNgay = formatDocDate(data.tu_ngay) || data.tu_ngay || c2Bd || c1Bd || "";
  const denNgay = formatDocDate(data.den_ngay) || data.den_ngay || c3Kt || c2Kt || c1Kt || "";
  const slHv = Number(data.sl_hv) || 0;

  const signParts = parseDateParts(data.ngay_ky || tuNgay || c1Bd) || {
    dd: String(now.getDate()).padStart(2, "0"),
    mm: String(now.getMonth() + 1).padStart(2, "0"),
    yyyy: String(now.getFullYear()),
  };
  const endParts = parseDateParts(data.ngay_thi || denNgay) || signParts;

  const defaultCoMat =
    data.hs_co_mat_common !== undefined && data.hs_co_mat_common !== ""
      ? Number(data.hs_co_mat_common)
      : slHv;
  const defaultVang =
    data.hs_vang_common !== undefined && data.hs_vang_common !== ""
      ? Number(data.hs_vang_common)
      : 0;
  const defaultTenVang = String(data.ten_hs_vang_common || "Không").trim() || "Không";
  const defaultNhanXet =
    String(
      data.nhan_xet_gv_common ||
        "Học viên nắm vững nội dung bài học, chấp hành tốt nội quy an toàn."
    ).trim();

  // Điền đầy đủ sĩ số có mặt / vắng mặt cho toàn bộ các bài học 1..15 (hỗ trợ tùy chỉnh từng bài hoặc áp chung từ cửa sổ Preview)
  const lessonAttendance: Record<string, string | number> = {};
  const customLessons = Array.isArray(data.customLessons) ? data.customLessons : [];
  for (let idx = 1; idx <= 15; idx++) {
    const customItem = customLessons.find((x: any) => Number(x?.idx) === idx);
    lessonAttendance[`hs_co_mat_${idx}`] =
      customItem?.coMat !== undefined ? customItem.coMat : defaultCoMat;
    lessonAttendance[`hs_vang_${idx}`] =
      customItem?.vang !== undefined ? customItem.vang : defaultVang;
    lessonAttendance[`ten_hs_vang_${idx}`] =
      customItem?.tenVang !== undefined ? customItem.tenVang : defaultTenVang;
    lessonAttendance[`nhan_xet_gv_${idx}`] =
      customItem?.nhanXet !== undefined ? customItem.nhanXet : defaultNhanXet;
  }

  const context: Record<string, any> = {
    ma_khoa: data.ma_khoa || "",
    makhoa: data.ma_khoa || "",
    ten_khoa: data.ten_khoa || data.ma_khoa || "",
    lop: data.lop || data.ten_khoa || data.ma_khoa || "",
    hang: data.hang || "",
    sl_hv: slHv,
    sl_xe: data.sl_xe || Math.max(1, Math.ceil(slHv / 5)),
    bien_so_xe: data.bien_so_xe || "",
    c1_bd: c1Bd,
    c1_kt: c1Kt,
    c1_ngay: data.c1?.soNgay || "0",
    c2_bd: c2Bd,
    c2_kt: c2Kt,
    c2_ngay: data.c2?.soNgay || "0",
    c3_bd: c3Bd,
    c3_kt: c3Kt,
    c3_ngay: data.c3?.soNgay || "0",
    tu_ngay: tuNgay,
    den_ngay: denNgay,
    tong_hs: slHv,
    ...lessonAttendance,
    ten_giaovien: data.ten_giaovien || "",
    ngay_ky_full:
      data.ngay_ky_full ||
      `Ngày ${signParts.dd} tháng ${signParts.mm} năm ${signParts.yyyy}`,
    ngay_thi: endParts.dd,
    thang_thi: endParts.mm,
    nam_thi: endParts.yyyy,
  };

  doc.render(context);
  return doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" });
}

function deriveShortCourseName(maKhoa: string, tenKhoa?: string): string {
  const tk = (tenKhoa || "").trim();
  if (tk && tk !== maKhoa) return tk;
  const m = maKhoa.match(/(K\d+[A-Z0-9.-]*)/i);
  return m ? m[1] : maKhoa;
}

function sumDatKm(bucketObj: any): number {
  if (!bucketObj || typeof bucketObj !== "object") return 0;
  let total = 0;
  for (const key of ["b7", "b8", "b9", "b10", "b11", "b12"]) {
    const arr = bucketObj[key];
    if (Array.isArray(arr)) {
      for (const item of arr) {
        const num = parseFloat(String(item?.km || "0").replace(",", "."));
        if (!isNaN(num)) total += num;
      }
    }
  }
  return Math.round(total * 10) / 10;
}

function fillDatWorksheet(
  ws: ExcelJS.Worksheet,
  params: {
    hv: any;
    maKhoa: string;
    bienSoXe: string;
    datData: any;
  }
) {
  const { hv, maKhoa, bienSoXe, datData } = params;

  // Dòng 1: B1 = Tên HV, C1:E1 = Ngày sinh, F1 = Xe
  setMasterValue(ws.getCell("B1"), `Tên HV: ${hv?.HoTen || ""}`);
  setMasterValue(
    ws.getCell("C1"),
    `Ngày sinh: ${formatDocDate(hv?.NgaySinh) || ""}`
  );
  setMasterValue(ws.getCell("F1"), `Xe: ${bienSoXe || ""}`);

  // Dòng 4: B4 = Khóa
  setMasterValue(ws.getCell("B4"), `Khóa : ${maKhoa || ""}`);

  if (!datData) return;

  // Xác định phạm vi dòng của từng bài để không ghi tràn sang bài kế tiếp hoặc dòng "Ôn thi / Thi tốt nghiệp"
  const lessonStarts: Array<{ row: number; bucketKey: string }> = [];
  let stopRow = ws.rowCount;
  const isMauDuongTruongBC = ws.name.toUpperCase().includes("ĐƯỜNG TRƯỜNG");

  for (let r = 5; r <= Math.min(ws.rowCount, 50); r++) {
    const bText = readCellText(ws.getRow(r).getCell(2));
    const lower = bText.toLowerCase();
    if (!lower) continue;

    if (
      lower.startsWith("ôn thi") ||
      lower.startsWith("thi tốt nghiệp") ||
      lower.startsWith("thi sát hạch") ||
      lower.includes("nhận xét của giáo viên")
    ) {
      stopRow = Math.min(stopRow, r - 1);
      break;
    }

    if (isMauDuongTruongBC) {
      // MẪU IN ĐƯỜNG TRƯỜNG của B-C & C1-C đánh số Bài 5, Bài 6, Bài 7 (đêm), Bài 8 (có tải)
      if (/^bài\s*0?5\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b8" });
      else if (/^bài\s*0?6\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b9" });
      else if (/^bài\s*0?7\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b10" });
      else if (/^bài\s*0?8\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b11" });
    } else {
      // IN DAT / DAT của B, B(STĐ), C1 đánh số Bài 7/07 .. Bài 12
      if (/^bài\s*0?7\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b7" });
      else if (/^bài\s*0?8\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b8" });
      else if (/^bài\s*0?9\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b9" });
      else if (/^bài\s*10\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b10" });
      else if (/^bài\s*11\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b11" });
      else if (/^bài\s*12\b/i.test(lower))
        lessonStarts.push({ row: r, bucketKey: "b12" });
    }
  }

  for (let idx = 0; idx < lessonStarts.length; idx++) {
    const cur = lessonStarts[idx];
    const nextStart =
      idx + 1 < lessonStarts.length ? lessonStarts[idx + 1].row - 1 : stopRow;
    const maxSlots = Math.max(1, nextStart - cur.row + 1);
    const sessions: any[] = Array.isArray(datData[cur.bucketKey])
      ? datData[cur.bucketKey]
      : [];

    // Xóa sạch dữ liệu cũ trên cột A (Ngày tháng), D (Giờ), E (Km) trong phạm vi bài
    for (let r = cur.row; r <= nextStart; r++) {
      const row = ws.getRow(r);
      setMasterValue(row.getCell(1), null);
      setMasterValue(row.getCell(4), null);
      setMasterValue(row.getCell(5), null);
    }

    for (let k = 0; k < Math.min(sessions.length, maxSlots); k++) {
      const item = sessions[k];
      if (!item) continue;
      const row = ws.getRow(cur.row + k);
      // Cột A: Ngày tháng | Cột D: Số Giờ Thực Hành | Cột E: Số Km thực hành
      setMasterValue(row.getCell(1), formatDocDate(item.dateStr) || item.dateStr || "");
      setMasterValue(row.getCell(4), item.duration || "");
      const kmNum = parseFloat(String(item.km || "").replace(",", "."));
      setMasterValue(
        row.getCell(5),
        !isNaN(kmNum) && String(item.km || "").trim() !== "" ? kmNum : item.km || ""
      );
      row.commit();
    }
  }
}

function cloneSheetFromTemplate(
  wb: ExcelJS.Workbook,
  sourceSheet: ExcelJS.Worksheet,
  newName: string
): ExcelJS.Worksheet {
  const safeName = newName.replace(/[\\/*?:[\]]/g, "_").slice(0, 31);
  const copy = wb.addWorksheet(safeName, {
    pageSetup: { ...sourceSheet.pageSetup },
    views: sourceSheet.views ? [...sourceSheet.views] : undefined,
  });

  copy.columns = sourceSheet.columns.map((col) => ({
    width: col.width,
    style: col.style ? { ...col.style } : undefined,
  }));

  for (let r = 1; r <= sourceSheet.rowCount; r++) {
    const srcRow = sourceSheet.getRow(r);
    const dstRow = copy.getRow(r);
    dstRow.height = srcRow.height;
    srcRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const dstCell = dstRow.getCell(colNumber);
      if (cell.address === cell.master.address) {
        dstCell.value = cell.value;
      }
      if (cell.style) {
        dstCell.style = JSON.parse(JSON.stringify(cell.style));
      }
    });
    dstRow.commit();
  }

  const merges: string[] = (sourceSheet as any).model?.merges || [];
  for (const range of merges) {
    try {
      copy.mergeCells(range);
    } catch {
      // Ignore overlapping merge if any
    }
  }

  return copy;
}

export async function buildOtoXlsxBuffer(payload: any): Promise<Buffer> {
  const {
    ma_khoa,
    ten_khoa,
    hang,
    template,
    students = [],
    datRecords = {},
    bien_so_xe = "",
    ten_giaovien = "",
    c1,
    c2,
    c3,
  } = payload;

  if (!template || !ma_khoa) {
    throw new Error("Missing template or ma_khoa");
  }

  const templatesDir = path.join(
    process.cwd(),
    "public",
    "templates",
    "lesson-plans"
  );
  const templatePath = path.join(templatesDir, path.basename(template));
  if (
    path.extname(templatePath).toLowerCase() !== ".xlsx" ||
    !templatePath.startsWith(templatesDir + path.sep)
  ) {
    throw new Error("Invalid template name");
  }
  if (!fs.existsSync(templatePath)) {
    throw new Error(`Template ${path.basename(template)} not found`);
  }

  const templateBuffer = fs.readFileSync(templatePath);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(templateBuffer as any);

  const shortCourseName = deriveShortCourseName(ma_khoa, ten_khoa);
  const effectiveHang = String(hang || "B").trim();
  const tuNgayStr =
    formatDocDate(c2?.bd) || formatDocDate(c1?.bd) || formatDocDate(c3?.bd) || "";
  const denNgayStr =
    formatDocDate(c3?.kt) || formatDocDate(c2?.kt) || formatDocDate(c1?.kt) || "";
  const startParts = parseDateParts(tuNgayStr || c1?.bd);
  const courseYear = startParts?.yyyy || String(new Date().getFullYear());
  const shStartDateObj = toJsDate(c2?.bd || c1?.bd);

  // Xác định sĩ số 1 nhóm xe theo từng biểu mẫu (B: 5, C1-6HV: 6, C1-7HV: 7, B-C / C1-C: 8)
  const tplUpper = path.basename(template).toUpperCase();
  const defaultGroupSize =
    tplUpper.includes("B-C") || tplUpper.includes("C1-C")
      ? 8
      : tplUpper.includes("7HV")
        ? 7
        : tplUpper.includes("6HV")
          ? 6
          : 5;

  // 1. Đổi tên Trung tâm cũ ("TIẾN THÀNH") sang "ĐẠI PHÁT" trên toàn bộ các sheet
  for (const ws of wb.worksheets) {
    for (let r = 1; r <= Math.min(ws.rowCount, 25); r++) {
      const row = ws.getRow(r);
      for (let c = 1; c <= Math.min(ws.columnCount, 15); c++) {
        const cell = row.getCell(c);
        if (cell.address !== cell.master.address) continue;
        const txt = readCellText(cell);
        if (txt.toUpperCase().includes("TIẾN THÀNH")) {
          cell.value = txt.replace(/TIẾN THÀNH/gi, "ĐẠI PHÁT");
        }
      }
    }
  }

  // 2. Điền Sheet BÌA ("B", "BÌA", "BÌA THEO DÕI")
  for (const coverName of ["BÌA", "B", "BÌA THEO DÕI"]) {
    const coverWs = wb.getWorksheet(coverName);
    if (!coverWs) continue;
    for (let r = 8; r <= Math.min(coverWs.rowCount, 24); r++) {
      const cLabel = readCellText(coverWs.getRow(r).getCell(3)).toLowerCase();
      if (cLabel.startsWith("họ và tên giáo viên")) {
        const targetCol =
          readCellText(coverWs.getRow(r).getCell(6)) !== "" ? 6 : 7;
        setMasterValue(coverWs.getRow(r).getCell(targetCol), ten_giaovien || "");
      } else if (cLabel.startsWith("biển số xe tập lái")) {
        const targetCol =
          readCellText(coverWs.getRow(r).getCell(6)) !== "" ? 6 : 7;
        setMasterValue(coverWs.getRow(r).getCell(targetCol), bien_so_xe || "");
      } else if (cLabel.startsWith("mã khóa")) {
        setMasterValue(coverWs.getRow(r).getCell(5), ma_khoa);
        setMasterValue(coverWs.getRow(r).getCell(10), shortCourseName);
        setMasterValue(coverWs.getRow(r).getCell(12), effectiveHang);
      } else if (cLabel.startsWith("năm ")) {
        setMasterValue(coverWs.getRow(r).getCell(3), `Năm ${courseYear}`);
      }
    }
  }

  // 3. Điền các Sheet Danh sách phẳng 6 cột (Row 1 = STT | Họ và tên | Ngày sinh | Số CMND/HC | Địa chỉ | GV)
  for (const ws of wb.worksheets) {
    const a1 = readCellText(ws.getCell("A1")).toLowerCase();
    const b1 = readCellText(ws.getCell("B1")).toLowerCase();
    if (a1 === "stt" && b1.includes("họ và tên")) {
      const maxClear = Math.max(ws.rowCount, students.length + 1);
      for (let r = 2; r <= maxClear; r++) {
        const row = ws.getRow(r);
        for (let c = 1; c <= 6; c++) {
          setMasterValue(row.getCell(c), null);
        }
      }
      for (let i = 0; i < students.length; i++) {
        const st = students[i];
        const row = ws.getRow(2 + i);
        row.getCell(1).value = i + 1;
        row.getCell(2).value = st.HoTen || "";
        row.getCell(3).value = formatDocDate(st.NgaySinh) || st.NgaySinh || "";
        row.getCell(4).value = st.CCCD || "";
        row.getCell(5).value = st.DiaChi || "";
        row.getCell(6).value = st.GiaoVien || ten_giaovien || "";
        row.commit();
      }
    }
  }

  // 4. Điền các Sheet Danh sách chia nhóm (Row 2 = Nhóm | STT | Họ và tên | Ngày sinh | Số CMND | Nơi cư trú | GV | SỐ XE...)
  for (const ws of wb.worksheets) {
    const a2 = readCellText(ws.getCell("A2")).toLowerCase();
    const c2Header = readCellText(ws.getCell("C2")).toLowerCase();
    if (!a2.includes("nhóm") || !c2Header.includes("họ và tên")) continue;

    // Header dòng 1: HẠNG / KHÓA / TÊN KHÓA
    if (readCellText(ws.getCell("A1")).toUpperCase().includes("HẠNG")) {
      setMasterValue(ws.getCell("C1"), effectiveHang);
    }
    if (readCellText(ws.getCell("D1")).toUpperCase().includes("KHÓA")) {
      setMasterValue(ws.getCell("E1"), ma_khoa);
    }
    const g1 = readCellText(ws.getCell("G1")).toUpperCase();
    const h1 = readCellText(ws.getCell("H1")).toUpperCase();
    if (g1.includes("TÊN KHÓA") || h1.includes("TÊN KHÓA")) {
      setMasterValue(ws.getCell("I1"), shortCourseName);
    }

    // Xác định cột Giáo viên và Biển số xe dựa trên tiêu đề dòng 2
    let gvCols: number[] = [];
    let carCols: number[] = [];
    for (let col = 7; col <= 10; col++) {
      const h = readCellText(ws.getRow(2).getCell(col)).toUpperCase();
      if (h.includes("SỐ XE") || h.includes("XE ")) carCols.push(col);
      else if (h.includes("GV")) gvCols.push(col);
    }

    // Xóa dữ liệu mẫu cũ từ dòng 3 trở đi (như dữ liệu mẫu trong C1-C, C1-6HV, C1-7HV)
    const maxRows = Math.max(ws.rowCount, students.length + 2);
    for (let r = 3; r <= maxRows; r++) {
      const row = ws.getRow(r);
      for (let col = 3; col <= 14; col++) {
        setMasterValue(row.getCell(col), null);
      }
    }

    for (let j = 0; j < students.length; j++) {
      const st = students[j];
      const r = 3 + j;
      const row = ws.getRow(r);
      const groupNo = Math.floor(j / defaultGroupSize) + 1;
      const sttInGroup = (j % defaultGroupSize) + 1;

      if (!readCellText(row.getCell(1))) {
        setMasterValue(row.getCell(1), groupNo);
      }
      setMasterValue(row.getCell(2), sttInGroup);
      setMasterValue(row.getCell(3), st.HoTen || "");
      setMasterValue(
        row.getCell(4),
        formatDocDate(st.NgaySinh) || st.NgaySinh || ""
      );
      setMasterValue(row.getCell(5), st.CCCD || "");
      setMasterValue(row.getCell(6), st.DiaChi || "");

      const gvVal = st.GiaoVien || ten_giaovien || "";
      for (const gc of gvCols) {
        setMasterValue(row.getCell(gc), gvVal);
      }
      for (const cc of carCols) {
        setMasterValue(row.getCell(cc), bien_so_xe || "");
      }
      row.commit();
    }
  }

  // 5. Điền Sheet "SỔ THEO DÕI" / "STD" (cập nhật Hạng xe, Từ ngày, Đến ngày, Mã Khóa, Xe cho từng nhóm + điền HV nếu sheet không có công thức)
  for (const trackName of ["SỔ THEO DÕI", "STD"]) {
    const trackWs = wb.getWorksheet(trackName);
    if (!trackWs) continue;

    let studentCursor = 0;
    for (let r = 1; r <= trackWs.rowCount; r++) {
      const row = trackWs.getRow(r);
      const bVal = readCellText(row.getCell(2));
      const bLower = bVal.toLowerCase();

      if (bLower.includes("hạng xe:")) {
        setMasterValue(row.getCell(3), effectiveHang);
        setMasterValue(row.getCell(5), tuNgayStr);
        setMasterValue(row.getCell(7), denNgayStr);
        row.commit();
      } else if (bLower.includes("mã khóa:") || bLower.endsWith("khóa:")) {
        setMasterValue(row.getCell(3), ma_khoa);
        setMasterValue(row.getCell(6), bien_so_xe || "");
        row.commit();
      } else {
        const aVal = readCellText(row.getCell(1));
        if (/^\d+$/.test(aVal)) {
          const st = students[studentCursor];
          // Điền trực tiếp Họ tên, Ngày sinh (dd-mm-yyyy), Địa chỉ để không bị dính kết quả cache Date cũ (GMT+0700 / 1899 / 00-01-1900) từ công thức mẫu
          row.getCell(2).value = st?.HoTen || "";
          const dobCell = row.getCell(3);
          dobCell.value = st ? formatDocDate(st?.NgaySinh) || "" : "";
          dobCell.numFmt = "@";
          row.getCell(4).value = st?.DiaChi || "";

          // Điền tổng số km thực hành DAT nếu học viên đã tải dữ liệu DAT
          const studentDat = datRecords?.[studentCursor];
          const totalKm = sumDatKm(studentDat);
          if (totalKm > 0 && !hasFormula(row.getCell(5))) {
            row.getCell(5).value = totalKm;
          }
          row.commit();
          studentCursor += 1;
        }
      }
    }
  }

  // 6. Điền Mã khóa & Ngày bắt đầu Sa hình trên các Sheet Sa Hình ("SA HÌNH", "PHÂN NGÀY SH", "SH", "MẪU HÌNH", "IN SH", "IN SA HÌNH", "MẪU IN SA HÌNH")
  for (const shName of [
    "SA HÌNH",
    "PHÂN NGÀY SH",
    "SH",
    "MẪU HÌNH",
    "IN SH",
    "IN SA HÌNH",
    "MẪU IN SA HÌNH",
  ]) {
    const shWs = wb.getWorksheet(shName);
    if (!shWs) continue;
    const b3Text = readCellText(shWs.getCell("B3")).toLowerCase();
    if (b3Text.includes("khóa")) {
      setMasterValue(shWs.getCell("B3"), `Khóa : ${ma_khoa}`);
    }
    const effectiveShStart = shStartDateObj || toJsDate(c3?.bd);
    if (effectiveShStart && shWs.getCell("A4").value instanceof Date) {
      setMasterValue(shWs.getCell("A4"), effectiveShStart);
      if (
        shWs.getCell("A5").address === shWs.getCell("A5").master.address &&
        shWs.getCell("A5").value instanceof Date
      ) {
        shWs.getCell("A5").value = effectiveShStart;
      }
      if (
        shWs.getCell("A6").address === shWs.getCell("A6").master.address &&
        shWs.getCell("A6").value instanceof Date
      ) {
        shWs.getCell("A6").value = effectiveShStart;
      }
    }

    // Tính lại toàn bộ chuỗi công thức ngày cột A (=A4, =A5+1, sharedFormula...) để cập nhật đúng ngày khóa học & xóa triệt để cache 2025 GMT+0700
    const rawFormulaByRow: Record<number, { refRow: number; addDays: number }> = {};
    const dateByRow: Record<number, Date> = {};
    for (let r = 4; r <= shWs.rowCount; r++) {
      const cellA = shWs.getRow(r).getCell(1);
      if (cellA.address !== cellA.master.address) continue;
      const cv: any = cellA.value;
      if (cv instanceof Date && !isNaN(cv.getTime())) {
        dateByRow[r] = cv;
        cellA.numFmt = "dd-mm-yyyy";
      } else if (cv && typeof cv === "object" && ("formula" in cv || "sharedFormula" in cv)) {
        let refRow: number | null = null;
        let addDays = 0;
        if (typeof cv.formula === "string") {
          const fm = cv.formula.trim().match(/^A(\d+)(?:\s*\+\s*(\d+))?$/i);
          if (fm) {
            refRow = parseInt(fm[1], 10);
            addDays = fm[2] ? parseInt(fm[2], 10) : 0;
            rawFormulaByRow[r] = { refRow, addDays };
          }
        } else if (typeof cv.sharedFormula === "string") {
          const sm = cv.sharedFormula.trim().match(/^A(\d+)$/i);
          if (sm) {
            const masterRow = parseInt(sm[1], 10);
            const masterDef = rawFormulaByRow[masterRow];
            if (masterDef) {
              refRow = masterDef.refRow + (r - masterRow);
              addDays = masterDef.addDays;
            }
          }
        }
        if (refRow !== null && dateByRow[refRow]) {
          const nextDt = new Date(dateByRow[refRow].getTime());
          nextDt.setDate(nextDt.getDate() + addDays);
          dateByRow[r] = nextDt;
          const explicitFormula = `A${refRow}${addDays ? `+${addDays}` : ""}`;
          cellA.value = { formula: explicitFormula, result: nextDt };
          cellA.numFmt = "dd-mm-yyyy";
        }
      }
    }
  }

  // 7. Điền Sheet Đường trường / DAT ("IN DAT", "DAT", "MẪU IN ĐƯỜNG TRƯỜNG")
  const datSheet =
    wb.getWorksheet("IN DAT") ||
    wb.getWorksheet("DAT") ||
    wb.getWorksheet("MẪU IN ĐƯỜNG TRƯỜNG");

  if (datSheet) {
    const datIndices = Object.keys(datRecords || {})
      .map((k) => parseInt(k, 10))
      .filter((n) => !isNaN(n) && students[n])
      .sort((a, b) => a - b);

    if (datIndices.length <= 1) {
      const idx = datIndices[0] ?? 0;
      fillDatWorksheet(datSheet, {
        hv: students[idx] || {},
        maKhoa: ma_khoa,
        bienSoXe: bien_so_xe,
        datData: datRecords?.[idx],
      });
    } else {
      // Khi khóa có nhiều học viên đã tải phiên DAT: nhân bản sheet gốc trước khi điền cho học viên đầu tiên,
      // sau đó tạo thêm các sheet riêng cho từng học viên có dữ liệu DAT để in ấn đầy đủ toàn khóa.
      const extraIndices = datIndices.slice(1);
      const clonedSheets = extraIndices.map((stIdx) => {
        const st = students[stIdx];
        const shortLastName = String(st?.HoTen || `HV${stIdx + 1}`)
          .trim()
          .split(/\s+/)
          .slice(-2)
          .join(" ");
        return {
          stIdx,
          ws: cloneSheetFromTemplate(
            wb,
            datSheet,
            `DAT ${String(stIdx + 1).padStart(2, "0")}-${shortLastName}`
          ),
        };
      });

      const firstIdx = datIndices[0];
      fillDatWorksheet(datSheet, {
        hv: students[firstIdx] || {},
        maKhoa: ma_khoa,
        bienSoXe: bien_so_xe,
        datData: datRecords?.[firstIdx],
      });

      for (const item of clonedSheets) {
        fillDatWorksheet(item.ws, {
          hv: students[item.stIdx] || {},
          maKhoa: ma_khoa,
          bienSoXe: bien_so_xe,
          datData: datRecords?.[item.stIdx],
        });
      }
    }
  }

  // Xóa sheet nháp "Sheet1" nếu có trong template (VD: STD C1 - 7HV.xlsx chỉ chứa 1 cột ngày nháp 2025)
  const emptySheet1 = wb.getWorksheet("Sheet1");
  if (
    emptySheet1 &&
    (emptySheet1.rowCount === 0 || emptySheet1.actualColumnCount <= 1)
  ) {
    wb.removeWorksheet(emptySheet1.id);
  }

  // Chuẩn hóa mọi định dạng ngày tháng trên tất cả Sheet về dd-mm-yyyy & bật tính lại công thức khi mở Excel
  (wb.calcProperties as any).fullCalcOnLoad = true;
  const gmtDateRe =
    /(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?[A-Za-z]{3}\s+\d{1,2},?\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[+-]\d{4}(?:\s*\([^)]*\))?/g;

  for (const ws of wb.worksheets) {
    ws.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        const val: any = cell.value;
        const fmt = String(cell.numFmt || "");
        const isDateFmt =
          /[dmy]/i.test(fmt) &&
          !/[#0%]/.test(fmt.replace(/yyyy|yy|mm|dd|m|d/gi, ""));
        const hasDateResult =
          val &&
          typeof val === "object" &&
          "result" in val &&
          val.result instanceof Date;
        if (val instanceof Date || hasDateResult || isDateFmt) {
          if (typeof val !== "string") {
            cell.numFmt = "dd-mm-yyyy";
          }
        }
        if (typeof val === "string" && cell.address === cell.master.address) {
          let nextStr = val;
          if (nextStr.includes("GMT")) {
            nextStr = nextStr.replace(gmtDateRe, (matched) =>
              toDmyDash(matched, false)
            );
          }
          const trimmed = nextStr.trim();
          const m = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(19\d{2}|20\d{2})$/);
          if (m) {
            const dNum = Number(m[1]);
            const mNum = Number(m[2]);
            if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12) {
              nextStr = `${String(dNum).padStart(2, "0")}-${String(mNum).padStart(2, "0")}-${m[3]}`;
            }
          }
          if (nextStr !== val) {
            cell.value = nextStr;
          }
        }
      });
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
