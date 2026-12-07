import { google, sheets_v4, drive_v3 } from "googleapis";
import path from "path";
import fs from "fs";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { cleanCccd, formatDob, parseNdshSubjects } from "@/lib/testing-utils";
import { normalizeTestingDateVariants } from "@/lib/testing-logic";

const SHEET_NAME = process.env.TESTING_SHEET_NAME || "DEMO1";
const AUTO_SYNC_INTERVAL_MS = 30 * 60 * 1000; // Tự động kiểm tra mỗi 30 phút (đảm bảo lưu đầy đủ trong nửa ngày - 1 ngày)
const OPPORTUNISTIC_STALE_MS = 20 * 60 * 1000; // Nếu > 20 phút chưa quét khi có request thì quét ngầm

export interface ArchivedCheckinRow {
  exam_date: string;
  cccd: string;
  stt: string;
  sbd: string;
  name: string;
  dob: string;
  hang: string;
  school: string;
  ndsh: string;
  gv: string;
  ghep: string;
  pet: string;
  note: string;
  has_checked_in: boolean;
  lt_scan_time: string;
  lt_approve_time: string;
  lt_down_time: string;
  lt_status: string;
  lt_loai: string;
  th_scan_time: string;
  th_approve_time: string;
  th_status: string;
  th_loai: string;
  first_synced_at?: string;
  last_synced_at?: string;
}

export interface ArchivedCheckinEvent {
  id: number;
  exam_date: string;
  cccd: string;
  sbd: string;
  name: string;
  hang: string;
  loai: string;
  room_group: "LT" | "TH";
  scan_time: string;
  raw_status: string;
  approve_status: string;
  approve_time: string;
  gv: string;
  synced_at: string;
}

export interface CheckinSyncStateInfo {
  sheetName: string;
  sheetConnected: boolean;
  lastCheckedAt: string | null;
  lastSyncedAt: string | null;
  lastSheetModifiedTime: string | null;
  lastExamDate: string | null;
  lastDataCount: number;
  lastCheckinCount: number;
  autoIntervalMinutes: number;
  statusMessage: string;
}

const globalSyncRuntime = globalThis as unknown as {
  __demo1CheckinSchemaReady?: boolean;
  __demo1CheckinSpreadsheetId?: string | null;
  __demo1CheckinSyncPromise?: Promise<any> | null;
  __demo1LastOpportunisticCheck?: number;
  __demo1SchedulerStarted?: boolean;
};

function resolveKeyFile(): string | null {
  const cwd = process.cwd();
  const candidates = [
    [cwd, "admin_key.json"].join(path.sep),
    "E:\\QRCODE DP\\daiphat-qrcode-web\\backend\\admin_key.json",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function getGoogleSheetAndDrive(): Promise<{
  spreadsheetId: string;
  sheets: sheets_v4.Sheets;
  drive: drive_v3.Drive;
}> {
  const keyPath = resolveKeyFile();
  if (!keyPath) {
    throw new Error("Không tìm thấy file chứng chỉ Google Service Account (admin_key.json)");
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: keyPath,
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/drive.readonly",
    ],
  });

  const client = await auth.getClient();
  const sheets = google.sheets({ version: "v4", auth: client as any });
  const drive = google.drive({ version: "v3", auth: client as any });

  if (!globalSyncRuntime.__demo1CheckinSpreadsheetId) {
    const resDrive = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.spreadsheet' and name='${SHEET_NAME}' and trashed=false`,
      fields: "files(id, name, modifiedTime)",
    });
    const files = resDrive.data.files;
    if (!files || files.length === 0 || !files[0].id) {
      throw new Error(`Không tìm thấy Google Spreadsheet '${SHEET_NAME}'.`);
    }
    globalSyncRuntime.__demo1CheckinSpreadsheetId = files[0].id;
  }

  return {
    spreadsheetId: globalSyncRuntime.__demo1CheckinSpreadsheetId,
    sheets,
    drive,
  };
}

export async function ensureCheckinArchiveSchema(pool?: sql.ConnectionPool) {
  if (globalSyncRuntime.__demo1CheckinSchemaReady) return;
  const shPool = pool || (await getDbConnection("DP_SH_System"));

  await shPool.request().query(`
    IF OBJECT_ID('dbo.testing_checkin_summary', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.testing_checkin_summary (
        id INT IDENTITY(1,1) PRIMARY KEY,
        exam_date VARCHAR(20) NOT NULL,
        cccd VARCHAR(25) NOT NULL,
        stt NVARCHAR(30) NULL,
        sbd NVARCHAR(30) NULL,
        name NVARCHAR(255) NULL,
        dob NVARCHAR(30) NULL,
        hang NVARCHAR(30) NULL,
        school NVARCHAR(255) NULL,
        ndsh NVARCHAR(255) NULL,
        gv NVARCHAR(255) NULL,
        ghep NVARCHAR(100) NULL,
        pet NVARCHAR(100) NULL,
        note NVARCHAR(255) NULL,
        has_checked_in BIT NOT NULL DEFAULT 0,
        lt_scan_time VARCHAR(30) NULL,
        lt_approve_time VARCHAR(30) NULL,
        lt_down_time VARCHAR(30) NULL,
        lt_status NVARCHAR(50) NULL,
        lt_loai NVARCHAR(50) NULL,
        th_scan_time VARCHAR(30) NULL,
        th_approve_time VARCHAR(30) NULL,
        th_status NVARCHAR(50) NULL,
        th_loai NVARCHAR(50) NULL,
        sheet_modified_time VARCHAR(50) NULL,
        first_synced_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        last_synced_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_testing_checkin_summary UNIQUE (exam_date, cccd)
      );
      CREATE INDEX IX_testing_checkin_summary_date ON dbo.testing_checkin_summary(exam_date);
    END;

    IF OBJECT_ID('dbo.testing_checkin_events', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.testing_checkin_events (
        id INT IDENTITY(1,1) PRIMARY KEY,
        exam_date VARCHAR(20) NOT NULL,
        cccd VARCHAR(25) NOT NULL,
        sbd NVARCHAR(30) NULL,
        name NVARCHAR(255) NULL,
        hang NVARCHAR(30) NULL,
        loai NVARCHAR(50) NOT NULL,
        room_group VARCHAR(10) NOT NULL,
        scan_time VARCHAR(30) NOT NULL,
        raw_status NVARCHAR(100) NULL,
        approve_status NVARCHAR(100) NULL,
        approve_time VARCHAR(30) NULL,
        gv NVARCHAR(255) NULL,
        synced_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_testing_checkin_events UNIQUE (exam_date, cccd, loai, scan_time)
      );
      CREATE INDEX IX_testing_checkin_events_date ON dbo.testing_checkin_events(exam_date);
    END;

    IF OBJECT_ID('dbo.testing_checkin_sync_state', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.testing_checkin_sync_state (
        id INT PRIMARY KEY CHECK (id = 1),
        last_checked_at DATETIME2 NULL,
        last_synced_at DATETIME2 NULL,
        last_sheet_modified_time VARCHAR(50) NULL,
        last_exam_date VARCHAR(20) NULL,
        last_data_count INT NOT NULL DEFAULT 0,
        last_checkin_count INT NOT NULL DEFAULT 0,
        status_message NVARCHAR(500) NULL
      );
      INSERT INTO dbo.testing_checkin_sync_state (id, status_message)
      VALUES (1, N'Chưa đồng bộ lần đầu');
    END;
  `);

  globalSyncRuntime.__demo1CheckinSchemaReady = true;
}

function isoDateInVietnam(isoTimestamp?: string | null): string {
  const dt = isoTimestamp ? new Date(isoTimestamp) : new Date();
  if (isNaN(dt.getTime())) {
    return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
  }
  return dt.toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
}

/**
 * Tách giờ và trạng thái từ các ô của DEMO1!CHECK_IN:
 * - "Ok (06:49:34)" -> { status: "OK", time: "06:49:34" }
 * - "DONE (06:58:18)" -> { status: "DONE", time: "06:58:18" }
 * - "06:49:34" -> { status: "OK", time: "06:49:34" }
 */
function parseCellStatusAndTime(rawCell?: string): { status: string; time: string } {
  const s = String(rawCell || "").trim();
  if (!s) return { status: "", time: "" };

  const parenMatch = s.match(/^([^(]*)\(([^)]+)\)/);
  if (parenMatch) {
    const st = parenMatch[1].trim().toUpperCase() || "OK";
    const tm = parenMatch[2].trim();
    return { status: st, time: tm };
  }

  const timeOnlyMatch = s.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
  if (timeOnlyMatch) {
    const rest = s.replace(timeOnlyMatch[1], "").trim().toUpperCase();
    return { status: rest || "OK", time: timeOnlyMatch[1] };
  }

  return { status: s.toUpperCase(), time: "" };
}

interface ParsedDataStudent {
  stt: string;
  sbd: string;
  name: string;
  dob: string;
  school: string;
  cccd: string;
  hang: string;
  ndsh: string;
  ghep: string;
  pet: string;
  note: string;
  gv: string;
  exam_date: string;
}

function parseDemo1DataSheet(raw: string[][]): Map<string, ParsedDataStudent> {
  const map = new Map<string, ParsedDataStudent>();
  if (!raw || raw.length <= 1) return map;

  const headers = raw[0].map((h) => String(h || "").toUpperCase().trim());
  const findCol = (pred: (h: string, idx: number) => boolean, fallback: number) => {
    const idx = headers.findIndex(pred);
    return idx !== -1 ? idx : fallback;
  };

  const iStt = findCol((h) => h.includes("STT"), 0);
  const iSbd = findCol((h) => h.includes("SBD") || h.includes("BÁO DANH"), 1);
  const iName = findCol((h) => h.includes("TÊN") && !h.includes("TRƯỜNG"), 2);
  const iDob = findCol((h) => h.includes("SINH") || h.includes("NS"), 3);
  const iSchool = findCol((h) => h.includes("TRƯỜNG"), 4);
  const iCccd = findCol((h) => h.includes("CCCD") || h.includes("CHỨNG MINH"), 5);
  const iHang = findCol((h) => h.includes("HẠNG"), 6);
  const iNdsh = findCol(
    (h) => h.includes("NĐSH") || h.includes("NDSH") || h.includes("NỘI DUNG") || h.includes("NOI DUNG"),
    7
  );
  const iGhep = findCol((h) => h.includes("GHÉP") || h.includes("GHEP") || h === "PET", 8);
  const iPet = headers.findIndex(
    (h, idx) => (h.includes("PET") || h.includes("GPLX")) && idx !== iGhep
  );
  const iNote = findCol((h) => h.includes("GHI CHÚ") || h.includes("NOTE") || h.includes("GHI CHU"), 9);
  const iGv = findCol((h) => h.includes("GV") || h.includes("GIÁO VIÊN") || h.includes("GIAO VIEN"), 10);
  const iExamDate = findCol((h) => h.includes("NGÀY THI") || h.includes("DATE"), 11);

  for (let i = 1; i < raw.length; i++) {
    const r = raw[i];
    if (!r || r.length < 3) continue;
    const cccd = cleanCccd(r[iCccd]);
    if (!cccd) continue;

    const rawDate = iExamDate !== -1 && iExamDate < r.length ? String(r[iExamDate] || "").trim() : "";
    map.set(cccd, {
      stt: String(r[iStt] || "").trim(),
      sbd: String(r[iSbd] || "").trim(),
      name: String(r[iName] || "").trim(),
      dob: formatDob(String(r[iDob] || "").trim()),
      school: String(r[iSchool] || "").trim(),
      cccd,
      hang: String(r[iHang] || "").trim(),
      ndsh: String(r[iNdsh] || "").trim(),
      ghep: iGhep !== -1 ? String(r[iGhep] || "").trim() : "",
      pet: iPet !== -1 ? String(r[iPet] || "").trim() : "",
      note: iNote !== -1 ? String(r[iNote] || "").trim() : "",
      gv: iGv !== -1 ? String(r[iGv] || "").trim() : "",
      exam_date: rawDate ? normalizeTestingDateVariants(rawDate).iso : "",
    });
  }

  return map;
}

async function resolveDemo1ExamDate(
  pool: sql.ConnectionPool,
  dataMap: Map<string, ParsedDataStudent>,
  checkinCccds: string[],
  sheetModifiedTime?: string | null,
  overrideExamDate?: string
): Promise<string> {
  if (overrideExamDate && overrideExamDate.trim()) {
    return normalizeTestingDateVariants(overrideExamDate).iso;
  }

  // Ưu tiên 1: Cột Ngày Thi trong tab DATA của DEMO1
  const dateCounts = new Map<string, number>();
  for (const st of dataMap.values()) {
    if (st.exam_date && /^\d{4}-\d{2}-\d{2}$/.test(st.exam_date)) {
      dateCounts.set(st.exam_date, (dateCounts.get(st.exam_date) || 0) + 1);
    }
  }
  if (dateCounts.size > 0) {
    const best = Array.from(dateCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] > 0) return best[0];
  }

  const sheetModifiedIsoDate = isoDateInVietnam(sheetModifiedTime);
  const sheetModifiedMs = new Date(`${sheetModifiedIsoDate}T00:00:00Z`).getTime();

  // Ưu tiên 2: Khớp >= 40% CCCD trong DATA với kỳ thi Sát hạch gần ngày chỉnh sửa Sheet (±5 ngày)
  const sampleCccds = Array.from(
    new Set([...Array.from(dataMap.keys()), ...checkinCccds])
  ).slice(0, 120);

  if (sampleCccds.length >= 5) {
    const req = pool.request();
    const ph = sampleCccds.map((c, idx) => {
      const k = `c_${idx}`;
      req.input(k, sql.VarChar(25), c);
      return `@${k}`;
    });
    const dbRes = await req.query(`
      SELECT exam_date, COUNT(*) AS cnt
      FROM students
      WHERE LTRIM(RTRIM(cccd)) IN (${ph.join(", ")})
        AND ISNULL(LTRIM(RTRIM(exam_date)), '') != ''
      GROUP BY exam_date
      ORDER BY cnt DESC
    `);

    for (const r of dbRes.recordset) {
      const iso = normalizeTestingDateVariants(r.exam_date).iso;
      const cnt = Number(r.cnt || 0);
      if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && cnt >= Math.ceil(sampleCccds.length * 0.4)) {
        const candMs = new Date(`${iso}T00:00:00Z`).getTime();
        if (Math.abs(candMs - sheetModifiedMs) <= 5 * 86400 * 1000) {
          return iso;
        }
      }
    }
  }

  // Ưu tiên 3: Ngày thực tế file DEMO1 được cập nhật trên Google Drive (theo múi giờ Việt Nam)
  return sheetModifiedIsoDate;
}

/**
 * Đồng bộ & Lưu trữ vĩnh viễn thời điểm Check-in từ Google Sheet DEMO1 xuống SQL Server.
 * - Không bao giờ xóa dữ liệu lịch sử của các kỳ thi cũ khi DEMO1 bị làm trống.
 * - Dùng COALESCE để ngay cả khi DEMO1 xóa dòng CHECK_IN cuối ngày, dữ liệu đã lưu trong ngày vẫn giữ nguyên.
 */
export async function syncDemo1CheckinToDb(options?: {
  force?: boolean;
  overrideExamDate?: string;
}): Promise<{
  success: boolean;
  skipped?: boolean;
  examDate?: string;
  totalStudents?: number;
  checkedInStudents?: number;
  eventsSaved?: number;
  sheetModifiedTime?: string | null;
  message: string;
}> {
  if (globalSyncRuntime.__demo1CheckinSyncPromise && !options?.overrideExamDate) {
    return globalSyncRuntime.__demo1CheckinSyncPromise;
  }

  const run = async () => {
    const pool = await getDbConnection("DP_SH_System");
    await ensureCheckinArchiveSchema(pool);

    const stateRes = await pool
      .request()
      .query(`SELECT TOP 1 * FROM dbo.testing_checkin_sync_state WHERE id = 1`);
    const prevState = stateRes.recordset[0] || {};

    let googleClients;
    try {
      googleClients = await getGoogleSheetAndDrive();
    } catch (err: any) {
      const warnMsg = err?.message || "Không thể kết nối Google Sheet DEMO1";
      await pool
        .request()
        .input("msg", sql.NVarChar(500), warnMsg)
        .query(`
          UPDATE dbo.testing_checkin_sync_state
          SET last_checked_at = SYSUTCDATETIME(), status_message = @msg
          WHERE id = 1
        `);
      return { success: false, message: warnMsg };
    }

    const { spreadsheetId, sheets, drive } = googleClients;

    const metaRes = await drive.files.get({
      fileId: spreadsheetId,
      fields: "id, name, modifiedTime",
    });
    const modifiedTime = metaRes.data.modifiedTime || null;

    // Nếu không ép buộc (force) và file DEMO1 chưa hề thay đổi từ lần lưu thành công gần nhất -> bỏ qua cực nhanh
    if (
      !options?.force &&
      !options?.overrideExamDate &&
      modifiedTime &&
      prevState.last_sheet_modified_time === modifiedTime &&
      prevState.last_synced_at
    ) {
      await pool.request().query(`
        UPDATE dbo.testing_checkin_sync_state
        SET last_checked_at = SYSUTCDATETIME()
        WHERE id = 1
      `);
      return {
        success: true,
        skipped: true,
        examDate: prevState.last_exam_date || undefined,
        sheetModifiedTime: modifiedTime,
        message: "Dữ liệu trên DEMO1 chưa có thay đổi mới kể từ lần lưu gần nhất.",
      };
    }

    const batchRes = await sheets.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: ["DATA!A1:P", "CHECK_IN!A1:P"],
    });
    const valueRanges = batchRes.data.valueRanges || [];
    const dataRows = (valueRanges[0]?.values as string[][]) || [];
    const checkinRows = (valueRanges[1]?.values as string[][]) || [];

    const dataMap = parseDemo1DataSheet(dataRows);

    // Nếu CHECK_IN đang trống (vừa bị xóa để chuẩn bị kỳ mới) và không có dòng quét nào -> KHÔNG ghi đè dữ liệu cũ
    if (checkinRows.length <= 1 && dataMap.size === 0) {
      const msg = "Tab DATA và CHECK_IN trên DEMO1 đang trống (giữ nguyên toàn bộ lịch sử trong DB).";
      await pool
        .request()
        .input("mod", sql.VarChar(50), modifiedTime)
        .input("msg", sql.NVarChar(500), msg)
        .query(`
          UPDATE dbo.testing_checkin_sync_state
          SET last_checked_at = SYSUTCDATETIME(),
              last_sheet_modified_time = @mod,
              last_data_count = 0,
              last_checkin_count = 0,
              status_message = @msg
          WHERE id = 1
        `);
      return {
        success: true,
        skipped: true,
        sheetModifiedTime: modifiedTime,
        message: msg,
      };
    }

    // Parse CHECK_IN rows
    interface ParsedScanEvent {
      cccd: string;
      stt: string;
      sbd: string;
      name: string;
      dob: string;
      hang: string;
      ndsh: string;
      loai: string;
      roomGroup: "LT" | "TH";
      scanTime: string;
      rawStatus: string;
      approveStatus: string;
      approveTime: string;
      ghep: string;
      note: string;
      gv: string;
    }

    const events: ParsedScanEvent[] = [];
    if (checkinRows.length > 1) {
      const headers = checkinRows[0].map((h) => String(h || "").toUpperCase().trim());
      const findCol = (pred: (h: string) => boolean, fallback: number) => {
        const idx = headers.findIndex(pred);
        return idx !== -1 ? idx : fallback;
      };

      const iStt = findCol((h) => h.includes("STT"), 0);
      const iSbd = findCol((h) => h.includes("SBD") || h.includes("BÁO DANH"), 1);
      const iName = findCol((h) => h.includes("TÊN") && !h.includes("TRƯỜNG"), 2);
      const iDob = findCol((h) => h.includes("SINH") || h.includes("NS"), 3);
      const iCccd = findCol((h) => h.includes("CCCD") || h.includes("CHỨNG MINH"), 4);
      const iNdsh = findCol(
        (h) => h.includes("NĐSH") || h.includes("NDSH") || h.includes("NỘI DUNG") || h.includes("NOI DUNG"),
        5
      );
      const iHang = findCol((h) => h.includes("HẠNG"), 6);
      const iTimeOrStat = findCol(
        (h) =>
          h.includes("TRẠNG THÁI") ||
          h.includes("TIME") ||
          h.includes("GIỜ") ||
          h.includes("THỜI GIAN"),
        7
      );
      const iLoai = findCol((h) => h.includes("LOẠI"), 8);
      const iAdmin = findCol((h) => h.includes("ADMIN") || h.includes("CHECK"), 9);
      const iGhep = findCol((h) => h.includes("GHÉP") || h.includes("GHEP") || h === "PET", 11);
      const iGv = findCol((h) => h.includes("GIÁO VIÊN") || h.includes("GV") || h.includes("GIAO VIEN"), 12);
      const iNote = findCol((h) => h.includes("GHI CHÚ") || h.includes("NOTE") || h.includes("GHI CHU"), 13);

      for (let i = 1; i < checkinRows.length; i++) {
        const r = checkinRows[i];
        if (!r || r.length < 4) continue;
        const cccd = cleanCccd(r[iCccd]);
        if (!cccd) continue;

        const rawTimeCell = iTimeOrStat < r.length ? String(r[iTimeOrStat] || "").trim() : "";
        const rawAdminCell = iAdmin < r.length ? String(r[iAdmin] || "").trim() : "";
        const parsedScan = parseCellStatusAndTime(rawTimeCell);
        const parsedAdmin = parseCellStatusAndTime(rawAdminCell);

        const loai = (iLoai < r.length ? String(r[iLoai] || "") : "").trim().toUpperCase() || "LT";
        const isTh = loai.includes("TH") || (loai.includes("DOWN") && !loai.includes("LT"));
        const roomGroup: "LT" | "TH" = isTh ? "TH" : "LT";

        events.push({
          cccd,
          stt: iStt < r.length ? String(r[iStt] || "").trim() : "",
          sbd: iSbd < r.length ? String(r[iSbd] || "").trim() : "",
          name: iName < r.length ? String(r[iName] || "").trim() : "",
          dob: formatDob(iDob < r.length ? String(r[iDob] || "").trim() : ""),
          hang: iHang < r.length ? String(r[iHang] || "").trim() : "",
          ndsh: iNdsh < r.length ? String(r[iNdsh] || "").trim() : "",
          loai,
          roomGroup,
          scanTime: parsedScan.time || parsedAdmin.time || "--:--:--",
          rawStatus: parsedScan.status || rawTimeCell,
          approveStatus: parsedAdmin.status || parsedScan.status || "OK",
          approveTime: parsedAdmin.time || "",
          ghep: iGhep !== -1 && iGhep < r.length ? String(r[iGhep] || "").trim() : "",
          gv: iGv !== -1 && iGv < r.length ? String(r[iGv] || "").trim() : "",
          note: iNote !== -1 && iNote < r.length ? String(r[iNote] || "").trim() : "",
        });
      }
    }

    // Nếu CHECK_IN trống (0 lượt quét) và DATA không có cột Ngày Thi rõ ràng, không lưu nhầm danh sách rỗng
    const hasExplicitDateInData = Array.from(dataMap.values()).some((s) => Boolean(s.exam_date));
    if (events.length === 0 && !hasExplicitDateInData && !options?.overrideExamDate) {
      const msg = `DEMO1 có ${dataMap.size} HV trên DATA nhưng chưa phát sinh lượt Check-in nào (chờ có Check-in để lưu theo ngày thi).`;
      await pool
        .request()
        .input("mod", sql.VarChar(50), modifiedTime)
        .input("dc", sql.Int, dataMap.size)
        .input("msg", sql.NVarChar(500), msg)
        .query(`
          UPDATE dbo.testing_checkin_sync_state
          SET last_checked_at = SYSUTCDATETIME(),
              last_sheet_modified_time = @mod,
              last_data_count = @dc,
              last_checkin_count = 0,
              status_message = @msg
          WHERE id = 1
        `);
      return {
        success: true,
        skipped: true,
        totalStudents: dataMap.size,
        checkedInStudents: 0,
        sheetModifiedTime: modifiedTime,
        message: msg,
      };
    }

    const examDate = await resolveDemo1ExamDate(
      pool,
      dataMap,
      events.map((e) => e.cccd),
      modifiedTime,
      options?.overrideExamDate
    );

    // Bổ sung thông tin còn thiếu từ bảng students trong DB (trường, GV, NDSH chuẩn)
    const allCccds = Array.from(new Set([...Array.from(dataMap.keys()), ...events.map((e) => e.cccd)]));
    const dbStudentInfo = new Map<string, any>();
    for (let offset = 0; offset < allCccds.length; offset += 200) {
      const chunk = allCccds.slice(offset, offset + 200);
      const req = pool.request();
      const ph = chunk.map((c, idx) => {
        const k = `p_${idx}`;
        req.input(k, sql.VarChar(25), c);
        return `@${k}`;
      });
      const res = await req.query(`
        SELECT cccd, stt, sbd, name, dob, school, hang, ndsh, gv, ghep, pet, note
        FROM students
        WHERE LTRIM(RTRIM(cccd)) IN (${ph.join(", ")})
      `);
      for (const r of res.recordset) {
        const c = cleanCccd(r.cccd);
        if (c) dbStudentInfo.set(c, r);
      }
    }

    // Tổng hợp summary cho từng học viên trong kỳ thi
    interface SummaryAccumulator {
      cccd: string;
      stt: string;
      sbd: string;
      name: string;
      dob: string;
      hang: string;
      school: string;
      ndsh: string;
      gv: string;
      ghep: string;
      pet: string;
      note: string;
      hasCheckedIn: boolean;
      ltScanTime: string;
      ltApproveTime: string;
      ltDownTime: string;
      ltStatus: string;
      ltLoai: string;
      thScanTime: string;
      thApproveTime: string;
      thStatus: string;
      thLoai: string;
    }

    const summaryMap = new Map<string, SummaryAccumulator>();

    const ensureSummary = (cccd: string): SummaryAccumulator => {
      let cur = summaryMap.get(cccd);
      if (cur) return cur;
      const d = dataMap.get(cccd);
      const db = dbStudentInfo.get(cccd);
      cur = {
        cccd,
        stt: d?.stt || String(db?.stt || "").trim(),
        sbd: d?.sbd || String(db?.sbd || "").trim(),
        name: d?.name || String(db?.name || "").trim(),
        dob: d?.dob || formatDob(String(db?.dob || "").trim()),
        hang: d?.hang || String(db?.hang || "").trim(),
        school: d?.school || String(db?.school || "").trim(),
        ndsh: d?.ndsh || String(db?.ndsh || "").trim(),
        gv: d?.gv || String(db?.gv || "").trim(),
        ghep: d?.ghep || String(db?.ghep || "").trim(),
        pet: d?.pet || String(db?.pet || "").trim(),
        note: d?.note || String(db?.note || "").trim(),
        hasCheckedIn: false,
        ltScanTime: "",
        ltApproveTime: "",
        ltDownTime: "",
        ltStatus: "",
        ltLoai: "",
        thScanTime: "",
        thApproveTime: "",
        thStatus: "",
        thLoai: "",
      };
      summaryMap.set(cccd, cur);
      return cur;
    };

    for (const cccd of dataMap.keys()) {
      ensureSummary(cccd);
    }

    for (const ev of events) {
      const sum = ensureSummary(ev.cccd);
      sum.hasCheckedIn = true;
      if (!sum.sbd && ev.sbd) sum.sbd = ev.sbd;
      if (!sum.stt && ev.stt) sum.stt = ev.stt;
      if (!sum.name && ev.name) sum.name = ev.name;
      if (!sum.dob && ev.dob) sum.dob = ev.dob;
      if (!sum.hang && ev.hang) sum.hang = ev.hang;
      // Chỉ lấy ev.ndsh nếu thực sự là nội dung thi (tránh trường hợp web ngoài ghi trùng hạng xe vào cột 5)
      if (!sum.ndsh && ev.ndsh && ev.ndsh.toUpperCase() !== sum.hang.toUpperCase()) {
        sum.ndsh = ev.ndsh;
      }
      if (!sum.gv && ev.gv) sum.gv = ev.gv;
      if (!sum.ghep && ev.ghep) sum.ghep = ev.ghep;
      if (!sum.note && ev.note) sum.note = ev.note;

      if (ev.roomGroup === "LT") {
        if (ev.loai.includes("DOWN")) {
          if (!sum.ltDownTime || (ev.scanTime !== "--:--:--" && ev.scanTime < sum.ltDownTime)) {
            sum.ltDownTime = ev.scanTime;
          }
          if (!sum.ltScanTime && ev.scanTime !== "--:--:--") {
            sum.ltScanTime = ev.scanTime;
          }
        } else {
          if (!sum.ltScanTime || (ev.scanTime !== "--:--:--" && ev.scanTime < sum.ltScanTime)) {
            sum.ltScanTime = ev.scanTime;
          }
        }
        if (ev.approveTime) sum.ltApproveTime = ev.approveTime;
        if (ev.approveStatus) sum.ltStatus = ev.approveStatus;
        sum.ltLoai = sum.ltLoai ? (sum.ltLoai.includes(ev.loai) ? sum.ltLoai : `${sum.ltLoai}, ${ev.loai}`) : ev.loai;
      } else {
        if (!sum.thScanTime || (ev.scanTime !== "--:--:--" && ev.scanTime < sum.thScanTime)) {
          sum.thScanTime = ev.scanTime;
        }
        if (ev.approveTime) sum.thApproveTime = ev.approveTime;
        if (ev.approveStatus) sum.thStatus = ev.approveStatus;
        sum.thLoai = sum.thLoai ? (sum.thLoai.includes(ev.loai) ? sum.thLoai : `${sum.thLoai}, ${ev.loai}`) : ev.loai;
      }
    }

    // 1. Lưu chi tiết từng sự kiện quét vào dbo.testing_checkin_events (MERGE không trùng)
    let eventsSaved = 0;
    for (const ev of events) {
      const sum = summaryMap.get(ev.cccd);
      await pool
        .request()
        .input("exam_date", sql.VarChar(20), examDate)
        .input("cccd", sql.VarChar(25), ev.cccd)
        .input("sbd", sql.NVarChar(30), ev.sbd || sum?.sbd || "")
        .input("name", sql.NVarChar(255), ev.name || sum?.name || "")
        .input("hang", sql.NVarChar(30), ev.hang || sum?.hang || "")
        .input("loai", sql.NVarChar(50), ev.loai)
        .input("room_group", sql.VarChar(10), ev.roomGroup)
        .input("scan_time", sql.VarChar(30), ev.scanTime)
        .input("raw_status", sql.NVarChar(100), ev.rawStatus)
        .input("approve_status", sql.NVarChar(100), ev.approveStatus)
        .input("approve_time", sql.VarChar(30), ev.approveTime)
        .input("gv", sql.NVarChar(255), ev.gv || sum?.gv || "")
        .query(`
          MERGE dbo.testing_checkin_events AS target
          USING (SELECT @exam_date AS exam_date, @cccd AS cccd, @loai AS loai, @scan_time AS scan_time) AS src
          ON target.exam_date = src.exam_date
             AND target.cccd = src.cccd
             AND target.loai = src.loai
             AND target.scan_time = src.scan_time
          WHEN MATCHED THEN
            UPDATE SET
              approve_status = COALESCE(NULLIF(@approve_status, ''), target.approve_status),
              approve_time = COALESCE(NULLIF(@approve_time, ''), target.approve_time),
              gv = COALESCE(NULLIF(@gv, ''), target.gv),
              synced_at = SYSUTCDATETIME()
          WHEN NOT MATCHED THEN
            INSERT (
              exam_date, cccd, sbd, name, hang, loai, room_group, scan_time,
              raw_status, approve_status, approve_time, gv
            )
            VALUES (
              @exam_date, @cccd, @sbd, @name, @hang, @loai, @room_group, @scan_time,
              @raw_status, @approve_status, @approve_time, @gv
            );
        `);
      eventsSaved++;
    }

    // 2. Lưu bảng tổng hợp dbo.testing_checkin_summary (COALESCE bảo toàn giờ đã lưu trước đó)
    let checkedInStudents = 0;
    for (const sum of summaryMap.values()) {
      if (sum.hasCheckedIn) checkedInStudents++;
      await pool
        .request()
        .input("exam_date", sql.VarChar(20), examDate)
        .input("cccd", sql.VarChar(25), sum.cccd)
        .input("stt", sql.NVarChar(30), sum.stt)
        .input("sbd", sql.NVarChar(30), sum.sbd)
        .input("name", sql.NVarChar(255), sum.name)
        .input("dob", sql.NVarChar(30), sum.dob)
        .input("hang", sql.NVarChar(30), sum.hang)
        .input("school", sql.NVarChar(255), sum.school)
        .input("ndsh", sql.NVarChar(255), sum.ndsh)
        .input("gv", sql.NVarChar(255), sum.gv)
        .input("ghep", sql.NVarChar(100), sum.ghep)
        .input("pet", sql.NVarChar(100), sum.pet)
        .input("note", sql.NVarChar(255), sum.note)
        .input("has_checked_in", sql.Bit, sum.hasCheckedIn ? 1 : 0)
        .input("lt_scan_time", sql.VarChar(30), sum.ltScanTime)
        .input("lt_approve_time", sql.VarChar(30), sum.ltApproveTime)
        .input("lt_down_time", sql.VarChar(30), sum.ltDownTime)
        .input("lt_status", sql.NVarChar(50), sum.ltStatus)
        .input("lt_loai", sql.NVarChar(50), sum.ltLoai)
        .input("th_scan_time", sql.VarChar(30), sum.thScanTime)
        .input("th_approve_time", sql.VarChar(30), sum.thApproveTime)
        .input("th_status", sql.NVarChar(50), sum.thStatus)
        .input("th_loai", sql.NVarChar(50), sum.thLoai)
        .input("sheet_modified_time", sql.VarChar(50), modifiedTime)
        .query(`
          MERGE dbo.testing_checkin_summary AS target
          USING (SELECT @exam_date AS exam_date, @cccd AS cccd) AS src
          ON target.exam_date = src.exam_date AND target.cccd = src.cccd
          WHEN MATCHED THEN
            UPDATE SET
              stt = COALESCE(NULLIF(@stt, ''), target.stt),
              sbd = COALESCE(NULLIF(@sbd, ''), target.sbd),
              name = COALESCE(NULLIF(@name, ''), target.name),
              dob = COALESCE(NULLIF(@dob, ''), target.dob),
              hang = COALESCE(NULLIF(@hang, ''), target.hang),
              school = COALESCE(NULLIF(@school, ''), target.school),
              ndsh = COALESCE(NULLIF(@ndsh, ''), target.ndsh),
              gv = COALESCE(NULLIF(@gv, ''), target.gv),
              ghep = COALESCE(NULLIF(@ghep, ''), target.ghep),
              pet = COALESCE(NULLIF(@pet, ''), target.pet),
              note = COALESCE(NULLIF(@note, ''), target.note),
              has_checked_in = CASE WHEN @has_checked_in = 1 OR target.has_checked_in = 1 THEN 1 ELSE 0 END,
              lt_scan_time = COALESCE(NULLIF(@lt_scan_time, ''), target.lt_scan_time),
              lt_approve_time = COALESCE(NULLIF(@lt_approve_time, ''), target.lt_approve_time),
              lt_down_time = COALESCE(NULLIF(@lt_down_time, ''), target.lt_down_time),
              lt_status = COALESCE(NULLIF(@lt_status, ''), target.lt_status),
              lt_loai = COALESCE(NULLIF(@lt_loai, ''), target.lt_loai),
              th_scan_time = COALESCE(NULLIF(@th_scan_time, ''), target.th_scan_time),
              th_approve_time = COALESCE(NULLIF(@th_approve_time, ''), target.th_approve_time),
              th_status = COALESCE(NULLIF(@th_status, ''), target.th_status),
              th_loai = COALESCE(NULLIF(@th_loai, ''), target.th_loai),
              sheet_modified_time = @sheet_modified_time,
              last_synced_at = SYSUTCDATETIME()
          WHEN NOT MATCHED THEN
            INSERT (
              exam_date, cccd, stt, sbd, name, dob, hang, school, ndsh, gv, ghep, pet, note,
              has_checked_in, lt_scan_time, lt_approve_time, lt_down_time, lt_status, lt_loai,
              th_scan_time, th_approve_time, th_status, th_loai, sheet_modified_time
            )
            VALUES (
              @exam_date, @cccd, @stt, @sbd, @name, @dob, @hang, @school, @ndsh, @gv, @ghep, @pet, @note,
              @has_checked_in, @lt_scan_time, @lt_approve_time, @lt_down_time, @lt_status, @lt_loai,
              @th_scan_time, @th_approve_time, @th_status, @th_loai, @sheet_modified_time
            );
        `);
    }

    const statusMsg = `Đã lưu ${checkedInStudents}/${summaryMap.size} HV (${eventsSaved} lượt check-in) của ngày thi ${examDate} từ DEMO1 xuống DB.`;
    await pool
      .request()
      .input("mod", sql.VarChar(50), modifiedTime)
      .input("ed", sql.VarChar(20), examDate)
      .input("dc", sql.Int, summaryMap.size)
      .input("cc", sql.Int, eventsSaved)
      .input("msg", sql.NVarChar(500), statusMsg)
      .query(`
        UPDATE dbo.testing_checkin_sync_state
        SET last_checked_at = SYSUTCDATETIME(),
            last_synced_at = SYSUTCDATETIME(),
            last_sheet_modified_time = @mod,
            last_exam_date = @ed,
            last_data_count = @dc,
            last_checkin_count = @cc,
            status_message = @msg
        WHERE id = 1
      `);

    return {
      success: true,
      skipped: false,
      examDate,
      totalStudents: summaryMap.size,
      checkedInStudents,
      eventsSaved,
      sheetModifiedTime: modifiedTime,
      message: statusMsg,
    };
  };

  const p = run().finally(() => {
    globalSyncRuntime.__demo1CheckinSyncPromise = null;
  });
  globalSyncRuntime.__demo1CheckinSyncPromise = p;
  return p;
}

/**
 * Gọi không chặn (non-blocking) từ API thông báo chung nếu quá 20 phút chưa quét DEMO1
 */
export function triggerOpportunisticDemo1Sync() {
  const now = Date.now();
  const last = globalSyncRuntime.__demo1LastOpportunisticCheck || 0;
  if (now - last < OPPORTUNISTIC_STALE_MS) return;
  globalSyncRuntime.__demo1LastOpportunisticCheck = now;

  void syncDemo1CheckinToDb({ force: false }).catch((err) => {
    console.warn("[DEMO1 Auto-Sync] Background check warning:", err?.message || err);
  });
}

/**
 * Khởi động bộ lập lịch chạy ngầm định kỳ trên Node.js Server (mỗi 30 phút)
 */
export function startDemo1CheckinBackgroundScheduler() {
  if (globalSyncRuntime.__demo1SchedulerStarted) return;
  globalSyncRuntime.__demo1SchedulerStarted = true;

  // Chạy lần đầu sau khi server khởi động 12 giây
  setTimeout(() => {
    void syncDemo1CheckinToDb({ force: false }).catch((err) => {
      console.warn("[DEMO1 Scheduler] Initial sync warning:", err?.message || err);
    });
  }, 12_000);

  const timer = setInterval(() => {
    void syncDemo1CheckinToDb({ force: false }).catch((err) => {
      console.warn("[DEMO1 Scheduler] Periodic sync warning:", err?.message || err);
    });
  }, AUTO_SYNC_INTERVAL_MS);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

/**
 * Đọc dữ liệu Lịch sử Check-in đã lưu trong DB theo Ngày thi (kèm danh sách các ngày thi có dữ liệu)
 */
export async function getArchivedCheckinData(options?: {
  examDate?: string;
  autoSyncIfFresh?: boolean;
}) {
  const pool = await getDbConnection("DP_SH_System");
  await ensureCheckinArchiveSchema(pool);

  // Tự động kiểm tra DEMO1 nếu chưa đồng bộ lần nào hoặc đã quá 20 phút
  if (options?.autoSyncIfFresh !== false) {
    const stRes = await pool
      .request()
      .query(`SELECT TOP 1 last_checked_at, last_synced_at FROM dbo.testing_checkin_sync_state WHERE id = 1`);
    const st = stRes.recordset[0];
    const lastCheckedMs = st?.last_checked_at ? new Date(st.last_checked_at).getTime() : 0;
    if (!st?.last_synced_at || Date.now() - lastCheckedMs > OPPORTUNISTIC_STALE_MS) {
      await syncDemo1CheckinToDb({ force: false }).catch(() => null);
    }
  }

  const [datesRes, schedulesRes, stateRes] = await Promise.all([
    pool.request().query(`
      SELECT
        exam_date,
        COUNT(*) AS total_students,
        SUM(CASE WHEN has_checked_in = 1 THEN 1 ELSE 0 END) AS checked_in_count,
        MAX(last_synced_at) AS last_synced_at
      FROM dbo.testing_checkin_summary
      GROUP BY exam_date
      ORDER BY exam_date DESC
    `),
    pool.request().query(`
      SELECT id, exam_date, title, location
      FROM dbo.exam_schedules
      WHERE type = 'SH'
      ORDER BY exam_date DESC, id DESC
    `),
    pool.request().query(`SELECT TOP 1 * FROM dbo.testing_checkin_sync_state WHERE id = 1`),
  ]);

  const archivedDates = datesRes.recordset.map((r: any) => ({
    exam_date: String(r.exam_date || "").trim(),
    total_students: Number(r.total_students || 0),
    checked_in_count: Number(r.checked_in_count || 0),
    last_synced_at: r.last_synced_at ? new Date(r.last_synced_at).toISOString() : null,
  }));

  const targetDate =
    options?.examDate?.trim() ||
    archivedDates[0]?.exam_date ||
    (schedulesRes.recordset[0]?.exam_date
      ? normalizeTestingDateVariants(schedulesRes.recordset[0].exam_date).iso
      : "");

  let rows: ArchivedCheckinRow[] = [];
  let events: ArchivedCheckinEvent[] = [];

  if (targetDate) {
    const normIso = normalizeTestingDateVariants(targetDate).iso;
    const [sumRes, evRes] = await Promise.all([
      pool
        .request()
        .input("exam_date", sql.VarChar(20), normIso)
        .query(`
          SELECT *
          FROM dbo.testing_checkin_summary
          WHERE exam_date = @exam_date
          ORDER BY TRY_CAST(sbd AS INT) ASC, TRY_CAST(stt AS INT) ASC, name ASC
        `),
      pool
        .request()
        .input("exam_date", sql.VarChar(20), normIso)
        .query(`
          SELECT *
          FROM dbo.testing_checkin_events
          WHERE exam_date = @exam_date
          ORDER BY scan_time ASC, id ASC
        `),
    ]);

    rows = sumRes.recordset.map((r: any) => ({
      exam_date: String(r.exam_date || ""),
      cccd: String(r.cccd || ""),
      stt: String(r.stt || ""),
      sbd: String(r.sbd || ""),
      name: String(r.name || ""),
      dob: String(r.dob || ""),
      hang: String(r.hang || ""),
      school: String(r.school || ""),
      ndsh: String(r.ndsh || ""),
      gv: String(r.gv || ""),
      ghep: String(r.ghep || ""),
      pet: String(r.pet || ""),
      note: String(r.note || ""),
      has_checked_in: Boolean(r.has_checked_in),
      lt_scan_time: String(r.lt_scan_time || ""),
      lt_approve_time: String(r.lt_approve_time || ""),
      lt_down_time: String(r.lt_down_time || ""),
      lt_status: String(r.lt_status || ""),
      lt_loai: String(r.lt_loai || ""),
      th_scan_time: String(r.th_scan_time || ""),
      th_approve_time: String(r.th_approve_time || ""),
      th_status: String(r.th_status || ""),
      th_loai: String(r.th_loai || ""),
      first_synced_at: r.first_synced_at ? new Date(r.first_synced_at).toISOString() : undefined,
      last_synced_at: r.last_synced_at ? new Date(r.last_synced_at).toISOString() : undefined,
    }));

    events = evRes.recordset.map((e: any) => ({
      id: Number(e.id),
      exam_date: String(e.exam_date || ""),
      cccd: String(e.cccd || ""),
      sbd: String(e.sbd || ""),
      name: String(e.name || ""),
      hang: String(e.hang || ""),
      loai: String(e.loai || ""),
      room_group: e.room_group === "TH" ? "TH" : "LT",
      scan_time: String(e.scan_time || ""),
      raw_status: String(e.raw_status || ""),
      approve_status: String(e.approve_status || ""),
      approve_time: String(e.approve_time || ""),
      gv: String(e.gv || ""),
      synced_at: e.synced_at ? new Date(e.synced_at).toISOString() : "",
    }));

    // Nếu kỳ thi tương lai/mới chưa có bản lưu từ DEMO1, fallback hiển thị danh sách dự thi từ bảng students để đối chiếu
    if (rows.length === 0) {
      const { variants } = normalizeTestingDateVariants(normIso);
      const req = pool.request();
      const ph = variants.map((v, i) => {
        const k = `v_${i}`;
        req.input(k, sql.NVarChar(50), v);
        return `@${k}`;
      });
      const stFallback = await req.query(`
        SELECT cccd, stt, sbd, name, dob, hang, school, ndsh, gv, ghep, pet, note
        FROM dbo.students
        WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) IN (${ph.join(", ")})
        ORDER BY TRY_CAST(sbd AS INT) ASC, TRY_CAST(stt AS INT) ASC
      `);
      rows = stFallback.recordset.map((r: any) => ({
        exam_date: normIso,
        cccd: cleanCccd(r.cccd),
        stt: String(r.stt || ""),
        sbd: String(r.sbd || ""),
        name: String(r.name || ""),
        dob: formatDob(String(r.dob || "")),
        hang: String(r.hang || ""),
        school: String(r.school || ""),
        ndsh: String(r.ndsh || ""),
        gv: String(r.gv || ""),
        ghep: String(r.ghep || ""),
        pet: String(r.pet || ""),
        note: String(r.note || ""),
        has_checked_in: false,
        lt_scan_time: "",
        lt_approve_time: "",
        lt_down_time: "",
        lt_status: "",
        lt_loai: "",
        th_scan_time: "",
        th_approve_time: "",
        th_status: "",
        th_loai: "",
      }));
    }
  }

  const stRow = stateRes.recordset[0] || {};
  const syncState: CheckinSyncStateInfo = {
    sheetName: SHEET_NAME,
    sheetConnected: Boolean(resolveKeyFile()),
    lastCheckedAt: stRow.last_checked_at ? new Date(stRow.last_checked_at).toISOString() : null,
    lastSyncedAt: stRow.last_synced_at ? new Date(stRow.last_synced_at).toISOString() : null,
    lastSheetModifiedTime: stRow.last_sheet_modified_time || null,
    lastExamDate: stRow.last_exam_date || null,
    lastDataCount: Number(stRow.last_data_count || 0),
    lastCheckinCount: Number(stRow.last_checkin_count || 0),
    autoIntervalMinutes: Math.round(AUTO_SYNC_INTERVAL_MS / 60000),
    statusMessage: String(stRow.status_message || ""),
  };

  return {
    selectedExamDate: targetDate ? normalizeTestingDateVariants(targetDate).iso : "",
    archivedDates,
    schedules: schedulesRes.recordset,
    rows,
    events,
    syncState,
  };
}

/**
 * Cho phép Admin gán/đổi lại Ngày thi quy chiếu cho 1 đợt Check-in đã lưu (nếu DEMO1 trước đó không điền cột Ngày Thi)
 */
export async function reassignArchivedCheckinExamDate(fromDateRaw: string, toDateRaw: string) {
  const fromIso = normalizeTestingDateVariants(fromDateRaw).iso;
  const toIso = normalizeTestingDateVariants(toDateRaw).iso;
  if (!fromIso || !toIso) {
    throw new Error("Ngày thi nguồn hoặc ngày thi đích không hợp lệ");
  }
  if (fromIso === toIso) {
    return { success: true, message: "Ngày thi không thay đổi." };
  }

  const pool = await getDbConnection("DP_SH_System");
  await ensureCheckinArchiveSchema(pool);

  // Merge sang ngày đích nếu ngày đích đã có một phần dữ liệu, rồi xóa ngày nguồn
  await pool
    .request()
    .input("fromDate", sql.VarChar(20), fromIso)
    .input("toDate", sql.VarChar(20), toIso)
    .query(`
      DELETE s
      FROM dbo.testing_checkin_summary s
      INNER JOIN dbo.testing_checkin_summary t
        ON t.exam_date = @toDate AND t.cccd = s.cccd
      WHERE s.exam_date = @fromDate;

      UPDATE dbo.testing_checkin_summary
      SET exam_date = @toDate
      WHERE exam_date = @fromDate;

      DELETE e
      FROM dbo.testing_checkin_events e
      INNER JOIN dbo.testing_checkin_events t
        ON t.exam_date = @toDate
       AND t.cccd = e.cccd
       AND t.loai = e.loai
       AND t.scan_time = e.scan_time
      WHERE e.exam_date = @fromDate;

      UPDATE dbo.testing_checkin_events
      SET exam_date = @toDate
      WHERE exam_date = @fromDate;

      UPDATE dbo.testing_checkin_sync_state
      SET last_exam_date = CASE WHEN last_exam_date = @fromDate THEN @toDate ELSE last_exam_date END
      WHERE id = 1;
    `);

  return {
    success: true,
    examDate: toIso,
    message: `Đã chuyển toàn bộ lịch sử Check-in từ ngày ${fromIso} sang ngày ${toIso}.`,
  };
}

export { parseNdshSubjects };
