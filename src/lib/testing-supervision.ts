import { google, sheets_v4 } from "googleapis";
import path from "path";
import fs from "fs";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import {
  cleanCccd,
  formatDob,
  isApprovedStatus,
  parseNdshSubjects,
  SupervisionStudent,
  CheckinItem,
  CheckinStatusEntry,
  SupervisionCheckinData,
  SupervisionSnapshot,
} from "@/lib/testing-utils";

const SHEET_NAME = process.env.TESTING_SHEET_NAME || "DEMO1";

const DEFAULT_CHECKIN_HEADERS = [
  "STT",
  "SBD",
  "Họ Tên",
  "Ngày Sinh",
  "CCCD",
  "Nội dung SH",
  "Hạng",
  "Thời gian",
  "Loại",
  "Admin",
  "Ktra",
  "Ghép",
  "Ghi Chú",
  "Giáo Viên",
];

const DATA_SYNC_HEADERS = [
  "STT",
  "SBD",
  "Họ Tên",
  "Ngày Sinh",
  "Tên Trường",
  "CCCD",
  "Hạng",
  "NĐSH",
  "Ghép",
  "Ghi Chú",
  "GV",
  "Ngày Thi",
  "Điểm LT",
  "Điểm Hình",
  "Điểm Đường",
];

interface SheetCacheState {
  spreadsheetId: string | null;
  lastDataFetch: number;
  lastCheckinFetch: number;
  dataRows: string[][];
  checkinRows: string[][];
  adminCol1Based: number;
  checkinHeaderMap: Record<string, number>;
  pendingUpdates: Map<number, { value: string; expiresAt: number }>;
}

const globalForSupervision = globalThis as unknown as {
  __testingSupervisionCache?: SheetCacheState;
};

function getCache(): SheetCacheState {
  if (!globalForSupervision.__testingSupervisionCache) {
    globalForSupervision.__testingSupervisionCache = {
      spreadsheetId: null,
      lastDataFetch: 0,
      lastCheckinFetch: 0,
      dataRows: [],
      checkinRows: [],
      adminCol1Based: 10, // Default column J
      checkinHeaderMap: {
        STT: 0,
        SBD: 1,
        NAME: 2,
        DOB: 3,
        CCCD: 4,
        NDSH: 5,
        HANG: 6,
        TIME: 7,
        LOAI: 8,
        ADMIN: 9,
        KTRA: 10,
        GHEP: 11,
        NOTE: 12,
        GV: 13,
      },
      pendingUpdates: new Map(),
    };
  }
  return globalForSupervision.__testingSupervisionCache;
}

function resolveKeyFile(): string | null {
  const candidates = [
    path.join(process.cwd(), "admin_key.json"),
    "E:\\QRCODE DP\\daiphat-qrcode-web\\backend\\admin_key.json",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function getNowTimeStr(): string {
  const now = new Date();
  return now.toLocaleTimeString("en-GB", {
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function colNumToLetter(col1Based: number): string {
  let temp = col1Based;
  let letter = "";
  while (temp > 0) {
    const rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter || "J";
}

async function getGoogleClients(): Promise<{
  spreadsheetId: string;
  sheets: sheets_v4.Sheets;
}> {
  const keyPath = resolveKeyFile();
  if (!keyPath) {
    throw new Error("Không tìm thấy file chứng chỉ admin_key.json");
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: keyPath,
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/drive",
    ],
  });

  const client = await auth.getClient();
  const sheets = google.sheets({ version: "v4", auth: client as any });
  const cache = getCache();

  if (!cache.spreadsheetId) {
    const drive = google.drive({ version: "v3", auth: client as any });
    const resDrive = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.spreadsheet' and name='${SHEET_NAME}' and trashed=false`,
      fields: "files(id, name)",
    });
    const files = resDrive.data.files;
    if (!files || files.length === 0 || !files[0].id) {
      throw new Error(`Không tìm thấy Google Spreadsheet tên '${SHEET_NAME}'.`);
    }
    cache.spreadsheetId = files[0].id;
  }

  return { spreadsheetId: cache.spreadsheetId, sheets };
}

async function ensureWorksheetExists(
  sheets: sheets_v4.Sheets,
  spreadsheetId: string,
  title: string,
  headers?: string[]
) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets(properties(sheetId,title))",
  });
  const exists = meta.data.sheets?.some(
    (s) => s.properties?.title?.toUpperCase() === title.toUpperCase()
  );
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{ addSheet: { properties: { title } } }],
      },
    });
    if (headers && headers.length > 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${title}!A1`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [headers] },
      });
    }
  }
}

async function loadSheetRawData(force = false): Promise<{
  dataRows: string[][];
  checkinRows: string[][];
  sheetConnected: boolean;
  sheetWarning?: string;
}> {
  const cache = getCache();
  const now = Date.now();
  const dataFresh = now - cache.lastDataFetch < 15000 && cache.dataRows.length > 0;
  const checkinFresh = now - cache.lastCheckinFetch < 2500 && cache.checkinRows.length > 0;

  if (!force && dataFresh && checkinFresh) {
    return {
      dataRows: cache.dataRows,
      checkinRows: cache.checkinRows,
      sheetConnected: true,
    };
  }

  try {
    const { spreadsheetId, sheets } = await getGoogleClients();
    try {
      const batchRes = await sheets.spreadsheets.values.batchGet({
        spreadsheetId,
        ranges: ["DATA!A1:Z", "CHECK_IN!A1:P"],
      });
      const valueRanges = batchRes.data.valueRanges || [];
      cache.dataRows = (valueRanges[0]?.values as string[][]) || [];
      cache.checkinRows = (valueRanges[1]?.values as string[][]) || [];
      cache.lastDataFetch = now;
      cache.lastCheckinFetch = now;
    } catch {
      // One of the sheets might not exist yet; ensure both exist and retry
      await ensureWorksheetExists(sheets, spreadsheetId, "DATA", DATA_SYNC_HEADERS);
      await ensureWorksheetExists(sheets, spreadsheetId, "CHECK_IN", DEFAULT_CHECKIN_HEADERS);
      const batchRes = await sheets.spreadsheets.values.batchGet({
        spreadsheetId,
        ranges: ["DATA!A1:Z", "CHECK_IN!A1:P"],
      });
      const valueRanges = batchRes.data.valueRanges || [];
      cache.dataRows = (valueRanges[0]?.values as string[][]) || [];
      cache.checkinRows = (valueRanges[1]?.values as string[][]) || [];
      cache.lastDataFetch = now;
      cache.lastCheckinFetch = now;
    }

    return {
      dataRows: cache.dataRows,
      checkinRows: cache.checkinRows,
      sheetConnected: true,
    };
  } catch (err: any) {
    console.warn("Google Sheet Supervision Warning:", err?.message || err);
    return {
      dataRows: cache.dataRows,
      checkinRows: cache.checkinRows,
      sheetConnected: false,
      sheetWarning: err?.message || "Không thể kết nối Google Sheets",
    };
  }
}

function parseStudentsFromDataRows(raw: string[][]): SupervisionStudent[] {
  if (!raw || raw.length <= 1) return [];
  const headers = raw[0].map((h) => String(h || "").toUpperCase().trim());
  const findCol = (pred: (h: string, idx: number) => boolean, fallback: number) => {
    const idx = headers.findIndex(pred);
    return idx !== -1 ? idx : fallback;
  };

  const i_stt = findCol((h) => h.includes("STT"), 0);
  const i_sbd = findCol((h) => h.includes("SBD") || h.includes("BÁO DANH"), 1);
  const i_name = findCol((h) => h.includes("TÊN") && !h.includes("TRƯỜNG"), 2);
  const i_dob = findCol((h) => h.includes("SINH") || h.includes("NS"), 3);
  const i_school = findCol((h) => h.includes("TRƯỜNG"), 4);
  const i_cccd = findCol((h) => h.includes("CCCD") || h.includes("CHỨNG MINH"), 5);
  const i_hang = findCol((h) => h.includes("HẠNG"), 6);
  const i_ndsh = findCol(
    (h) =>
      h.includes("NĐSH") ||
      h.includes("NDSH") ||
      h.includes("NỘI DUNG") ||
      h.includes("NOI DUNG") ||
      h.includes("NĐ") ||
      h.includes("ND"),
    7
  );
  const i_ghep = findCol(
    (h) => h.includes("GHÉP") || h.includes("GHEP") || h === "PET" || h.includes("HẠNG PET"),
    8
  );
  const i_pet = headers.findIndex(
    (h, i) =>
      (h.includes("PET") ||
        h.includes("SỐ GPLX") ||
        h.includes("SO GPLX") ||
        h.includes("HANG_GPLX_DA_CO")) &&
      i !== i_ghep
  );
  const i_note = findCol((h) => h.includes("GHI CHÚ") || h.includes("NOTE") || h.includes("GHI CHU"), 9);
  const i_gv = findCol((h) => h.includes("GV") || h.includes("GIÁO VIÊN") || h.includes("GIAO VIEN"), 10);
  const i_exam_date = findCol((h) => h.includes("NGÀY THI") || h.includes("DATE"), 11);

  const petClassRe = /\b(PET|B1|B2|B|C1|C|D1|D2|D|E|F[A-Z0-9]*)\b/i;
  const students: SupervisionStudent[] = [];

  for (let i = 1; i < raw.length; i++) {
    const r = raw[i];
    if (!r || r.length < 3) continue;
    const cccd = cleanCccd(i_cccd < r.length ? r[i_cccd] : "");
    if (!cccd) continue;

    const ghepVal = i_ghep !== -1 && i_ghep < r.length ? String(r[i_ghep] || "").trim() : "";
    const noteVal = i_note !== -1 && i_note < r.length ? String(r[i_note] || "").trim() : "";
    let petVal = i_pet !== -1 && i_pet < r.length ? String(r[i_pet] || "").trim() : "";

    if (!petVal && ghepVal && petClassRe.test(ghepVal)) {
      if (/\b\d{9,12}\b/.test(noteVal)) {
        petVal = `${noteVal} (${ghepVal})`;
      } else {
        petVal = ghepVal;
      }
    }

    students.push({
      stt: i_stt < r.length ? String(r[i_stt] || "").trim() : "",
      sbd: i_sbd < r.length ? String(r[i_sbd] || "").trim() : "",
      name: i_name < r.length ? String(r[i_name] || "").trim() : "",
      dob: formatDob(i_dob < r.length ? String(r[i_dob] || "").trim() : ""),
      cccd,
      hang: i_hang < r.length ? String(r[i_hang] || "").trim() : "",
      school: i_school < r.length ? String(r[i_school] || "").trim() : "",
      ndsh: i_ndsh < r.length ? String(r[i_ndsh] || "").trim() : "",
      ghep: ghepVal,
      pet: petVal,
      note: noteVal,
      gv: i_gv !== -1 && i_gv < r.length ? String(r[i_gv] || "").trim() : "",
      exam_date: i_exam_date !== -1 && i_exam_date < r.length ? String(r[i_exam_date] || "").trim() : "",
    });
  }

  return students;
}

function parseCheckinRows(raw: string[][]): {
  checkin: SupervisionCheckinData;
  statusMap: Record<string, Record<string, CheckinStatusEntry>>;
} {
  const cache = getCache();
  const lt_pending: CheckinItem[] = [];
  const lt_done: CheckinItem[] = [];
  const lt_error: CheckinItem[] = [];
  const th_pending: CheckinItem[] = [];
  const th_done: CheckinItem[] = [];
  const th_error: CheckinItem[] = [];
  const statusMap: Record<string, Record<string, CheckinStatusEntry>> = {};
  const scanned = new Set<string>();
  const doneStudents = new Set<string>();
  const now = Date.now();

  if (raw && raw.length > 1) {
    const headers = raw[0].map((h) => String(h || "").toUpperCase().trim());
    const findCol = (pred: (h: string) => boolean, fallback: number) => {
      const idx = headers.findIndex(pred);
      return idx !== -1 ? idx : fallback;
    };

    const i_stt = findCol((h) => h.includes("STT"), 0);
    const i_sbd = findCol((h) => h.includes("SBD") || h.includes("BÁO DANH"), 1);
    const i_name = findCol((h) => h.includes("TÊN") && !h.includes("TRƯỜNG"), 2);
    const i_dob = findCol((h) => h.includes("SINH") || h.includes("NS"), 3);
    const i_cccd = findCol((h) => h.includes("CCCD") || h.includes("CHỨNG MINH"), 4);
    const i_ndsh = findCol(
      (h) =>
        h.includes("NĐSH") ||
        h.includes("NDSH") ||
        h.includes("NỘI DUNG") ||
        h.includes("NOI DUNG") ||
        h.includes("NĐ") ||
        h.includes("ND"),
      5
    );
    const i_hang = findCol((h) => h.includes("HẠNG"), 6);
    const i_time = findCol((h) => h.includes("TIME") || h.includes("GIỜ") || h.includes("LÚC") || h.includes("THỜI GIAN"), 7);
    const i_loai = findCol((h) => h.includes("LOẠI"), 8);
    const i_adm = findCol((h) => h.includes("ADMIN") || h.includes("CHECK"), 9);
    const i_ktra = findCol((h) => h.includes("KTRA"), 10);
    const i_ghep_ci = findCol((h) => h.includes("GHÉP") || h.includes("GHEP") || h === "PET", -1);
    const i_note_ci = findCol((h) => h.includes("NOTE") || h.includes("GHI CHÚ") || h.includes("GHI CHU"), -1);
    const i_gv_ci = findCol((h) => h.includes("GIÁO VIÊN") || h.includes("GV") || h.includes("GIAO VIEN"), -1);

    cache.adminCol1Based = i_adm + 1;
    cache.checkinHeaderMap = {
      STT: i_stt,
      SBD: i_sbd,
      NAME: i_name,
      DOB: i_dob,
      CCCD: i_cccd,
      NDSH: i_ndsh,
      HANG: i_hang,
      TIME: i_time,
      LOAI: i_loai,
      ADMIN: i_adm,
      KTRA: i_ktra,
      GHEP: i_ghep_ci !== -1 ? i_ghep_ci : 11,
      NOTE: i_note_ci !== -1 ? i_note_ci : 12,
      GV: i_gv_ci !== -1 ? i_gv_ci : 13,
    };

    for (let i = 1; i < raw.length; i++) {
      const r = raw[i];
      if (!r || r.length < 4) continue;
      const cccd = cleanCccd(i_cccd < r.length ? r[i_cccd] : "");
      if (!cccd) continue;

      const currentIdx = i + 1; // 1-based sheet row
      let statFull = (i_adm < r.length ? String(r[i_adm] || "") : "").trim().toUpperCase();

      const pending = cache.pendingUpdates.get(currentIdx);
      if (pending) {
        if (pending.expiresAt > now) {
          statFull = pending.value.toUpperCase();
        } else {
          cache.pendingUpdates.delete(currentIdx);
        }
      }

      let stat = statFull;
      let approve_time = "";
      if (statFull.includes("(") && statFull.includes(")")) {
        stat = statFull.split("(")[0].trim();
        approve_time = statFull.split("(")[1].split(")")[0].trim();
      }

      const loai = (i_loai < r.length ? String(r[i_loai] || "") : "").trim().toUpperCase();
      const isTh = loai.includes("TH") || (loai.includes("DOWN") && !loai.includes("LT"));
      const canonKey = isTh ? "TH" : "LT";

      const item: CheckinItem = {
        idx: currentIdx,
        stt: i_stt < r.length ? String(r[i_stt] || "").trim() : "",
        sbd: i_sbd < r.length ? String(r[i_sbd] || "").trim() : "",
        name: i_name < r.length ? String(r[i_name] || "").trim() : "",
        time_s: i_time < r.length ? String(r[i_time] || "").trim() : "",
        stat,
        cccd,
        ndsh: i_ndsh < r.length ? String(r[i_ndsh] || "").trim() : "",
        hang: i_hang < r.length ? String(r[i_hang] || "").trim() : "",
        dob: i_dob < r.length ? String(r[i_dob] || "").trim() : "",
        ktra: i_ktra !== -1 && i_ktra < r.length ? String(r[i_ktra] || "").trim() : "",
        ghep: i_ghep_ci !== -1 && i_ghep_ci < r.length ? String(r[i_ghep_ci] || "").trim() : "",
        note: i_note_ci !== -1 && i_note_ci < r.length ? String(r[i_note_ci] || "").trim() : "",
        loai,
        gv: i_gv_ci !== -1 && i_gv_ci < r.length ? String(r[i_gv_ci] || "").trim() : "",
        approve_time,
      };

      if (!statusMap[cccd]) statusMap[cccd] = {};
      const entryInfo: CheckinStatusEntry = {
        stat: stat || "PENDING",
        time: item.time_s,
        approve_time,
      };
      statusMap[cccd][loai] = entryInfo;

      const existingCanon = statusMap[cccd][canonKey];
      if (!existingCanon || isApprovedStatus(entryInfo.stat) || !isApprovedStatus(existingCanon.stat)) {
        if (!(existingCanon && isApprovedStatus(existingCanon.stat) && !isApprovedStatus(entryInfo.stat))) {
          statusMap[cccd][canonKey] = entryInfo;
        }
      }

      scanned.add(cccd);
      if (isApprovedStatus(stat)) doneStudents.add(cccd);

      if (!isTh) {
        if (isApprovedStatus(stat)) lt_done.push(item);
        else if (stat === "ERROR") lt_error.push(item);
        else lt_pending.push(item);
      } else {
        if (isApprovedStatus(stat)) th_done.push(item);
        else if (stat === "ERROR") th_error.push(item);
        else th_pending.push(item);
      }
    }
  }

  return {
    checkin: {
      lt_pending,
      lt_done,
      lt_error,
      th_pending,
      th_done,
      th_error,
      stats: {
        hs: 0,
        scan: scanned.size,
        done: doneStudents.size,
      },
    },
    statusMap,
  };
}

async function fetchDbStudentsMap(examDate?: string) {
  const pool = await getDbConnection("DP_SH_System");
  const req = pool.request();
  let whereClause = "WHERE LTRIM(RTRIM(ISNULL(cccd, ''))) != ''";
  if (examDate) {
    req.input("examDate", sql.NVarChar, examDate);
    whereClause += " AND exam_date = @examDate";
  }

  const res = await req.query(`
    SELECT
      cccd, stt, sbd, name, dob, school, hang, pet, exam_date,
      ndsh, ghep, note, gv,
      score_lt, result_lt, score_hinh, result_hinh,
      score_duong, result_duong, kq_final, score_time
    FROM students
    ${whereClause}
    ORDER BY TRY_CAST(stt AS INT) ASC, stt ASC
  `);

  const datesRes = await pool.request().query(`
    SELECT DISTINCT exam_date
    FROM students
    WHERE ISNULL(LTRIM(RTRIM(exam_date)), '') != ''
    ORDER BY exam_date DESC
  `);

  const byCccd = new Map<string, any>();
  const list: SupervisionStudent[] = [];

  for (const r of res.recordset) {
    const cccd = cleanCccd(r.cccd);
    if (!cccd) continue;
    byCccd.set(cccd, r);
    list.push({
      stt: String(r.stt || "").trim(),
      sbd: String(r.sbd || "").trim(),
      name: String(r.name || "").trim(),
      dob: formatDob(String(r.dob || "").trim()),
      cccd,
      hang: String(r.hang || "").trim(),
      school: String(r.school || "").trim(),
      ndsh: String(r.ndsh || "").trim(),
      ghep: String(r.ghep || "").trim(),
      pet: String(r.pet || "").trim(),
      note: String(r.note || "").trim(),
      gv: String(r.gv || "").trim(),
      exam_date: String(r.exam_date || "").trim(),
      score_lt: r.score_lt != null ? String(r.score_lt) : "",
      result_lt: r.result_lt != null ? String(r.result_lt) : "",
      score_hinh: r.score_hinh != null ? String(r.score_hinh) : "",
      result_hinh: r.result_hinh != null ? String(r.result_hinh) : "",
      score_duong: r.score_duong != null ? String(r.score_duong) : "",
      result_duong: r.result_duong != null ? String(r.result_duong) : "",
      kq_final: r.kq_final != null ? String(r.kq_final) : "",
      score_time: r.score_time != null ? String(r.score_time) : "",
    });
  }

  const examDates = datesRes.recordset
    .map((d: any) => String(d.exam_date || "").trim())
    .filter(Boolean);

  return { byCccd, list, examDates };
}

export async function getSupervisionSnapshot(options?: {
  force?: boolean;
  examDate?: string;
}): Promise<SupervisionSnapshot> {
  const force = Boolean(options?.force);
  const examDate = options?.examDate?.trim() || undefined;

  const [sheetRaw, dbData] = await Promise.all([
    loadSheetRawData(force),
    fetchDbStudentsMap(examDate),
  ]);

  const sheetStudents = parseStudentsFromDataRows(sheetRaw.dataRows);
  const { checkin, statusMap } = parseCheckinRows(sheetRaw.checkinRows);

  // If DB is explicitly filtered by examDate, prefer DB list; otherwise use Sheet DATA enriched with DB (falling back to DB if Sheet DATA empty)
  let baseStudents: SupervisionStudent[] = [];
  if (examDate) {
    baseStudents = dbData.list;
  } else if (sheetStudents.length > 0) {
    baseStudents = sheetStudents.map((s) => {
      const dbS = dbData.byCccd.get(s.cccd);
      if (!dbS) return s;
      return {
        ...s,
        pet: s.pet || String(dbS.pet || "").trim(),
        ghep: s.ghep || String(dbS.ghep || "").trim(),
        note: s.note || String(dbS.note || "").trim(),
        gv: s.gv || String(dbS.gv || "").trim(),
        school: s.school || String(dbS.school || "").trim(),
        ndsh: s.ndsh || String(dbS.ndsh || "").trim(),
        exam_date: s.exam_date || String(dbS.exam_date || "").trim(),
        score_lt: dbS.score_lt != null ? String(dbS.score_lt) : "",
        result_lt: dbS.result_lt != null ? String(dbS.result_lt) : "",
        score_hinh: dbS.score_hinh != null ? String(dbS.score_hinh) : "",
        result_hinh: dbS.result_hinh != null ? String(dbS.result_hinh) : "",
        score_duong: dbS.score_duong != null ? String(dbS.score_duong) : "",
        result_duong: dbS.result_duong != null ? String(dbS.result_duong) : "",
        kq_final: dbS.kq_final != null ? String(dbS.kq_final) : "",
        score_time: dbS.score_time != null ? String(dbS.score_time) : "",
      };
    });
  } else {
    baseStudents = dbData.list;
  }

  checkin.stats.hs = baseStudents.length;

  return {
    checkin,
    students: baseStudents,
    status_map: statusMap,
    examDates: dbData.examDates,
    sheetConnected: sheetRaw.sheetConnected,
    sheetWarning: sheetRaw.sheetWarning,
    updatedAt: new Date().toISOString(),
  };
}

export async function updateCheckinRowStatus(idx: number, newStatus: string) {
  if (!idx || idx < 2) {
    throw new Error("Số dòng CHECK_IN không hợp lệ");
  }
  const cache = getCache();
  const normalized = (newStatus || "").trim().toUpperCase();
  let valueToWrite = "";
  if (isApprovedStatus(normalized)) {
    valueToWrite = `${normalized} (${getNowTimeStr()})`;
  } else if (normalized === "ERROR") {
    valueToWrite = "ERROR";
  } else {
    valueToWrite = "";
  }

  // Optimistic lock in memory so 3.5s polling reflects immediately
  cache.pendingUpdates.set(idx, {
    value: valueToWrite,
    expiresAt: Date.now() + 15000,
  });

  const { spreadsheetId, sheets } = await getGoogleClients();
  const colLetter = colNumToLetter(cache.adminCol1Based || 10);
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `CHECK_IN!${colLetter}${idx}`,
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [[valueToWrite]],
    },
  });

  // Update cached row if available
  const rowIdx0 = idx - 1;
  if (cache.checkinRows[rowIdx0]) {
    const adminIdx0 = cache.checkinHeaderMap.ADMIN ?? 9;
    while (cache.checkinRows[rowIdx0].length <= adminIdx0) {
      cache.checkinRows[rowIdx0].push("");
    }
    cache.checkinRows[rowIdx0][adminIdx0] = valueToWrite;
  }

  return { success: true, idx, value: valueToWrite };
}

export async function manualAddCheckinRow(cccdInput: string, mode: "LT" | "TH") {
  const cccd = cleanCccd(cccdInput);
  if (!cccd) throw new Error("CCCD không hợp lệ");

  const snapshot = await getSupervisionSnapshot({ force: false });
  const stud = snapshot.students.find(
    (s) => s.cccd === cccd || s.cccd.replace(/^0+/, "") === cccd.replace(/^0+/, "")
  );
  if (!stud) {
    throw new Error("Không tìm thấy học viên trong danh sách");
  }

  const cache = getCache();
  const hMap = cache.checkinHeaderMap;
  const rowLen = Math.max(14, ...Object.values(hMap).map((v) => v + 1));
  const row = Array(rowLen).fill("");

  const nowStr = getNowTimeStr();
  const setCol = (key: string, val: string) => {
    const idx = hMap[key];
    if (idx !== undefined && idx >= 0 && idx < row.length) {
      row[idx] = val;
    }
  };

  setCol("STT", stud.stt || "");
  setCol("SBD", stud.sbd || "");
  setCol("NAME", stud.name || "");
  setCol("DOB", stud.dob || "");
  setCol("CCCD", `'${stud.cccd}`);
  setCol("NDSH", stud.ndsh || "");
  setCol("HANG", stud.hang || "");
  setCol("TIME", nowStr);
  setCol("LOAI", mode.toUpperCase());
  setCol("ADMIN", `DONE (${nowStr})`);
  setCol("GHEP", stud.ghep || "");
  setCol("NOTE", stud.note || "");
  setCol("GV", stud.gv || "");

  const { spreadsheetId, sheets } = await getGoogleClients();
  await ensureWorksheetExists(sheets, spreadsheetId, "CHECK_IN", DEFAULT_CHECKIN_HEADERS);
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: "CHECK_IN!A1:N1",
    valueInputOption: "USER_ENTERED",
    requestBody: {
      values: [row],
    },
  });

  cache.lastCheckinFetch = 0; // Invalidate cache so next poll picks up exact sheet row index
  return { success: true };
}

export async function clearCheckinSheetRows() {
  const { spreadsheetId, sheets } = await getGoogleClients();
  await ensureWorksheetExists(sheets, spreadsheetId, "CHECK_IN", DEFAULT_CHECKIN_HEADERS);
  await sheets.spreadsheets.values.clear({
    spreadsheetId,
    range: "CHECK_IN!A2:Z",
  });

  const cache = getCache();
  cache.pendingUpdates.clear();
  cache.checkinRows = cache.checkinRows.length > 0 ? [cache.checkinRows[0]] : [DEFAULT_CHECKIN_HEADERS];
  cache.lastCheckinFetch = Date.now();
  return { success: true };
}

export async function syncStudentsToGoogleSheet(options: {
  scheduleId?: string;
  examDate?: string;
  sttByOrder?: boolean;
  clearCheckin?: boolean;
}) {
  const pool = await getDbConnection("DP_SH_System");
  let targetExamDate = options.examDate?.trim() || "";

  if (!targetExamDate && options.scheduleId) {
    const schRes = await pool
      .request()
      .input("sid", sql.Int, parseInt(options.scheduleId, 10))
      .query(`SELECT exam_date FROM exam_schedules WHERE id = @sid`);
    targetExamDate = schRes.recordset[0]?.exam_date || "";
  }

  const req = pool.request();
  let query = `
    SELECT
      cccd, stt, sbd, name, dob, school, hang, pet, exam_date,
      ndsh, ghep, note, gv, score_lt, score_hinh, score_duong
    FROM students
  `;
  if (targetExamDate) {
    req.input("eDate", sql.NVarChar, targetExamDate);
    query += ` WHERE exam_date = @eDate`;
  } else {
    query += ` WHERE exam_date != '31-07-2026' OR exam_date IS NULL OR exam_date = ''`;
  }
  query += ` ORDER BY TRY_CAST(stt AS INT) ASC, stt ASC`;

  const result = await req.query(query);
  const students = [...result.recordset];

  if (!options.sttByOrder) {
    students.sort((a: any, b: any) => {
      const aSbd = parseInt(a.sbd || "999999", 10) || 999999;
      const bSbd = parseInt(b.sbd || "999999", 10) || 999999;
      return (aSbd % 1000) - (bSbd % 1000);
    });
  }

  const { spreadsheetId, sheets } = await getGoogleClients();
  await ensureWorksheetExists(sheets, spreadsheetId, "DATA", DATA_SYNC_HEADERS);

  await sheets.spreadsheets.values.clear({
    spreadsheetId,
    range: "DATA!A1:Z",
  });

  const rows: any[][] = [DATA_SYNC_HEADERS];
  let idx = 1;
  for (const s of students) {
    rows.push([
      s.stt || idx,
      s.sbd || "",
      s.name || "",
      s.dob || "",
      s.school || "",
      s.cccd ? `'${cleanCccd(s.cccd)}` : "",
      s.hang || "",
      s.ndsh || "",
      s.ghep || s.pet || "",
      s.note || "",
      s.gv || "",
      s.exam_date || "",
      s.score_lt || "",
      s.score_hinh || "",
      s.score_duong || "",
    ]);
    idx++;
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: "DATA!A1",
    valueInputOption: "USER_ENTERED",
    requestBody: { values: rows },
  });

  if (options.clearCheckin) {
    await clearCheckinSheetRows();
  }

  const cache = getCache();
  cache.lastDataFetch = 0;

  return {
    success: true,
    count: students.length,
    message: `Đã đồng bộ ${students.length} học viên lên Google Sheet (${SHEET_NAME})!`,
  };
}

export async function searchStudentForScoring(qRaw: string, examDate?: string) {
  const q = (qRaw || "").trim();
  if (!q) {
    return { success: false, error: "Vui lòng nhập SBD, STT hoặc CCCD" };
  }

  const snapshot = await getSupervisionSnapshot({ force: false, examDate });
  const qLower = q.toLowerCase();
  const qCccd = cleanCccd(q).toLowerCase();

  let stud = snapshot.students.find((s) => {
    const sCccd = (s.cccd || "").toLowerCase();
    const sSbd = (s.sbd || "").trim().toLowerCase();
    const sStt = (s.stt || "").trim().toLowerCase();
    return sSbd === qLower || sStt === qLower || sCccd === qLower || (qCccd && sCccd === qCccd);
  });

  // Fallback directly to SQL Server (in case Google Sheet DATA is stale or filtered)
  const pool = await getDbConnection("DP_SH_System");
  const req = pool.request();
  req.input("q", sql.NVarChar, q);
  req.input("qCccd", sql.VarChar, cleanCccd(q) || q);

  let dbQuery = `
    SELECT TOP 1
      cccd, stt, sbd, name, dob, school, hang, pet, exam_date,
      ndsh, ghep, note, gv,
      score_lt, result_lt, score_hinh, result_hinh,
      score_duong, result_duong, kq_final, score_time
    FROM students
    WHERE (LTRIM(RTRIM(sbd)) = @q OR LTRIM(RTRIM(stt)) = @q OR LTRIM(RTRIM(cccd)) = @q OR LTRIM(RTRIM(cccd)) = @qCccd)
  `;
  if (examDate) {
    req.input("examDate", sql.NVarChar, examDate);
    dbQuery += ` ORDER BY CASE WHEN exam_date = @examDate THEN 0 ELSE 1 END`;
  }
  const dbRes = await req.query(dbQuery);
  const dbRow = dbRes.recordset[0];

  if (!stud && !dbRow) {
    return { success: false, error: `Không tìm thấy học viên với mã "${q}"` };
  }

  const cccd = cleanCccd(dbRow?.cccd || stud?.cccd);
  const status = snapshot.status_map[cccd] || {};

  let ciLtObj = status.LT;
  let ciThObj = status.TH || status.HINH || status.DUONG;
  if (!ciLtObj) {
    for (const [k, v] of Object.entries(status)) {
      if (k.includes("LT") || (k.includes("UP") && !k.includes("TH"))) {
        ciLtObj = v;
        break;
      }
    }
  }
  if (!ciThObj) {
    for (const [k, v] of Object.entries(status)) {
      if (k.includes("TH") || (k.includes("DOWN") && !k.includes("LT"))) {
        ciThObj = v;
        break;
      }
    }
  }

  const mergedStudent = {
    stt: String(dbRow?.stt ?? stud?.stt ?? ""),
    sbd: String(dbRow?.sbd ?? stud?.sbd ?? ""),
    name: String(dbRow?.name ?? stud?.name ?? ""),
    dob: formatDob(String(dbRow?.dob ?? stud?.dob ?? "")),
    cccd,
    hang: String(dbRow?.hang ?? stud?.hang ?? ""),
    school: String(dbRow?.school ?? stud?.school ?? ""),
    ndsh: String(dbRow?.ndsh ?? stud?.ndsh ?? ""),
    loai: String(dbRow?.ndsh ?? stud?.ndsh ?? ""),
    ghep: String(dbRow?.ghep ?? stud?.ghep ?? ""),
    pet: String(dbRow?.pet ?? stud?.pet ?? ""),
    note: String(dbRow?.note ?? stud?.note ?? ""),
    gv: String(dbRow?.gv ?? stud?.gv ?? ""),
    exam_date: String(dbRow?.exam_date ?? stud?.exam_date ?? ""),
    score_lt: dbRow?.score_lt ?? stud?.score_lt ?? "",
    result_lt: dbRow?.result_lt ?? stud?.result_lt ?? "",
    score_hinh: dbRow?.score_hinh ?? stud?.score_hinh ?? "",
    result_hinh: dbRow?.result_hinh ?? stud?.result_hinh ?? "",
    score_duong: dbRow?.score_duong ?? stud?.score_duong ?? "",
    result_duong: dbRow?.result_duong ?? stud?.result_duong ?? "",
    kq_final: dbRow?.kq_final ?? stud?.kq_final ?? "",
    ci_lt: ciLtObj?.stat || "VẮNG",
    time_lt: ciLtObj?.time || "",
    approve_time_lt: ciLtObj?.approve_time || "",
    ci_th: ciThObj?.stat || "VẮNG",
    time_th: ciThObj?.time || "",
    approve_time_th: ciThObj?.approve_time || "",
  };

  return { success: true, student: mergedStudent };
}

export async function getRecentScoredStudents(examDate?: string) {
  const pool = await getDbConnection("DP_SH_System");
  const req = pool.request();
  let where = `
    (
      ISNULL(LTRIM(RTRIM(score_lt)), '') != '' OR ISNULL(LTRIM(RTRIM(result_lt)), '') != '' OR
      ISNULL(LTRIM(RTRIM(score_hinh)), '') != '' OR ISNULL(LTRIM(RTRIM(result_hinh)), '') != '' OR
      ISNULL(LTRIM(RTRIM(score_duong)), '') != '' OR ISNULL(LTRIM(RTRIM(result_duong)), '') != ''
    )
  `;
  if (examDate) {
    req.input("examDate", sql.NVarChar, examDate);
    where += ` AND exam_date = @examDate`;
  }

  const res = await req.query(`
    SELECT TOP 50
      cccd, stt, sbd, name, hang, ndsh, exam_date,
      score_lt, result_lt, score_hinh, result_hinh,
      score_duong, result_duong, kq_final, score_time
    FROM students
    WHERE ${where}
    ORDER BY score_time DESC, TRY_CAST(stt AS INT) DESC
  `);

  return res.recordset.map((r: any) => ({
    cccd: cleanCccd(r.cccd),
    stt: String(r.stt || ""),
    sbd: String(r.sbd || r.stt || ""),
    name: String(r.name || ""),
    hang: String(r.hang || ""),
    ndsh: String(r.ndsh || ""),
    exam_date: String(r.exam_date || ""),
    score_lt: String(r.score_lt || ""),
    result_lt: String(r.result_lt || ""),
    score_hinh: String(r.score_hinh || ""),
    result_hinh: String(r.result_hinh || ""),
    score_duong: String(r.score_duong || ""),
    result_duong: String(r.result_duong || ""),
    kq_final: String(r.kq_final || ""),
    score_time: String(r.score_time || ""),
  }));
}

function computeFinalExamOutcome(row: {
  ndsh?: string;
  hang?: string;
  result_lt?: string;
  result_hinh?: string;
  result_duong?: string;
}): string {
  const subj = parseNdshSubjects(row.ndsh, row.hang || "");
  const requiredResults: string[] = [];
  if (subj.hasLT) requiredResults.push((row.result_lt || "").trim());
  if (subj.hasHinh) requiredResults.push((row.result_hinh || "").trim());
  if (subj.hasDuong) requiredResults.push((row.result_duong || "").trim());

  if (requiredResults.length === 0) return "";
  const lower = requiredResults.map((x) => x.toLowerCase());

  if (lower.some((r) => r.includes("vắng"))) return "VẮNG";
  if (lower.some((r) => r.includes("trượt") || r.includes("rớt") || r.includes("không"))) {
    return "KHÔNG ĐẠT";
  }
  if (lower.every((r) => r === "đạt")) return "ĐẠT";
  return "";
}

async function updateScoreOnGoogleSheetBackground(
  cccd: string,
  section: "LT" | "HINH" | "DUONG",
  score: string,
  result: string
) {
  try {
    const { spreadsheetId, sheets } = await getGoogleClients();
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: "DATA!F1:F",
    });
    const colF = res.data.values || [];
    let rowIdx1Based = -1;
    for (let i = 1; i < colF.length; i++) {
      if (cleanCccd(colF[i]?.[0]) === cccd) {
        rowIdx1Based = i + 1;
        break;
      }
    }
    if (rowIdx1Based === -1) return;

    const colLetter = section === "LT" ? "M" : section === "HINH" ? "N" : "O";
    let val = score;
    if (!val && result) {
      if (result === "Đạt") val = "D";
      else if (result === "Trượt") val = "T";
      else if (result === "Vắng") val = "V";
    }
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `DATA!${colLetter}${rowIdx1Based}`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [[val]] },
    });
  } catch (err) {
    console.warn("Background GSheet score sync skipped:", (err as Error)?.message);
  }
}

export async function saveStudentSectionScore(params: {
  cccd: string;
  section: "LT" | "HINH" | "DUONG";
  score: string;
  result: string;
}) {
  const cccd = cleanCccd(params.cccd);
  if (!cccd) throw new Error("Thiếu CCCD học viên");

  const sec = params.section.toUpperCase() as "LT" | "HINH" | "DUONG";
  if (sec !== "LT" && sec !== "HINH" && sec !== "DUONG") {
    throw new Error("Phần thi không hợp lệ");
  }

  const pool = await getDbConnection("DP_SH_System");
  const curRes = await pool
    .request()
    .input("cccd", sql.VarChar, cccd)
    .query(`
      SELECT TOP 1 cccd, ndsh, hang, exam_date, result_lt, result_hinh, result_duong
      FROM students
      WHERE LTRIM(RTRIM(cccd)) = @cccd
    `);

  const cur = curRes.recordset[0];
  const scoreVal = String(params.score ?? "").trim();
  const resVal = String(params.result ?? "").trim();
  const nowIso = new Date().toISOString();

  if (!cur) {
    await pool
      .request()
      .input("cccd", sql.VarChar, cccd)
      .query(`INSERT INTO students (cccd) VALUES (@cccd)`);
  }

  const nextState = {
    ndsh: cur?.ndsh || "",
    hang: cur?.hang || "",
    result_lt: sec === "LT" ? resVal : cur?.result_lt || "",
    result_hinh: sec === "HINH" ? resVal : cur?.result_hinh || "",
    result_duong: sec === "DUONG" ? resVal : cur?.result_duong || "",
  };
  const kqFinal = computeFinalExamOutcome(nextState);

  const req = pool.request();
  req.input("cccd", sql.VarChar, cccd);
  req.input("score", sql.NVarChar, scoreVal);
  req.input("result", sql.NVarChar, resVal);
  req.input("kq_final", sql.NVarChar, kqFinal);
  req.input("score_time", sql.VarChar, nowIso);

  const colScore = sec === "LT" ? "score_lt" : sec === "HINH" ? "score_hinh" : "score_duong";
  const colRes = sec === "LT" ? "result_lt" : sec === "HINH" ? "result_hinh" : "result_duong";

  await req.query(`
    UPDATE students
    SET ${colScore} = @score,
        ${colRes} = @result,
        kq_final = @kq_final,
        score_time = @score_time
    WHERE LTRIM(RTRIM(cccd)) = @cccd
  `);

  // Also sync kqsh_results if already imported for this student + exam_date
  if (cur?.exam_date) {
    await pool
      .request()
      .input("cccd", sql.NVarChar, cccd)
      .input("exam_date", sql.NVarChar, cur.exam_date)
      .input("score", sql.NVarChar, scoreVal)
      .input("result", sql.NVarChar, resVal)
      .input("kq_final", sql.NVarChar, kqFinal)
      .query(`
        UPDATE kqsh_results
        SET ${colScore} = @score,
            ${colRes} = @result,
            kq_final = @kq_final
        WHERE LTRIM(RTRIM(cccd)) = @cccd AND exam_date = @exam_date
      `);
  }

  void updateScoreOnGoogleSheetBackground(cccd, sec, scoreVal, resVal);

  return {
    success: true,
    kq_final: kqFinal,
    score_time: nowIso,
  };
}

