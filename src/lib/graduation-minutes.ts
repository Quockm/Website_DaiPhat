import fs from "fs";
import path from "path";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { toDmyDash } from "@/lib/date-utils";
import {
  isMotoGraduationClass,
  isTienThanhGraduationCenter,
} from "@/lib/graduation-logic";
import { ensureGraduationStudentColumns } from "@/lib/graduation-student-schema";
import {
  convertImageBufferToJpg,
  extractBaseNasCourseCode,
  getCachedJpgPath,
  getNasFolderCandidates,
  prepareCourseTrainingCards,
} from "@/lib/training-cards";
import { readStorageFile, uploadBuffer } from "@/lib/storage";
import { withPooledNasSftp } from "@/lib/nas-explorer";
import {
  DEFAULT_THEORY_MAX_SCORES,
  normalizeDisplayHangForMinutes,
  sanitizeTheoryMaxScoreConfig,
  type TheoryMaxScoreConfig,
} from "@/lib/graduation-minutes-docx";

export type GraduationQueueState = "WAITING_QUEUE" | "SCHEDULED" | "PASSED";

export interface GraduationMinutesStudentRow {
  id: number;
  stt: number;
  dbStt: number;
  cccd: string;
  maDk: string;
  fptMaDk: string;
  nasFolderCode: string;
  hoTen: string;
  ngaySinh: string;
  hang: string;
  displayHang: string;
  maKhoa: string;
  tenKhoa: string;
  trungTam: string;
  giaoVien: string;
  sbd: string;
  examDate: string;
  examDateDmy: string;
  fileCompletionDate: string;
  kqFinal: string;
  queueState: GraduationQueueState;
  hasPhoto: boolean;
  photoSource: "MANUAL" | "NAS_CACHE" | "NONE";
  photoUrl: string | null;
}

const MANUAL_PHOTO_FOLDER = "Anh_Bien_Ban_TN";
const THEORY_MAX_SETTING_KEY = "GRADUATION_THEORY_MAX_SCORES";

async function ensureGraduationSettingsTable(
  shPool: sql.ConnectionPool
): Promise<void> {
  await shPool.request().query(`
    IF OBJECT_ID('dbo.graduation_settings', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.graduation_settings (
        setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
        setting_json NVARCHAR(MAX) NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT GETDATE()
      );
    END
  `);
}

export async function getGraduationTheoryMaxConfig(): Promise<TheoryMaxScoreConfig> {
  try {
    const shPool = await getDbConnection("DP_SH_System");
    await ensureGraduationSettingsTable(shPool);
    const res = await shPool
      .request()
      .input("k", sql.VarChar(100), THEORY_MAX_SETTING_KEY)
      .query(
        `SELECT TOP 1 setting_json FROM dbo.graduation_settings WHERE setting_key = @k`
      );
    if (res.recordset.length > 0 && res.recordset[0].setting_json) {
      const parsed = JSON.parse(res.recordset[0].setting_json);
      return sanitizeTheoryMaxScoreConfig(parsed);
    }
  } catch (err) {
    console.warn("[graduation-minutes] getGraduationTheoryMaxConfig fallback:", err);
  }
  return { ...DEFAULT_THEORY_MAX_SCORES };
}

export async function saveGraduationTheoryMaxConfigToDb(
  raw: Partial<TheoryMaxScoreConfig>
): Promise<TheoryMaxScoreConfig> {
  const clean = sanitizeTheoryMaxScoreConfig(raw);
  const shPool = await getDbConnection("DP_SH_System");
  await ensureGraduationSettingsTable(shPool);
  await shPool
    .request()
    .input("k", sql.VarChar(100), THEORY_MAX_SETTING_KEY)
    .input("v", sql.NVarChar(sql.MAX), JSON.stringify(clean))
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
  return clean;
}

function sanitizePhotoKey(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_");
}

function normalizeNameKey(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function findLocalManualPhotoPath(keys: string[]): string | null {
  const dir = path.join(
    process.cwd(),
    "public",
    "uploads",
    MANUAL_PHOTO_FOLDER
  );
  if (!fs.existsSync(dir)) return null;
  for (const k of keys) {
    const safe = sanitizePhotoKey(k);
    if (!safe) continue;
    const p = path.join(dir, `${safe}.jpg`);
    if (fs.existsSync(p) && fs.statSync(p).size > 200) {
      return p;
    }
  }
  return null;
}

function findCachedTrainingCardPhoto(
  folders: string[],
  keys: string[]
): { filePath: string; folder: string; key: string } | null {
  for (const f of folders) {
    const cleanF = String(f || "").trim();
    if (!cleanF) continue;
    for (const k of keys) {
      const cleanK = String(k || "").trim();
      if (!cleanK) continue;
      for (const variant of [cleanK, cleanK.toUpperCase()]) {
        const p = getCachedJpgPath(cleanF, variant);
        if (fs.existsSync(p) && fs.statSync(p).size > 200) {
          return { filePath: p, folder: cleanF, key: variant };
        }
      }
    }
  }
  return null;
}

/**
 * Tự động đồng bộ bù các học viên Ô tô đã tick hoàn thiện đủ 8 mục trong App_HocVien_V2
 * sang hàng chờ graduation_students (nếu chưa có trong graduation_students)
 */
async function ensureCompletedOtoSyncedToGraduationQueue(
  dpPool: sql.ConnectionPool,
  shPool: sql.ConnectionPool
): Promise<void> {
  try {
    const completedRes = await dpPool.request().query(`
      SELECT
        LTRIM(RTRIM(ISNULL(h.CCCD, N''))) AS CCCD,
        LTRIM(RTRIM(ISNULL(h.HoTen, N''))) AS HoTen,
        LTRIM(RTRIM(ISNULL(h.NgaySinh, N''))) AS NgaySinh,
        LTRIM(RTRIM(ISNULL(k.Hang, ISNULL(h.HangDangKy, N'B')))) AS Hang,
        LTRIM(RTRIM(ISNULL(k.MaKhoa, ISNULL(h.MaKhoa, N'')))) AS MaKhoa,
        LTRIM(RTRIM(ISNULL(k.TrungTam, ISNULL(h.TrungTamDangKy, N'Đại Phát')))) AS TrungTam
      FROM dbo.App_HocVien_V2 h
      OUTER APPLY (
        SELECT TOP 1 MaKhoa, Hang, TrungTam
        FROM dbo.App_Khoa k
        WHERE LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
           OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        ORDER BY CASE WHEN LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa)) THEN 0 ELSE 1 END
      ) k
      WHERE LTRIM(RTRIM(ISNULL(h.CCCD, N''))) <> N''
        AND LTRIM(RTRIM(ISNULL(h.MaKhoa, N''))) NOT IN (N'', N'HANG_CHO')
        AND ISNULL(LTRIM(RTRIM(h.NgayThiDat_TN)), N'') = N''
        AND ISNULL(LTRIM(RTRIM(h.KT_XangDau)), N'') <> N''
        AND ISNULL(LTRIM(RTRIM(h.DT_LT_PhapLuat)), N'') <> N''
        AND ISNULL(LTRIM(RTRIM(h.DT_LT_KyThuat)), N'') <> N''
        AND ISNULL(LTRIM(RTRIM(h.DT_LT_DaoDuc)), N'') <> N''
        AND ISNULL(LTRIM(RTRIM(h.DT_LT_CauTao)), N'') <> N''
        AND ISNULL(LTRIM(RTRIM(h.DT_LT_MoPhong)), N'') <> N''
        AND ISNULL(LTRIM(RTRIM(h.DT_Cabin)), N'') <> N''
        AND ISNULL(LTRIM(RTRIM(h.DT_DAT)), N'') <> N''
    `);

    const otoCandidates = completedRes.recordset.filter(
      (r: any) =>
        !isMotoGraduationClass(r.Hang, r.MaKhoa) &&
        !isTienThanhGraduationCenter(r.TrungTam, r.MaKhoa)
    );
    if (otoCandidates.length === 0) return;

    const existingRes = await shPool
      .request()
      .query(`SELECT LTRIM(RTRIM(ISNULL(cccd, ''))) AS cccd FROM dbo.graduation_students`);
    const existingSet = new Set<string>(
      existingRes.recordset.map((r: any) => String(r.cccd || "").trim())
    );

    for (const st of otoCandidates) {
      const cccd = String(st.CCCD || "").trim();
      if (!cccd || existingSet.has(cccd)) continue;
      await shPool
        .request()
        .input("cccd", sql.VarChar(30), cccd)
        .input("name", sql.NVarChar(150), st.HoTen || "")
        .input("dob", sql.VarChar(30), st.NgaySinh || "")
        .input("hang", sql.VarChar(20), st.Hang || "B")
        .input("school", sql.NVarChar(100), st.TrungTam || "Đại Phát")
        .query(`
          INSERT INTO dbo.graduation_students (
            cccd, stt, sbd, name, dob, school, hang, exam_date, is_retake,
            has_5_pdf_lt, has_file_dat, has_file_mp, has_xang_dau, file_completion_date
          )
          VALUES (
            @cccd, '', '', @name, @dob, @school, @hang, '', 0,
            1, 1, 1, 1, CONVERT(VARCHAR(10), GETDATE(), 120)
          )
        `);
      existingSet.add(cccd);
    }
  } catch (err) {
    console.warn("[graduation-minutes] Sync completed Oto warning:", err);
  }
}

/**
 * Lấy danh sách học viên Ô tô đã tick hoàn thiện hồ sơ Tốt nghiệp kèm trạng thái & đường dẫn ảnh 3x4
 */
export async function listEligibleStudentsForGraduationMinutes(): Promise<{
  students: GraduationMinutesStudentRow[];
  courses: Array<{ maKhoa: string; tenKhoa: string; count: number }>;
  examDates: Array<{ examDate: string; examDateDmy: string; count: number }>;
}> {
  const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
    /[^a-zA-Z0-9_]/g,
    ""
  );
  const [dpPool, shPool] = await Promise.all([
    getDbConnection(defaultDb),
    getDbConnection("DP_SH_System"),
  ]);

  await ensureGraduationStudentColumns(shPool);
  await ensureCompletedOtoSyncedToGraduationQueue(dpPool, shPool);

  const [gradRes, tcMapRes] = await Promise.all([
    shPool.request().query(`
      SELECT
        g.id,
        LTRIM(RTRIM(ISNULL(g.cccd, ''))) AS cccd,
        LTRIM(RTRIM(ISNULL(g.stt, ''))) AS stt,
        LTRIM(RTRIM(ISNULL(g.sbd, ''))) AS sbd,
        LTRIM(RTRIM(ISNULL(g.name, N''))) AS name,
        LTRIM(RTRIM(ISNULL(g.dob, ''))) AS dob,
        ISNULL(NULLIF(LTRIM(RTRIM(g.school)), N''), ISNULL(hv.TrungTam, N'Đại Phát')) AS school,
        ISNULL(NULLIF(LTRIM(RTRIM(g.hang)), ''), ISNULL(hv.Hang, 'B')) AS hang,
        LTRIM(RTRIM(ISNULL(g.exam_date, ''))) AS exam_date,
        LTRIM(RTRIM(ISNULL(g.file_completion_date, ''))) AS file_completion_date,
        LTRIM(RTRIM(ISNULL(g.kq_final, N''))) AS kq_final,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ma_dk)), N''), hv.MaDK, N'') AS ma_dk,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ma_khoa)), N''), hv.MaKhoa, N'') AS ma_khoa,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ten_khoa)), N''), hv.TenKhoa, N'') AS ten_khoa,
        COALESCE(NULLIF(LTRIM(RTRIM(g.nguoi_phu_trach)), N''), hv.GiaoVien, N'') AS giao_vien
      FROM DP_SH_System.dbo.graduation_students g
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
      WHERE ISNULL(g.has_5_pdf_lt, 0) = 1
        AND ISNULL(g.has_file_dat, 0) = 1
        AND ISNULL(g.has_file_mp, 0) = 1
        AND ISNULL(g.has_xang_dau, 0) = 1
        AND LTRIM(RTRIM(ISNULL(g.cccd, ''))) <> ''
      ORDER BY
        CASE WHEN LTRIM(RTRIM(ISNULL(g.exam_date, ''))) = '' THEN 0 ELSE 1 END ASC,
        TRY_CAST(g.sbd AS INT) ASC,
        TRY_CAST(g.stt AS INT) ASC,
        g.name ASC
    `),
    dpPool
      .request()
      .query(`
        IF OBJECT_ID('dbo.App_TrainingCard_StudentMap', 'U') IS NOT NULL
          SELECT
            LTRIM(RTRIM(ISNULL(NasFolderCode, N''))) AS NasFolderCode,
            LTRIM(RTRIM(ISNULL(MaDK, N''))) AS MaDK,
            LTRIM(RTRIM(ISNULL(HoTen, N''))) AS HoTen,
            LTRIM(RTRIM(ISNULL(CCCD, N''))) AS CCCD
          FROM dbo.App_TrainingCard_StudentMap
        ELSE
          SELECT N'' AS NasFolderCode, N'' AS MaDK, N'' AS HoTen, N'' AS CCCD WHERE 1 = 0
      `)
      .catch(() => ({ recordset: [] as any[] })),
  ]);

  const tcByCccd = new Map<string, { folder: string; maDk: string }>();
  const tcByMaDk = new Map<string, { folder: string; maDk: string }>();
  const tcByFolderAndName = new Map<string, { folder: string; maDk: string }>();

  for (const row of tcMapRes.recordset) {
    const folder = String(row.NasFolderCode || "").trim();
    const mdk = String(row.MaDK || "").trim();
    const cccd = String(row.CCCD || "").trim();
    const nameKey = normalizeNameKey(row.HoTen || "");
    if (!folder || !mdk) continue;
    if (cccd) tcByCccd.set(cccd, { folder, maDk: mdk });
    tcByMaDk.set(mdk.toUpperCase(), { folder, maDk: mdk });
    if (nameKey) {
      tcByFolderAndName.set(`${folder.toUpperCase()}::${nameKey}`, {
        folder,
        maDk: mdk,
      });
    }
  }

  const students: GraduationMinutesStudentRow[] = [];
  const courseCounter = new Map<string, { tenKhoa: string; count: number }>();
  const examDateCounter = new Map<string, { dmy: string; count: number }>();

  let seq = 1;
  for (const r of gradRes.recordset) {
    if (isMotoGraduationClass(r.hang, r.ma_khoa)) continue;
    if (isTienThanhGraduationCenter(r.school, r.ma_khoa)) continue;

    const cccd = String(r.cccd || "").trim();
    const maDk = String(r.ma_dk || "").trim();
    const maKhoa = String(r.ma_khoa || "").trim();
    const tenKhoa = String(r.ten_khoa || maKhoa).trim();
    const hoTen = String(r.name || "").trim();
    const nameKey = normalizeNameKey(hoTen);

    const folderCandidates = maKhoa ? getNasFolderCandidates(maKhoa) : [];
    let mapped =
      (cccd ? tcByCccd.get(cccd) : undefined) ||
      (maDk ? tcByMaDk.get(maDk.toUpperCase()) : undefined);

    if (!mapped && nameKey) {
      for (const fc of folderCandidates) {
        const hit = tcByFolderAndName.get(`${fc.toUpperCase()}::${nameKey}`);
        if (hit) {
          mapped = hit;
          break;
        }
      }
    }

    const fptMaDk = mapped?.maDk || maDk || "";
    const nasFolderCode =
      mapped?.folder || (maKhoa ? extractBaseNasCourseCode(maKhoa) : "");

    const manualPath = findLocalManualPhotoPath([cccd, fptMaDk, maDk]);
    let hasPhoto = false;
    let photoSource: "MANUAL" | "NAS_CACHE" | "NONE" = "NONE";
    let photoUrl: string | null = null;

    if (manualPath) {
      hasPhoto = true;
      photoSource = "MANUAL";
      photoUrl = `/api/graduation/minutes/photo?cccd=${encodeURIComponent(
        cccd
      )}&maDk=${encodeURIComponent(fptMaDk)}&maKhoa=${encodeURIComponent(maKhoa)}`;
    } else {
      const cached = findCachedTrainingCardPhoto(
        [nasFolderCode, ...folderCandidates, "HINHHV_FALLBACK"],
        [fptMaDk, maDk, cccd]
      );
      if (cached) {
        hasPhoto = true;
        photoSource = "NAS_CACHE";
        photoUrl = `/api/graduation/minutes/photo?cccd=${encodeURIComponent(
          cccd
        )}&maDk=${encodeURIComponent(cached.key)}&folder=${encodeURIComponent(
          cached.folder
        )}&maKhoa=${encodeURIComponent(maKhoa)}`;
      }
    }

    const rawExamDate = String(r.exam_date || "").trim();
    const examDateDmy = rawExamDate
      ? toDmyDash(rawExamDate, true) || rawExamDate
      : "";
    const kqUp = String(r.kq_final || "").trim().toUpperCase();
    const queueState: GraduationQueueState =
      kqUp === "ĐẠT" || kqUp === "DAT"
        ? "PASSED"
        : rawExamDate
          ? "SCHEDULED"
          : "WAITING_QUEUE";

    if (maKhoa) {
      const prevC = courseCounter.get(maKhoa) || {
        tenKhoa: tenKhoa || maKhoa,
        count: 0,
      };
      prevC.count += 1;
      courseCounter.set(maKhoa, prevC);
    }

    if (rawExamDate) {
      const prevD = examDateCounter.get(rawExamDate) || {
        dmy: examDateDmy,
        count: 0,
      };
      prevD.count += 1;
      examDateCounter.set(rawExamDate, prevD);
    }

    const parsedDbStt = parseInt(String(r.stt || "").trim(), 10);
    const dbStt = Number.isFinite(parsedDbStt) && parsedDbStt > 0 ? parsedDbStt : 0;
    const effectiveRowStt = rawExamDate && dbStt > 0 ? dbStt : seq;
    seq += 1;

    students.push({
      id: Number(r.id) || effectiveRowStt,
      stt: effectiveRowStt,
      dbStt,
      cccd,
      maDk,
      fptMaDk,
      nasFolderCode,
      hoTen,
      ngaySinh: toDmyDash(r.dob || "", true) || String(r.dob || ""),
      hang: String(r.hang || "B"),
      displayHang: normalizeDisplayHangForMinutes(r.hang, maKhoa),
      maKhoa,
      tenKhoa,
      trungTam: String(r.school || "Đại Phát"),
      giaoVien: String(r.giao_vien || ""),
      sbd: String(r.sbd || ""),
      examDate: rawExamDate,
      examDateDmy,
      fileCompletionDate:
        toDmyDash(r.file_completion_date || "", true) ||
        String(r.file_completion_date || ""),
      kqFinal: String(r.kq_final || ""),
      queueState,
      hasPhoto,
      photoSource,
      photoUrl,
    });
  }

  const courses = Array.from(courseCounter.entries())
    .map(([maKhoa, info]) => ({
      maKhoa,
      tenKhoa: info.tenKhoa,
      count: info.count,
    }))
    .sort((a, b) => b.maKhoa.localeCompare(a.maKhoa, "vi", { numeric: true }));

  const examDates = Array.from(examDateCounter.entries())
    .map(([examDate, info]) => ({
      examDate,
      examDateDmy: info.dmy,
      count: info.count,
    }))
    .sort((a, b) => b.examDate.localeCompare(a.examDate));

  return { students, courses, examDates };
}

/**
 * Đọc Buffer ảnh chân dung 3x4 của học viên (từ ảnh tải tay, cache NAS ANH_CM, hoặc NAS lưu trữ)
 */
export async function resolveStudentPortraitBuffer(params: {
  cccd?: string;
  maDk?: string;
  fptMaDk?: string;
  maKhoa?: string;
  nasFolderCode?: string;
}): Promise<Buffer | null> {
  const keys = [params.cccd, params.fptMaDk, params.maDk]
    .map((x) => String(x || "").trim())
    .filter(Boolean);

  // 1. Ưu tiên ảnh tải lên thủ công (cục bộ hoặc đồng bộ trên NAS Web_DaoTao_Files)
  const localManual = findLocalManualPhotoPath(keys);
  if (localManual) {
    return fs.readFileSync(localManual);
  }
  for (const k of keys) {
    const safe = sanitizePhotoKey(k);
    if (!safe) continue;
    const stored = await readStorageFile(`${MANUAL_PHOTO_FOLDER}/${safe}.jpg`);
    if (stored?.buffer && stored.buffer.length > 200) {
      return stored.buffer;
    }
  }

  // 2. Đọc từ cache JPG của Thẻ đào tạo / NAS ANH_CM
  const folders = [
    params.nasFolderCode,
    ...(params.maKhoa ? getNasFolderCandidates(params.maKhoa) : []),
    "HINHHV_FALLBACK",
  ]
    .map((x) => String(x || "").trim())
    .filter(Boolean);

  const cached = findCachedTrainingCardPhoto(folders, keys);
  if (cached) {
    return fs.readFileSync(cached.filePath);
  }

  // 3. Fallback tra trực tiếp trên NAS nếu chưa có cache cục bộ (ưu tiên theo Mã ĐK + thư mục Khóa)
  if (keys.length > 0 && folders.length > 0) {
    try {
      const backupRoot =
        ("/" + (process.env.NAS_BACKUP_DIR || "/Backup_Server_D").replace(/\\/g, "/"))
          .replace(/\/+/g, "/")
          .replace(/\/$/, "") || "/Backup_Server_D";
      const anhCmBase = `${backupRoot}/GPLX_DATA/GPLX_ANH/CSDT/ANH_CM`;
      const hinhHvDir = `${backupRoot}/INPUTBB - New/hinhhv`;
      let downloadedJpg: Buffer | null = null;

      await withPooledNasSftp(async (sftp) => {
        for (const f of folders) {
          if (f === "HINHHV_FALLBACK") continue;
          const courseDir = `${anhCmBase}/${f}`;
          if ((await sftp.exists(courseDir)) !== "d") continue;
          const listing = await sftp.list(courseDir).catch(() => [] as any[]);
          const stemMap = new Map<string, string>();
          for (const entry of listing) {
            if (entry.type !== "-" && entry.type !== "l") continue;
            const ext = path.extname(entry.name).toLowerCase();
            if (![".jp2", ".j2k", ".jpg", ".jpeg", ".png"].includes(ext)) continue;
            const stemUp = entry.name.slice(0, -ext.length).trim().toUpperCase();
            if (stemUp && !stemMap.has(stemUp)) stemMap.set(stemUp, entry.name);
          }
          for (const k of keys) {
            const fileName = stemMap.get(k.toUpperCase());
            if (!fileName) continue;
            const dl = await sftp.get(`${courseDir}/${fileName}`);
            const raw = Buffer.isBuffer(dl) ? dl : Buffer.from(dl as any);
            downloadedJpg = await convertImageBufferToJpg(raw);
            fs.writeFileSync(getCachedJpgPath(f, k), downloadedJpg);
            return;
          }
        }
        if ((await sftp.exists(hinhHvDir)) === "d") {
          for (const k of keys) {
            for (const ext of [".jpg", ".jpeg", ".png", ".jp2", ".JP2", ".JPG"]) {
              const p = `${hinhHvDir}/${k}${ext}`;
              if (await sftp.exists(p)) {
                const dl = await sftp.get(p);
                const raw = Buffer.isBuffer(dl) ? dl : Buffer.from(dl as any);
                downloadedJpg = await convertImageBufferToJpg(raw);
                fs.writeFileSync(getCachedJpgPath("HINHHV_FALLBACK", k), downloadedJpg);
                return;
              }
            }
          }
        }
      });

      if (downloadedJpg) return downloadedJpg;
    } catch {
      // Ignore transient NAS lookup errors
    }
  }

  return null;
}

/**
 * Lưu ảnh 3x4 thủ công (hỗ trợ cả .jpg, .jpeg, .png, .webp, .jp2) và đồng bộ lên NAS
 */
export async function saveManualGraduationPortrait(
  keyIdentifier: string,
  rawBuffer: Buffer
): Promise<string> {
  const safeKey = sanitizePhotoKey(keyIdentifier);
  if (!safeKey) {
    throw new Error("Thiếu mã định danh học viên (CCCD hoặc Mã ĐK).");
  }
  const jpgBuf = await convertImageBufferToJpg(rawBuffer);
  await uploadBuffer(jpgBuf, MANUAL_PHOTO_FOLDER, `${safeKey}.jpg`);
  return `/api/graduation/minutes/photo?cccd=${encodeURIComponent(
    keyIdentifier
  )}&v=${Date.now()}`;
}

/**
 * Quét tự động ảnh chân dung học viên trên ổ NAS (/Backup_Server_D/GPLX_DATA/GPLX_ANH/CSDT/ANH_CM
 * và kho phụ /Backup_Server_D/INPUTBB - New/hinhhv) cho danh sách học viên đủ điều kiện Tốt nghiệp
 */
export async function scanNasPortraitsForEligibleGraduationStudents(
  filterCourseCode?: string
): Promise<{
  scannedCourses: number;
  matchedStudents: number;
  totalStudents: number;
}> {
  const initial = await listEligibleStudentsForGraduationMinutes();
  const targetStudents = filterCourseCode
    ? initial.students.filter((s) => s.maKhoa === filterCourseCode)
    : initial.students;

  const uniqueCourses = Array.from(
    new Set(
      targetStudents
        .filter((s) => !s.hasPhoto && Boolean(s.maKhoa))
        .map((s) => s.maKhoa)
    )
  );

  for (const mk of uniqueCourses) {
    try {
      await prepareCourseTrainingCards({ maKhoa: mk });
    } catch (err) {
      console.warn(`[graduation-minutes] Scan NAS course ${mk} warning:`, err);
    }
  }

  // Quét trực tiếp ANH_CM/<folderCandidate> cho các học viên có Mã ĐK nhưng XML chưa khớp qua prepareCourseTrainingCards
  const afterPrepare = await listEligibleStudentsForGraduationMinutes();
  const stillMissingByCourse = new Map<string, typeof afterPrepare.students>();
  for (const st of afterPrepare.students) {
    if (st.hasPhoto || (filterCourseCode && st.maKhoa !== filterCourseCode)) continue;
    if (!st.maKhoa) continue;
    const list = stillMissingByCourse.get(st.maKhoa) || [];
    list.push(st);
    stillMissingByCourse.set(st.maKhoa, list);
  }

  if (stillMissingByCourse.size > 0) {
    try {
      const backupRoot =
        ("/" + (process.env.NAS_BACKUP_DIR || "/Backup_Server_D").replace(/\\/g, "/"))
          .replace(/\/+/g, "/")
          .replace(/\/$/, "") || "/Backup_Server_D";
      const anhCmBase = `${backupRoot}/GPLX_DATA/GPLX_ANH/CSDT/ANH_CM`;

      await withPooledNasSftp(async (sftp) => {
        for (const [mk, groupStudents] of stillMissingByCourse.entries()) {
          const folderCands = getNasFolderCandidates(mk);
          for (const fc of folderCands) {
            const remoteCourseDir = `${anhCmBase}/${fc}`;
            if ((await sftp.exists(remoteCourseDir)) !== "d") continue;
            const listing = await sftp.list(remoteCourseDir).catch(() => [] as any[]);
            const stemMap = new Map<string, string>();
            for (const entry of listing) {
              if (entry.type !== "-" && entry.type !== "l") continue;
              const ext = path.extname(entry.name).toLowerCase();
              if (![".jp2", ".j2k", ".jpg", ".jpeg", ".png"].includes(ext)) continue;
              const stemUp = entry.name.slice(0, -ext.length).trim().toUpperCase();
              if (stemUp && !stemMap.has(stemUp)) stemMap.set(stemUp, entry.name);
            }
            if (stemMap.size === 0) continue;

            const cacheFolder = extractBaseNasCourseCode(mk) || fc;
            for (const st of groupStudents) {
              const keys = [st.fptMaDk, st.maDk, st.cccd].filter(Boolean);
              let hitFile = "";
              let hitKey = "";
              for (const k of keys) {
                const match = stemMap.get(k.toUpperCase());
                if (match) {
                  hitFile = match;
                  hitKey = k;
                  break;
                }
              }
              if (!hitFile || !hitKey) continue;
              try {
                const dl = await sftp.get(`${remoteCourseDir}/${hitFile}`);
                const rawBuf = Buffer.isBuffer(dl) ? dl : Buffer.from(dl as any);
                const jpgBuf = await convertImageBufferToJpg(rawBuf);
                fs.writeFileSync(getCachedJpgPath(cacheFolder, hitKey), jpgBuf);
              } catch {
                // Ignore broken single file
              }
            }
          }
        }
      });
    } catch {
      // Ignore direct ANH_CM scan error
    }
  }

  // Kiểm tra lại và quét bổ sung thư mục /Backup_Server_D/INPUTBB - New/hinhhv cho các HV có Mã ĐK FPT nhưng chưa có ảnh
  const afterCourseScan = await listEligibleStudentsForGraduationMinutes();
  const stillMissingWithMaDk = afterCourseScan.students.filter(
    (s) =>
      !s.hasPhoto &&
      (!filterCourseCode || s.maKhoa === filterCourseCode) &&
      (Boolean(s.fptMaDk) || Boolean(s.maDk))
  );

  if (stillMissingWithMaDk.length > 0) {
    try {
      const backupRoot =
        ("/" + (process.env.NAS_BACKUP_DIR || "/Backup_Server_D").replace(/\\/g, "/"))
          .replace(/\/+/g, "/")
          .replace(/\/$/, "") || "/Backup_Server_D";
      const hinhHvDir = `${backupRoot}/INPUTBB - New/hinhhv`;

      await withPooledNasSftp(async (sftp) => {
        const exists = await sftp.exists(hinhHvDir);
        if (exists !== "d") return;

        for (const st of stillMissingWithMaDk) {
          const candidates = [st.fptMaDk, st.maDk, st.cccd].filter(Boolean);
          let foundBuf: Buffer | null = null;
          let matchedKey = "";

          for (const cand of candidates) {
            for (const ext of [".jpg", ".jpeg", ".png", ".jp2"]) {
              const remotePath = `${hinhHvDir}/${cand}${ext}`;
              if (await sftp.exists(remotePath)) {
                const dl = await sftp.get(remotePath);
                foundBuf = Buffer.isBuffer(dl) ? dl : Buffer.from(dl as any);
                matchedKey = cand;
                break;
              }
            }
            if (foundBuf) break;
          }

          if (foundBuf && matchedKey) {
            try {
              const jpg = await convertImageBufferToJpg(foundBuf);
              const cachePath = getCachedJpgPath("HINHHV_FALLBACK", matchedKey);
              fs.writeFileSync(cachePath, jpg);
            } catch {
              // Ignore broken single file
            }
          }
        }
      });
    } catch {
      // Ignore secondary NAS pool error
    }
  }

  const finalCheck = await listEligibleStudentsForGraduationMinutes();
  const finalSubset = filterCourseCode
    ? finalCheck.students.filter((s) => s.maKhoa === filterCourseCode)
    : finalCheck.students;

  return {
    scannedCourses: uniqueCourses.length,
    matchedStudents: finalSubset.filter((s) => s.hasPhoto).length,
    totalStudents: finalSubset.length,
  };
}
