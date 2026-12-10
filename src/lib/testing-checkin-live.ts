import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { normalizeTestingDateVariants } from "@/lib/testing-logic";
import {
  formatDob,
  isApprovedStatus,
  type CheckinItem,
  type CheckinStatusEntry,
} from "@/lib/testing-utils";
import {
  deriveShortTrainingUnitName,
  fixDateXml,
  stripLeadingZeros,
  type TestingCatalogItem,
  type TestingExamDateOption,
} from "@/lib/testing-minutes-config";
import {
  ensureTestingMinutesSchema,
  evaluateStudentVietQrDetails,
  getTestingCatalogItems,
  getTestingMinutesExamDates,
  type StudentDbRecord,
} from "@/lib/testing-minutes";
import {
  ensureCheckinArchiveSchema,
  syncDemo1CheckinToDb,
} from "@/lib/testing-checkin-sync";
import { broadcastCheckinUpdate } from "@/lib/testing-checkin-events-bus";
import type {
  GateScanResponseDto,
  GateStationDirection,
  GateStationMode,
  LiveCheckinBoardDto,
  LiveCheckinSnapshotDto,
  LiveCheckinStudentDto,
} from "@/lib/testing-checkin-types";

interface GlobalSqlCheckinState {
  schemaUpgraded?: boolean;
  schemaPromise?: Promise<void> | null;
  catalogAndPortraitsCache?: {
    loadedAtMs: number;
    portraits: Set<string>;
    donViItems: TestingCatalogItem[];
    shortNameMap: Record<string, string>;
    examDateOptions: TestingExamDateOption[];
  } | null;
}

const globalSqlState = globalThis as unknown as {
  __sqlDirectCheckinState?: GlobalSqlCheckinState;
};

function getSqlState(): GlobalSqlCheckinState {
  if (!globalSqlState.__sqlDirectCheckinState) {
    globalSqlState.__sqlDirectCheckinState = {
      schemaUpgraded: false,
      schemaPromise: null,
      catalogAndPortraitsCache: null,
    };
  }
  return globalSqlState.__sqlDirectCheckinState;
}

export function standardizeCheckinCccd(val: unknown): string {
  if (val === null || val === undefined) return "";
  let s = String(val).trim();
  if (s.startsWith("'")) s = s.slice(1).trim();
  if (s.endsWith(".0")) s = s.slice(0, -2);
  const digitsOnly = s.replace(/\D/g, "");
  if (digitsOnly) {
    if (digitsOnly.length === 11 || digitsOnly.length === 8) {
      return "0" + digitsOnly;
    }
    return digitsOnly;
  }
  return s.replace(/\s+/g, "").toUpperCase();
}

function nowTimeVietnam(): string {
  return new Date().toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function todayIsoVietnam(): string {
  return new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

function isoToDisplayDmy(isoOrRaw: string): string {
  const fixed = fixDateXml(isoOrRaw);
  if (fixed) return fixed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrRaw)) {
    const [y, m, d] = isoOrRaw.split("-");
    return `${d}-${m}-${y}`;
  }
  return isoOrRaw;
}

export async function ensureDirectSqlCheckinSchema(
  existingPool?: sql.ConnectionPool
): Promise<sql.ConnectionPool> {
  const pool = existingPool || (await getDbConnection("DP_SH_System"));
  const st = getSqlState();
  if (st.schemaUpgraded) return pool;

  if (!st.schemaPromise) {
    st.schemaPromise = (async () => {
      await ensureTestingMinutesSchema(pool);
      await ensureCheckinArchiveSchema(pool);

      await pool.request().query(`
        IF COL_LENGTH('dbo.testing_checkin_events', 'stt') IS NULL
          ALTER TABLE dbo.testing_checkin_events ADD stt NVARCHAR(30) NULL;
        IF COL_LENGTH('dbo.testing_checkin_events', 'dob') IS NULL
          ALTER TABLE dbo.testing_checkin_events ADD dob NVARCHAR(30) NULL;
        IF COL_LENGTH('dbo.testing_checkin_events', 'ndsh') IS NULL
          ALTER TABLE dbo.testing_checkin_events ADD ndsh NVARCHAR(255) NULL;
        IF COL_LENGTH('dbo.testing_checkin_events', 'ghep') IS NULL
          ALTER TABLE dbo.testing_checkin_events ADD ghep NVARCHAR(100) NULL;
        IF COL_LENGTH('dbo.testing_checkin_events', 'note') IS NULL
          ALTER TABLE dbo.testing_checkin_events ADD note NVARCHAR(255) NULL;
        IF COL_LENGTH('dbo.testing_checkin_events', 'approved_by') IS NULL
          ALTER TABLE dbo.testing_checkin_events ADD approved_by NVARCHAR(120) NULL;
        IF COL_LENGTH('dbo.testing_checkin_events', 'updated_at') IS NULL
          ALTER TABLE dbo.testing_checkin_events ADD updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME();

        IF NOT EXISTS (
          SELECT 1 FROM sys.indexes
          WHERE name = 'IX_testing_checkin_events_date_cccd'
            AND object_id = OBJECT_ID('dbo.testing_checkin_events')
        )
        BEGIN TRY
          CREATE INDEX IX_testing_checkin_events_date_cccd
          ON dbo.testing_checkin_events(exam_date, cccd);
        END TRY
        BEGIN CATCH
        END CATCH;

        -- Chuẩn hóa các bản ghi đồng bộ từ DEMO1 trước đây chưa duyệt (approve_time trống nhưng approve_status = 'OK') thành 'PENDING'
        UPDATE dbo.testing_checkin_events
        SET approve_status = 'PENDING'
        WHERE UPPER(LTRIM(RTRIM(ISNULL(approve_status, '')))) = 'OK'
          AND LTRIM(RTRIM(ISNULL(approve_time, ''))) = '';

        UPDATE dbo.testing_checkin_summary
        SET lt_status = 'PENDING'
        WHERE UPPER(LTRIM(RTRIM(ISNULL(lt_status, '')))) = 'OK'
          AND LTRIM(RTRIM(ISNULL(lt_approve_time, ''))) = '';

        UPDATE dbo.testing_checkin_summary
        SET th_status = 'PENDING'
        WHERE UPPER(LTRIM(RTRIM(ISNULL(th_status, '')))) = 'OK'
          AND LTRIM(RTRIM(ISNULL(th_approve_time, ''))) = '';
      `);

      st.schemaUpgraded = true;
    })().catch((err) => {
      st.schemaPromise = null;
      throw err;
    });
  }

  await st.schemaPromise;
  return pool;
}

async function loadMetadataCache(pool: sql.ConnectionPool, force = false) {
  const st = getSqlState();
  const now = Date.now();
  if (
    !force &&
    st.catalogAndPortraitsCache &&
    now - st.catalogAndPortraitsCache.loadedAtMs < 15000
  ) {
    return st.catalogAndPortraitsCache;
  }

  const [catalogRes, datesRes, porRes] = await Promise.all([
    getTestingCatalogItems(pool),
    getTestingMinutesExamDates(),
    pool.request().query(`SELECT cccd FROM dbo.testing_student_portraits`),
  ]);

  const portraits = new Set<string>();
  for (const r of porRes.recordset) {
    const c = standardizeCheckinCccd(r.cccd);
    if (c) {
      portraits.add(c);
      const nz = stripLeadingZeros(c);
      if (nz) portraits.add(nz);
    }
  }

  st.catalogAndPortraitsCache = {
    loadedAtMs: now,
    portraits,
    donViItems: catalogRes.donViItems,
    shortNameMap: catalogRes.shortNameMap,
    examDateOptions: datesRes.date_options || [],
  };
  return st.catalogAndPortraitsCache;
}

async function resolveTargetExamDateIso(
  pool: sql.ConnectionPool,
  requestedExamDate: string | undefined,
  examDateOptions: TestingExamDateOption[]
): Promise<{ isoDate: string; displayDate: string; schoolFilter: string }> {
  const rawParam = String(requestedExamDate || "").trim();
  let schoolFilter = "";
  let dateOnly = rawParam;
  if (rawParam.includes("|")) {
    const idx = rawParam.indexOf("|");
    dateOnly = rawParam.slice(0, idx).trim();
    schoolFilter = rawParam.slice(idx + 1).trim();
  }

  if (dateOnly) {
    const norm = normalizeTestingDateVariants(dateOnly);
    const iso = norm.iso || dateOnly;
    return {
      isoDate: iso,
      displayDate: isoToDisplayDmy(iso),
      schoolFilter,
    };
  }

  const todayIso = todayIsoVietnam();
  // 1. Nếu hôm nay có kỳ thi trong danh sách dự thi -> ưu tiên chọn hôm nay
  for (const opt of examDateOptions) {
    const optIso = normalizeTestingDateVariants(opt.date).iso;
    if (optIso === todayIso) {
      return {
        isoDate: todayIso,
        displayDate: isoToDisplayDmy(todayIso),
        schoolFilter: "",
      };
    }
  }

  // 2. Lấy kỳ thi mới nhất trong danh sách dự thi hoặc kỳ thi có dữ liệu check-in gần nhất
  const latestEventRes = await pool.request().query(`
    SELECT TOP 1 exam_date
    FROM dbo.testing_checkin_events
    ORDER BY exam_date DESC, id DESC
  `);
  const latestEventIso = latestEventRes.recordset[0]?.exam_date
    ? normalizeTestingDateVariants(
        String(latestEventRes.recordset[0].exam_date)
      ).iso
    : "";

  const latestOptionIso = examDateOptions[0]?.date
    ? normalizeTestingDateVariants(examDateOptions[0].date).iso
    : "";

  const chosenIso =
    latestOptionIso && latestEventIso
      ? latestOptionIso >= latestEventIso
        ? latestOptionIso
        : latestEventIso
      : latestOptionIso || latestEventIso || todayIso;

  return {
    isoDate: chosenIso,
    displayDate: isoToDisplayDmy(chosenIso),
    schoolFilter: "",
  };
}

async function loadStudentsForExamDateSql(
  pool: sql.ConnectionPool,
  isoDate: string,
  meta: Awaited<ReturnType<typeof loadMetadataCache>>
): Promise<{
  students: LiveCheckinStudentDto[];
  byCccd: Map<string, LiveCheckinStudentDto>;
  byStripped: Map<string, LiveCheckinStudentDto>;
}> {
  const { variants } = normalizeTestingDateVariants(isoDate);
  const allVariants = Array.from(
    new Set([isoDate, isoToDisplayDmy(isoDate), ...variants].filter(Boolean))
  );

  const req = pool.request();
  const ph = allVariants.map((v, i) => {
    const k = `ed_${i}`;
    req.input(k, sql.NVarChar(50), v);
    return `@${k}`;
  });

  const stuRes = await req.query(`
    SELECT
      cccd,
      ISNULL(stt, '') AS stt,
      ISNULL(sbd, '') AS sbd,
      ISNULL(name, '') AS name,
      ISNULL(dob, '') AS dob,
      ISNULL(school, '') AS school,
      ISNULL(hang, '') AS hang,
      ISNULL(pet, '') AS pet,
      ISNULL(exam_date, '') AS exam_date,
      ISNULL(ndsh, '') AS ndsh,
      ISNULL(ghep, '') AS ghep,
      ISNULL(note, '') AS note,
      ISNULL(gv, '') AS gv,
      ISNULL(dau_luat, '') AS dau_luat,
      ISNULL(dau_hinh, '') AS dau_hinh,
      ISNULL(CAST(qr_lt AS NVARCHAR(MAX)), '') AS qr_lt,
      ISNULL(CAST(qr_hinh AS NVARCHAR(MAX)), '') AS qr_hinh,
      ISNULL(CAST(qr_duong AS NVARCHAR(MAX)), '') AS qr_duong,
      ISNULL(CAST(qr_gplx AS NVARCHAR(MAX)), '') AS qr_gplx
    FROM dbo.students
    WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) IN (${ph.join(", ")})
    ORDER BY TRY_CAST(stt AS INT) ASC, TRY_CAST(sbd AS INT) ASC, name ASC
  `);

  const students: LiveCheckinStudentDto[] = [];
  const byCccd = new Map<string, LiveCheckinStudentDto>();
  const byStripped = new Map<string, LiveCheckinStudentDto>();

  for (const r of stuRes.recordset) {
    const cccd = standardizeCheckinCccd(r.cccd);
    if (!cccd) continue;
    const noZero = stripLeadingZeros(cccd);
    const dbRec: StudentDbRecord = {
      cccd,
      stt: String(r.stt || "").trim(),
      sbd: String(r.sbd || "").trim(),
      name: String(r.name || "").trim(),
      dob: String(r.dob || "").trim(),
      school: String(r.school || "").trim(),
      hang: String(r.hang || "").trim(),
      pet: String(r.pet || "").trim(),
      exam_date: String(r.exam_date || "").trim(),
      ndsh: String(r.ndsh || "").trim(),
      ghep: String(r.ghep || "").trim(),
      note: String(r.note || "").trim(),
      gv: String(r.gv || "").trim(),
      dau_luat: String(r.dau_luat || "").trim(),
      dau_hinh: String(r.dau_hinh || "").trim(),
      qr_lt: String(r.qr_lt || "").trim(),
      qr_hinh: String(r.qr_hinh || "").trim(),
      qr_duong: String(r.qr_duong || "").trim(),
      qr_gplx: String(r.qr_gplx || "").trim(),
    };

    const qrEval = evaluateStudentVietQrDetails(dbRec);
    const hasPortrait =
      meta.portraits.has(cccd) || (noZero ? meta.portraits.has(noZero) : false);

    const dto: LiveCheckinStudentDto = {
      stt: dbRec.stt,
      sbd: dbRec.sbd,
      name: dbRec.name,
      dob: formatDob(dbRec.dob),
      cccd,
      hang: dbRec.hang,
      school: dbRec.school,
      shortSchool:
        deriveShortTrainingUnitName(dbRec.school, meta.shortNameMap) ||
        dbRec.school ||
        "Đại Phát",
      ndsh: dbRec.ndsh,
      ghep: dbRec.ghep,
      pet: dbRec.pet,
      note: dbRec.note,
      gv: dbRec.gv,
      exam_date: dbRec.exam_date || isoToDisplayDmy(isoDate),
      hasPortrait,
      qrReady: qrEval.qrReady,
      qrItems: qrEval.qrItems,
    };

    students.push(dto);
    byCccd.set(cccd, dto);
    if (noZero) byStripped.set(noZero, dto);
  }

  return { students, byCccd, byStripped };
}

/**
 * Đồng bộ tức thì bảng tổng hợp dbo.testing_checkin_summary của 1 học viên từ dbo.testing_checkin_events
 * để trang Lịch sử Check-in (/exams/testing/supervision) luôn khớp 100% theo thời gian thực.
 */
async function syncSingleStudentSummaryInSql(
  pool: sql.ConnectionPool,
  isoDate: string,
  cccdRaw: string,
  stuHint?: Partial<LiveCheckinStudentDto>
) {
  const cccd = standardizeCheckinCccd(cccdRaw);
  if (!cccd || !isoDate) return;

  const evRes = await pool
    .request()
    .input("ed", sql.VarChar(20), isoDate)
    .input("cccd", sql.VarChar(25), cccd).query(`
      SELECT id, sbd, stt, name, dob, hang, ndsh, loai, room_group,
             scan_time, approve_status, approve_time, ghep, gv, note
      FROM dbo.testing_checkin_events
      WHERE exam_date = @ed AND cccd = @cccd
      ORDER BY id ASC
    `);

  let ltScanTime = "";
  let ltApproveTime = "";
  let ltDownTime = "";
  let ltStatus = "";
  const ltLoais: string[] = [];

  let thScanTime = "";
  let thApproveTime = "";
  let thStatus = "";
  const thLoais: string[] = [];

  let evName = stuHint?.name || "";
  let evSbd = stuHint?.sbd || "";
  let evStt = stuHint?.stt || "";
  let evDob = stuHint?.dob || "";
  let evHang = stuHint?.hang || "";
  let evNdsh = stuHint?.ndsh || "";
  let evGv = stuHint?.gv || "";
  let evGhep = stuHint?.ghep || "";
  let evNote = stuHint?.note || "";

  for (const r of evRes.recordset) {
    const room = String(r.room_group || "LT").toUpperCase() === "TH" ? "TH" : "LT";
    const loai = String(r.loai || room).trim().toUpperCase();
    const scanT = String(r.scan_time || "").trim();
    const appS = String(r.approve_status || "PENDING").trim().toUpperCase();
    const appT = String(r.approve_time || "").trim();

    if (!evName && r.name) evName = String(r.name);
    if (!evSbd && r.sbd) evSbd = String(r.sbd);
    if (!evStt && r.stt) evStt = String(r.stt);
    if (!evDob && r.dob) evDob = String(r.dob);
    if (!evHang && r.hang) evHang = String(r.hang);
    if (!evNdsh && r.ndsh) evNdsh = String(r.ndsh);
    if (!evGv && r.gv) evGv = String(r.gv);
    if (!evGhep && r.ghep) evGhep = String(r.ghep);
    if (!evNote && r.note) evNote = String(r.note);

    if (room === "LT") {
      if (loai.includes("DOWN")) {
        if (!ltDownTime && scanT) ltDownTime = scanT;
      }
      if (!ltScanTime && scanT) ltScanTime = scanT;
      if (isApprovedStatus(appS)) {
        ltStatus = "DONE";
        ltApproveTime = appT || ltApproveTime;
      } else if (!isApprovedStatus(ltStatus)) {
        ltStatus = appS || "PENDING";
        ltApproveTime = "";
      }
      if (loai && !ltLoais.includes(loai)) ltLoais.push(loai);
    } else {
      if (!thScanTime && scanT) thScanTime = scanT;
      if (isApprovedStatus(appS)) {
        thStatus = "DONE";
        thApproveTime = appT || thApproveTime;
      } else if (!isApprovedStatus(thStatus)) {
        thStatus = appS || "PENDING";
        thApproveTime = "";
      }
      if (loai && !thLoais.includes(loai)) thLoais.push(loai);
    }
  }

  const hasCheckedIn = evRes.recordset.length > 0;

  await pool
    .request()
    .input("exam_date", sql.VarChar(20), isoDate)
    .input("cccd", sql.VarChar(25), cccd)
    .input("stt", sql.NVarChar(30), evStt)
    .input("sbd", sql.NVarChar(30), evSbd)
    .input("name", sql.NVarChar(255), evName)
    .input("dob", sql.NVarChar(30), evDob)
    .input("hang", sql.NVarChar(30), evHang)
    .input("school", sql.NVarChar(255), stuHint?.school || "")
    .input("ndsh", sql.NVarChar(255), evNdsh)
    .input("gv", sql.NVarChar(255), evGv)
    .input("ghep", sql.NVarChar(100), evGhep)
    .input("pet", sql.NVarChar(100), stuHint?.pet || "")
    .input("note", sql.NVarChar(255), evNote)
    .input("has_checked_in", sql.Bit, hasCheckedIn ? 1 : 0)
    .input("lt_scan_time", sql.VarChar(30), ltScanTime)
    .input("lt_approve_time", sql.VarChar(30), ltApproveTime)
    .input("lt_down_time", sql.VarChar(30), ltDownTime)
    .input("lt_status", sql.NVarChar(50), ltStatus)
    .input("lt_loai", sql.NVarChar(50), ltLoais.join(", "))
    .input("th_scan_time", sql.VarChar(30), thScanTime)
    .input("th_approve_time", sql.VarChar(30), thApproveTime)
    .input("th_status", sql.NVarChar(50), thStatus)
    .input("th_loai", sql.NVarChar(50), thLoais.join(", ")).query(`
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
          has_checked_in = @has_checked_in,
          lt_scan_time = @lt_scan_time,
          lt_approve_time = @lt_approve_time,
          lt_down_time = @lt_down_time,
          lt_status = @lt_status,
          lt_loai = @lt_loai,
          th_scan_time = @th_scan_time,
          th_approve_time = @th_approve_time,
          th_status = @th_status,
          th_loai = @th_loai,
          last_synced_at = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN
        INSERT (
          exam_date, cccd, stt, sbd, name, dob, hang, school, ndsh, gv, ghep, pet, note,
          has_checked_in, lt_scan_time, lt_approve_time, lt_down_time, lt_status, lt_loai,
          th_scan_time, th_approve_time, th_status, th_loai
        )
        VALUES (
          @exam_date, @cccd, @stt, @sbd, @name, @dob, @hang, @school, @ndsh, @gv, @ghep, @pet, @note,
          @has_checked_in, @lt_scan_time, @lt_approve_time, @lt_down_time, @lt_status, @lt_loai,
          @th_scan_time, @th_approve_time, @th_status, @th_loai
        );
    `);
}

/**
 * 1. Đọc toàn bộ Snapshot Check-in Thời Gian Thực trực tiếp 100% từ SQL Server trên VPS (<15ms)
 */
export async function getLiveCheckinSnapshot(options?: {
  examDate?: string;
  forceReload?: boolean;
}): Promise<LiveCheckinSnapshotDto> {
  const pool = await ensureDirectSqlCheckinSchema();
  const meta = await loadMetadataCache(pool, Boolean(options?.forceReload));
  const { isoDate, displayDate } = await resolveTargetExamDateIso(
    pool,
    options?.examDate,
    meta.examDateOptions
  );

  const [{ students, byCccd, byStripped }, evRes] = await Promise.all([
    loadStudentsForExamDateSql(pool, isoDate, meta),
    pool
      .request()
      .input("ed", sql.VarChar(20), isoDate)
      .query(`
        SELECT
          id,
          exam_date,
          cccd,
          ISNULL(stt, '') AS stt,
          ISNULL(sbd, '') AS sbd,
          ISNULL(name, '') AS name,
          ISNULL(dob, '') AS dob,
          ISNULL(hang, '') AS hang,
          ISNULL(ndsh, '') AS ndsh,
          ISNULL(loai, 'LT') AS loai,
          ISNULL(room_group, 'LT') AS room_group,
          ISNULL(scan_time, '') AS scan_time,
          ISNULL(raw_status, '') AS raw_status,
          ISNULL(approve_status, 'PENDING') AS approve_status,
          ISNULL(approve_time, '') AS approve_time,
          ISNULL(ghep, '') AS ghep,
          ISNULL(note, '') AS note,
          ISNULL(gv, '') AS gv
        FROM dbo.testing_checkin_events
        WHERE exam_date = @ed
        ORDER BY id ASC
      `),
  ]);

  const ltPending: CheckinItem[] = [];
  const ltDone: CheckinItem[] = [];
  const ltError: CheckinItem[] = [];
  const thPending: CheckinItem[] = [];
  const thDone: CheckinItem[] = [];
  const thError: CheckinItem[] = [];
  const statusMap: Record<string, Record<string, CheckinStatusEntry>> = {};

  const scannedSet = new Set<string>();
  const doneSet = new Set<string>();

  for (const r of evRes.recordset) {
    const cccd = standardizeCheckinCccd(r.cccd);
    if (!cccd) continue;
    const stu = byCccd.get(cccd) || byStripped.get(stripLeadingZeros(cccd));

    const loai = String(r.loai || "LT")
      .trim()
      .toUpperCase();
    const isTh =
      String(r.room_group || "").toUpperCase() === "TH" ||
      loai.includes("TH") ||
      (loai.includes("DOWN") && !loai.includes("LT"));
    const canonKey: "LT" | "TH" = isTh ? "TH" : "LT";

    const rawAppStat = String(r.approve_status || "")
      .trim()
      .toUpperCase();
    const approveTime = String(r.approve_time || "").trim();

    let normStat: "DONE" | "ERROR" | "PENDING" = "PENDING";
    if (
      rawAppStat === "DONE" ||
      rawAppStat === "DUYỆT" ||
      (rawAppStat === "OK" && Boolean(approveTime))
    ) {
      normStat = "DONE";
    } else if (rawAppStat === "ERROR") {
      normStat = "ERROR";
    }

    const scanTime = String(r.scan_time || "").trim();
    const item: CheckinItem = {
      idx: Number(r.id),
      stt: String(r.stt || stu?.stt || "").trim(),
      sbd: String(r.sbd || stu?.sbd || "").trim(),
      name: String(r.name || stu?.name || "").trim(),
      time_s: scanTime,
      stat: normStat === "PENDING" ? "" : normStat,
      cccd: stu?.cccd || cccd,
      ndsh:
        stu?.ndsh ||
        (r.ndsh &&
        String(r.ndsh).toUpperCase() !==
          String(r.hang || stu?.hang || "").toUpperCase()
          ? String(r.ndsh)
          : ""),
      hang: String(r.hang || stu?.hang || "").trim(),
      dob: formatDob(String(r.dob || stu?.dob || "").trim()),
      ktra: "",
      ghep: String(r.ghep || stu?.ghep || "").trim(),
      note: String(r.note || stu?.note || "").trim(),
      loai,
      gv: String(r.gv || stu?.gv || "").trim(),
      approve_time: approveTime,
    };

    const canonicalCccd = stu?.cccd || cccd;
    if (!statusMap[canonicalCccd]) statusMap[canonicalCccd] = {};
    const entryInfo: CheckinStatusEntry = {
      stat: normStat,
      time: scanTime,
      approve_time: approveTime,
    };
    statusMap[canonicalCccd][loai || canonKey] = entryInfo;

    const existingCanon = statusMap[canonicalCccd][canonKey];
    if (
      !existingCanon ||
      normStat === "DONE" ||
      !isApprovedStatus(existingCanon.stat)
    ) {
      if (
        existingCanon &&
        isApprovedStatus(existingCanon.stat) &&
        normStat !== "DONE"
      ) {
        // giữ trạng thái đã duyệt
      } else {
        statusMap[canonicalCccd][canonKey] = entryInfo;
      }
    }

    scannedSet.add(canonicalCccd);
    if (normStat === "DONE") doneSet.add(canonicalCccd);

    if (!isTh) {
      if (normStat === "DONE") ltDone.push(item);
      else if (normStat === "ERROR") ltError.push(item);
      else ltPending.push(item);
    } else {
      if (normStat === "DONE") thDone.push(item);
      else if (normStat === "ERROR") thError.push(item);
      else thPending.push(item);
    }
  }

  // Nếu có học viên nằm trong bảng events nhưng chưa có trong dbo.students của ngày đó, bổ sung vào danh sách hiển thị
  if (students.length === 0 && evRes.recordset.length > 0) {
    const added = new Set<string>();
    for (const r of evRes.recordset) {
      const c = standardizeCheckinCccd(r.cccd);
      if (!c || added.has(c)) continue;
      added.add(c);
      const nz = stripLeadingZeros(c);
      students.push({
        stt: String(r.stt || added.size),
        sbd: String(r.sbd || ""),
        name: String(r.name || c),
        dob: formatDob(String(r.dob || "")),
        cccd: c,
        hang: String(r.hang || ""),
        school: "",
        shortSchool: "Đại Phát",
        ndsh: String(r.ndsh || ""),
        ghep: String(r.ghep || ""),
        pet: "",
        note: String(r.note || ""),
        gv: String(r.gv || ""),
        exam_date: displayDate,
        hasPortrait:
          meta.portraits.has(c) || (nz ? meta.portraits.has(nz) : false),
        qrReady: false,
        qrItems: [],
      });
    }
  }

  ltDone.reverse();
  ltError.reverse();
  thDone.reverse();
  thError.reverse();

  const checkin: LiveCheckinBoardDto = {
    lt_pending: ltPending,
    lt_done: ltDone,
    lt_error: ltError,
    th_pending: thPending,
    th_done: thDone,
    th_error: thError,
    stats: {
      hs: students.length,
      scan: scannedSet.size,
      done: doneSet.size,
      vang: Math.max(0, students.length - doneSet.size),
    },
  };

  return {
    status: "success",
    engineMode: "SQL_DIRECT",
    dbConnected: true,
    activeExamDate: displayDate,
    activeExamDateIso: isoDate,
    updatedAt: new Date().toISOString(),
    students,
    checkin,
    status_map: statusMap,
    donViItems: meta.donViItems,
    examDateOptions: meta.examDateOptions,
  };
}

/**
 * 2. Cập nhật trạng thái Duyệt / Báo lỗi / Hoàn tác Chờ trực tiếp trên SQL Server (<10ms + SSE)
 */
export async function updateLiveCheckinStatus(params: {
  idx: number;
  newStatus: "DONE" | "ERROR" | "PENDING";
  actor?: string;
}): Promise<{
  success: boolean;
  idx: number;
  newStatus: "DONE" | "ERROR" | "PENDING";
  approveTime: string;
  examDateIso: string;
}> {
  const rowId = Number(params.idx);
  if (!Number.isInteger(rowId) || rowId <= 0) {
    throw new Error("ID bản ghi Check-in không hợp lệ.");
  }

  const normStatus: "DONE" | "ERROR" | "PENDING" =
    params.newStatus === "ERROR"
      ? "ERROR"
      : params.newStatus === "PENDING"
      ? "PENDING"
      : "DONE";

  const approveTime = normStatus === "DONE" ? nowTimeVietnam() : "";
  const pool = await ensureDirectSqlCheckinSchema();

  const updRes = await pool
    .request()
    .input("id", sql.Int, rowId)
    .input("st", sql.NVarChar(100), normStatus)
    .input("at", sql.VarChar(30), approveTime)
    .input("by", sql.NVarChar(120), params.actor || "Tablet").query(`
      UPDATE dbo.testing_checkin_events
      SET approve_status = @st,
          approve_time = @at,
          approved_by = @by,
          updated_at = SYSUTCDATETIME(),
          synced_at = SYSUTCDATETIME()
      OUTPUT INSERTED.exam_date, INSERTED.cccd, INSERTED.room_group
      WHERE id = @id;
    `);

  if (updRes.recordset.length === 0) {
    throw new Error(`Không tìm thấy lượt Check-in #${rowId}.`);
  }

  const { exam_date, cccd, room_group } = updRes.recordset[0];
  const examDateIso = String(exam_date || "");

  await syncSingleStudentSummaryInSql(pool, examDateIso, String(cccd || ""));

  broadcastCheckinUpdate({
    examDate: examDateIso,
    action: "status_update",
    cccd: String(cccd || ""),
    station: String(room_group).toUpperCase() === "TH" ? "TH" : "LT",
  });

  return {
    success: true,
    idx: rowId,
    newStatus: normStatus,
    approveTime,
    examDateIso,
  };
}

/**
 * 2b. Xóa 1 lượt quét Check-in bị nhầm & đồng bộ lại Summary + SSE
 */
export async function deleteLiveCheckinEvent(params: {
  idx: number;
  actor?: string;
}): Promise<{
  success: boolean;
  idx: number;
  examDateIso: string;
}> {
  const rowId = Number(params.idx);
  if (!Number.isInteger(rowId) || rowId <= 0) {
    throw new Error("ID bản ghi Check-in cần xóa không hợp lệ.");
  }

  const pool = await ensureDirectSqlCheckinSchema();
  const delRes = await pool
    .request()
    .input("id", sql.Int, rowId)
    .query(`
      DELETE FROM dbo.testing_checkin_events
      OUTPUT DELETED.exam_date, DELETED.cccd, DELETED.room_group
      WHERE id = @id;
    `);

  if (delRes.recordset.length === 0) {
    return { success: true, idx: rowId, examDateIso: "" };
  }

  const { exam_date, cccd, room_group } = delRes.recordset[0];
  const examDateIso = String(exam_date || "");

  await syncSingleStudentSummaryInSql(pool, examDateIso, String(cccd || ""));

  broadcastCheckinUpdate({
    examDate: examDateIso,
    action: "status_update",
    cccd: String(cccd || ""),
    station: String(room_group).toUpperCase() === "TH" ? "TH" : "LT",
  });

  return {
    success: true,
    idx: rowId,
    examDateIso,
  };
}

/**
 * 3. Duyệt nhanh hàng loạt theo nhóm hạng trên Máy tính bảng
 */
export async function bulkUpdateLiveCheckinStatus(params: {
  indices: number[];
  newStatus: "DONE" | "ERROR" | "PENDING";
  actor?: string;
}): Promise<{
  success: boolean;
  updatedCount: number;
  approveTime: string;
}> {
  const ids = Array.from(
    new Set(
      (params.indices || [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );
  if (ids.length === 0) {
    return { success: true, updatedCount: 0, approveTime: "" };
  }

  const normStatus: "DONE" | "ERROR" | "PENDING" =
    params.newStatus === "ERROR"
      ? "ERROR"
      : params.newStatus === "PENDING"
      ? "PENDING"
      : "DONE";
  const approveTime = normStatus === "DONE" ? nowTimeVietnam() : "";
  const pool = await ensureDirectSqlCheckinSchema();

  const req = pool.request();
  req.input("st", sql.NVarChar(100), normStatus);
  req.input("at", sql.VarChar(30), approveTime);
  req.input("by", sql.NVarChar(120), params.actor || "Tablet");
  const ph = ids.map((id, i) => {
    const k = `id_${i}`;
    req.input(k, sql.Int, id);
    return `@${k}`;
  });

  const updRes = await req.query(`
    UPDATE dbo.testing_checkin_events
    SET approve_status = @st,
        approve_time = @at,
        approved_by = @by,
        updated_at = SYSUTCDATETIME(),
        synced_at = SYSUTCDATETIME()
    OUTPUT INSERTED.exam_date, INSERTED.cccd
    WHERE id IN (${ph.join(", ")});
  `);

  const touchedPairs = new Set<string>();
  let lastExamDate = "";
  for (const r of updRes.recordset) {
    const ed = String(r.exam_date || "");
    const c = String(r.cccd || "");
    if (ed && c) {
      lastExamDate = ed;
      touchedPairs.add(`${ed}|${c}`);
    }
  }

  for (const pair of touchedPairs) {
    const [ed, c] = pair.split("|");
    await syncSingleStudentSummaryInSql(pool, ed, c);
  }

  if (lastExamDate) {
    broadcastCheckinUpdate({
      examDate: lastExamDate,
      action: "bulk_update",
    });
  }

  return {
    success: true,
    updatedCount: updRes.recordset.length,
    approveTime,
  };
}

/**
 * 4. Thêm & Duyệt thủ công (+ Add LT / + Add TH) trực tiếp trên SQL Server
 */
export async function manualAddLiveCheckin(params: {
  examDate?: string;
  cccd: string;
  mode: "LT" | "TH";
  actor?: string;
}): Promise<{
  success: boolean;
  message: string;
  item?: CheckinItem;
}> {
  const pool = await ensureDirectSqlCheckinSchema();
  const meta = await loadMetadataCache(pool, false);
  const { isoDate } = await resolveTargetExamDateIso(
    pool,
    params.examDate,
    meta.examDateOptions
  );

  const { byCccd, byStripped } = await loadStudentsForExamDateSql(
    pool,
    isoDate,
    meta
  );
  const targetCccd = standardizeCheckinCccd(params.cccd);
  const targetStripped = stripLeadingZeros(targetCccd);
  const stud =
    byCccd.get(targetCccd) ||
    (targetStripped ? byStripped.get(targetStripped) : undefined);

  if (!stud) {
    throw new Error(
      `Không tìm thấy học viên (${targetCccd}) trong danh sách dự thi kỳ ${isoToDisplayDmy(
        isoDate
      )}.`
    );
  }

  const roomMode: "LT" | "TH" = params.mode === "TH" ? "TH" : "LT";

  // Kiểm tra nếu đã có lượt quét ở phòng này rồi thì nâng thẳng lên DONE (không tạo dòng trùng)
  const existRes = await pool
    .request()
    .input("ed", sql.VarChar(20), isoDate)
    .input("cccd", sql.VarChar(25), stud.cccd)
    .input("rg", sql.VarChar(10), roomMode).query(`
      SELECT TOP 1 id, approve_status, approve_time, scan_time
      FROM dbo.testing_checkin_events
      WHERE exam_date = @ed AND cccd = @cccd AND room_group = @rg
      ORDER BY id DESC
    `);

  if (existRes.recordset.length > 0) {
    const ex = existRes.recordset[0];
    const exStat = String(ex.approve_status || "").toUpperCase();
    const exAppTime = String(ex.approve_time || "");
    if (
      exStat === "DONE" ||
      exStat === "DUYỆT" ||
      (exStat === "OK" && Boolean(exAppTime))
    ) {
      return {
        success: true,
        message: `Học viên ${stud.name} đã được duyệt ${roomMode} từ trước (${
          exAppTime || ex.scan_time
        }).`,
      };
    }

    await updateLiveCheckinStatus({
      idx: Number(ex.id),
      newStatus: "DONE",
      actor: params.actor,
    });
    return {
      success: true,
      message: `Đã duyệt ngay học viên ${stud.name} ở mục ${roomMode}!`,
    };
  }

  const nowStr = nowTimeVietnam();
  const insRes = await pool
    .request()
    .input("exam_date", sql.VarChar(20), isoDate)
    .input("cccd", sql.VarChar(25), stud.cccd)
    .input("stt", sql.NVarChar(30), stud.stt)
    .input("sbd", sql.NVarChar(30), stud.sbd)
    .input("name", sql.NVarChar(255), stud.name)
    .input("dob", sql.NVarChar(30), stud.dob)
    .input("hang", sql.NVarChar(30), stud.hang)
    .input("ndsh", sql.NVarChar(255), stud.ndsh)
    .input("loai", sql.NVarChar(50), roomMode)
    .input("room_group", sql.VarChar(10), roomMode)
    .input("scan_time", sql.VarChar(30), nowStr)
    .input("raw_status", sql.NVarChar(100), "MANUAL")
    .input("approve_status", sql.NVarChar(100), "DONE")
    .input("approve_time", sql.VarChar(30), nowStr)
    .input("ghep", sql.NVarChar(100), stud.ghep)
    .input("note", sql.NVarChar(255), stud.note)
    .input("gv", sql.NVarChar(255), stud.gv)
    .input("approved_by", sql.NVarChar(120), params.actor || "Tablet").query(`
      INSERT INTO dbo.testing_checkin_events (
        exam_date, cccd, stt, sbd, name, dob, hang, ndsh,
        loai, room_group, scan_time, raw_status,
        approve_status, approve_time, ghep, note, gv, approved_by, updated_at
      )
      OUTPUT INSERTED.id
      VALUES (
        @exam_date, @cccd, @stt, @sbd, @name, @dob, @hang, @ndsh,
        @loai, @room_group, @scan_time, @raw_status,
        @approve_status, @approve_time, @ghep, @note, @gv, @approved_by, SYSUTCDATETIME()
      );
    `);

  const newId = Number(insRes.recordset[0]?.id || 0);
  await syncSingleStudentSummaryInSql(pool, isoDate, stud.cccd, stud);

  broadcastCheckinUpdate({
    examDate: isoDate,
    action: "manual_add",
    cccd: stud.cccd,
    station: roomMode,
  });

  return {
    success: true,
    message: `Đã thêm & duyệt ${roomMode} cho học viên ${stud.name}!`,
    item: {
      idx: newId,
      stt: stud.stt,
      sbd: stud.sbd,
      name: stud.name,
      time_s: nowStr,
      stat: "DONE",
      cccd: stud.cccd,
      ndsh: stud.ndsh,
      hang: stud.hang,
      dob: stud.dob,
      ktra: "",
      ghep: stud.ghep,
      note: stud.note,
      loai: roomMode,
      gv: stud.gv,
      approve_time: nowStr,
    },
  };
}

/**
 * 5. Trạm Quét Cổng Web (LT Trên / TH Dưới) — Bắn thẳng từ Súng QR / Camera / Bàn phím về SQL Server (<10ms + SSE)
 * Hỗ trợ:
 *  - Chuỗi QR CCCD gắn chip đầy đủ ("060307009007|...|Lê Thị Hoài An|...")
 *  - Số CCCD 12 số / CMND 9 số
 *  - Mã QR STT 3 chữ số trên Trang 2 Biên bản Sát hạch ("007")
 *  - SBD ("2001"), STT ("7"), hoặc 4 số cuối CCCD ("9007")
 */
export async function scanStudentAtGateSql(params: {
  examDate?: string;
  rawInput: string;
  stationMode: GateStationMode;
  direction?: GateStationDirection;
  blockCrossStation?: boolean;
  autoApprove?: boolean;
  actor?: string;
}): Promise<GateScanResponseDto> {
  const raw = String(params.rawInput || "").trim();
  if (!raw) {
    return {
      status: "error",
      outcome: "NOT_FOUND",
      message: "Chưa nhận được mã quét hoặc SBD/CCCD.",
    };
  }

  const pool = await ensureDirectSqlCheckinSchema();
  const meta = await loadMetadataCache(pool, false);
  const { isoDate, displayDate } = await resolveTargetExamDateIso(
    pool,
    params.examDate,
    meta.examDateOptions
  );

  const { students, byCccd, byStripped } = await loadStudentsForExamDateSql(
    pool,
    isoDate,
    meta
  );

  // Phân tích chuỗi quét (hỗ trợ đầy đủ QR CCCD gắn chip có '|', '\', '¦', mất dấu phân cách, URL QR, VietQR, SBD, STT, 4 số cuối)
  let matchedStudents: LiveCheckinStudentDto[] = [];
  let extractedQrCccd = "";
  let extractedQrName = "";

  // 1. Nếu quét nhầm vào mã VietQR thanh toán lệ phí trên Trang 1 Biên bản (00020101...)
  if (raw.startsWith("00020101")) {
    const byVietQr = students.find((s) =>
      s.qrItems?.some((q) => q.qrString === raw)
    );
    if (byVietQr) matchedStudents = [byVietQr];
    if (matchedStudents.length === 0) {
      const all12 = Array.from(raw.slice(12).matchAll(/0\d{11}/g)).map(
        (m) => m[0]
      );
      for (const cand12 of all12) {
        const hit =
          byCccd.get(cand12) || byStripped.get(stripLeadingZeros(cand12));
        if (hit) {
          matchedStudents = [hit];
          break;
        }
      }
    }
  }

  // 2. Nếu quét vào mã QR dạng URL (VD: link tra cứu học viên ?cccd=... hoặc ?q=...)
  if (matchedStudents.length === 0 && /^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      const qParam =
        u.searchParams.get("cccd") ||
        u.searchParams.get("id") ||
        u.searchParams.get("q") ||
        u.searchParams.get("sbd") ||
        "";
      if (qParam) {
        const cNorm = standardizeCheckinCccd(qParam);
        const hit =
          byCccd.get(cNorm) ||
          byStripped.get(stripLeadingZeros(cNorm)) ||
          students.find((s) => s.sbd.trim() === qParam.trim());
        if (hit) matchedStudents = [hit];
      }
    } catch {
      // ignore invalid URL
    }
  }

  // 3. Chuỗi QR CCCD gắn chip chuẩn (phân cách bởi '|', hoặc bị biến thành '\' / '¦' khi súng QR rơi phím Shift)
  const qrParts = raw.split(/[|\\¦]/);
  const isMultiFieldCccdQr = qrParts.length >= 3;
  if (matchedStudents.length === 0 && isMultiFieldCccdQr) {
    const seg0Digits = (qrParts[0] || "").replace(/\D/g, "");
    extractedQrName = (qrParts[2] || "").trim();
    if (seg0Digits.length >= 9 && seg0Digits.length <= 12) {
      // Trường hợp đầu chuỗi bị dính thêm 1-2 số lạ thì lấy đúng 12 số CCCD chuẩn (bắt đầu bằng 0)
      const exact12 =
        seg0Digits.length === 12
          ? seg0Digits
          : seg0Digits.match(/0\d{11}/)?.[0] || seg0Digits;
      extractedQrCccd = standardizeCheckinCccd(exact12);
      const hit =
        byCccd.get(extractedQrCccd) ||
        byStripped.get(stripLeadingZeros(extractedQrCccd));
      if (hit) matchedStudents = [hit];
    }
  }

  // 4. Trường hợp chuỗi QR CCCD bị mất dấu phân cách hoặc lẫn ký tự bộ gõ: ưu tiên cụm 12 chữ số ở đầu chuỗi (0xxxxxxxxxxx)
  if (matchedStudents.length === 0 && !raw.startsWith("00020101")) {
    const leading12 = raw.match(/^\D*(0\d{11}|\d{12})/)?.[1];
    if (leading12) {
      extractedQrCccd = extractedQrCccd || standardizeCheckinCccd(leading12);
      const hit =
        byCccd.get(extractedQrCccd) ||
        byStripped.get(stripLeadingZeros(extractedQrCccd));
      if (hit) matchedStudents = [hit];
    }

    if (matchedStudents.length === 0) {
      const all12 = Array.from(raw.matchAll(/0\d{11}|\d{12}/g)).map(
        (m) => m[0]
      );
      for (const cand12 of all12) {
        const cNorm = standardizeCheckinCccd(cand12);
        if (!extractedQrCccd) extractedQrCccd = cNorm;
        const hit =
          byCccd.get(cNorm) || byStripped.get(stripLeadingZeros(cNorm));
        if (hit) {
          matchedStudents = [hit];
          break;
        }
      }
    }
  }

  // 5. Nếu KHÔNG phải chuỗi QR nhiều trường (chỉ khi người trực gõ tay hoặc quét mã ngắn: CCCD 11-12 số, CMND 9 số, SBD 4 số, QR STT 3 số)
  const isShortSingleToken =
    !isMultiFieldCccdQr &&
    !raw.startsWith("00020101") &&
    !/\s{2,}/.test(raw) &&
    raw.length <= 20;

  if (matchedStudents.length === 0 && isShortSingleToken) {
    const digits = raw.replace(/\D/g, "");
    const cleanLower = raw.toLowerCase().trim();
    const digitsNoZero = stripLeadingZeros(digits);

    if (digits.length >= 9 && digits.length <= 12 && digits.length === raw.replace(/['\s.-]/g, "").length) {
      // CCCD 12 số (hoặc 11 số mất số 0 đầu) / CMND 9 số gõ tay
      const cNorm = standardizeCheckinCccd(digits);
      extractedQrCccd = extractedQrCccd || cNorm;
      const hit =
        byCccd.get(cNorm) || byStripped.get(stripLeadingZeros(cNorm));
      if (hit) matchedStudents = [hit];
    } else if (digits.length === 4 && /^\d{4}$/.test(raw)) {
      // Có thể là SBD 4 chữ số (VD: 2001, 1005) HOẶC 4 số cuối CCCD
      const byExactSbd = students.filter(
        (s) => s.sbd.trim().toLowerCase() === cleanLower
      );
      if (byExactSbd.length > 0) {
        matchedStudents = byExactSbd;
      } else {
        matchedStudents = students.filter((s) => s.cccd.endsWith(digits));
      }
    } else if (digits.length >= 1 && digits.length <= 3 && /^\d{1,3}$/.test(raw)) {
      // Ưu tiên khớp QR STT 3 số ("007") trên Trang 2 Biên bản Sát hạch, sau đó SBD và STT
      const byExactSbd = students.filter(
        (s) =>
          s.sbd.trim() === digits ||
          (digitsNoZero && stripLeadingZeros(s.sbd.trim()) === digitsNoZero)
      );
      const byExactStt = students.filter(
        (s) =>
          s.stt.trim() === digits ||
          (digitsNoZero && stripLeadingZeros(s.stt.trim()) === digitsNoZero)
      );
      if (raw.length === 3 && raw.startsWith("0") && byExactStt.length === 1) {
        matchedStudents = byExactStt;
      } else if (byExactSbd.length === 1) {
        matchedStudents = byExactSbd;
      } else if (byExactStt.length === 1) {
        matchedStudents = byExactStt;
      } else {
        const unionMap = new Map<string, LiveCheckinStudentDto>();
        for (const s of [...byExactSbd, ...byExactStt]) unionMap.set(s.cccd, s);
        matchedStudents = Array.from(unionMap.values());
      }
    } else {
      // Tìm theo tên hoặc mã chữ-số (hộ chiếu)
      matchedStudents = students.filter(
        (s) =>
          s.cccd.toLowerCase() === cleanLower ||
          s.sbd.toLowerCase() === cleanLower ||
          s.name.toLowerCase().includes(cleanLower)
      );
    }
  } else if (
    matchedStudents.length === 0 &&
    !isMultiFieldCccdQr &&
    !raw.startsWith("00020101")
  ) {
    // Trường hợp gõ họ tên đầy đủ dài > 20 ký tự vào ô nhập tay
    const cleanLower = raw.toLowerCase().trim();
    matchedStudents = students.filter((s) =>
      s.name.toLowerCase().includes(cleanLower)
    );
  }

  if (matchedStudents.length === 0) {
    const labelNotFound = extractedQrCccd
      ? `CCCD "${extractedQrCccd}"${
          extractedQrName ? ` (${extractedQrName})` : ""
        }`
      : `mã "${raw.slice(0, 28)}"`;
    return {
      status: "error",
      outcome: "NOT_FOUND",
      message: `Không tìm thấy thí sinh có ${labelNotFound} trong danh sách kỳ thi ${displayDate}.`,
    };
  }

  if (matchedStudents.length > 1) {
    return {
      status: "success",
      outcome: "AMBIGUOUS",
      message: `Có ${matchedStudents.length} thí sinh khớp với "${raw}" — chạm chọn đúng thí sinh bên dưới:`,
      candidates: matchedStudents.slice(0, 8).map((s) => ({
        cccd: s.cccd,
        stt: s.stt,
        sbd: s.sbd,
        name: s.name,
        dob: s.dob,
        hang: s.hang,
      })),
    };
  }

  const stud = matchedStudents[0];
  const stationMode: GateStationMode =
    params.stationMode === "TH" ? "TH" : "LT";
  const dir: GateStationDirection =
    params.direction || (stationMode === "TH" ? "DOWN" : "UP");
  const loaiStr = `${stationMode} ${dir}`;

  // Kiểm tra lịch sử quét hiện tại của thí sinh trong ngày thi này
  const existRes = await pool
    .request()
    .input("ed", sql.VarChar(20), isoDate)
    .input("cccd", sql.VarChar(25), stud.cccd).query(`
      SELECT id, room_group, loai, scan_time, approve_status, approve_time
      FROM dbo.testing_checkin_events
      WHERE exam_date = @ed AND cccd = @cccd
      ORDER BY id DESC
    `);

  const otherRoom: GateStationMode = stationMode === "LT" ? "TH" : "LT";
  const sameRoomRow = existRes.recordset.find(
    (r) => String(r.room_group || "").toUpperCase() === stationMode
  );
  const otherRoomRow = existRes.recordset.find(
    (r) => String(r.room_group || "").toUpperCase() === otherRoom
  );

  if (params.blockCrossStation && otherRoomRow && !sameRoomRow) {
    return {
      status: "error",
      outcome: "CROSS_STATION_BLOCKED",
      student: stud,
      message: `CẢNH BÁO: Thí sinh ${stud.name} đã quét ở trạm ${otherRoom} lúc ${otherRoomRow.scan_time}!`,
    };
  }

  if (sameRoomRow) {
    const appStat = String(sameRoomRow.approve_status || "").toUpperCase();
    const appTime = String(sameRoomRow.approve_time || "");
    const isDone =
      appStat === "DONE" ||
      appStat === "DUYỆT" ||
      (appStat === "OK" && Boolean(appTime));

    return {
      status: "success",
      outcome: "ALREADY_SCANNED",
      student: stud,
      item: {
        idx: Number(sameRoomRow.id),
        stt: stud.stt,
        sbd: stud.sbd,
        name: stud.name,
        time_s: String(sameRoomRow.scan_time || ""),
        stat: isDone ? "DONE" : appStat === "ERROR" ? "ERROR" : "",
        cccd: stud.cccd,
        ndsh: stud.ndsh,
        hang: stud.hang,
        dob: stud.dob,
        ktra: "",
        ghep: stud.ghep,
        note: stud.note,
        loai: String(sameRoomRow.loai || loaiStr),
        gv: stud.gv,
        approve_time: appTime,
      },
      message: isDone
        ? `${stud.name} ĐÃ QUÉT (${sameRoomRow.scan_time}) & ĐÃ DUYỆT (${appTime})!`
        : `${stud.name} ĐÃ QUÉT LÚC ${sameRoomRow.scan_time} — đang chờ Máy tính bảng duyệt.`,
    };
  }

  const nowStr = nowTimeVietnam();
  const initApproveStat = params.autoApprove ? "DONE" : "PENDING";
  const initApproveTime = params.autoApprove ? nowStr : "";

  const insRes = await pool
    .request()
    .input("exam_date", sql.VarChar(20), isoDate)
    .input("cccd", sql.VarChar(25), stud.cccd)
    .input("stt", sql.NVarChar(30), stud.stt)
    .input("sbd", sql.NVarChar(30), stud.sbd)
    .input("name", sql.NVarChar(255), stud.name)
    .input("dob", sql.NVarChar(30), stud.dob)
    .input("hang", sql.NVarChar(30), stud.hang)
    .input("ndsh", sql.NVarChar(255), stud.ndsh)
    .input("loai", sql.NVarChar(50), loaiStr)
    .input("room_group", sql.VarChar(10), stationMode)
    .input("scan_time", sql.VarChar(30), nowStr)
    .input("raw_status", sql.NVarChar(100), "OK")
    .input("approve_status", sql.NVarChar(100), initApproveStat)
    .input("approve_time", sql.VarChar(30), initApproveTime)
    .input("ghep", sql.NVarChar(100), stud.ghep)
    .input("note", sql.NVarChar(255), stud.note)
    .input("gv", sql.NVarChar(255), stud.gv)
    .input(
      "approved_by",
      sql.NVarChar(120),
      params.autoApprove ? params.actor || "Gate Auto" : ""
    ).query(`
      INSERT INTO dbo.testing_checkin_events (
        exam_date, cccd, stt, sbd, name, dob, hang, ndsh,
        loai, room_group, scan_time, raw_status,
        approve_status, approve_time, ghep, note, gv, approved_by, updated_at
      )
      OUTPUT INSERTED.id
      VALUES (
        @exam_date, @cccd, @stt, @sbd, @name, @dob, @hang, @ndsh,
        @loai, @room_group, @scan_time, @raw_status,
        @approve_status, @approve_time, @ghep, @note, @gv, @approved_by, SYSUTCDATETIME()
      );
    `);

  const newId = Number(insRes.recordset[0]?.id || 0);
  await syncSingleStudentSummaryInSql(pool, isoDate, stud.cccd, stud);

  broadcastCheckinUpdate({
    examDate: isoDate,
    action: "gate_scan",
    cccd: stud.cccd,
    station: stationMode,
  });

  return {
    status: "success",
    outcome: "SUCCESS",
    student: stud,
    item: {
      idx: newId,
      stt: stud.stt,
      sbd: stud.sbd,
      name: stud.name,
      time_s: nowStr,
      stat: params.autoApprove ? "DONE" : "",
      cccd: stud.cccd,
      ndsh: stud.ndsh,
      hang: stud.hang,
      dob: stud.dob,
      ktra: "",
      ghep: stud.ghep,
      note: stud.note,
      loai: loaiStr,
      gv: stud.gv,
      approve_time: initApproveTime,
    },
    message: `Check-in ${stationMode} thành công: ${stud.name} (STT ${stud.stt} • SBD ${stud.sbd})`,
  };
}

/**
 * 6. Tiện ích nhập 1 lần dữ liệu cũ còn trên Google Sheet DEMO1 vào SQL Server (nếu cần chuyển đổi kỳ cũ)
 */
export async function importLegacyDemo1IntoSqlOnce(overrideExamDate?: string) {
  const res = await syncDemo1CheckinToDb({
    force: true,
    overrideExamDate,
  });
  const st = getSqlState();
  // Cho phép chạy lại chuẩn hóa PENDING cho các dòng chưa duyệt vừa nhập từ DEMO1
  st.schemaUpgraded = false;
  await ensureDirectSqlCheckinSchema();
  if (res.examDate) {
    broadcastCheckinUpdate({
      examDate: res.examDate,
      action: "reset",
    });
  }
  return res;
}
