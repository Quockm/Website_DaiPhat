import * as XLSX from "xlsx";
import { cleanCccd, normalizeTestingDateVariants } from "@/lib/testing-logic";

export interface ParsedKqshRow {
  ma_ky_sh: string;
  stt: string;
  sbd: string;
  name: string;
  cccd: string;
  ngay_sinh: string;
  gioi_tinh: string;
  quoc_tich: string;
  noi_cu_tru: string;
  hang: string;
  ndsh: string;
  score_lt: string;
  result_lt: string;
  score_mp: string;
  result_mp: string;
  score_hinh: string;
  result_hinh: string;
  score_duong: string;
  result_duong: string;
  kq_final: string;
  exam_date: string;
  gv: string;
}

/**
 * Đọc File Excel Kết Quả Sát Hạch (KQSH) chuẩn của Hội đồng Sát hạch (hỗ trợ cả Ô tô & Mô tô)
 */
export function parseKqshWorkbookBuffer(
  buffer: ArrayBuffer,
  fallbackExamDate?: string
): ParsedKqshRow[] {
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];

  const rows: any[][] = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    raw: false,
    defval: "",
    dateNF: "dd-mm-yyyy",
  });

  let headerIdx = -1;
  for (let i = 0; i < Math.min(25, rows.length); i++) {
    const r = rows[i];
    if (!r) continue;
    const joined = r.map((c) => String(c || "").normalize("NFC").toLowerCase()).join(" | ");
    if (
      joined.includes("số báo danh") ||
      (joined.includes("sbd") && (joined.includes("họ và tên") || joined.includes("họ tên")))
    ) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      "Không tìm thấy dòng tiêu đề hợp lệ trong file KQSH (cần cột 'Số báo danh' / 'Họ và tên' / 'Số chứng minh')!"
    );
  }

  const headers = rows[headerIdx].map((h: any) =>
    String(h || "")
      .normalize("NFC")
      .trim()
      .toLowerCase()
  );

  const findCol = (preds: string[]) =>
    headers.findIndex((h) => preds.some((p) => h.includes(p.toLowerCase())));

  const idxSTT = findCol(["stt"]);
  const idxMaKy = findCol(["mã kỳ", "ma ky"]);
  const idxSBD = findCol(["số báo danh", "sbd"]);
  const idxName = headers.findIndex(
    (h) => (h.includes("họ và tên") || h.includes("họ tên")) && !h.includes("trường")
  );
  const idxCCCD = findCol(["số chứng minh", "cccd", "cmnd", "căn cước"]);
  const idxNgaySinh = findCol(["ngày sinh", "năm sinh"]);
  const idxGioiTinh = findCol(["giới tính"]);
  const idxQuocTich = findCol(["quốc tịch"]);
  const idxNoiCuTru = findCol(["nơi cư trú", "địa chỉ"]);
  const idxHang = findCol(["hạng"]);
  const idxNdsh = findCol(["nội dung", "nđsh", "ndsh"]);

  const idxDiemLT = findCol(["điểm đạt lý thuyết", "điểm lý thuyết", "điểm lt"]);
  const idxKqLT = findCol(["kết quả môn lý thuyết", "kết quả lý thuyết", "kq lt"]);

  const idxDiemMP = findCol(["điểm đạt mô phỏng", "điểm mô phỏng", "điểm mp"]);
  const idxKqMP = findCol(["kết quả môn mô phỏng", "kết quả mô phỏng", "kq mp"]);

  const idxDiemHinh = findCol(["điểm đạt hình", "điểm hình", "điểm sa hình"]);
  const idxKqHinh = findCol(["kết quả môn hình", "kết quả hình", "kq hình"]);

  const idxDiemDuong = findCol(["điểm đạt đường", "điểm đường"]);
  const idxKqDuong = findCol(["kết quả môn đường", "kết quả đường", "kq đường"]);

  const idxKqFinal = findCol(["kết quả sát hạch", "kết quả chung", "kết quả cuối"]);
  const idxGV = findCol(["giáo viên", "gv"]);
  const idxNgaySH = findCol(["ngày sh", "ngày sát hạch", "ngày thi"]);

  const scheduleIso = fallbackExamDate
    ? normalizeTestingDateVariants(fallbackExamDate).iso
    : "";

  const getCell = (row: any[], idx: number) =>
    idx !== -1 && idx < row.length && row[idx] != null
      ? String(row[idx]).normalize("NFC").trim()
      : "";

  const mapped: ParsedKqshRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const name = getCell(row, idxName);
    const cccd = cleanCccd(getCell(row, idxCCCD));
    if (!name && !cccd) continue;

    // Ưu tiên ngày chuẩn của Lịch thi SH đang chọn; nếu không có mới lấy cột Ngày SH trong file
    const rawCellDate = getCell(row, idxNgaySH);
    const examDate =
      scheduleIso ||
      (rawCellDate ? normalizeTestingDateVariants(rawCellDate).iso : "");

    mapped.push({
      ma_ky_sh: getCell(row, idxMaKy),
      stt: getCell(row, idxSTT),
      sbd: getCell(row, idxSBD),
      name,
      cccd,
      ngay_sinh: getCell(row, idxNgaySinh),
      gioi_tinh: getCell(row, idxGioiTinh),
      quoc_tich: getCell(row, idxQuocTich),
      noi_cu_tru: getCell(row, idxNoiCuTru),
      hang: getCell(row, idxHang),
      ndsh: getCell(row, idxNdsh),
      score_lt: getCell(row, idxDiemLT),
      result_lt: getCell(row, idxKqLT),
      score_mp: getCell(row, idxDiemMP),
      result_mp: getCell(row, idxKqMP),
      score_hinh: getCell(row, idxDiemHinh),
      result_hinh: getCell(row, idxKqHinh),
      score_duong: getCell(row, idxDiemDuong),
      result_duong: getCell(row, idxKqDuong),
      kq_final: getCell(row, idxKqFinal),
      exam_date: examDate,
      gv: getCell(row, idxGV),
    });
  }

  if (mapped.length === 0) {
    throw new Error("File KQSH không có dòng học viên nào hợp lệ!");
  }

  return mapped;
}
