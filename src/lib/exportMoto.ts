import fs from "fs";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import ExcelJS from "exceljs";
import { parseDateParts, toDmyDash } from "@/lib/date-utils";

function formatMotoDateDash(val?: any): string {
  if (!val) return "";
  if (val instanceof Date) return toDmyDash(val, false);
  const s = String(val).trim();
  if (!s) return "";
  if (/1899|1900-01-00/i.test(s) && /GMT/i.test(s)) return "";
  return toDmyDash(s, true) || s;
}

function getSeededRandom(seedStr: string) {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed << 5) - seed + seedStr.charCodeAt(i);
    seed |= 0;
  }
  seed = Math.abs(seed);
  return function() {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
}

function getComputedDates(khai_giang: any, ngay_thi: any, dates: any) {
  const parseDateStr = (dateStr: string) => {
    const p = parseDateParts(dateStr);
    if (!p) return null;
    return new Date(p.year, p.month - 1, p.day);
  };

  const getNextWorkingDay = (date: Date) => {
    const nextDate = new Date(date);
    nextDate.setDate(nextDate.getDate() + 1);
    if (nextDate.getDay() === 0) {
      nextDate.setDate(nextDate.getDate() + 1);
    }
    return nextDate;
  };

  let computedDates: string[] = [];
  let curr = parseDateStr(khai_giang || dates?.[0] || ngay_thi);
  if (curr) {
    if (curr.getDay() === 0) curr = getNextWorkingDay(curr);
    for (let i = 0; i < 30; i++) {
      const dd = String(curr.getDate()).padStart(2, "0");
      const mm = String(curr.getMonth() + 1).padStart(2, "0");
      const yyyy = curr.getFullYear();
      computedDates.push(`${dd}-${mm}-${yyyy}`);
      curr = getNextWorkingDay(curr);
    }
  } else {
    computedDates = Array.isArray(dates)
      ? dates.map((d: any) => formatMotoDateDash(d))
      : [];
  }
  return computedDates;
}

function getCourseAbsences(ma_khoa: string, students: any[], totalDays: number) {
  const rand = getSeededRandom(ma_khoa);
  let absencesByDay: { [day: number]: number[] } = {}; 
  
  if (totalDays > 0 && students && students.length > 0) {
    const numAbsentDays = Math.floor(rand() * 3) + 1; // 1 to 3 days
    for (let i = 0; i < numAbsentDays; i++) {
      const d = Math.floor(rand() * totalDays);
      if (!absencesByDay[d]) absencesByDay[d] = [];
      const numHv = Math.floor(rand() * 3) + 1; // 1 to 3 students
      for (let j = 0; j < numHv; j++) {
        const hvIdx = Math.floor(rand() * students.length);
        if (!absencesByDay[d].includes(hvIdx)) {
          absencesByDay[d].push(hvIdx);
        }
      }
    }
  }
  return absencesByDay; 
}

export async function generateMotoDocxBuffer(data: any): Promise<Buffer> {
  const { 
    template, 
    khoa, 
    hang, 
    ngay_thi, 
    tu_ngay, 
    den_ngay, 
    ngay_ky_full, 
    lop, 
    giao_vien, 
    students 
  } = data;

  if (!template) throw new Error("Missing template");

  const templatePath = path.join(process.cwd(), "public", "templates", "lesson-plans", template);
  if (!fs.existsSync(templatePath)) throw new Error(`Template not found: ${template}`);

  const content = fs.readFileSync(templatePath, "binary");
  const zip = new PizZip(content);

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: '{{', end: '}}' },
    parser: function (tag) {
      return {
        get: function (scope) {
          if (tag === '.') return scope;
          return scope[tag] || "";
        }
      };
    },
    errorLogging: false,
  });

  const NHAN_XET_POOL = [
    "Lớp học nghiêm túc, tham gia đầy đủ",
    "Học viên tiếp thu bài tốt, thái độ học tập nghiêm túc",
    "Lớp học sôi nổi, nhiều ý kiến xây dựng",
    "Đảm bảo an toàn tuyệt đối trong quá trình học",
    "Học viên hoàn thành tốt nội dung đề ra",
    "Thái độ học tập tốt, hoàn thành đầy đủ bài tập",
    "Lớp học đạt yêu cầu, học viên nghiêm túc",
    "Tiếp thu nhanh các nội dung thực hành",
    "Học viên có ý thức tốt, tham gia đầy đủ",
    "Hoàn thành tốt các kỹ năng cơ bản",
    "Lớp học tập trung, nắm vững lý thuyết",
    "Thực hành tốt, thái độ tích cực"
  ];

  const tong_hs =
    data.sl_hv_override !== undefined && data.sl_hv_override !== ""
      ? Number(data.sl_hv_override)
      : khoa?.sl_hv || students?.length || 0;
  const tuNgayDash = formatMotoDateDash(tu_ngay);
  const denNgayDash = formatMotoDateDash(den_ngay);
  const ngayThiDash = formatMotoDateDash(ngay_thi);

  let ngay_thi_str = ngayThiDash;
  let th_thi = "";
  let nm_thi = "";
  let ng_thi = "";

  const thiParts = parseDateParts(ngay_thi);
  if (thiParts) {
    ng_thi = thiParts.dd;
    th_thi = thiParts.mm;
    nm_thi = thiParts.yyyy;
    ngay_thi_str = `Ngày ${ng_thi} tháng ${th_thi} năm ${nm_thi}`;
  }

  const context: any = {
    makhoa: khoa?.ma_khoa || "",
    ma_khoa: khoa?.ma_khoa || "",
    hang: hang || "",
    sl_hv: tong_hs.toString(),
    tong_hs: tong_hs.toString(),
    ngay_thi: ng_thi,
    thang_thi: th_thi,
    nam_thi: nm_thi,
    ngay_thi_full: ngay_thi_str,
    tu_ngay: tuNgayDash,
    den_ngay: denNgayDash,
    ngay_ky_full: ngay_ky_full || "",
    ten_giaovien: giao_vien || "",
    lop: lop || "",
  };

  const ma_khoa = khoa?.ma_khoa || "MOTO";
  const computedDates = getComputedDates(khoa?.khai_giang, ngay_thi, data.dates);
  const totalDays = Math.min(computedDates.length, 10);
  const absencesByDay = getCourseAbsences(ma_khoa, students || [], totalDays);
  const rand = getSeededRandom(ma_khoa + "_nx");

  const customNhanXet = String(data.nhan_xet_gv_common || "").trim();
  for (let i = 1; i <= 20; i++) {
    let dayAbsences = absencesByDay[i - 1] || [];
    let hs_vang =
      data.hs_vang_common !== undefined && data.hs_vang_common !== ""
        ? Number(data.hs_vang_common)
        : dayAbsences.length;
    let hs_co_mat =
      data.hs_co_mat_common !== undefined && data.hs_co_mat_common !== ""
        ? Number(data.hs_co_mat_common)
        : Math.max(0, tong_hs - hs_vang);
    let ten_hs_vang =
      data.ten_hs_vang_common !== undefined && data.ten_hs_vang_common !== ""
        ? String(data.ten_hs_vang_common)
        : hs_vang > 0 && students?.[0]
          ? dayAbsences
              .map((idx) => students[idx]?.HoTen)
              .filter(Boolean)
              .join(", ") || "Không"
          : "Không";

    const nx =
      customNhanXet || NHAN_XET_POOL[Math.floor(rand() * NHAN_XET_POOL.length)];
    context[`hs_vang_${i}`] = hs_vang.toString();
    context[`hs_co_mat_${i}`] = hs_co_mat.toString();
    context[`ten_hs_vang_${i}`] = ten_hs_vang;
    context[`nhan_xet_gv_${i}`] = nx;
  }

  context["hs_vang"] = context["hs_vang_1"] || "0";
  context["hs_co_mat"] = context["hs_co_mat_1"] || tong_hs.toString();
  context["ten_hs_vang"] = context["ten_hs_vang_1"] || "Không";
  context["nhan_xet_gv"] = context["nhan_xet_gv_1"] || "";

  try {
    doc.render(context);
  } catch (error: any) {
    throw error;
  }

  // Hỗ trợ mẫu GA A1m.docx & BIA A1m/Am.docx: chuẩn hóa mọi ngày tháng sang dd-mm-yyyy
  const outZip = doc.getZip();
  const renderedXml = outZip.file("word/document.xml")?.asText() || "";
  if (renderedXml) {
    let patched = renderedXml;
    patched = patched.replace(
      /<w:p\b[^>]*>[\s\S]*?<\/w:p>/g,
      (pBlk) => {
        const plain = pBlk.replace(/<[^>]+>/g, "");
        if (/Thực hiện từ ngày\s*[.\u2026/]+\d{0,4}/i.test(plain) && (tuNgayDash || denNgayDash)) {
          return pBlk.replace(
            /(<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>|)(<w:r\b[\s\S]*<\/w:r>)/,
            `$1<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="26"/></w:rPr><w:t xml:space="preserve">      Thực hiện từ ngày ${tuNgayDash || "..."} đến ngày ${denNgayDash || "..."}</w:t></w:r>`
          );
        }
        if (/Ngày\s*[.\u2026]+\s*tháng\s*[.\u2026]+\s*năm\s*\d{4}/i.test(plain) && ngay_ky_full) {
          return pBlk.replace(
            /(<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>|)(<w:r\b[\s\S]*<\/w:r>)/,
            `$1<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:i/><w:sz w:val="26"/></w:rPr><w:t xml:space="preserve">${ngay_ky_full}</w:t></w:r>`
          );
        }
        // Chuyển dòng "Ngày thi: dd /mm /yyyy" trên BIA A1m.docx & BIA Am.docx thành chuẩn "Ngày thi: dd-mm-yyyy"
        if (/Ngày thi:/i.test(plain) && ngayThiDash) {
          return pBlk.replace(
            /(<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>|)(<w:r\b[\s\S]*<\/w:r>)/,
            `$1<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:b/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">Ngày thi: ${ngayThiDash}</w:t></w:r>`
          );
        }
        return pBlk;
      }
    );
    outZip.file("word/document.xml", patched);
  }

  return outZip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

export async function generateMotoXlsxBuffer(data: any): Promise<Buffer> {
  const { 
    excelTemplate, 
    khoa, 
    hang,
    ngay_thi, 
    tu_ngay,
    den_ngay,
    khai_giang,
    lop, 
    gv_lt,
    gv_th, 
    dates,
    students 
  } = data;

  if (!excelTemplate) throw new Error("Missing excelTemplate");

  const templatePath = path.join(process.cwd(), "public", "templates", "lesson-plans", excelTemplate);
  if (!fs.existsSync(templatePath)) throw new Error(`Template not found: ${excelTemplate}`);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(templatePath);

  const ma_khoa = khoa?.ma_khoa || "MOTO";
  const quyet_dinh = khoa?.quyet_dinh || ma_khoa;
  const sl_hv = khoa?.sl_hv || students?.length || 0;

  const tuNgayDash = formatMotoDateDash(tu_ngay);
  const denNgayDash = formatMotoDateDash(den_ngay);
  const ngayThiDash = formatMotoDateDash(ngay_thi);
  const khaiGiangDash = formatMotoDateDash(khai_giang || khoa?.khai_giang);

  const getDayName = (dateStr: string) => {
    const p = parseDateParts(dateStr);
    if (!p) return "";
    const d = new Date(p.year, p.month - 1, p.day);
    if (isNaN(d.getTime())) return "";
    const day = d.getDay();
    return day === 0 ? "CN" : `${day + 1}`;
  };

  const computedDates = getComputedDates(khaiGiangDash, ngayThiDash, dates);
  const totalDays = Math.min(computedDates.length, 10);
  const absencesByDay = getCourseAbsences(ma_khoa, students || [], totalDays);

  const sheetBia = workbook.getWorksheet("BÌA");
  if (sheetBia) {
    sheetBia.getCell("E20").value = `Mô tô hạng ${hang || "A1"}`;
    sheetBia.getCell("F20").value = ""; 
    sheetBia.getCell("E22").value = ma_khoa;
    sheetBia.getCell("F22").value = ""; 
    sheetBia.getCell("E23").value = ngayThiDash;
    sheetBia.getCell("F23").value = ""; 
  }

  const sheetTT = workbook.getWorksheet("THÔNG TIN LỚP HỌC");
  if (sheetTT) {
    const qdText = `2. Quyết định thành lập lớp học: ${quyet_dinh}`;
    sheetTT.getCell("B13").value = qdText;
    sheetTT.getCell("F13").value = qdText;
    const ssText = `          a)  Sĩ số lớp học: ${sl_hv}`;
    sheetTT.getCell("B17").value = ssText;
    sheetTT.getCell("E17").value = ssText;
    sheetTT.getCell("E20").value = gv_lt || gv_th || "";
    sheetTT.getCell("E21").value = gv_th || "";
    sheetTT.getCell("E25").value = "x";
    sheetTT.getCell("E25").alignment = { horizontal: "right" };
    sheetTT.getCell("E26").value = "x";
    sheetTT.getCell("E26").alignment = { horizontal: "right" };
    sheetTT.getCell("G27").value = "x";
    sheetTT.getCell("G27").alignment = { horizontal: "right" };
  }

  const sheetTKB = workbook.getWorksheet("THỜI KHÓA BIỂU");
  if (sheetTKB) {
    let dateIdx = 0;
    sheetTKB.eachRow((row, r) => {
      row.eachCell((cell, c) => {
        if (cell.isMerged && cell.master.address !== cell.address) return;
        const val = String(cell.value || "");
        if (val.toLowerCase().includes("thứ")) {
          if (dateIdx < computedDates.length) {
            const dStr = formatMotoDateDash(computedDates[dateIdx]);
            const dayName = getDayName(dStr);
            cell.value = `Thứ ${dayName}   ${dStr}`;
            dateIdx++;
          } else {
            cell.value = ""; 
          }
        }
      });
    });

    sheetTKB.getCell("E2").value = tuNgayDash;
    sheetTKB.getCell("G2").value = denNgayDash;
    sheetTKB.getCell("E17").value = tuNgayDash;
    sheetTKB.getCell("G17").value = denNgayDash;
    sheetTKB.getCell("C11").value = gv_lt || "";
    sheetTKB.getCell("C13").value = gv_th || "";
    sheetTKB.getCell("C26").value = gv_lt || "";
    sheetTKB.getCell("C28").value = gv_th || "";
  }

  let sheetDS = workbook.getWorksheet("DANH SÁCH");
  if (!sheetDS) sheetDS = workbook.getWorksheet("THEO DÕI");

  if (sheetDS && students && students.length > 0) {
    if (totalDays > 0) {
      const row5 = sheetDS.getRow(5);
      for (let i = 0; i < totalDays; i++) {
        const col = 3 + i;
        const cell = row5.getCell(col);
        cell.value = formatMotoDateDash(computedDates[i]);
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      }
      row5.commit();
    }

    const startRow = 6;
    students.forEach((hv: any, idx: number) => {
      const row = sheetDS!.getRow(startRow + idx);
      row.getCell(1).value = idx + 1;
      row.getCell(2).value = hv.HoTen || "";
      
      let soNgayVang = 0;
      for (let i = 0; i < totalDays; i++) {
        const dayAbsences = absencesByDay[i] || [];
        const isVang = dayAbsences.includes(idx);
        
        const cell = row.getCell(3 + i);
        cell.value = isVang ? "x" : "";
        cell.alignment = { horizontal: "center", vertical: "middle" };
        if (isVang) soNgayVang++;
      }

      if (soNgayVang > 0) {
        const mCell = row.getCell(13);
        mCell.value = soNgayVang * 2;
        mCell.alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(14).value = "Vắng phép";
      } else {
        row.getCell(13).value = "";
        row.getCell(14).value = "";
      }

      row.commit();
    });
  }

  // Chuẩn hóa mọi định dạng ngày tháng trên tất cả Sheet về dd-mm-yyyy
  (workbook.calcProperties as any).fullCalcOnLoad = true;
  const gmtDateRe =
    /(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+)?[A-Za-z]{3}\s+\d{1,2},?\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[+-]\d{4}(?:\s*\([^)]*\))?/g;

  for (const ws of workbook.worksheets) {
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

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
