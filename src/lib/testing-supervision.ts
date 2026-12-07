import { google, sheets_v4 } from "googleapis";
import path from "path";
import fs from "fs";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { cleanCccd } from "@/lib/testing-utils";
import { normalizeTestingDateVariants } from "@/lib/testing-logic";
import { syncDemo1CheckinToDb } from "@/lib/testing-checkin-sync";

const SHEET_NAME = process.env.TESTING_SHEET_NAME || "DEMO1";

const DEFAULT_CHECKIN_HEADERS = [
  "STT",
  "SBD",
  "Họ Tên",
  "Năm sinh",
  "CCCD",
  "Nội dung SH",
  "Hạng",
  "TRẠNG THÁI",
  "LOẠI",
  "ADMIN_CHECK",
  "KTRA",
  "Ghép",
  "Giáo Viên",
  "Ghi Chú",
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
  "Giáo Viên",
  "Ngày Thi",
  "LUẬT",
  "HÌNH",
  "ĐƯỜNG",
  "GPLX",
];

const globalForSheetSync = globalThis as unknown as {
  __demo1SyncSpreadsheetId?: string | null;
};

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

  if (!globalForSheetSync.__demo1SyncSpreadsheetId) {
    const drive = google.drive({ version: "v3", auth: client as any });
    const resDrive = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.spreadsheet' and name='${SHEET_NAME}' and trashed=false`,
      fields: "files(id, name)",
    });
    const files = resDrive.data.files;
    if (!files || files.length === 0 || !files[0].id) {
      throw new Error(`Không tìm thấy Google Spreadsheet tên '${SHEET_NAME}'.`);
    }
    globalForSheetSync.__demo1SyncSpreadsheetId = files[0].id;
  }

  return { spreadsheetId: globalForSheetSync.__demo1SyncSpreadsheetId, sheets };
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

export async function clearCheckinSheetRows() {
  // Luôn sao lưu dữ liệu CHECK_IN hiện tại xuống SQL Server trước khi làm mới tab CHECK_IN
  await syncDemo1CheckinToDb({ force: true }).catch((err) => {
    console.warn("[DEMO1 Pre-Clear Backup Warning]:", err?.message || err);
  });

  const { spreadsheetId, sheets } = await getGoogleClients();
  await ensureWorksheetExists(sheets, spreadsheetId, "CHECK_IN", DEFAULT_CHECKIN_HEADERS);
  await sheets.spreadsheets.values.clear({
    spreadsheetId,
    range: "CHECK_IN!A2:Z",
  });

  return { success: true };
}

export async function syncStudentsToGoogleSheet(options: {
  scheduleId?: string;
  examDate?: string;
  sttByOrder?: boolean;
  clearCheckin?: boolean;
}) {
  // Trước khi ghi đè DATA (và tùy chọn xóa CHECK_IN) trên DEMO1, bắt buộc sao lưu toàn bộ Check-in hiện có vào DB!
  await syncDemo1CheckinToDb({ force: true }).catch((err) => {
    console.warn("[DEMO1 Pre-Sync Backup Warning]:", err?.message || err);
  });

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
    const { variants } = normalizeTestingDateVariants(targetExamDate);
    const list = variants.length > 0 ? variants : [targetExamDate];
    const ph = list.map((v, idx) => {
      const k = `ed_${idx}`;
      req.input(k, sql.NVarChar(50), v);
      return `@${k}`;
    });
    query += ` WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) IN (${ph.join(", ")})`;
  } else {
    query += ` WHERE ISNULL(LTRIM(RTRIM(exam_date)), '') != ''`;
  }
  query += ` ORDER BY TRY_CAST(sbd AS INT) ASC, TRY_CAST(stt AS INT) ASC, stt ASC`;

  const result = await req.query(query);
  const students = [...result.recordset];

  if (!options.sttByOrder) {
    students.sort((a: any, b: any) => {
      const aSbd = parseInt(a.sbd || "999999", 10) || 999999;
      const bSbd = parseInt(b.sbd || "999999", 10) || 999999;
      return (aSbd % 1000) - (bSbd % 1000);
    });
  }

  const normalizedIsoDate = targetExamDate
    ? normalizeTestingDateVariants(targetExamDate).iso
    : "";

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
      normalizedIsoDate || s.exam_date || "",
      s.score_lt || "",
      s.score_hinh || "",
      s.score_duong || "",
      "",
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
    await sheets.spreadsheets.values.clear({
      spreadsheetId,
      range: "CHECK_IN!A2:Z",
    });
  }

  return {
    success: true,
    count: students.length,
    message: `Đã sao lưu Check-in cũ vào CSDL và đồng bộ ${students.length} học viên kỳ ${normalizedIsoDate || "hiện tại"} lên Google Sheet (${SHEET_NAME})!`,
  };
}
