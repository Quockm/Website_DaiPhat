import fs from "fs";
import path from "path";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { toDmyDash, toIsoYmd } from "@/lib/date-utils";
import {
  evaluateGraduationEligibility,
  isMotoGraduationClass,
  isTienThanhGraduationCenter,
} from "@/lib/graduation-logic";
import { ensureGraduationStudentColumns } from "@/lib/graduation-student-schema";
import { normalizeDisplayHangForMinutes } from "@/lib/graduation-minutes-config";
import {
  extractBaseNasCourseCode,
  getCachedJpgPath,
  getNasFolderCandidates,
} from "@/lib/training-cards";
import { resequenceGraduationExamDateSttInternal } from "@/actions/graduation/graduation.actions";
import { broadcastGraduationCheckinUpdate } from "@/lib/graduation-checkin-events-bus";
import {
  DEFAULT_GRADUATION_FEE_CONFIG,
  type GraduationApproveStatus,
  type GraduationCandidateType,
  type GraduationCheckinLogDto,
  type GraduationCheckinSnapshotDto,
  type GraduationCheckinStatsDto,
  type GraduationCheckinStudentDto,
  type GraduationExamDateOption,
  type GraduationFeeConfig,
  type GraduationParallelPart,
  type GraduationPaymentMethod,
  type GraduationRankFeeMap,
  type GraduationScanResponseDto,
} from "@/lib/graduation-checkin-types";

const FEE_CONFIG_SETTING_KEY = "GRADUATION_CHECKIN_FEE_CONFIG";
const MANUAL_PHOTO_FOLDER = "Anh_Bien_Ban_TN";

interface GlobalGradCheckinState {
  schemaReady?: boolean;
  schemaPromise?: Promise<void> | null;
}

const globalGradState = globalThis as unknown as {
  __gradCheckinSqlStateV2?: GlobalGradCheckinState;
};

function getGradSqlState(): GlobalGradCheckinState {
  if (!globalGradState.__gradCheckinSqlStateV2) {
    globalGradState.__gradCheckinSqlStateV2 = {
      schemaReady: false,
      schemaPromise: null,
    };
  }
  return globalGradState.__gradCheckinSqlStateV2;
}

function formatDateObjToDmyHm24(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour12: false,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(d);
  const dd = parts.find((p) => p.type === "day")?.value || "01";
  const mm = parts.find((p) => p.type === "month")?.value || "01";
  const yyyy = parts.find((p) => p.type === "year")?.value || "2026";
  let hh = parts.find((p) => p.type === "hour")?.value || "00";
  if (hh === "24") hh = "00";
  const min = parts.find((p) => p.type === "minute")?.value || "00";
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

function nowVnTimeHms(): string {
  return formatDateObjToDmyHm24(new Date());
}

function formatDateTimeVN(
  dt?: Date | string | null,
  fallbackDateDmy?: string
): string {
  if (!dt) return "";
  if (dt instanceof Date) {
    if (isNaN(dt.getTime())) return "";
    return formatDateObjToDmyHm24(dt);
  }
  const raw = String(dt).trim();
  if (!raw) return "";

  // Đã chuẩn dd-mm-yyyy HH:mm (hoặc có thêm :ss thì cắt gọn còn HH:mm)
  const dmyHmMatch = raw.match(
    /^(\d{2})[-/](\d{2})[-/](\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?$/
  );
  if (dmyHmMatch) {
    const dPart =
      dmyHmMatch[3] === "1900" && fallbackDateDmy
        ? fallbackDateDmy
        : `${dmyHmMatch[1]}-${dmyHmMatch[2]}-${dmyHmMatch[3]}`;
    return `${dPart} ${dmyHmMatch[4].padStart(2, "0")}:${dmyHmMatch[5]}`;
  }

  // Chuỗi chỉ có giờ HH:mm(:ss) -> ghép với ngày thi dd-mm-yyyy nếu có
  const onlyTimeMatch = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (onlyTimeMatch) {
    const hm = `${onlyTimeMatch[1].padStart(2, "0")}:${onlyTimeMatch[2]}`;
    return fallbackDateDmy ? `${fallbackDateDmy} ${hm}` : hm;
  }

  // Chuỗi SQL style 0 (VD: "Dec 10 2026 12:31PM") hoặc Date JS có GMT+0700...
  const normalizedForParse = raw.replace(
    /(\d{1,2}:\d{2}(?::\d{2})?)(AM|PM)\b/i,
    "$1 $2"
  );
  const parsed = new Date(normalizedForParse);
  if (!isNaN(parsed.getTime())) {
    return formatDateObjToDmyHm24(parsed);
  }

  return raw;
}

function getTodayIsoVn(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export function standardizeGradCccd(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 11 && !digits.startsWith("0")) {
    return `0${digits}`;
  }
  return digits;
}

function stripLeadingZeros(val: string): string {
  return val.replace(/^0+/, "");
}

function removeViAccents(str: string): string {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export async function ensureGraduationCheckinSchema(): Promise<sql.ConnectionPool> {
  const pool = await getDbConnection("DP_SH_System");
  const st = getGradSqlState();
  if (st.schemaReady) return pool;

  if (!st.schemaPromise) {
    st.schemaPromise = (async () => {
      await pool.request().query(`
        IF OBJECT_ID('dbo.graduation_settings', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.graduation_settings (
            setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
            setting_json NVARCHAR(MAX) NOT NULL,
            updated_at DATETIME NOT NULL DEFAULT GETDATE()
          );
        END

        IF OBJECT_ID('dbo.graduation_checkin_records', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.graduation_checkin_records (
            exam_date VARCHAR(20) NOT NULL,
            cccd VARCHAR(25) NOT NULL,
            stt INT NOT NULL DEFAULT 0,
            name NVARCHAR(160) NULL,
            dob VARCHAR(30) NULL,
            hang VARCHAR(25) NULL,
            ma_khoa NVARCHAR(80) NULL,
            ten_khoa NVARCHAR(150) NULL,
            gv NVARCHAR(150) NULL,
            is_retake BIT NOT NULL DEFAULT 0,
            checked_in BIT NOT NULL DEFAULT 0,
            checkin_time VARCHAR(30) NULL,
            approve_status VARCHAR(20) NOT NULL DEFAULT 'NONE',
            approve_time VARCHAR(30) NULL,
            approved_by NVARCHAR(120) NULL,
            error_note NVARCHAR(400) NULL,
            luat_checked BIT NOT NULL DEFAULT 0,
            luat_time VARCHAR(30) NULL,
            hinh_checked BIT NOT NULL DEFAULT 0,
            hinh_time VARCHAR(30) NULL,
            bill_no VARCHAR(40) NULL,
            fee_amount BIGINT NOT NULL DEFAULT 0,
            payment_method VARCHAR(20) NOT NULL DEFAULT 'CASH',
            bill_note NVARCHAR(300) NULL,
            bill_printed_count INT NOT NULL DEFAULT 0,
            bill_printed_at DATETIME NULL,
            cashier_by NVARCHAR(120) NULL,
            bill_cancelled BIT NOT NULL DEFAULT 0,
            updated_at DATETIME NOT NULL DEFAULT GETDATE(),
            CONSTRAINT PK_graduation_checkin_records PRIMARY KEY (exam_date, cccd)
          );

          CREATE INDEX IX_grad_checkin_exam_stt
            ON dbo.graduation_checkin_records (exam_date, stt);
        END
        ELSE
        BEGIN
          IF COL_LENGTH('dbo.graduation_checkin_records', 'name') IS NULL
            ALTER TABLE dbo.graduation_checkin_records ADD name NVARCHAR(160) NULL;
          IF COL_LENGTH('dbo.graduation_checkin_records', 'dob') IS NULL
            ALTER TABLE dbo.graduation_checkin_records ADD dob VARCHAR(30) NULL;
          IF COL_LENGTH('dbo.graduation_checkin_records', 'ten_khoa') IS NULL
            ALTER TABLE dbo.graduation_checkin_records ADD ten_khoa NVARCHAR(150) NULL;
          IF COL_LENGTH('dbo.graduation_checkin_records', 'gv') IS NULL
            ALTER TABLE dbo.graduation_checkin_records ADD gv NVARCHAR(150) NULL;

          IF EXISTS (
            SELECT 1 FROM sys.columns
            WHERE object_id = OBJECT_ID('dbo.graduation_checkin_records')
              AND name = 'checkin_time'
              AND system_type_id <> 167
          )
            ALTER TABLE dbo.graduation_checkin_records ALTER COLUMN checkin_time VARCHAR(30) NULL;
          ELSE
            ALTER TABLE dbo.graduation_checkin_records ALTER COLUMN checkin_time VARCHAR(30) NULL;

          ALTER TABLE dbo.graduation_checkin_records ALTER COLUMN approve_time VARCHAR(30) NULL;
          ALTER TABLE dbo.graduation_checkin_records ALTER COLUMN luat_time VARCHAR(30) NULL;
          ALTER TABLE dbo.graduation_checkin_records ALTER COLUMN hinh_time VARCHAR(30) NULL;
          ALTER TABLE dbo.graduation_checkin_records ALTER COLUMN bill_no VARCHAR(50) NULL;
        END

        IF OBJECT_ID('dbo.graduation_checkin_logs', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.graduation_checkin_logs (
            id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            exam_date VARCHAR(20) NOT NULL,
            cccd VARCHAR(25) NOT NULL,
            stt INT NOT NULL DEFAULT 0,
            student_name NVARCHAR(160) NULL,
            action_type VARCHAR(40) NOT NULL,
            detail NVARCHAR(500) NULL,
            fee_delta BIGINT NOT NULL DEFAULT 0,
            actor NVARCHAR(120) NULL,
            created_at DATETIME NOT NULL DEFAULT GETDATE()
          );

          CREATE INDEX IX_grad_checkin_logs_exam
            ON dbo.graduation_checkin_logs (exam_date, id DESC);
        END
      `);
      st.schemaReady = true;
    })().catch((err) => {
      st.schemaPromise = null;
      throw err;
    });
  }

  await st.schemaPromise;
  return pool;
}

function sanitizeRankFeeMap(
  raw: Partial<GraduationRankFeeMap> | undefined,
  fallback: GraduationRankFeeMap
): GraduationRankFeeMap {
  const cleanNum = (val: unknown, fb: number) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return fb;
    return Math.min(50_000_000, Math.round(n));
  };
  return {
    B01: cleanNum(raw?.B01, fallback.B01),
    B: cleanNum(raw?.B, fallback.B),
    C1: cleanNum(raw?.C1, fallback.C1),
    C: cleanNum(raw?.C, fallback.C),
    D_E: cleanNum(raw?.D_E, fallback.D_E),
  };
}

export function sanitizeGraduationFeeConfig(
  raw?: Partial<GraduationFeeConfig> | null
): GraduationFeeConfig {
  const newAndAbsentFee =
    typeof raw?.newAndAbsentFee === "number" &&
    Number.isFinite(raw.newAndAbsentFee) &&
    raw.newAndAbsentFee >= 0
      ? Math.round(raw.newAndAbsentFee)
      : DEFAULT_GRADUATION_FEE_CONFIG.newAndAbsentFee;
  const failedRetakeFee =
    typeof raw?.failedRetakeFee === "number" &&
    Number.isFinite(raw.failedRetakeFee) &&
    raw.failedRetakeFee >= 0
      ? Math.round(raw.failedRetakeFee)
      : DEFAULT_GRADUATION_FEE_CONFIG.failedRetakeFee;

  const uniformNewMap: GraduationRankFeeMap = {
    B01: newAndAbsentFee,
    B: newAndAbsentFee,
    C1: newAndAbsentFee,
    C: newAndAbsentFee,
    D_E: newAndAbsentFee,
  };
  const uniformFailedMap: GraduationRankFeeMap = {
    B01: failedRetakeFee,
    B: failedRetakeFee,
    C1: failedRetakeFee,
    C: failedRetakeFee,
    D_E: failedRetakeFee,
  };

  return {
    newAndAbsentFee,
    failedRetakeFee,
    newExamFees: uniformNewMap,
    retakeExamFees: uniformFailedMap,
    paperWidth: raw?.paperWidth === "K58" ? "K58" : "K80",
    defaultPaymentMethod:
      raw?.defaultPaymentMethod === "TRANSFER" ? "TRANSFER" : "CASH",
    receiptTitle:
      String(raw?.receiptTitle || "").trim() ||
      DEFAULT_GRADUATION_FEE_CONFIG.receiptTitle,
    receiptFooterNote:
      String(raw?.receiptFooterNote || "").trim() ||
      DEFAULT_GRADUATION_FEE_CONFIG.receiptFooterNote,
    bankBin:
      String(raw?.bankBin || "").replace(/\D/g, "").slice(0, 12) ||
      DEFAULT_GRADUATION_FEE_CONFIG.bankBin,
    bankName:
      String(raw?.bankName || "").trim() ||
      DEFAULT_GRADUATION_FEE_CONFIG.bankName,
    bankAccountNo:
      String(raw?.bankAccountNo || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 30) ||
      DEFAULT_GRADUATION_FEE_CONFIG.bankAccountNo,
    bankAccountName:
      String(raw?.bankAccountName || "").trim().toUpperCase() ||
      DEFAULT_GRADUATION_FEE_CONFIG.bankAccountName,
  };
}

export function resolveGraduationCandidateType(
  isRetake: boolean,
  prevVrResult: string,
  kqFinal: string,
  explicitType?: string | null
): GraduationCandidateType {
  const normExplicit = String(explicitType || "").trim().toUpperCase();
  if (
    normExplicit === "NEW" ||
    normExplicit === "ABSENT" ||
    normExplicit === "FAILED"
  ) {
    return normExplicit;
  }
  if (!isRetake) return "NEW";
  const normVr = removeViAccents(prevVrResult || "");
  if (normVr.includes("vang")) return "ABSENT";
  if (!normVr && removeViAccents(kqFinal || "").includes("vang")) return "ABSENT";
  return "FAILED";
}

export function resolveSuggestedGraduationFee(
  candidateType: GraduationCandidateType,
  cfg: GraduationFeeConfig
): number {
  return candidateType === "FAILED" ? cfg.failedRetakeFee : cfg.newAndAbsentFee;
}

export async function getGraduationFeeConfigSql(
  existingPool?: sql.ConnectionPool
): Promise<GraduationFeeConfig> {
  const pool = existingPool || (await ensureGraduationCheckinSchema());
  try {
    const res = await pool
      .request()
      .input("k", sql.VarChar(100), FEE_CONFIG_SETTING_KEY)
      .query(
        `SELECT TOP 1 setting_json FROM dbo.graduation_settings WHERE setting_key = @k`
      );
    if (res.recordset.length > 0 && res.recordset[0].setting_json) {
      return sanitizeGraduationFeeConfig(
        JSON.parse(res.recordset[0].setting_json)
      );
    }
  } catch {
    // fallback default
  }
  return { ...DEFAULT_GRADUATION_FEE_CONFIG };
}

export async function saveGraduationFeeConfigSql(
  raw: Partial<GraduationFeeConfig>,
  actor = "Quản trị viên"
): Promise<GraduationFeeConfig> {
  const pool = await ensureGraduationCheckinSchema();
  const current = await getGraduationFeeConfigSql(pool);
  const merged = sanitizeGraduationFeeConfig({
    ...current,
    ...raw,
    newExamFees: { ...current.newExamFees, ...(raw.newExamFees || {}) },
    retakeExamFees: {
      ...current.retakeExamFees,
      ...(raw.retakeExamFees || {}),
    },
  });

  await pool
    .request()
    .input("k", sql.VarChar(100), FEE_CONFIG_SETTING_KEY)
    .input("v", sql.NVarChar(sql.MAX), JSON.stringify(merged))
    .query(`
      MERGE dbo.graduation_settings AS target
      USING (SELECT @k AS setting_key, @v AS setting_json) AS src
      ON target.setting_key = src.setting_key
      WHEN MATCHED THEN
        UPDATE SET setting_json = src.setting_json, updated_at = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (setting_key, setting_json, updated_at)
        VALUES (src.setting_key, src.setting_json, GETDATE());
    `);

  broadcastGraduationCheckinUpdate({
    examDateIso: "",
    action: "fee_config",
  });
  void actor;
  return merged;
}

async function appendGradCheckinLog(params: {
  pool: sql.ConnectionPool;
  examDateIso: string;
  cccd: string;
  stt: number;
  studentName: string;
  actionType: string;
  detail: string;
  feeDelta?: number;
  actor?: string;
}) {
  await params.pool
    .request()
    .input("ed", sql.VarChar(20), params.examDateIso)
    .input("cccd", sql.VarChar(25), params.cccd)
    .input("stt", sql.Int, params.stt || 0)
    .input("name", sql.NVarChar(160), (params.studentName || "").slice(0, 160))
    .input("act", sql.VarChar(40), params.actionType.slice(0, 40))
    .input("det", sql.NVarChar(500), (params.detail || "").slice(0, 500))
    .input("delta", sql.BigInt, params.feeDelta || 0)
    .input(
      "actor",
      sql.NVarChar(120),
      (params.actor || "Hệ thống").slice(0, 120)
    )
    .query(`
      INSERT INTO dbo.graduation_checkin_logs
        (exam_date, cccd, stt, student_name, action_type, detail, fee_delta, actor)
      VALUES
        (@ed, @cccd, @stt, @name, @act, @det, @delta, @actor)
    `)
    .catch(() => null);
}

function resolvePortraitUrlQuick(params: {
  cccd: string;
  maDk: string;
  fptMaDk: string;
  maKhoa: string;
  nasFolderCode: string;
}): { hasPhoto: boolean; photoUrl: string | null } {
  const manualDir = path.join(
    process.cwd(),
    "public",
    "uploads",
    MANUAL_PHOTO_FOLDER
  );
  if (fs.existsSync(manualDir)) {
    for (const k of [params.cccd, params.fptMaDk, params.maDk]) {
      const safe = String(k || "")
        .trim()
        .replace(/[^a-zA-Z0-9._-]/g, "_");
      if (!safe) continue;
      const p = path.join(manualDir, `${safe}.jpg`);
      if (fs.existsSync(p)) {
        return {
          hasPhoto: true,
          photoUrl: `/api/graduation/minutes/photo?cccd=${encodeURIComponent(
            params.cccd
          )}&maDk=${encodeURIComponent(params.fptMaDk || params.maDk)}`,
        };
      }
    }
  }

  const folders = [
    params.nasFolderCode,
    ...(params.maKhoa ? getNasFolderCandidates(params.maKhoa) : []),
    "HINHHV_FALLBACK",
  ];
  const keys = [params.fptMaDk, params.maDk, params.cccd];
  for (const f of folders) {
    const cleanF = String(f || "").trim();
    if (!cleanF) continue;
    for (const k of keys) {
      const cleanK = String(k || "").trim();
      if (!cleanK) continue;
      for (const variant of [cleanK, cleanK.toUpperCase()]) {
        const p = getCachedJpgPath(cleanF, variant);
        if (fs.existsSync(p)) {
          return {
            hasPhoto: true,
            photoUrl: `/api/graduation/minutes/photo?cccd=${encodeURIComponent(
              params.cccd
            )}&maDk=${encodeURIComponent(variant)}&folder=${encodeURIComponent(
              cleanF
            )}`,
          };
        }
      }
    }
  }

  return { hasPhoto: false, photoUrl: null };
}

async function listGraduationExamDateOptionsSql(
  shPool: sql.ConnectionPool
): Promise<GraduationExamDateOption[]> {
  const [schedRes, stuRes, chkRes] = await Promise.all([
    shPool
      .request()
      .query(
        `SELECT exam_date, ISNULL(title, N'') AS title FROM dbo.exam_schedules WHERE type = 'TN' ORDER BY exam_date DESC`
      )
      .catch(() => ({ recordset: [] as any[] })),
    shPool.request().query(`
      SELECT LTRIM(RTRIM(ISNULL(exam_date, ''))) AS exam_date,
             ISNULL(hang, '') AS hang,
             ISNULL(school, N'Đại Phát') AS school
      FROM dbo.graduation_students
      WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) <> ''
    `),
    shPool.request().query(`
      SELECT exam_date, COUNT(*) AS cnt
      FROM dbo.graduation_checkin_records
      WHERE checked_in = 1
      GROUP BY exam_date
    `),
  ]);

  const map = new Map<
    string,
    { title: string; studentCount: number; checkedInCount: number }
  >();

  for (const r of schedRes.recordset) {
    const iso = toIsoYmd(String(r.exam_date || ""), true);
    if (!iso) continue;
    map.set(iso, {
      title: String(r.title || "").trim(),
      studentCount: 0,
      checkedInCount: 0,
    });
  }

  for (const r of stuRes.recordset) {
    if (isMotoGraduationClass(r.hang, "")) continue;
    if (isTienThanhGraduationCenter(r.school, "")) continue;
    const iso = toIsoYmd(String(r.exam_date || ""), true) || String(r.exam_date || "").trim();
    if (!iso) continue;
    const prev = map.get(iso) || {
      title: "",
      studentCount: 0,
      checkedInCount: 0,
    };
    prev.studentCount += 1;
    map.set(iso, prev);
  }

  for (const r of chkRes.recordset) {
    const iso = toIsoYmd(String(r.exam_date || ""), true) || String(r.exam_date || "").trim();
    if (!iso) continue;
    const prev = map.get(iso);
    if (prev) {
      prev.checkedInCount = Number(r.cnt) || 0;
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([isoDate, info]) => ({
      isoDate,
      displayDate: toDmyDash(isoDate, true) || isoDate,
      title: info.title || `Kỳ Tốt nghiệp ${toDmyDash(isoDate, true) || isoDate}`,
      studentCount: info.studentCount,
      checkedInCount: info.checkedInCount,
    }));
}

function pickActiveExamDateIso(
  requestedDate: string | undefined,
  options: GraduationExamDateOption[]
): string {
  if (requestedDate) {
    const clean = toIsoYmd(requestedDate, true) || requestedDate.trim();
    if (clean) return clean;
  }
  const todayIso = getTodayIsoVn();
  const exactToday = options.find((o) => o.isoDate === todayIso && o.studentCount > 0);
  if (exactToday) return exactToday.isoDate;

  const withStudents = options.filter((o) => o.studentCount > 0);
  if (withStudents.length > 0) {
    // Chọn kỳ gần ngày hôm nay nhất (ưu tiên kỳ sắp tới hoặc vừa diễn ra)
    const upcoming = [...withStudents]
      .filter((o) => o.isoDate >= todayIso)
      .sort((a, b) => a.isoDate.localeCompare(b.isoDate));
    if (upcoming.length > 0) return upcoming[0].isoDate;
    return withStudents[0].isoDate;
  }

  return options[0]?.isoDate || todayIso;
}

async function loadDaiPhatOtoGraduationRosterForDate(params: {
  shPool: sql.ConnectionPool;
  examDateIso: string;
  feeConfig: GraduationFeeConfig;
}): Promise<GraduationCheckinStudentDto[]> {
  const { shPool, examDateIso, feeConfig } = params;
  if (!examDateIso) return [];

  // Đảm bảo STT (1..N) và cột mở rộng trên graduation_students luôn đầy đủ
  await ensureGraduationStudentColumns(shPool);
  await resequenceGraduationExamDateSttInternal(shPool, examDateIso, false);

  const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
    /[^a-zA-Z0-9_]/g,
    ""
  );
  const dpPool = await getDbConnection(defaultDb);
  const dmyDash = toDmyDash(examDateIso, true) || examDateIso;

  const [gradRes, chkRes, tcMapRes, vrRes] = await Promise.all([
    shPool
      .request()
      .input("iso", sql.VarChar(30), examDateIso)
      .input("dmy", sql.VarChar(30), dmyDash)
      .query(`
        SELECT
          g.id,
          LTRIM(RTRIM(ISNULL(g.cccd, ''))) AS cccd,
          TRY_CAST(LTRIM(RTRIM(g.stt)) AS INT) AS stt_num,
          LTRIM(RTRIM(ISNULL(g.sbd, ''))) AS sbd,
          LTRIM(RTRIM(ISNULL(g.name, N''))) AS name,
          LTRIM(RTRIM(ISNULL(g.dob, ''))) AS dob,
          ISNULL(NULLIF(LTRIM(RTRIM(g.school)), N''), ISNULL(hv.TrungTam, N'Đại Phát')) AS school,
          ISNULL(NULLIF(LTRIM(RTRIM(g.hang)), ''), ISNULL(hv.Hang, 'B')) AS hang,
          ISNULL(g.is_retake, 0) AS is_retake,
          LTRIM(RTRIM(ISNULL(g.candidate_type, ''))) AS candidate_type,
          ISNULL(g.has_5_pdf_lt, 0) AS has_5_pdf_lt,
          ISNULL(g.has_file_dat, 0) AS has_file_dat,
          ISNULL(g.has_file_mp, 0) AS has_file_mp,
          ISNULL(g.has_xang_dau, 0) AS has_xang_dau,
          LTRIM(RTRIM(ISNULL(g.file_completion_date, ''))) AS file_completion_date,
          LTRIM(RTRIM(ISNULL(g.kq_final, N''))) AS kq_final,
          COALESCE(NULLIF(LTRIM(RTRIM(g.ma_dk)), N''), hv.MaDK, N'') AS ma_dk,
          COALESCE(NULLIF(LTRIM(RTRIM(g.ma_khoa)), N''), hv.MaKhoa, N'') AS ma_khoa,
          COALESCE(NULLIF(LTRIM(RTRIM(g.ten_khoa)), N''), hv.TenKhoa, N'') AS ten_khoa,
          COALESCE(NULLIF(LTRIM(RTRIM(g.nguoi_phu_trach)), N''), hv.GiaoVien, N'') AS giao_vien
        FROM dbo.graduation_students g
        OUTER APPLY (
          SELECT TOP 1
            LTRIM(RTRIM(ISNULL(h.MaDK, N''))) AS MaDK,
            LTRIM(RTRIM(ISNULL(k.MaKhoa, h.MaKhoa))) AS MaKhoa,
            ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(ISNULL(k.MaKhoa, h.MaKhoa)))) AS TenKhoa,
            ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), ISNULL(LTRIM(RTRIM(h.HangDangKy)), N'')) AS Hang,
            ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), ISNULL(NULLIF(LTRIM(RTRIM(h.TrungTamDangKy)), N''), N'Đại Phát')) AS TrungTam,
            LTRIM(RTRIM(ISNULL(h.GiaoVien, N''))) AS GiaoVien
          FROM ${defaultDb}.dbo.App_HocVien_V2 h
          LEFT JOIN ${defaultDb}.dbo.App_Khoa k
            ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
            OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          WHERE LTRIM(RTRIM(h.CCCD)) = LTRIM(RTRIM(g.cccd))
             OR (NULLIF(LTRIM(RTRIM(g.ma_dk)), N'') IS NOT NULL AND LTRIM(RTRIM(h.MaDK)) = LTRIM(RTRIM(g.ma_dk)))
          ORDER BY
            CASE WHEN NULLIF(LTRIM(RTRIM(g.ma_dk)), N'') IS NOT NULL AND LTRIM(RTRIM(h.MaDK)) = LTRIM(RTRIM(g.ma_dk)) THEN 0 ELSE 1 END ASC,
            CASE WHEN NULLIF(LTRIM(RTRIM(g.ma_khoa)), N'') IS NOT NULL AND LTRIM(RTRIM(ISNULL(k.MaKhoa, h.MaKhoa))) = LTRIM(RTRIM(g.ma_khoa)) THEN 0 ELSE 1 END ASC,
            CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(k.Hang, ISNULL(h.HangDangKy, N''))))) NOT LIKE 'A%' THEN 0 ELSE 1 END ASC,
            h.NgayNhap DESC,
            h.MaDK DESC
        ) hv
        WHERE LTRIM(RTRIM(ISNULL(g.exam_date, ''))) IN (@iso, @dmy)
        ORDER BY
          CASE WHEN TRY_CAST(LTRIM(RTRIM(g.stt)) AS INT) > 0 THEN 0 ELSE 1 END ASC,
          TRY_CAST(LTRIM(RTRIM(g.stt)) AS INT) ASC,
          g.name ASC,
          g.id ASC
      `),
    shPool
      .request()
      .input("ed", sql.VarChar(20), examDateIso)
      .query(
        `SELECT * FROM dbo.graduation_checkin_records WHERE exam_date = @ed`
      ),
    dpPool
      .request()
      .query(`
        IF OBJECT_ID('dbo.App_TrainingCard_StudentMap', 'U') IS NOT NULL
          SELECT
            LTRIM(RTRIM(ISNULL(NasFolderCode, N''))) AS NasFolderCode,
            LTRIM(RTRIM(ISNULL(MaDK, N''))) AS MaDK,
            LTRIM(RTRIM(ISNULL(CCCD, N''))) AS CCCD
          FROM dbo.App_TrainingCard_StudentMap
        ELSE
          SELECT N'' AS NasFolderCode, N'' AS MaDK, N'' AS CCCD WHERE 1 = 0
      `)
      .catch(() => ({ recordset: [] as any[] })),
    shPool
      .request()
      .query(`
        IF OBJECT_ID('dbo.absent_records_inventory', 'U') IS NOT NULL
          SELECT
            LTRIM(RTRIM(ISNULL(cccd, ''))) AS cccd,
            LTRIM(RTRIM(ISNULL(result, N''))) AS result
          FROM dbo.absent_records_inventory
          WHERE type = 'TN'
          ORDER BY id DESC
        ELSE
          SELECT '' AS cccd, N'' AS result WHERE 1 = 0
      `)
      .catch(() => ({ recordset: [] as any[] })),
  ]);

  const vrByCccd = new Map<string, string>();
  for (const r of vrRes.recordset) {
    const rawC = String(r.cccd || "").trim();
    const resVal = String(r.result || "").trim();
    if (!rawC || !resVal) continue;
    const stdC = standardizeGradCccd(rawC);
    if (stdC && !vrByCccd.has(stdC)) vrByCccd.set(stdC, resVal);
    if (!vrByCccd.has(rawC)) vrByCccd.set(rawC, resVal);
  }

  const chkByCccd = new Map<string, any>();
  for (const r of chkRes.recordset) {
    const c = standardizeGradCccd(r.cccd);
    if (c) chkByCccd.set(c, r);
    const rawC = String(r.cccd || "").trim();
    if (rawC && !chkByCccd.has(rawC)) chkByCccd.set(rawC, r);
  }

  const tcByCccd = new Map<string, { folder: string; maDk: string }>();
  const tcByMaDk = new Map<string, { folder: string; maDk: string }>();
  for (const row of tcMapRes.recordset) {
    const folder = String(row.NasFolderCode || "").trim();
    const mdk = String(row.MaDK || "").trim();
    const cccd = String(row.CCCD || "").trim();
    if (!folder || !mdk) continue;
    if (cccd) tcByCccd.set(cccd, { folder, maDk: mdk });
    tcByMaDk.set(mdk.toUpperCase(), { folder, maDk: mdk });
  }

  const out: GraduationCheckinStudentDto[] = [];
  let seqFallback = 1;

  for (const r of gradRes.recordset) {
    const hang = String(r.hang || "B").trim();
    const maKhoa = String(r.ma_khoa || "").trim();
    const school = String(r.school || "Đại Phát").trim();

    // QUY TẮC 1: Chỉ học viên Ô tô của Trung tâm Đại Phát
    if (isMotoGraduationClass(hang, maKhoa)) continue;
    if (isTienThanhGraduationCenter(school, maKhoa)) continue;

    const rawCccd = String(r.cccd || "").trim();
    const cccd = standardizeGradCccd(rawCccd) || rawCccd;
    if (!cccd) continue;

    const stt =
      Number(r.stt_num) > 0 ? Number(r.stt_num) : seqFallback;
    seqFallback = Math.max(seqFallback + 1, stt + 1);

    const maDk = String(r.ma_dk || "").trim();
    const mapped =
      tcByCccd.get(rawCccd) ||
      tcByCccd.get(cccd) ||
      (maDk ? tcByMaDk.get(maDk.toUpperCase()) : undefined);
    const fptMaDk = mapped?.maDk || maDk;
    const nasFolderCode =
      mapped?.folder || (maKhoa ? extractBaseNasCourseCode(maKhoa) : "");

    const portrait = resolvePortraitUrlQuick({
      cccd: rawCccd || cccd,
      maDk,
      fptMaDk,
      maKhoa,
      nasFolderCode,
    });

    const isRetake = Boolean(r.is_retake);
    const prevVrResult =
      vrByCccd.get(cccd) || vrByCccd.get(rawCccd) || "";
    const candidateType = resolveGraduationCandidateType(
      isRetake,
      prevVrResult,
      String(r.kq_final || ""),
      r.candidate_type
    );
    const elig = evaluateGraduationEligibility(
      {
        hang,
        khoa: maKhoa,
        has_5_pdf_lt: r.has_5_pdf_lt,
        has_file_dat: r.has_file_dat,
        has_file_mp: r.has_file_mp,
        has_xang_dau: r.has_xang_dau,
        file_completion_date: r.file_completion_date,
        exam_date: examDateIso,
      },
      examDateIso
    );

    const suggestedFee = resolveSuggestedGraduationFee(
      candidateType,
      feeConfig
    );

    const chk = chkByCccd.get(cccd) || chkByCccd.get(rawCccd) || null;
    const checkedIn = Boolean(chk?.checked_in);
    const rawApprove = String(chk?.approve_status || "NONE").toUpperCase();
    const approveStatus: GraduationApproveStatus =
      rawApprove === "APPROVED"
        ? "APPROVED"
        : rawApprove === "ERROR"
          ? "ERROR"
          : checkedIn || rawApprove === "PENDING"
            ? "PENDING"
            : "NONE";

    const rawPay = String(
      chk?.payment_method ||
        (suggestedFee === 0 ? "EXEMPT" : feeConfig.defaultPaymentMethod)
    ).toUpperCase();
    const paymentMethod: GraduationPaymentMethod =
      rawPay === "TRANSFER"
        ? "TRANSFER"
        : rawPay === "EXEMPT"
          ? "EXEMPT"
          : "CASH";

    out.push({
      cccd: rawCccd || cccd,
      stt,
      sttPadded: String(stt).padStart(3, "0"),
      sbd: String(r.sbd || "").trim(),
      maDk: fptMaDk || maDk,
      name: String(r.name || "").trim(),
      dob: toDmyDash(r.dob || "", true) || String(r.dob || ""),
      hang,
      displayHang: normalizeDisplayHangForMinutes(hang, maKhoa),
      maKhoa,
      tenKhoa: String(r.ten_khoa || maKhoa || "").trim(),
      gv: String(r.giao_vien || "").trim(),
      isRetake,
      candidateType,
      prevVrResult,
      examDateIso,
      examDateDisplay: dmyDash,
      has5PdfLt: Boolean(r.has_5_pdf_lt),
      hasFileDat: Boolean(r.has_file_dat),
      hasFileMp: Boolean(r.has_file_mp),
      hasXangDau: Boolean(r.has_xang_dau),
      isEligible: elig.isEligible,
      missingReasons: elig.missingReasons,
      hasPhoto: portrait.hasPhoto,
      photoUrl: portrait.photoUrl,
      kqFinal: String(r.kq_final || "").trim(),
      checkedIn,
      checkinTime: formatDateTimeVN(chk?.checkin_time, dmyDash),
      approveStatus,
      approveTime: formatDateTimeVN(chk?.approve_time, dmyDash),
      approvedBy: String(chk?.approved_by || ""),
      errorNote: String(chk?.error_note || ""),
      luatChecked: Boolean(chk?.luat_checked),
      luatTime: formatDateTimeVN(chk?.luat_time, dmyDash),
      hinhChecked: Boolean(chk?.hinh_checked),
      hinhTime: formatDateTimeVN(chk?.hinh_time, dmyDash),
      billNo: String(chk?.bill_no || ""),
      feeAmount:
        chk && chk.bill_no
          ? Math.max(0, Number(chk.fee_amount) || 0)
          : suggestedFee,
      suggestedFeeAmount: suggestedFee,
      paymentMethod,
      billNote: String(chk?.bill_note || ""),
      billPrintedCount: Number(chk?.bill_printed_count) || 0,
      billPrintedAt: chk?.bill_printed_at
        ? formatDateTimeVN(chk.bill_printed_at)
        : "",
      cashierBy: String(chk?.cashier_by || ""),
      billCancelled: Boolean(chk?.bill_cancelled),
    });
  }

  out.sort((a, b) => a.stt - b.stt);
  return out;
}

function computeGraduationCheckinStats(
  students: GraduationCheckinStudentDto[]
): GraduationCheckinStatsDto {
  let checkedInCount = 0;
  let pendingApproveCount = 0;
  let approvedCount = 0;
  let errorCount = 0;
  let luatCount = 0;
  let hinhCount = 0;
  let bothParallelCount = 0;
  let activeBillsCount = 0;
  let cancelledBillsCount = 0;
  let totalRevenue = 0;
  let cashRevenue = 0;
  let transferRevenue = 0;
  let exemptCount = 0;

  for (const s of students) {
    if (s.checkedIn) checkedInCount += 1;
    if (s.approveStatus === "PENDING") pendingApproveCount += 1;
    else if (s.approveStatus === "APPROVED") approvedCount += 1;
    else if (s.approveStatus === "ERROR") errorCount += 1;

    if (s.luatChecked) luatCount += 1;
    if (s.hinhChecked) hinhCount += 1;
    if (s.luatChecked && s.hinhChecked) bothParallelCount += 1;

    if (s.billNo) {
      if (s.billCancelled) {
        cancelledBillsCount += 1;
      } else {
        activeBillsCount += 1;
        if (s.paymentMethod === "EXEMPT" || s.feeAmount <= 0) {
          exemptCount += 1;
        } else {
          totalRevenue += s.feeAmount;
          if (s.paymentMethod === "TRANSFER") {
            transferRevenue += s.feeAmount;
          } else {
            cashRevenue += s.feeAmount;
          }
        }
      }
    }
  }

  return {
    totalStudents: students.length,
    checkedInCount,
    pendingApproveCount,
    approvedCount,
    errorCount,
    absentCount: Math.max(0, students.length - checkedInCount),
    luatCount,
    hinhCount,
    bothParallelCount,
    activeBillsCount,
    cancelledBillsCount,
    totalRevenue,
    cashRevenue,
    transferRevenue,
    exemptCount,
  };
}

export async function getGraduationCheckinSnapshot(params?: {
  examDate?: string;
}): Promise<GraduationCheckinSnapshotDto> {
  const shPool = await ensureGraduationCheckinSchema();
  const [feeConfig, examDateOptions] = await Promise.all([
    getGraduationFeeConfigSql(shPool),
    listGraduationExamDateOptionsSql(shPool),
  ]);

  const activeExamDateIso = pickActiveExamDateIso(
    params?.examDate,
    examDateOptions
  );
  const activeExamDateDisplay =
    toDmyDash(activeExamDateIso, true) || activeExamDateIso;

  const [students, logsRes] = await Promise.all([
    loadDaiPhatOtoGraduationRosterForDate({
      shPool,
      examDateIso: activeExamDateIso,
      feeConfig,
    }),
    shPool
      .request()
      .input("ed", sql.VarChar(20), activeExamDateIso)
      .query(`
        SELECT TOP 80
          id, exam_date, cccd, stt, ISNULL(student_name, N'') AS student_name,
          action_type, ISNULL(detail, N'') AS detail, ISNULL(fee_delta, 0) AS fee_delta,
          ISNULL(actor, N'') AS actor, created_at
        FROM dbo.graduation_checkin_logs
        WHERE exam_date = @ed
        ORDER BY id DESC
      `),
  ]);

  const stats = computeGraduationCheckinStats(students);
  const recentLogs: GraduationCheckinLogDto[] = logsRes.recordset.map(
    (r: any) => ({
      id: Number(r.id),
      examDateIso: String(r.exam_date || ""),
      cccd: String(r.cccd || ""),
      stt: Number(r.stt) || 0,
      studentName: String(r.student_name || ""),
      actionType: String(r.action_type || ""),
      detail: String(r.detail || ""),
      feeDelta: Number(r.fee_delta) || 0,
      actor: String(r.actor || ""),
      createdAtDisplay: formatDateTimeVN(r.created_at),
    })
  );

  // Cập nhật lại số lượng chính xác trên dropdown option của kỳ đang active
  const updatedOptions = examDateOptions.some(
    (o) => o.isoDate === activeExamDateIso
  )
    ? examDateOptions.map((o) =>
        o.isoDate === activeExamDateIso
          ? {
              ...o,
              studentCount: students.length,
              checkedInCount: stats.checkedInCount,
            }
          : o
      )
    : [
        {
          isoDate: activeExamDateIso,
          displayDate: activeExamDateDisplay,
          title: `Kỳ Tốt nghiệp ${activeExamDateDisplay}`,
          studentCount: students.length,
          checkedInCount: stats.checkedInCount,
        },
        ...examDateOptions,
      ];

  return {
    status: "success",
    activeExamDateIso,
    activeExamDateDisplay,
    updatedAt: new Date().toISOString(),
    feeConfig,
    examDateOptions: updatedOptions,
    students,
    stats,
    recentLogs,
  };
}

/**
 * Sinh mã biên lai tuần tự trong ngày thi: TN-YYYYMMDD-0001
 */
async function generateNextGraduationBillNo(
  pool: sql.ConnectionPool,
  examDateIso: string,
  stt: number
): Promise<string> {
  const compactDate = examDateIso.replace(/\D/g, "").slice(0, 8) || "20260101";
  const cntRes = await pool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .query(`
      SELECT COUNT(*) AS cnt
      FROM dbo.graduation_checkin_records
      WHERE exam_date = @ed AND ISNULL(bill_no, '') <> ''
    `);
  const nextSeq = (Number(cntRes.recordset[0]?.cnt) || 0) + 1;
  return `TN-${compactDate}-${String(stt).padStart(3, "0")}-${String(nextSeq).padStart(3, "0")}`;
}

/**
 * Giải mã đa định dạng từ Súng QR CCCD gắn chip, QR trên Tờ Bill, hoặc gõ STT / 4 số cuối CCCD / Họ tên
 * Ưu tiên khớp STT khi gõ số ngắn (1-3 chữ số) để dò nhanh theo đúng quy tắc dò STT thay SBD!
 */
function matchGraduationCandidates(
  rawInput: string,
  students: GraduationCheckinStudentDto[]
): GraduationCheckinStudentDto[] {
  const raw = rawInput.trim();
  if (!raw || students.length === 0) return [];

  const byExactCccd = new Map<string, GraduationCheckinStudentDto>();
  const byStrippedCccd = new Map<string, GraduationCheckinStudentDto>();
  const byStt = new Map<number, GraduationCheckinStudentDto>();

  for (const s of students) {
    const std = standardizeGradCccd(s.cccd);
    if (std) {
      byExactCccd.set(std, s);
      const nz = stripLeadingZeros(std);
      if (nz) byStrippedCccd.set(nz, s);
    }
    byExactCccd.set(s.cccd, s);
    if (s.stt > 0) byStt.set(s.stt, s);
  }

  // 1. Mã QR trên Tờ Bill Tốt nghiệp: "BILL-TN|examDate|cccd|stt" hoặc "TN|cccd|stt"
  if (/^(?:BILL-TN|TN)\|/i.test(raw)) {
    const parts = raw.split("|").map((x) => x.trim());
    for (const p of parts) {
      const c12 = standardizeGradCccd(p);
      if (c12.length >= 9 && byExactCccd.has(c12)) {
        return [byExactCccd.get(c12)!];
      }
    }
    const lastNum = parseInt(parts[parts.length - 1] || "", 10);
    if (Number.isFinite(lastNum) && byStt.has(lastNum)) {
      return [byStt.get(lastNum)!];
    }
  }

  // 2. Mã QR thẻ CCCD gắn chip (có dấu '|', '\', '¦' hoặc bị dính liền chuỗi 12 số 0xxxxxxxxxxx + CMND cũ + Họ tên)
  if (/[|\\¦]/.test(raw) || raw.length >= 22) {
    const firstTokenDigits = (raw.split(/[|\\¦]/)[0] || "").replace(/\D/g, "");
    if (firstTokenDigits.length >= 9 && firstTokenDigits.length <= 12) {
      const std = standardizeGradCccd(firstTokenDigits);
      const hit =
        byExactCccd.get(std) || byStrippedCccd.get(stripLeadingZeros(std));
      if (hit) return [hit];
    }

    // Quét mọi cụm 12 chữ số bắt đầu bằng số 0 trong chuỗi QR bị mất dấu phân cách
    for (const m of raw.matchAll(/0\d{11}/g)) {
      const cand = m[0];
      const hit =
        byExactCccd.get(cand) || byStrippedCccd.get(stripLeadingZeros(cand));
      if (hit) return [hit];
    }
  }

  // 3. Tiền tố tường minh "STT 12", "#12"
  const explicitStt = raw.match(/^(?:stt|#)\s*:?\s*(\d{1,4})$/i);
  if (explicitStt) {
    const n = parseInt(explicitStt[1], 10);
    return byStt.has(n) ? [byStt.get(n)!] : [];
  }

  // 4. Chuỗi hoàn toàn là chữ số
  if (/^\d+$/.test(raw)) {
    // 4a. CCCD 11-12 số hoặc CMND 9 số
    if (raw.length >= 9) {
      const std = standardizeGradCccd(raw);
      const hit =
        byExactCccd.get(std) || byStrippedCccd.get(stripLeadingZeros(std));
      if (hit) return [hit];
    }

    // 4b. Gõ số ngắn 1..3 chữ số -> ƯU TIÊN DÒ CHÍNH XÁC STT (thay cho SBD)
    const numVal = parseInt(raw, 10);
    if (raw.length <= 3 && Number.isFinite(numVal) && byStt.has(numVal)) {
      return [byStt.get(numVal)!];
    }

    // 4c. 4 chữ số: kiểm tra STT trước (nếu kỳ thi > 999 HV), sau đó dò 4 số cuối CCCD
    if (raw.length === 4) {
      if (byStt.has(numVal)) return [byStt.get(numVal)!];
      const tailHits = students.filter((s) => s.cccd.endsWith(raw));
      if (tailHits.length > 0) return tailHits;
    }

    // Fallback khớp đuôi CCCD (>= 4 số)
    if (raw.length >= 4) {
      const tailHits = students.filter((s) => s.cccd.endsWith(raw));
      if (tailHits.length > 0) return tailHits;
    }
  }

  // 5. Dò theo Mã ĐK hoặc Họ và tên không dấu
  const normQ = removeViAccents(raw);
  if (normQ.length >= 2) {
    const exactMaDk = students.filter(
      (s) => s.maDk && s.maDk.toLowerCase() === raw.toLowerCase()
    );
    if (exactMaDk.length === 1) return exactMaDk;

    return students.filter(
      (s) =>
        removeViAccents(s.name).includes(normQ) ||
        (s.maDk && s.maDk.toLowerCase().includes(raw.toLowerCase()))
    );
  }

  return [];
}

/**
 * Quét CCCD / STT tại Máy Quét Check-in Tốt Nghiệp:
 * - Nếu học viên chưa Check-in: Ghi nhận Check-in + Tạo Biên lai thu tiền ngay + trả về shouldAutoPrintBill = true!
 * - Nếu học viên đã Check-in & có Bill rồi: KHÔNG cộng tiền trùng, trả về outcome = ALREADY_CHECKED_IN (có thể bấm F4 In lại Bill).
 */
export async function scanAndIssueGraduationBillSql(params: {
  examDate?: string;
  rawInput: string;
  overrideFeeAmount?: number | null;
  paymentMethod?: GraduationPaymentMethod;
  billNote?: string;
  autoMarkParallelPart?: GraduationParallelPart | null;
  autoApprove?: boolean;
  actor?: string;
}): Promise<GraduationScanResponseDto> {
  const raw = String(params.rawInput || "").trim();
  if (!raw) {
    return {
      status: "error",
      outcome: "NOT_FOUND",
      shouldAutoPrintBill: false,
      message: "Vui lòng quét mã QR CCCD hoặc nhập số STT / CCCD học viên.",
    };
  }

  const shPool = await ensureGraduationCheckinSchema();
  const [feeConfig, options] = await Promise.all([
    getGraduationFeeConfigSql(shPool),
    listGraduationExamDateOptionsSql(shPool),
  ]);
  const examDateIso = pickActiveExamDateIso(params.examDate, options);
  const students = await loadDaiPhatOtoGraduationRosterForDate({
    shPool,
    examDateIso,
    feeConfig,
  });

  if (students.length === 0) {
    return {
      status: "error",
      outcome: "NOT_FOUND",
      shouldAutoPrintBill: false,
      message: `Kỳ thi Tốt nghiệp ${toDmyDash(examDateIso) || examDateIso} hiện chưa có danh sách học viên Ô tô Đại Phát.`,
    };
  }

  const matches = matchGraduationCandidates(raw, students);
  if (matches.length === 0) {
    return {
      status: "error",
      outcome: "NOT_FOUND",
      shouldAutoPrintBill: false,
      message: `Không tìm thấy học viên Ô tô Đại Phát khớp với "${raw.slice(0, 32)}" trong kỳ thi ${toDmyDash(examDateIso) || examDateIso}.`,
    };
  }

  if (matches.length > 1) {
    return {
      status: "success",
      outcome: "AMBIGUOUS",
      shouldAutoPrintBill: false,
      message: `Tìm thấy ${matches.length} học viên trùng thông tin. Vui lòng chọn đúng STT học viên bên dưới:`,
      candidates: matches.slice(0, 10).map((s) => ({
        cccd: s.cccd,
        stt: s.stt,
        name: s.name,
        dob: s.dob,
        hang: s.displayHang,
        maKhoa: s.maKhoa,
        checkedIn: s.checkedIn,
      })),
    };
  }

  const target = matches[0];
  const actor = params.actor || "Thu ngân / Máy quét";
  const nowHms = nowVnTimeHms();

  // Nếu học viên đã Check-in và đã có Bill đang hiệu lực -> Không tính tiền lần 2!
  if (target.checkedIn && target.billNo && !target.billCancelled) {
    // Nếu có truyền autoMarkParallelPart (trường hợp quét xác nhận thêm ở phòng Luật hoặc sân Hình song song)
    if (params.autoMarkParallelPart) {
      await toggleGraduationParallelPartSql({
        examDate: examDateIso,
        cccd: target.cccd,
        part: params.autoMarkParallelPart,
        checked: true,
        actor,
      });
      const refreshedList = await loadDaiPhatOtoGraduationRosterForDate({
        shPool,
        examDateIso,
        feeConfig,
      });
      const refreshed =
        refreshedList.find((x) => x.cccd === target.cccd) || target;
      return {
        status: "success",
        outcome: "ALREADY_CHECKED_IN",
        shouldAutoPrintBill: false,
        student: refreshed,
        message: `Đã ghi nhận phần thi ${params.autoMarkParallelPart === "LUAT" ? "LUẬT" : "HÌNH"} cho STT #${refreshed.stt} — ${refreshed.name} (Đã đóng phí ở Bill ${refreshed.billNo}).`,
      };
    }

    return {
      status: "success",
      outcome: "ALREADY_CHECKED_IN",
      shouldAutoPrintBill: false,
      student: target,
      message: `STT #${target.stt} (${target.name}) ĐÃ CHECK-IN & THU PHÍ lúc ${target.checkinTime} — Số Bill: ${target.billNo}. Nhấn [F4 / In lại Bill] nếu cần in bản sao.`,
    };
  }

  const hasManualOverride =
    typeof params.overrideFeeAmount === "number" &&
    Number.isFinite(params.overrideFeeAmount) &&
    params.overrideFeeAmount >= 0;
  const effectiveFee =
    params.paymentMethod === "EXEMPT"
      ? 0
      : hasManualOverride
        ? Math.round(params.overrideFeeAmount!)
        : target.suggestedFeeAmount;
  const payMethod: GraduationPaymentMethod =
    effectiveFee === 0
      ? "EXEMPT"
      : params.paymentMethod || feeConfig.defaultPaymentMethod;

  const billNo = await generateNextGraduationBillNo(
    shPool,
    examDateIso,
    target.stt
  );
  const approveStat: GraduationApproveStatus = params.autoApprove
    ? "APPROVED"
    : "PENDING";
  const luatBit = params.autoMarkParallelPart === "LUAT" ? 1 : 0;
  const hinhBit = params.autoMarkParallelPart === "HINH" ? 1 : 0;

  await shPool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .input("cccd", sql.VarChar(25), target.cccd)
    .input("stt", sql.Int, target.stt)
    .input("name", sql.NVarChar(160), target.name.slice(0, 160))
    .input("dob", sql.VarChar(30), target.dob.slice(0, 30))
    .input("hang", sql.VarChar(25), target.displayHang.slice(0, 25))
    .input("mk", sql.NVarChar(80), target.maKhoa.slice(0, 80))
    .input("tk", sql.NVarChar(150), target.tenKhoa.slice(0, 150))
    .input("gv", sql.NVarChar(150), target.gv.slice(0, 150))
    .input("retake", sql.Bit, target.isRetake ? 1 : 0)
    .input("ctime", sql.VarChar(30), nowHms)
    .input("astat", sql.VarChar(20), approveStat)
    .input("atime", sql.VarChar(30), params.autoApprove ? nowHms : "")
    .input("aby", sql.NVarChar(120), params.autoApprove ? actor : "")
    .input("lbit", sql.Bit, luatBit)
    .input("ltime", sql.VarChar(30), luatBit ? nowHms : "")
    .input("hbit", sql.Bit, hinhBit)
    .input("htime", sql.VarChar(30), hinhBit ? nowHms : "")
    .input("bno", sql.VarChar(50), billNo)
    .input("fee", sql.BigInt, effectiveFee)
    .input("pm", sql.VarChar(20), payMethod)
    .input("bnote", sql.NVarChar(300), String(params.billNote || "").slice(0, 300))
    .input("cashier", sql.NVarChar(120), actor.slice(0, 120))
    .query(`
      MERGE dbo.graduation_checkin_records AS t
      USING (SELECT @ed AS exam_date, @cccd AS cccd) AS s
      ON t.exam_date = s.exam_date AND t.cccd = s.cccd
      WHEN MATCHED THEN
        UPDATE SET
          stt = @stt,
          name = @name,
          dob = @dob,
          hang = @hang,
          ma_khoa = @mk,
          ten_khoa = @tk,
          gv = @gv,
          is_retake = @retake,
          checked_in = 1,
          checkin_time = @ctime,
          approve_status = CASE WHEN t.approve_status = 'APPROVED' THEN 'APPROVED' ELSE @astat END,
          approve_time = CASE WHEN t.approve_status = 'APPROVED' THEN t.approve_time ELSE @atime END,
          approved_by = CASE WHEN t.approve_status = 'APPROVED' THEN t.approved_by ELSE @aby END,
          luat_checked = CASE WHEN @lbit = 1 THEN 1 ELSE t.luat_checked END,
          luat_time = CASE WHEN @lbit = 1 AND ISNULL(t.luat_time, '') = '' THEN @ltime ELSE t.luat_time END,
          hinh_checked = CASE WHEN @hbit = 1 THEN 1 ELSE t.hinh_checked END,
          hinh_time = CASE WHEN @hbit = 1 AND ISNULL(t.hinh_time, '') = '' THEN @htime ELSE t.hinh_time END,
          bill_no = @bno,
          fee_amount = @fee,
          payment_method = @pm,
          bill_note = @bnote,
          bill_printed_count = 1,
          bill_printed_at = GETDATE(),
          cashier_by = @cashier,
          bill_cancelled = 0,
          updated_at = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (
          exam_date, cccd, stt, name, dob, hang, ma_khoa, ten_khoa, gv, is_retake,
          checked_in, checkin_time, approve_status, approve_time, approved_by,
          luat_checked, luat_time, hinh_checked, hinh_time,
          bill_no, fee_amount, payment_method, bill_note, bill_printed_count, bill_printed_at, cashier_by, bill_cancelled
        )
        VALUES (
          @ed, @cccd, @stt, @name, @dob, @hang, @mk, @tk, @gv, @retake,
          1, @ctime, @astat, @atime, @aby,
          @lbit, @ltime, @hbit, @htime,
          @bno, @fee, @pm, @bnote, 1, GETDATE(), @cashier, 0
        );
    `);

  await appendGradCheckinLog({
    pool: shPool,
    examDateIso,
    cccd: target.cccd,
    stt: target.stt,
    studentName: target.name,
    actionType: "CHECKIN_BILL",
    detail: `Check-in & Xuất Bill ${billNo} (${new Intl.NumberFormat("vi-VN").format(effectiveFee)}đ • ${
      payMethod === "TRANSFER"
        ? "Chuyển khoản"
        : payMethod === "EXEMPT"
          ? "Miễn thu"
          : "Tiền mặt"
    })`,
    feeDelta: effectiveFee,
    actor,
  });

  broadcastGraduationCheckinUpdate({
    examDateIso,
    action: "checkin_scan",
    cccd: target.cccd,
    stt: target.stt,
  });

  const updatedStudent: GraduationCheckinStudentDto = {
    ...target,
    checkedIn: true,
    checkinTime: nowHms,
    approveStatus:
      target.approveStatus === "APPROVED" ? "APPROVED" : approveStat,
    approveTime:
      target.approveStatus === "APPROVED"
        ? target.approveTime
        : params.autoApprove
          ? nowHms
          : "",
    approvedBy:
      target.approveStatus === "APPROVED"
        ? target.approvedBy
        : params.autoApprove
          ? actor
          : "",
    luatChecked: target.luatChecked || Boolean(luatBit),
    luatTime: target.luatTime || (luatBit ? nowHms : ""),
    hinhChecked: target.hinhChecked || Boolean(hinhBit),
    hinhTime: target.hinhTime || (hinhBit ? nowHms : ""),
    billNo,
    feeAmount: effectiveFee,
    paymentMethod: payMethod,
    billNote: String(params.billNote || ""),
    billPrintedCount: 1,
    billPrintedAt: formatDateTimeVN(new Date()),
    cashierBy: actor,
    billCancelled: false,
  };

  return {
    status: "success",
    outcome: "NEW_CHECKIN",
    shouldAutoPrintBill: true,
    student: updatedStudent,
    message: `Check-in thành công STT #${target.stt} — ${target.name} • Đang in Bill ${billNo} (${new Intl.NumberFormat("vi-VN").format(effectiveFee)}đ)!`,
  };
}

/**
 * Duyệt / Báo lỗi / Hoàn tác hồ sơ trên Máy Duyệt Hồ Sơ Admin
 */
export async function updateGraduationApproveStatusSql(params: {
  examDate: string;
  cccd: string;
  newStatus: "APPROVED" | "ERROR" | "PENDING";
  errorNote?: string;
  actor?: string;
}) {
  const shPool = await ensureGraduationCheckinSchema();
  const examDateIso =
    toIsoYmd(params.examDate, true) || params.examDate.trim();
  const cccd = String(params.cccd || "").trim();
  const actor = params.actor || "Cán bộ duyệt HS";
  const nowHms = nowVnTimeHms();

  await shPool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .input("cccd", sql.VarChar(25), cccd)
    .input("st", sql.VarChar(20), params.newStatus)
    .input("tm", sql.VarChar(30), params.newStatus === "PENDING" ? "" : nowHms)
    .input("by", sql.NVarChar(120), params.newStatus === "PENDING" ? "" : actor)
    .input("note", sql.NVarChar(400), String(params.errorNote || "").slice(0, 400))
    .query(`
      IF EXISTS (SELECT 1 FROM dbo.graduation_checkin_records WHERE exam_date = @ed AND cccd = @cccd)
      BEGIN
        UPDATE dbo.graduation_checkin_records
        SET approve_status = @st,
            approve_time = @tm,
            approved_by = @by,
            error_note = CASE WHEN @st = 'ERROR' THEN @note ELSE error_note END,
            checked_in = 1,
            checkin_time = COALESCE(NULLIF(checkin_time, ''), @tm),
            updated_at = GETDATE()
        WHERE exam_date = @ed AND cccd = @cccd;
      END
      ELSE
      BEGIN
        INSERT INTO dbo.graduation_checkin_records
          (exam_date, cccd, stt, checked_in, checkin_time, approve_status, approve_time, approved_by, error_note)
        SELECT TOP 1
          @ed, @cccd, ISNULL(TRY_CAST(stt AS INT), 0), 1, @tm, @st, @tm, @by, @note
        FROM dbo.graduation_students
        WHERE LTRIM(RTRIM(cccd)) = @cccd;
      END
    `);

  const stuRow = await shPool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .input("cccd", sql.VarChar(25), cccd)
    .query(
      `SELECT TOP 1 stt, name FROM dbo.graduation_checkin_records WHERE exam_date = @ed AND cccd = @cccd`
    );
  const stt = Number(stuRow.recordset[0]?.stt) || 0;
  const studentName = String(stuRow.recordset[0]?.name || cccd);

  await appendGradCheckinLog({
    pool: shPool,
    examDateIso,
    cccd,
    stt,
    studentName,
    actionType: `APPROVE_${params.newStatus}`,
    detail:
      params.newStatus === "APPROVED"
        ? `Đã duyệt hồ sơ STT #${stt}`
        : params.newStatus === "ERROR"
          ? `Báo lỗi / thiếu hồ sơ STT #${stt}${params.errorNote ? `: ${params.errorNote}` : ""}`
          : `Đưa STT #${stt} về trạng thái Chờ duyệt`,
    actor,
  });

  broadcastGraduationCheckinUpdate({
    examDateIso,
    action: "approve_update",
    cccd,
    stt,
  });

  return { ok: true, approveTime: nowHms };
}

export async function bulkApproveGraduationRecordsSql(params: {
  examDate: string;
  cccds: string[];
  newStatus: "APPROVED" | "PENDING";
  actor?: string;
}) {
  const shPool = await ensureGraduationCheckinSchema();
  const examDateIso =
    toIsoYmd(params.examDate, true) || params.examDate.trim();
  const actor = params.actor || "Cán bộ duyệt HS";
  const nowHms = nowVnTimeHms();
  let updated = 0;

  for (const rawC of params.cccds) {
    const cccd = String(rawC || "").trim();
    if (!cccd) continue;
    const r = await shPool
      .request()
      .input("ed", sql.VarChar(20), examDateIso)
      .input("cccd", sql.VarChar(25), cccd)
      .input("st", sql.VarChar(20), params.newStatus)
      .input("tm", sql.VarChar(30), params.newStatus === "PENDING" ? "" : nowHms)
      .input("by", sql.NVarChar(120), params.newStatus === "PENDING" ? "" : actor)
      .query(`
        UPDATE dbo.graduation_checkin_records
        SET approve_status = @st,
            approve_time = @tm,
            approved_by = @by,
            updated_at = GETDATE()
        WHERE exam_date = @ed AND cccd = @cccd
      `);
    updated += r.rowsAffected?.[0] || 0;
  }

  broadcastGraduationCheckinUpdate({
    examDateIso,
    action: "bulk_approve",
  });

  return { ok: true, updated };
}

/**
 * Đánh dấu trạng thái thi SONG SONG Hình & Luật (độc lập 100%, không chặn thứ tự trước-sau)
 */
export async function toggleGraduationParallelPartSql(params: {
  examDate: string;
  cccd: string;
  part: GraduationParallelPart;
  checked: boolean;
  actor?: string;
}) {
  const shPool = await ensureGraduationCheckinSchema();
  const examDateIso =
    toIsoYmd(params.examDate, true) || params.examDate.trim();
  const cccd = String(params.cccd || "").trim();
  const nowHms = nowVnTimeHms();
  const colBit = params.part === "LUAT" ? "luat_checked" : "hinh_checked";
  const colTime = params.part === "LUAT" ? "luat_time" : "hinh_time";

  await shPool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .input("cccd", sql.VarChar(25), cccd)
    .input("b", sql.Bit, params.checked ? 1 : 0)
    .input("tm", sql.VarChar(30), params.checked ? nowHms : "")
    .query(`
      IF EXISTS (SELECT 1 FROM dbo.graduation_checkin_records WHERE exam_date = @ed AND cccd = @cccd)
      BEGIN
        UPDATE dbo.graduation_checkin_records
        SET ${colBit} = @b,
            ${colTime} = @tm,
            updated_at = GETDATE()
        WHERE exam_date = @ed AND cccd = @cccd;
      END
      ELSE
      BEGIN
        INSERT INTO dbo.graduation_checkin_records
          (exam_date, cccd, stt, checked_in, checkin_time, approve_status, ${colBit}, ${colTime})
        SELECT TOP 1
          @ed, @cccd, ISNULL(TRY_CAST(stt AS INT), 0), 1, @tm, 'PENDING', @b, @tm
        FROM dbo.graduation_students
        WHERE LTRIM(RTRIM(cccd)) = @cccd;
      END
    `);

  broadcastGraduationCheckinUpdate({
    examDateIso,
    action: "parallel_toggle",
    cccd,
  });

  return { ok: true, time: params.checked ? nowHms : "" };
}

/**
 * Ghi nhận In lại Bill (tăng số lần in để kiểm soát bản sao, KHÔNG cộng thêm tiền thu!)
 */
export async function recordGraduationBillReprintSql(params: {
  examDate: string;
  cccd: string;
  actor?: string;
}) {
  const shPool = await ensureGraduationCheckinSchema();
  const examDateIso =
    toIsoYmd(params.examDate, true) || params.examDate.trim();
  const cccd = String(params.cccd || "").trim();
  const actor = params.actor || "Thu ngân";

  const r = await shPool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .input("cccd", sql.VarChar(25), cccd)
    .query(`
      UPDATE dbo.graduation_checkin_records
      SET bill_printed_count = ISNULL(bill_printed_count, 0) + 1,
          bill_printed_at = GETDATE(),
          updated_at = GETDATE()
      OUTPUT INSERTED.stt, INSERTED.name, INSERTED.bill_no, INSERTED.bill_printed_count
      WHERE exam_date = @ed AND cccd = @cccd
    `);

  const row = r.recordset?.[0];
  if (row) {
    await appendGradCheckinLog({
      pool: shPool,
      examDateIso,
      cccd,
      stt: Number(row.stt) || 0,
      studentName: String(row.name || ""),
      actionType: "REPRINT_BILL",
      detail: `In lại bản sao Bill ${row.bill_no || ""} (Lần in thứ ${row.bill_printed_count} — Không cộng trùng doanh thu)`,
      feeDelta: 0,
      actor,
    });
  }

  broadcastGraduationCheckinUpdate({
    examDateIso,
    action: "reprint_bill",
    cccd,
  });

  return {
    ok: true,
    printedCount: Number(row?.bill_printed_count) || 1,
  };
}

/**
 * Điều chỉnh Số tiền / Phương thức thanh toán / Ghi chú hoặc Hủy Biên lai (có lưu lịch sử chênh lệch tiền)
 */
export async function updateGraduationBillDetailsSql(params: {
  examDate: string;
  cccd: string;
  feeAmount: number;
  paymentMethod: GraduationPaymentMethod;
  billNote?: string;
  billCancelled?: boolean;
  actor?: string;
}) {
  const shPool = await ensureGraduationCheckinSchema();
  const examDateIso =
    toIsoYmd(params.examDate, true) || params.examDate.trim();
  const cccd = String(params.cccd || "").trim();
  const actor = params.actor || "Kế toán / Thu ngân";

  const prevRes = await shPool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .input("cccd", sql.VarChar(25), cccd)
    .query(
      `SELECT TOP 1 stt, name, bill_no, fee_amount, bill_cancelled FROM dbo.graduation_checkin_records WHERE exam_date = @ed AND cccd = @cccd`
    );
  const prev = prevRes.recordset?.[0];
  if (!prev) {
    throw new Error("Học viên này chưa phát hành Biên lai Check-in.");
  }

  const nextCancelled = Boolean(params.billCancelled);
  const nextMethod: GraduationPaymentMethod = params.paymentMethod || "CASH";
  const nextFee =
    nextMethod === "EXEMPT"
      ? 0
      : Math.max(0, Math.round(Number(params.feeAmount) || 0));

  const oldEffective = prev.bill_cancelled ? 0 : Number(prev.fee_amount) || 0;
  const newEffective = nextCancelled ? 0 : nextFee;
  const feeDelta = newEffective - oldEffective;

  await shPool
    .request()
    .input("ed", sql.VarChar(20), examDateIso)
    .input("cccd", sql.VarChar(25), cccd)
    .input("fee", sql.BigInt, nextFee)
    .input("pm", sql.VarChar(20), nextMethod)
    .input("note", sql.NVarChar(300), String(params.billNote || "").slice(0, 300))
    .input("canc", sql.Bit, nextCancelled ? 1 : 0)
    .query(`
      UPDATE dbo.graduation_checkin_records
      SET fee_amount = @fee,
          payment_method = @pm,
          bill_note = @note,
          bill_cancelled = @canc,
          checked_in = CASE WHEN @canc = 1 THEN 0 ELSE 1 END,
          approve_status = CASE WHEN @canc = 1 THEN 'NONE' ELSE approve_status END,
          updated_at = GETDATE()
      WHERE exam_date = @ed AND cccd = @cccd
    `);

  await appendGradCheckinLog({
    pool: shPool,
    examDateIso,
    cccd,
    stt: Number(prev.stt) || 0,
    studentName: String(prev.name || ""),
    actionType: nextCancelled ? "CANCEL_BILL" : "UPDATE_BILL",
    detail: nextCancelled
      ? `Đã hủy Bill ${prev.bill_no}${params.billNote ? ` (${params.billNote})` : ""}`
      : `Cập nhật Bill ${prev.bill_no}: ${new Intl.NumberFormat("vi-VN").format(nextFee)}đ (${
          nextMethod === "TRANSFER"
            ? "Chuyển khoản"
            : nextMethod === "EXEMPT"
              ? "Miễn thu"
              : "Tiền mặt"
        })${params.billNote ? ` • ${params.billNote}` : ""}`,
    feeDelta,
    actor,
  });

  broadcastGraduationCheckinUpdate({
    examDateIso,
    action: "bill_update",
    cccd,
    stt: Number(prev.stt) || 0,
  });

  return { ok: true, feeDelta };
}
