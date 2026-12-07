import * as XLSX from "xlsx";

export interface ZaloImportedStudent {
  rowKey: string;
  stt: number;
  name: string;
  dob: string; // dd/mm/yyyy
  cccd: string;
  sdt: string;
  gv: string;
  khoa?: string;
  hang?: string;
  maHoSo?: string;
  sbd?: string;
  noiDungSh?: string;
  khaiGiang?: string;
  beGiang?: string;
  ngayCapGxn?: string;
  sendStatus: string;
  errorDetail: string;
}

function cleanHeaderKey(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

export function normalizePhoneVN(raw: any): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).trim();
  if (!str || str.toLowerCase() === "nan" || str === "0" || str === "0.0") return "";
  const beforeDot = str.includes(".") && /^\d+\.0+$/.test(str) ? str.split(".")[0] : str;
  let digits = beforeDot.replace(/\D/g, "");
  if (!digits || /^0+$/.test(digits)) return "";
  if (digits.startsWith("84") && digits.length >= 11) {
    digits = "0" + digits.slice(2);
  } else if (!digits.startsWith("0") && digits.length === 9) {
    digits = "0" + digits;
  }
  return digits.length >= 9 ? digits : "";
}

export function normalizeCccdVN(raw: any): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).trim();
  if (!str || str.toLowerCase() === "nan") return "";
  const beforeDot = str.includes(".") && /^\d+\.0+$/.test(str) ? str.split(".")[0] : str;
  const digits = beforeDot.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 9) return digits;
  if (digits.length > 9 && digits.length < 12) return digits.padStart(12, "0");
  return digits;
}

/**
 * Chuẩn hóa mọi dạng ngày (29/09/1996, 1990-03-02, 2002-12-01, Excel serial...) sang dd/mm/yyyy
 */
export function toDdMmYyyy(raw: any): string {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const d = String(raw.getDate()).padStart(2, "0");
    const m = String(raw.getMonth() + 1).padStart(2, "0");
    return `${d}/${m}/${raw.getFullYear()}`;
  }

  const str = String(raw).trim();
  if (!str || str.toLowerCase() === "nan" || str === "-") return "";

  // Excel serial date (VD: 35337)
  if (/^\d{5}(\.\d+)?$/.test(str)) {
    const serial = Math.floor(Number(str));
    if (serial > 15000 && serial < 60000) {
      const utcDays = serial - 25569;
      const dt = new Date(utcDays * 86400 * 1000);
      if (!isNaN(dt.getTime())) {
        const d = String(dt.getUTCDate()).padStart(2, "0");
        const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
        return `${d}/${m}/${dt.getUTCFullYear()}`;
      }
    }
  }

  const datePart = str.split(/[T\s]/)[0].replace(/[.-]/g, "/");
  const parts = datePart.split("/");
  if (parts.length === 3) {
    // YYYY/MM/DD
    if (parts[0].length === 4) {
      const y = parts[0];
      const m = parts[1].padStart(2, "0");
      const d = parts[2].padStart(2, "0");
      return `${d}/${m}/${y}`;
    }
    // DD/MM/YYYY
    if (parts[2].length === 4) {
      const d = parts[0].padStart(2, "0");
      const m = parts[1].padStart(2, "0");
      const y = parts[2];
      return `${d}/${m}/${y}`;
    }
  }

  return str;
}

export function toIsoDateInput(ddmmyyyyOrIso: string): string {
  if (!ddmmyyyyOrIso) return "";
  const s = ddmmyyyyOrIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const norm = toDdMmYyyy(s);
  const parts = norm.split("/");
  if (parts.length === 3 && parts[2].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return "";
}

export function addDaysIso(isoDate: string, days: number): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, "0");
  const nd = String(dt.getDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export function todayIsoDate(): string {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function pickField(normMap: Record<string, any>, aliases: string[]): any {
  for (const a of aliases) {
    if (normMap[a] !== undefined && normMap[a] !== null && String(normMap[a]).trim() !== "") {
      return normMap[a];
    }
  }
  return "";
}

/**
 * Đọc file Excel (.xlsx, .xls) hoặc CSV theo đúng cấu trúc:
 * STT, HỌ VÀ TÊN, NGÀY SINH, CCCD, SDT, GIÁO VIÊN (+ các cột mở rộng nếu có)
 */
export async function parseZaloSpreadsheetFile(file: File): Promise<ZaloImportedStudent[]> {
  const isCsv = file.name.toLowerCase().endsWith(".csv");
  let workbook: XLSX.WorkBook;

  if (isCsv) {
    const text = await file.text();
    workbook = XLSX.read(text, { type: "string", raw: true });
  } else {
    const buf = await file.arrayBuffer();
    workbook = XLSX.read(buf, { type: "array", raw: true });
  }

  const results: ZaloImportedStudent[] = [];
  let runningStt = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    // Tự động suy ra hạng nếu tên sheet có A1 / A (giống zalo_tong_hop.py)
    let sheetHang = "";
    const upperSheet = sheetName.toUpperCase();
    if (upperSheet.includes("A1")) sheetHang = "A1";
    else if (/\bA\b/.test(upperSheet)) sheetHang = "A";

    const jsonRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, {
      defval: "",
      raw: true,
    });

    for (const rawRow of jsonRows) {
      const normMap: Record<string, any> = {};
      for (const [k, v] of Object.entries(rawRow)) {
        normMap[cleanHeaderKey(k)] = v;
      }

      const name = String(
        pickField(normMap, ["hovaten", "hoten", "tenhocvien", "ten", "name"])
      ).trim();

      if (!name || name.toLowerCase() === "nan") continue;

      runningStt += 1;
      const rawStt = pickField(normMap, ["stt", "tt", "no"]);
      const parsedStt = parseInt(String(rawStt), 10);
      const stt = !isNaN(parsedStt) && parsedStt > 0 ? parsedStt : runningStt;

      const dob = toDdMmYyyy(pickField(normMap, ["ngaysinh", "dob", "namsinh"]));
      const cccd = normalizeCccdVN(
        pickField(normMap, ["cccd", "cmnd", "sochungminh", "socccd", "madinhdanh"])
      );
      const sdt = normalizePhoneVN(
        pickField(normMap, ["sdt", "sodienthoai", "dienthoai", "phone", "mobile"])
      );
      const gv = String(
        pickField(normMap, ["giaovien", "gv", "tengiaovien", "nguoinop", "daumoi"])
      ).trim();

      const khoa = String(
        pickField(normMap, ["khoa", "khoahoc", "makhoahoc", "makhoa", "tenkhoahoc"])
      ).trim();
      const hang =
        String(
          pickField(normMap, ["hang", "hangdaotao", "hanggplx", "hangxe"])
        ).trim() || sheetHang;
      const maHoSo = String(
        pickField(normMap, ["mahoso", "madk", "madangky", "mahv"])
      ).trim();
      const sbd = String(pickField(normMap, ["sbd", "sobaodanh"])).trim();
      const noiDungSh = String(pickField(normMap, ["noidungsh", "ndsh"])).trim();
      const khaiGiang = toDdMmYyyy(
        pickField(normMap, ["ngaykhaigiang", "khaigiang", "ngaybatdau"])
      );
      const beGiang = toDdMmYyyy(
        pickField(normMap, ["ngaybegiang", "begiang", "ngayketthuc"])
      );
      const ngayCapGxn = toDdMmYyyy(
        pickField(normMap, ["ngaycapgxn", "ngaytotnghiep"])
      );

      let sendStatus = "Chờ gửi";
      if (noiDungSh && noiDungSh.toLowerCase().includes("lỗi")) {
        sendStatus = "Lỗi: Nội dung SH";
      } else if (!sdt) {
        sendStatus = "Lỗi: Thiếu SĐT";
      }

      results.push({
        rowKey: `${sheetName}-${runningStt}-${cccd || name}`,
        stt,
        name,
        dob,
        cccd,
        sdt,
        gv,
        khoa: khoa || undefined,
        hang: hang || undefined,
        maHoSo: maHoSo || undefined,
        sbd: sbd || undefined,
        noiDungSh: noiDungSh || undefined,
        khaiGiang: khaiGiang || undefined,
        beGiang: beGiang || undefined,
        ngayCapGxn: ngayCapGxn || undefined,
        sendStatus,
        errorDetail: !sdt ? "Thiếu Số điện thoại" : "",
      });
    }
  }

  return results;
}

/**
 * Đọc File Lọc Được Thi (đối chiếu CCCD như bản cũ zalo_tong_hop.py)
 */
export async function parseZaloApprovalFilterFile(
  file: File
): Promise<Map<string, { noiDungSh: string }>> {
  const isCsv = file.name.toLowerCase().endsWith(".csv");
  const workbook = isCsv
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: "array", raw: true });

  const map = new Map<string, { noiDungSh: string }>();
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, {
      defval: "",
      raw: true,
    });
    for (const rawRow of rows) {
      const normMap: Record<string, any> = {};
      for (const [k, v] of Object.entries(rawRow)) {
        normMap[cleanHeaderKey(k)] = v;
      }
      const cccd = normalizeCccdVN(
        pickField(normMap, ["cccd", "cmnd", "sochungminh", "socccd"])
      );
      if (!cccd) continue;
      const noiDungSh = String(pickField(normMap, ["noidungsh", "ndsh"])).trim();
      map.set(cccd, { noiDungSh });
    }
  }
  return map;
}

/**
 * Xuất Excel danh sách học viên Thiếu SĐT hoặc Gửi Thất Bại gom theo từng Giáo viên
 */
export function exportFailedByTeacherExcel(
  students: ZaloImportedStudent[],
  filePrefix = "DanhSach_Loi_Theo_GV"
) {
  const failed = students.filter(
    (s) =>
      !s.sdt ||
      s.sendStatus.startsWith("Lỗi") ||
      s.sendStatus === "Thất bại" ||
      s.sendStatus.includes("Bỏ qua")
  );

  if (failed.length === 0) {
    alert("Không có học viên nào bị thiếu SĐT hoặc gửi lỗi để xuất!");
    return;
  }

  const wb = XLSX.utils.book_new();

  // Sheet 1: Tổng hợp số lượng lỗi theo Giáo viên
  const byTeacher = new Map<string, ZaloImportedStudent[]>();
  for (const s of failed) {
    const key = (s.gv || "Chưa rõ Giáo viên").trim();
    const list = byTeacher.get(key) || [];
    list.push(s);
    byTeacher.set(key, list);
  }

  const summaryRows = Array.from(byTeacher.entries()).map(([gv, list], idx) => ({
    STT: idx + 1,
    "GIÁO VIÊN": gv,
    "SỐ LƯỢNG CẦN BỔ SUNG / XỬ LÝ": list.length,
    "THIẾU SĐT": list.filter((x) => !x.sdt).length,
    "LỖI GỬI ZALO": list.filter((x) => Boolean(x.sdt)).length,
  }));

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(summaryRows),
    "Tong_Hop_GV"
  );

  // Sheet 2: Toàn bộ danh sách lỗi (đúng chuẩn 6 cột + Lý do lỗi để sửa rồi nạp lại được ngay!)
  const allRows = failed.map((s, idx) => ({
    STT: idx + 1,
    "HỌ VÀ TÊN": s.name,
    "NGÀY SINH": s.dob,
    CCCD: s.cccd,
    SDT: s.sdt,
    "GIÁO VIÊN": s.gv,
    "TRẠNG THÁI / LÝ DO": s.errorDetail || s.sendStatus,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allRows), "Tat_Ca_Loi");

  // Các Sheet riêng cho từng Giáo viên (tối đa 25 sheet để tên sheet hợp lệ Excel)
  const usedSheetNames = new Set<string>(["tong_hop_gv", "tat_ca_loi"]);
  let sheetIdx = 0;
  for (const [gv, list] of byTeacher.entries()) {
    if (sheetIdx >= 25) break;
    sheetIdx += 1;
    let safeName = gv
      .replace(/[\\/?*[\]:]/g, " ")
      .trim()
      .slice(0, 26);
    if (!safeName) safeName = `GV_${sheetIdx}`;
    let candidate = safeName;
    let suffix = 1;
    while (usedSheetNames.has(candidate.toLowerCase())) {
      candidate = `${safeName.slice(0, 22)}_${suffix++}`;
    }
    usedSheetNames.add(candidate.toLowerCase());

    const gvSheetRows = list.map((s, idx) => ({
      STT: idx + 1,
      "HỌ VÀ TÊN": s.name,
      "NGÀY SINH": s.dob,
      CCCD: s.cccd,
      SDT: s.sdt,
      "GIÁO VIÊN": s.gv,
      "LÝ DO CẦN KIỂM TRA": s.errorDetail || s.sendStatus,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gvSheetRows), candidate);
  }

  XLSX.writeFile(wb, `${filePrefix}_${Date.now()}.xlsx`);
}
