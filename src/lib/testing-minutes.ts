import fs from "fs";
import path from "path";
import sql from "mssql";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { getDbConnection } from "@/lib/db";
import { resolveStudentPortraitBuffer } from "@/lib/graduation-minutes";
import {
  cleanCode,
  cleanCccdWithMap,
  DEFAULT_CCCD_MERGES,
  DEFAULT_DON_VI_ITEMS,
  DEFAULT_TTSH_ITEMS,
  deriveShortTrainingUnitName,
  extractNdshSubjects,
  fixDateXml,
  formatDobForExcel,
  isMotoHang,
  normalizeExamDateKey,
  normalizeNdsh,
  normalizeRank,
  removeAccentsUpper,
  stripLeadingZeros,
  type TestingArchiveRecord,
  type TestingArchiveType,
  type TestingCatalogItem,
  type TestingCatalogType,
  type TestingCheckExamResult,
  type TestingExamDateOption,
  type TestingMinutesStudentRow,
  type TestingPrintConfig,
  type TestingPrintType,
  type TestingShortCccdCandidate,
  type TestingSourceFileInfo,
  type TestingStudentQrItem,
  type TestingSubsystemFilter,
  type TestingSystemStatus,
  type TestingUnmatchedStudent,
} from "@/lib/testing-minutes-config";
import {
  extractVietQrAmount,
  formatVietQrAmountDisplay,
  scanQrCodesFromDocxBuffer,
  updateVietQrAmount,
} from "@/lib/testing-minutes-vietqr";
import {
  extractSampleCccdsFromSourceBuffer,
  generateTestingCardsArchive,
  generateTestingDocsArchive,
  normalizePortraitToJpeg,
  parseExcelToRecords,
  parseXmlToRecords,
  type DbQrMapEntry,
  type DbSbdMapEntry,
  type SourceStudentRecord,
} from "@/lib/testing-minutes-docx";

export const TESTING_MINUTES_ARCHIVE_DIR = path.join(
  process.cwd(),
  "public",
  "uploads",
  "Testing_Minutes_Archive"
);

export interface StudentDbRecord {
  cccd: string;
  stt: string;
  sbd: string;
  name: string;
  dob: string;
  school: string;
  hang: string;
  pet: string;
  exam_date: string;
  ndsh: string;
  ghep: string;
  note: string;
  gv: string;
  dau_luat: string;
  dau_hinh: string;
  qr_lt: string;
  qr_hinh: string;
  qr_duong: string;
  qr_gplx: string;
}

let minutesSchemaEnsured = false;
let minutesSchemaEnsurePromise: Promise<void> | null = null;

export async function ensureTestingMinutesSchema(
  existingPool?: sql.ConnectionPool
): Promise<sql.ConnectionPool> {
  const pool = existingPool || (await getDbConnection("DP_SH_System"));
  if (minutesSchemaEnsured) return pool;

  if (!minutesSchemaEnsurePromise) {
    minutesSchemaEnsurePromise = (async () => {
      await pool.request().query(`
        IF COL_LENGTH('dbo.students', 'dau_luat') IS NULL
          ALTER TABLE dbo.students ADD dau_luat NVARCHAR(255) NULL;
        IF COL_LENGTH('dbo.students', 'dau_hinh') IS NULL
          ALTER TABLE dbo.students ADD dau_hinh NVARCHAR(255) NULL;
        IF COL_LENGTH('dbo.students', 'qr_lt') IS NULL
          ALTER TABLE dbo.students ADD qr_lt NVARCHAR(MAX) NULL;
        IF COL_LENGTH('dbo.students', 'qr_hinh') IS NULL
          ALTER TABLE dbo.students ADD qr_hinh NVARCHAR(MAX) NULL;
        IF COL_LENGTH('dbo.students', 'qr_duong') IS NULL
          ALTER TABLE dbo.students ADD qr_duong NVARCHAR(MAX) NULL;
        IF COL_LENGTH('dbo.students', 'qr_gplx') IS NULL
          ALTER TABLE dbo.students ADD qr_gplx NVARCHAR(MAX) NULL;

        IF OBJECT_ID('dbo.testing_cccd_merges', 'U') IS NULL
        BEGIN TRY
          CREATE TABLE dbo.testing_cccd_merges (
            source_cccd VARCHAR(40) NOT NULL PRIMARY KEY,
            target_cccd VARCHAR(40) NOT NULL,
            updated_at DATETIME NOT NULL DEFAULT GETDATE()
          );
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() <> 2714 THROW;
        END CATCH

        IF OBJECT_ID('dbo.testing_source_files', 'U') IS NULL
        BEGIN TRY
          CREATE TABLE dbo.testing_source_files (
            file_name NVARCHAR(255) NOT NULL PRIMARY KEY,
            file_ext VARCHAR(15) NOT NULL,
            exam_dates_csv NVARCHAR(500) NULL,
            student_count INT NOT NULL DEFAULT 0,
            records_json NVARCHAR(MAX) NOT NULL,
            uploaded_at DATETIME NOT NULL DEFAULT GETDATE()
          );
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() <> 2714 THROW;
        END CATCH

        IF OBJECT_ID('dbo.testing_student_portraits', 'U') IS NULL
        BEGIN TRY
          CREATE TABLE dbo.testing_student_portraits (
            cccd VARCHAR(30) NOT NULL PRIMARY KEY,
            image_jpeg VARBINARY(MAX) NOT NULL,
            updated_at DATETIME NOT NULL DEFAULT GETDATE()
          );
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() <> 2714 THROW;
        END CATCH

        IF OBJECT_ID('dbo.testing_minutes_catalog', 'U') IS NULL
        BEGIN TRY
          CREATE TABLE dbo.testing_minutes_catalog (
            id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            catalog_type VARCHAR(20) NOT NULL,
            name NVARCHAR(255) NOT NULL,
            short_name NVARCHAR(120) NULL,
            is_default BIT NOT NULL DEFAULT 0,
            sort_order INT NOT NULL DEFAULT 100,
            created_at DATETIME NOT NULL DEFAULT GETDATE()
          );
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() <> 2714 THROW;
        END CATCH

        IF OBJECT_ID('dbo.testing_minutes_archives', 'U') IS NULL
        BEGIN TRY
          CREATE TABLE dbo.testing_minutes_archives (
            id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            artifact_type VARCHAR(30) NOT NULL,
            exam_date NVARCHAR(50) NULL,
            school NVARCHAR(255) NULL,
            tt_sh NVARCHAR(255) NULL,
            subsystem VARCHAR(20) NULL,
            title NVARCHAR(300) NOT NULL,
            file_name NVARCHAR(260) NOT NULL,
            mime_type VARCHAR(120) NOT NULL,
            file_size BIGINT NOT NULL DEFAULT 0,
            student_count INT NOT NULL DEFAULT 0,
            summary_report NVARCHAR(MAX) NULL,
            local_rel_path NVARCHAR(400) NULL,
            file_blob VARBINARY(MAX) NULL,
            created_by NVARCHAR(120) NULL,
            created_at DATETIME NOT NULL DEFAULT GETDATE()
          );
        END TRY
        BEGIN CATCH
          IF ERROR_NUMBER() <> 2714 THROW;
        END CATCH
      `);

      // Seed mặc định bảng gộp CCCD
      for (const [src, dst] of Object.entries(DEFAULT_CCCD_MERGES)) {
        await pool
          .request()
          .input("src", sql.VarChar(40), src)
          .input("dst", sql.VarChar(40), dst).query(`
            IF NOT EXISTS (SELECT 1 FROM dbo.testing_cccd_merges WHERE source_cccd = @src)
              INSERT INTO dbo.testing_cccd_merges (source_cccd, target_cccd) VALUES (@src, @dst);
          `);
      }

      // Seed mặc định Đơn vị Đào tạo & Sân thi / TTSH
      for (let i = 0; i < DEFAULT_DON_VI_ITEMS.length; i++) {
        const item = DEFAULT_DON_VI_ITEMS[i];
        await pool
          .request()
          .input("t", sql.VarChar(20), "DON_VI")
          .input("n", sql.NVarChar(255), item.name)
          .input("sn", sql.NVarChar(120), item.shortName)
          .input("ord", sql.Int, i + 1).query(`
            IF NOT EXISTS (
              SELECT 1 FROM dbo.testing_minutes_catalog
              WHERE catalog_type = @t AND UPPER(LTRIM(RTRIM(name))) = UPPER(LTRIM(RTRIM(@n)))
            )
            INSERT INTO dbo.testing_minutes_catalog (catalog_type, name, short_name, is_default, sort_order)
            VALUES (@t, @n, @sn, 1, @ord);
          `);
      }

      for (let i = 0; i < DEFAULT_TTSH_ITEMS.length; i++) {
        const item = DEFAULT_TTSH_ITEMS[i];
        await pool
          .request()
          .input("t", sql.VarChar(20), "SAN_THI")
          .input("n", sql.NVarChar(255), item.name)
          .input("sn", sql.NVarChar(120), item.shortName)
          .input("ord", sql.Int, i + 1).query(`
            IF NOT EXISTS (
              SELECT 1 FROM dbo.testing_minutes_catalog
              WHERE catalog_type = @t AND UPPER(LTRIM(RTRIM(name))) = UPPER(LTRIM(RTRIM(@n)))
            )
            INSERT INTO dbo.testing_minutes_catalog (catalog_type, name, short_name, is_default, sort_order)
            VALUES (@t, @n, @sn, 1, @ord);
          `);
      }

      minutesSchemaEnsured = true;
    })().catch((err) => {
      minutesSchemaEnsurePromise = null;
      throw err;
    });
  }

  await minutesSchemaEnsurePromise;
  return pool;
}

/**
 * Danh mục Động: Đơn vị Đào tạo & Sân thi / Trung tâm Sát hạch
 */
export async function getTestingCatalogItems(
  existingPool?: sql.ConnectionPool
): Promise<{
  donViItems: TestingCatalogItem[];
  sanThiItems: TestingCatalogItem[];
  shortNameMap: Record<string, string>;
}> {
  const pool = await ensureTestingMinutesSchema(existingPool);
  const res = await pool.request().query(`
    SELECT id, catalog_type, name, short_name, is_default
    FROM dbo.testing_minutes_catalog
    ORDER BY catalog_type ASC, is_default DESC, sort_order ASC, id ASC
  `);

  const donViItems: TestingCatalogItem[] = [];
  const sanThiItems: TestingCatalogItem[] = [];
  const shortNameMap: Record<string, string> = {};

  for (const r of res.recordset) {
    const type = String(r.catalog_type || "").trim() as TestingCatalogType;
    const name = String(r.name || "").trim();
    const shortName =
      String(r.short_name || "").trim() || deriveShortTrainingUnitName(name);
    if (!name) continue;
    const item: TestingCatalogItem = {
      id: Number(r.id),
      catalogType: type,
      name,
      shortName,
      isDefault: Boolean(r.is_default),
    };
    if (type === "DON_VI") {
      donViItems.push(item);
      shortNameMap[name.toUpperCase()] = shortName;
    } else if (type === "SAN_THI") {
      sanThiItems.push(item);
    }
  }

  return { donViItems, sanThiItems, shortNameMap };
}

export async function addTestingCatalogItem(params: {
  catalogType: TestingCatalogType;
  name: string;
  shortName?: string;
}): Promise<{
  status: "success" | "error";
  message: string;
  donViItems?: TestingCatalogItem[];
  sanThiItems?: TestingCatalogItem[];
}> {
  const catalogType = params.catalogType === "SAN_THI" ? "SAN_THI" : "DON_VI";
  const cleanName = String(params.name || "").trim();
  if (!cleanName) {
    return {
      status: "error",
      message:
        catalogType === "DON_VI"
          ? "Vui lòng nhập tên Đơn vị Đào tạo."
          : "Vui lòng nhập tên Sân thi / Trung tâm Sát hạch.",
    };
  }
  const cleanShort =
    String(params.shortName || "").trim() ||
    (catalogType === "DON_VI"
      ? deriveShortTrainingUnitName(cleanName)
      : cleanName);

  const pool = await ensureTestingMinutesSchema();
  const existsRes = await pool
    .request()
    .input("t", sql.VarChar(20), catalogType)
    .input("n", sql.NVarChar(255), cleanName).query(`
      SELECT id FROM dbo.testing_minutes_catalog
      WHERE catalog_type = @t AND UPPER(LTRIM(RTRIM(name))) = UPPER(LTRIM(RTRIM(@n)))
    `);

  if (existsRes.recordset.length > 0) {
    await pool
      .request()
      .input("id", sql.Int, Number(existsRes.recordset[0].id))
      .input("n", sql.NVarChar(255), cleanName)
      .input("sn", sql.NVarChar(120), cleanShort).query(`
        UPDATE dbo.testing_minutes_catalog
        SET name = @n, short_name = @sn
        WHERE id = @id
      `);
  } else {
    await pool
      .request()
      .input("t", sql.VarChar(20), catalogType)
      .input("n", sql.NVarChar(255), cleanName)
      .input("sn", sql.NVarChar(120), cleanShort).query(`
        INSERT INTO dbo.testing_minutes_catalog (catalog_type, name, short_name, is_default, sort_order)
        VALUES (@t, @n, @sn, 0, 100)
      `);
  }

  const updated = await getTestingCatalogItems(pool);
  return {
    status: "success",
    message:
      catalogType === "DON_VI"
        ? `Đã lưu Đơn vị đào tạo "${cleanName}" (viết tắt: ${cleanShort}).`
        : `Đã lưu Sân thi / TTSH "${cleanName}".`,
    donViItems: updated.donViItems,
    sanThiItems: updated.sanThiItems,
  };
}

export async function deleteTestingCatalogItem(id: number): Promise<{
  status: "success" | "error";
  message: string;
  donViItems?: TestingCatalogItem[];
  sanThiItems?: TestingCatalogItem[];
}> {
  const pool = await ensureTestingMinutesSchema();
  const rowRes = await pool
    .request()
    .input("id", sql.Int, id)
    .query(`SELECT id, catalog_type, name FROM dbo.testing_minutes_catalog WHERE id = @id`);
  if (rowRes.recordset.length === 0) {
    return { status: "error", message: "Không tìm thấy mục cần xóa." };
  }
  const cType = String(rowRes.recordset[0].catalog_type);
  const cName = String(rowRes.recordset[0].name);

  const cntRes = await pool
    .request()
    .input("t", sql.VarChar(20), cType)
    .query(`SELECT COUNT(*) AS cnt FROM dbo.testing_minutes_catalog WHERE catalog_type = @t`);
  if (Number(cntRes.recordset[0]?.cnt || 0) <= 1) {
    return {
      status: "error",
      message: "Cần giữ lại tối thiểu 1 mục trong danh sách.",
    };
  }

  await pool
    .request()
    .input("id", sql.Int, id)
    .query(`DELETE FROM dbo.testing_minutes_catalog WHERE id = @id`);

  const updated = await getTestingCatalogItems(pool);
  return {
    status: "success",
    message: `Đã xóa "${cName}".`,
    donViItems: updated.donViItems,
    sanThiItems: updated.sanThiItems,
  };
}

/**
 * Hệ thống Lưu trữ Hậu kiểm (Biên bản, Thẻ dự thi, Danh sách thi, Mã QR Word, Hồ sơ tải lên)
 */
export async function saveTestingArchiveArtifact(params: {
  pool?: sql.ConnectionPool;
  artifactType: TestingArchiveType;
  examDate?: string;
  school?: string;
  ttSh?: string;
  subsystem?: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileBuffer: Buffer;
  studentCount?: number;
  summaryReport?: string;
  createdBy?: string;
}): Promise<number | null> {
  try {
    const pool = await ensureTestingMinutesSchema(params.pool);
    const now = new Date();
    const ymFolder = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}`;
    const safeFile = path
      .basename(params.fileName || "file.bin")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_");
    const diskName = `${now.getTime()}_${safeFile}`;
    const absDir = path.join(TESTING_MINUTES_ARCHIVE_DIR, ymFolder);
    fs.mkdirSync(absDir, { recursive: true });
    const absPath = path.join(absDir, diskName);
    fs.writeFileSync(absPath, params.fileBuffer);

    const relPath = path.posix.join(
      "Testing_Minutes_Archive",
      ymFolder,
      diskName
    );
    // Lưu cả vào SQL VARBINARY(MAX) đối với file <= 30MB để đồng bộ 100% qua DB
    const storeInSqlBlob = params.fileBuffer.length <= 30 * 1024 * 1024;

    const req = pool
      .request()
      .input("atype", sql.VarChar(30), params.artifactType)
      .input("ed", sql.NVarChar(50), String(params.examDate || "").slice(0, 50))
      .input("sch", sql.NVarChar(255), String(params.school || "").slice(0, 255))
      .input("tt", sql.NVarChar(255), String(params.ttSh || "").slice(0, 255))
      .input(
        "sub",
        sql.VarChar(20),
        String(params.subsystem || "ALL").slice(0, 20)
      )
      .input("title", sql.NVarChar(300), String(params.title || safeFile).slice(0, 300))
      .input("fn", sql.NVarChar(260), safeFile.slice(0, 260))
      .input("mime", sql.VarChar(120), String(params.mimeType || "application/octet-stream").slice(0, 120))
      .input("fsize", sql.BigInt, params.fileBuffer.length)
      .input("scnt", sql.Int, Number(params.studentCount || 0))
      .input("rep", sql.NVarChar(sql.MAX), params.summaryReport || "")
      .input("rel", sql.NVarChar(400), relPath)
      .input(
        "blob",
        sql.VarBinary(sql.MAX),
        storeInSqlBlob ? params.fileBuffer : null
      )
      .input(
        "by",
        sql.NVarChar(120),
        String(params.createdBy || "Hệ thống").slice(0, 120)
      );

    const ins = await req.query(`
      INSERT INTO dbo.testing_minutes_archives (
        artifact_type, exam_date, school, tt_sh, subsystem,
        title, file_name, mime_type, file_size, student_count,
        summary_report, local_rel_path, file_blob, created_by
      )
      OUTPUT INSERTED.id
      VALUES (
        @atype, @ed, @sch, @tt, @sub,
        @title, @fn, @mime, @fsize, @scnt,
        @rep, @rel, @blob, @by
      )
    `);
    return Number(ins.recordset[0]?.id || 0) || null;
  } catch (err) {
    console.warn("[testing-minutes] saveTestingArchiveArtifact warning:", err);
    return null;
  }
}

export async function listTestingArchiveRecords(filters?: {
  examDate?: string;
  artifactType?: string;
  search?: string;
  limit?: number;
}): Promise<TestingArchiveRecord[]> {
  const pool = await ensureTestingMinutesSchema();
  const req = pool.request();
  const whereParts: string[] = [];

  const rawDate = String(filters?.examDate || "").split("|")[0].trim();
  if (rawDate) {
    const normDate = normalizeExamDateKey(rawDate);
    req.input("d1", sql.NVarChar(50), rawDate);
    req.input("d2", sql.NVarChar(50), normDate);
    whereParts.push(`(exam_date = @d1 OR exam_date = @d2)`);
  }

  const aType = String(filters?.artifactType || "").trim();
  if (aType && aType !== "ALL") {
    req.input("at", sql.VarChar(30), aType);
    whereParts.push(`artifact_type = @at`);
  }

  const q = String(filters?.search || "").trim();
  if (q) {
    req.input("q", sql.NVarChar(200), `%${q}%`);
    whereParts.push(
      `(title LIKE @q OR file_name LIKE @q OR school LIKE @q OR exam_date LIKE @q)`
    );
  }

  const topLimit = Math.min(300, Math.max(20, Number(filters?.limit || 150)));
  const whereSql =
    whereParts.length > 0 ? `WHERE ${whereParts.join(" AND ")}` : "";

  const res = await req.query(`
    SELECT TOP (${topLimit})
      id, artifact_type, exam_date, school, tt_sh, subsystem,
      title, file_name, mime_type, file_size, student_count,
      ISNULL(summary_report, '') AS summary_report,
      local_rel_path,
      CASE WHEN file_blob IS NOT NULL THEN 1 ELSE 0 END AS has_sql_blob,
      ISNULL(created_by, '') AS created_by,
      created_at
    FROM dbo.testing_minutes_archives
    ${whereSql}
    ORDER BY id DESC
  `);

  return res.recordset.map((r) => {
    const rel = String(r.local_rel_path || "");
    const absDisk = rel
      ? path.join(process.cwd(), "public", "uploads", rel)
      : "";
    const hasFile =
      Boolean(r.has_sql_blob) || Boolean(absDisk && fs.existsSync(absDisk));

    return {
      id: Number(r.id),
      artifactType: String(r.artifact_type) as TestingArchiveType,
      examDate: String(r.exam_date || ""),
      school: String(r.school || ""),
      ttSh: String(r.tt_sh || ""),
      subsystem: String(r.subsystem || "ALL"),
      title: String(r.title || ""),
      fileName: String(r.file_name || ""),
      mimeType: String(r.mime_type || "application/octet-stream"),
      fileSize: Number(r.file_size || 0),
      studentCount: Number(r.student_count || 0),
      summaryReport: String(r.summary_report || ""),
      hasFile,
      createdBy: String(r.created_by || "Hệ thống"),
      createdAt: r.created_at
        ? new Date(r.created_at).toISOString()
        : new Date().toISOString(),
    };
  });
}

export async function getTestingArchiveBlobById(id: number): Promise<{
  fileName: string;
  mimeType: string;
  buffer: Buffer;
} | null> {
  const pool = await ensureTestingMinutesSchema();
  const res = await pool
    .request()
    .input("id", sql.Int, id)
    .query(`
      SELECT file_name, mime_type, local_rel_path, file_blob
      FROM dbo.testing_minutes_archives
      WHERE id = @id
    `);
  if (res.recordset.length === 0) return null;
  const row = res.recordset[0];
  const fileName = String(row.file_name || "archive.bin");
  const mimeType = String(row.mime_type || "application/octet-stream");

  if (row.file_blob) {
    const buf = Buffer.isBuffer(row.file_blob)
      ? row.file_blob
      : Buffer.from(row.file_blob);
    if (buf.length > 0) return { fileName, mimeType, buffer: buf };
  }

  const rel = String(row.local_rel_path || "");
  if (rel) {
    const abs = path.join(process.cwd(), "public", "uploads", rel);
    if (fs.existsSync(abs)) {
      return { fileName, mimeType, buffer: fs.readFileSync(abs) };
    }
  }
  return null;
}

export async function deleteTestingArchiveRecord(id: number): Promise<{
  status: "success" | "error";
  message: string;
}> {
  const pool = await ensureTestingMinutesSchema();
  const res = await pool
    .request()
    .input("id", sql.Int, id)
    .query(
      `SELECT file_name, local_rel_path FROM dbo.testing_minutes_archives WHERE id = @id`
    );
  if (res.recordset.length === 0) {
    return { status: "error", message: "Không tìm thấy bản lưu trữ." };
  }
  const rel = String(res.recordset[0].local_rel_path || "");
  if (rel) {
    const abs = path.join(process.cwd(), "public", "uploads", rel);
    if (fs.existsSync(abs)) {
      try {
        fs.unlinkSync(abs);
      } catch {
        // ignore
      }
    }
  }
  await pool
    .request()
    .input("id", sql.Int, id)
    .query(`DELETE FROM dbo.testing_minutes_archives WHERE id = @id`);

  return {
    status: "success",
    message: `Đã xóa bản lưu "${res.recordset[0].file_name}".`,
  };
}

export async function loadCccdMergeMap(
  existingPool?: sql.ConnectionPool
): Promise<Record<string, string>> {
  const pool = await ensureTestingMinutesSchema(existingPool);
  const map: Record<string, string> = { ...DEFAULT_CCCD_MERGES };
  const res = await pool
    .request()
    .query(`SELECT source_cccd, target_cccd FROM dbo.testing_cccd_merges`);
  for (const row of res.recordset) {
    const s = String(row.source_cccd || "").trim().toUpperCase();
    const t = String(row.target_cccd || "").trim().toUpperCase();
    if (s && t) {
      map[s] = t;
      if (/^\d+$/.test(s)) {
        const noZero = stripLeadingZeros(s);
        if (noZero) {
          map[noZero] = t;
          map["0" + noZero] = t;
          map["00" + noZero] = t;
        }
      }
    }
  }
  return map;
}

export async function saveCccdMergeMapping(
  pool: sql.ConnectionPool,
  srcCccd: string,
  dstCccd: string
): Promise<void> {
  const srcClean = String(srcCccd || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  const dstClean = String(dstCccd || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  if (!srcClean || !dstClean || srcClean === dstClean) return;

  const variants = new Set<string>([srcClean]);
  if (/^\d+$/.test(srcClean)) {
    const noZero = stripLeadingZeros(srcClean);
    if (noZero) {
      variants.add(noZero);
      variants.add("0" + noZero);
      variants.add("00" + noZero);
    }
  }

  for (const v of variants) {
    if (v === dstClean) continue;
    await pool
      .request()
      .input("src", sql.VarChar(40), v)
      .input("dst", sql.VarChar(40), dstClean).query(`
        MERGE dbo.testing_cccd_merges AS target
        USING (SELECT @src AS source_cccd, @dst AS target_cccd) AS src
        ON target.source_cccd = src.source_cccd
        WHEN MATCHED THEN
          UPDATE SET target_cccd = src.target_cccd, updated_at = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (source_cccd, target_cccd, updated_at) VALUES (src.source_cccd, src.target_cccd, GETDATE());
      `);
  }
}

function mapRowToStudentRecord(r: any): StudentDbRecord {
  const str = (v: any) =>
    v === null || v === undefined ? "" : String(v).trim();
  return {
    cccd: str(r.cccd),
    stt: str(r.stt),
    sbd: str(r.sbd),
    name: str(r.name),
    dob: str(r.dob),
    school: str(r.school),
    hang: str(r.hang),
    pet: str(r.pet),
    exam_date: str(r.exam_date),
    ndsh: str(r.ndsh),
    ghep: str(r.ghep),
    note: str(r.note),
    gv: str(r.gv),
    dau_luat: str(r.dau_luat),
    dau_hinh: str(r.dau_hinh),
    qr_lt: str(r.qr_lt),
    qr_hinh: str(r.qr_hinh),
    qr_duong: str(r.qr_duong),
    qr_gplx: str(r.qr_gplx),
  };
}

async function loadAllStudentsMap(pool: sql.ConnectionPool): Promise<{
  list: StudentDbRecord[];
  byExact: Map<string, StudentDbRecord>;
  byStripped: Map<string, StudentDbRecord>;
}> {
  const res = await pool.request().query(`
    SELECT
      cccd, stt, sbd, name, dob, school, hang, pet, exam_date,
      ndsh, ghep, note, gv, dau_luat, dau_hinh,
      qr_lt, qr_hinh, qr_duong, qr_gplx
    FROM dbo.students
  `);
  const list = res.recordset.map(mapRowToStudentRecord);
  const byExact = new Map<string, StudentDbRecord>();
  const byStripped = new Map<string, StudentDbRecord>();

  for (const s of list) {
    if (!s.cccd) continue;
    byExact.set(s.cccd, s);
    if (/^\d+$/.test(s.cccd)) {
      const noZero = stripLeadingZeros(s.cccd);
      if (noZero) {
        const existing = byStripped.get(noZero);
        if (!existing || s.cccd.length === 12) {
          byStripped.set(noZero, s);
        }
      }
    }
  }

  return { list, byExact, byStripped };
}

function resolveOrCreateInMemory(
  cccd: string,
  byExact: Map<string, StudentDbRecord>,
  byStripped: Map<string, StudentDbRecord>,
  dirtySet: Set<string>
): StudentDbRecord | null {
  if (!cccd) return null;
  let found = byExact.get(cccd);
  if (!found && /^\d+$/.test(cccd)) {
    const noZero = stripLeadingZeros(cccd);
    if (noZero) {
      for (const cand of ["0" + noZero, noZero, "00" + noZero]) {
        if (byExact.has(cand)) {
          found = byExact.get(cand);
          break;
        }
      }
      if (!found && byStripped.has(noZero)) {
        found = byStripped.get(noZero);
      }
    }
  }

  if (!found) {
    found = {
      cccd,
      stt: "",
      sbd: "",
      name: "",
      dob: "",
      school: "",
      hang: "",
      pet: "",
      exam_date: "",
      ndsh: "",
      ghep: "",
      note: "",
      gv: "",
      dau_luat: "",
      dau_hinh: "",
      qr_lt: "",
      qr_hinh: "",
      qr_duong: "",
      qr_gplx: "",
    };
    byExact.set(cccd, found);
    if (/^\d+$/.test(cccd)) {
      const noZero = stripLeadingZeros(cccd);
      if (noZero && !byStripped.has(noZero)) {
        byStripped.set(noZero, found);
      }
    }
  }

  dirtySet.add(found.cccd);
  return found;
}

async function flushDirtyStudents(
  pool: sql.ConnectionPool,
  byExact: Map<string, StudentDbRecord>,
  dirtyCccds: Set<string>
): Promise<void> {
  const items = Array.from(dirtyCccds)
    .map((c) => byExact.get(c))
    .filter((x): x is StudentDbRecord => Boolean(x && x.cccd));
  if (items.length === 0) return;

  const BATCH_SIZE = 40;
  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    const chunk = items.slice(start, start + BATCH_SIZE);
    const req = pool.request();
    const valuesSql: string[] = [];

    chunk.forEach((s, idx) => {
      req.input(`cccd_${idx}`, sql.VarChar(20), s.cccd.slice(0, 20));
      req.input(`stt_${idx}`, sql.NVarChar(50), s.stt.slice(0, 50));
      req.input(`sbd_${idx}`, sql.NVarChar(50), s.sbd.slice(0, 50));
      req.input(`name_${idx}`, sql.NVarChar(255), s.name.slice(0, 255));
      req.input(`dob_${idx}`, sql.NVarChar(50), s.dob.slice(0, 50));
      req.input(`school_${idx}`, sql.NVarChar(255), s.school.slice(0, 255));
      req.input(`hang_${idx}`, sql.NVarChar(50), s.hang.slice(0, 50));
      req.input(`pet_${idx}`, sql.NVarChar(50), s.pet.slice(0, 50));
      req.input(`exam_date_${idx}`, sql.NVarChar(50), s.exam_date.slice(0, 50));
      req.input(`ndsh_${idx}`, sql.NVarChar(255), s.ndsh.slice(0, 255));
      req.input(`ghep_${idx}`, sql.NVarChar(255), s.ghep.slice(0, 255));
      req.input(`note_${idx}`, sql.NVarChar(255), s.note.slice(0, 255));
      req.input(`gv_${idx}`, sql.NVarChar(255), s.gv.slice(0, 255));
      req.input(`dau_luat_${idx}`, sql.NVarChar(255), s.dau_luat.slice(0, 255));
      req.input(`dau_hinh_${idx}`, sql.NVarChar(255), s.dau_hinh.slice(0, 255));
      req.input(`qr_lt_${idx}`, sql.NVarChar(sql.MAX), s.qr_lt);
      req.input(`qr_hinh_${idx}`, sql.NVarChar(sql.MAX), s.qr_hinh);
      req.input(`qr_duong_${idx}`, sql.NVarChar(sql.MAX), s.qr_duong);
      req.input(`qr_gplx_${idx}`, sql.NVarChar(sql.MAX), s.qr_gplx);

      valuesSql.push(
        `(@cccd_${idx}, @stt_${idx}, @sbd_${idx}, @name_${idx}, @dob_${idx}, @school_${idx}, @hang_${idx}, @pet_${idx}, @exam_date_${idx}, @ndsh_${idx}, @ghep_${idx}, @note_${idx}, @gv_${idx}, @dau_luat_${idx}, @dau_hinh_${idx}, @qr_lt_${idx}, @qr_hinh_${idx}, @qr_duong_${idx}, @qr_gplx_${idx})`
      );
    });

    await req.query(`
      MERGE dbo.students AS target
      USING (
        VALUES ${valuesSql.join(",\n")}
      ) AS src (
        cccd, stt, sbd, name, dob, school, hang, pet, exam_date,
        ndsh, ghep, note, gv, dau_luat, dau_hinh,
        qr_lt, qr_hinh, qr_duong, qr_gplx
      )
      ON target.cccd = src.cccd
      WHEN MATCHED THEN
        UPDATE SET
          stt = src.stt,
          sbd = src.sbd,
          name = src.name,
          dob = src.dob,
          school = src.school,
          hang = src.hang,
          pet = src.pet,
          exam_date = src.exam_date,
          ndsh = src.ndsh,
          ghep = src.ghep,
          note = src.note,
          gv = src.gv,
          dau_luat = src.dau_luat,
          dau_hinh = src.dau_hinh,
          qr_lt = src.qr_lt,
          qr_hinh = src.qr_hinh,
          qr_duong = src.qr_duong,
          qr_gplx = src.qr_gplx
      WHEN NOT MATCHED THEN
        INSERT (
          cccd, stt, sbd, name, dob, school, hang, pet, exam_date,
          ndsh, ghep, note, gv, dau_luat, dau_hinh,
          qr_lt, qr_hinh, qr_duong, qr_gplx
        )
        VALUES (
          src.cccd, src.stt, src.sbd, src.name, src.dob, src.school, src.hang, src.pet, src.exam_date,
          src.ndsh, src.ghep, src.note, src.gv, src.dau_luat, src.dau_hinh,
          src.qr_lt, src.qr_hinh, src.qr_duong, src.qr_gplx
        );
    `);
  }
}

export async function upsertPortraitsToDb(
  pool: sql.ConnectionPool,
  entries: Array<{ cccd: string; jpegBuffer: Buffer }>
): Promise<void> {
  const dedup = new Map<string, Buffer>();
  for (const e of entries) {
    const key = cleanCode(e.cccd).slice(0, 30);
    if (key && e.jpegBuffer && e.jpegBuffer.length > 64) {
      dedup.set(key, e.jpegBuffer);
    }
  }
  const items = Array.from(dedup.entries());
  if (items.length === 0) return;

  const BATCH_SIZE = 25;
  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    const chunk = items.slice(start, start + BATCH_SIZE);
    const req = pool.request();
    const valuesSql: string[] = [];
    chunk.forEach(([cccd, buf], idx) => {
      req.input(`c_${idx}`, sql.VarChar(30), cccd);
      req.input(`img_${idx}`, sql.VarBinary(sql.MAX), buf);
      valuesSql.push(`(@c_${idx}, @img_${idx})`);
    });

    await req.query(`
      MERGE dbo.testing_student_portraits AS target
      USING (VALUES ${valuesSql.join(",\n")}) AS src (cccd, image_jpeg)
      ON target.cccd = src.cccd
      WHEN MATCHED THEN
        UPDATE SET image_jpeg = src.image_jpeg, updated_at = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (cccd, image_jpeg, updated_at) VALUES (src.cccd, src.image_jpeg, GETDATE());
    `);
  }
}

export async function loadPortraitsMapFromDb(
  pool: sql.ConnectionPool,
  rawCccds: string[]
): Promise<Map<string, Buffer>> {
  const candidates = new Set<string>();
  for (const c of rawCccds) {
    const clean = cleanCode(c);
    if (!clean) continue;
    candidates.add(clean.slice(0, 30));
    const noZero = stripLeadingZeros(clean);
    if (noZero) {
      candidates.add(noZero.slice(0, 30));
      candidates.add(("0" + noZero).slice(0, 30));
    }
  }

  const allKeys = Array.from(candidates);
  const result = new Map<string, Buffer>();
  if (allKeys.length === 0) return result;

  const CHUNK_SIZE = 200;
  for (let start = 0; start < allKeys.length; start += CHUNK_SIZE) {
    const chunk = allKeys.slice(start, start + CHUNK_SIZE);
    const req = pool.request();
    const placeholders = chunk.map((k, idx) => {
      req.input(`k_${idx}`, sql.VarChar(30), k);
      return `@k_${idx}`;
    });
    const res = await req.query(`
      SELECT cccd, image_jpeg
      FROM dbo.testing_student_portraits
      WHERE cccd IN (${placeholders.join(", ")})
    `);
    for (const row of res.recordset) {
      const c = String(row.cccd || "").trim();
      const buf: Buffer | null = row.image_jpeg
        ? Buffer.isBuffer(row.image_jpeg)
          ? row.image_jpeg
          : Buffer.from(row.image_jpeg)
        : null;
      if (c && buf && buf.length > 64) {
        result.set(c, buf);
        const noZero = stripLeadingZeros(c);
        if (noZero && !result.has(noZero)) {
          result.set(noZero, buf);
        }
      }
    }
  }
  return result;
}

export async function getStudentPortraitBufferByCccd(
  rawCccd: string
): Promise<Buffer | null> {
  const clean = cleanCode(rawCccd);
  if (!clean) return null;
  const pool = await ensureTestingMinutesSchema();
  const map = await loadPortraitsMapFromDb(pool, [clean]);
  const hit = map.get(clean) || map.get(stripLeadingZeros(clean));
  if (hit) return hit;

  try {
    const nasBuf = await resolveStudentPortraitBuffer({ cccd: clean });
    if (nasBuf) {
      const jpg = await normalizePortraitToJpeg(nasBuf);
      if (jpg) {
        await upsertPortraitsToDb(pool, [{ cccd: clean, jpegBuffer: jpg }]);
        return jpg;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export async function listUploadedTestingSourceFileDetails(
  existingPool?: sql.ConnectionPool
): Promise<TestingSourceFileInfo[]> {
  try {
    const pool = await ensureTestingMinutesSchema(existingPool);
    const res = await pool.request().query(`
      SELECT file_name, file_ext, ISNULL(exam_dates_csv, '') AS exam_dates_csv, student_count, uploaded_at
      FROM dbo.testing_source_files
      ORDER BY uploaded_at DESC, file_name ASC
    `);
    return res.recordset.map((r) => ({
      fileName: String(r.file_name || "").trim(),
      fileExt: String(r.file_ext || ""),
      examDatesCsv: String(r.exam_dates_csv || ""),
      studentCount: Number(r.student_count || 0),
      uploadedAt: r.uploaded_at
        ? new Date(r.uploaded_at).toISOString()
        : new Date().toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function listUploadedTestingSourceFiles(
  existingPool?: sql.ConnectionPool
): Promise<string[]> {
  const details = await listUploadedTestingSourceFileDetails(existingPool);
  return details.map((d) => d.fileName).filter(Boolean);
}

export async function deleteTestingSourceFile(filename: string): Promise<{
  status: "success" | "error";
  message: string;
  source_files: string[];
}> {
  const pool = await ensureTestingMinutesSchema();
  const safeBase = path.basename(filename || "");
  if (!safeBase) {
    return {
      status: "error",
      message: "Tên file không hợp lệ.",
      source_files: await listUploadedTestingSourceFiles(pool),
    };
  }
  await pool
    .request()
    .input("fn", sql.NVarChar(255), safeBase)
    .query(`DELETE FROM dbo.testing_source_files WHERE file_name = @fn`);

  const remaining = await listUploadedTestingSourceFiles(pool);
  return {
    status: "success",
    message: `Đã xóa file hồ sơ gốc: ${safeBase}`,
    source_files: remaining,
  };
}

/**
 * 1. Trạng thái hệ thống tổng hợp
 */
export async function getTestingMinutesSystemStatus(): Promise<TestingSystemStatus> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const [statRes, sourceDetails] = await Promise.all([
      pool.request().query(`
        SELECT
          (SELECT COUNT(*) FROM dbo.students) AS total_students,
          (SELECT COUNT(*) FROM dbo.students WHERE sbd IS NOT NULL AND LTRIM(RTRIM(sbd)) <> '') AS sbd_count,
          (SELECT COUNT(*) FROM dbo.students
           WHERE (qr_hinh IS NOT NULL AND LTRIM(RTRIM(CAST(qr_hinh AS NVARCHAR(4000)))) <> '')
              OR (qr_gplx IS NOT NULL AND LTRIM(RTRIM(CAST(qr_gplx AS NVARCHAR(4000)))) <> '')) AS qr_count,
          (SELECT COUNT(*) FROM dbo.testing_student_portraits) AS portrait_count,
          (SELECT COUNT(*) FROM dbo.testing_minutes_archives) AS archive_count
      `),
      listUploadedTestingSourceFileDetails(pool),
    ]);
    const row = statRes.recordset[0] || {};
    const rawHost = (process.env.SQL_SERVER_NAME || "SQL Server").split(",")[0];

    return {
      status: "success",
      db_host: `${rawHost} (DP_SH_System)`,
      total_students: Number(row.total_students || 0),
      sbd_count: Number(row.sbd_count || 0),
      qr_count: Number(row.qr_count || 0),
      portrait_count: Number(row.portrait_count || 0),
      archive_count: Number(row.archive_count || 0),
      source_files: sourceDetails.map((d) => d.fileName),
      source_file_details: sourceDetails,
    };
  } catch (e: any) {
    return {
      status: "error",
      message: e?.message || String(e),
      db_host: "Lỗi kết nối",
      total_students: 0,
      sbd_count: 0,
      qr_count: 0,
      portrait_count: 0,
      archive_count: 0,
      source_files: [],
      source_file_details: [],
    };
  }
}

/**
 * 2. Danh sách Ngày thi (kèm thống kê số lượng Mô tô / Ô tô & tên Đơn vị rút gọn)
 */
export async function getTestingMinutesExamDates(): Promise<{
  status: "success" | "error";
  message?: string;
  dates: string[];
  date_options: TestingExamDateOption[];
}> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const [{ shortNameMap }, res] = await Promise.all([
      getTestingCatalogItems(pool),
      pool.request().query(`
        SELECT
          LTRIM(RTRIM(exam_date)) AS exam_date,
          LTRIM(RTRIM(ISNULL(school, ''))) AS school,
          SUM(CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(hang, '')))) LIKE 'A%' THEN 1 ELSE 0 END) AS moto_cnt,
          SUM(CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(hang, '')))) NOT LIKE 'A%' AND LTRIM(RTRIM(ISNULL(hang, ''))) <> '' THEN 1 ELSE 0 END) AS oto_cnt,
          COUNT(cccd) AS cnt
        FROM dbo.students
        WHERE exam_date IS NOT NULL AND LTRIM(RTRIM(exam_date)) <> ''
        GROUP BY LTRIM(RTRIM(exam_date)), LTRIM(RTRIM(ISNULL(school, '')))
      `),
    ]);

    const byDate = new Map<
      string,
      Map<string, { cnt: number; moto: number; oto: number }>
    >();
    for (const r of res.recordset) {
      const dStr = String(r.exam_date || "").trim();
      if (!dStr) continue;
      const schStr = String(r.school || "").trim();
      const cnt = Number(r.cnt || 0);
      const moto = Number(r.moto_cnt || 0);
      const oto = Number(r.oto_cnt || 0);
      const schMap =
        byDate.get(dStr) ||
        new Map<string, { cnt: number; moto: number; oto: number }>();
      const prev = schMap.get(schStr) || { cnt: 0, moto: 0, oto: 0 };
      schMap.set(schStr, {
        cnt: prev.cnt + cnt,
        moto: prev.moto + moto,
        oto: prev.oto + oto,
      });
      byDate.set(dStr, schMap);
    }

    const parseDateSortKey = (dStr: string): number => {
      const parts = dStr.split(/[-/.]/);
      if (parts.length === 3) {
        const p0 = parseInt(parts[0], 10);
        const p1 = parseInt(parts[1], 10);
        const p2 = parseInt(parts[2], 10);
        if (Number.isFinite(p0) && Number.isFinite(p1) && Number.isFinite(p2)) {
          if (parts[0].length === 4) return p0 * 10000 + p1 * 100 + p2;
          return p2 * 10000 + p1 * 100 + p0;
        }
      }
      return 0;
    };

    const makeSubTag = (m: number, o: number): string => {
      if (m > 0 && o > 0) return `Mô tô: ${m}, Ô tô: ${o}`;
      if (m > 0) return `Mô tô • ${m} HV`;
      if (o > 0) return `Ô tô • ${o} HV`;
      return `${m + o} HV`;
    };

    const sortedDates = Array.from(byDate.keys()).sort(
      (a, b) => parseDateSortKey(b) - parseDateSortKey(a)
    );

    const dateOptions: TestingExamDateOption[] = [];
    for (const dStr of sortedDates) {
      const schMap = byDate.get(dStr)!;
      let totalCnt = 0;
      let totalMoto = 0;
      let totalOto = 0;
      for (const v of schMap.values()) {
        totalCnt += v.cnt;
        totalMoto += v.moto;
        totalOto += v.oto;
      }
      const namedSchools = Array.from(schMap.keys())
        .filter((k) => Boolean(k))
        .sort();

      if (namedSchools.length > 1) {
        for (const sch of namedSchools) {
          const st = schMap.get(sch)!;
          const shortSch = deriveShortTrainingUnitName(sch, shortNameMap);
          dateOptions.push({
            value: `${dStr}|${sch}`,
            label: `${dStr} — ${shortSch} (${makeSubTag(st.moto, st.oto)})`,
            date: dStr,
            school: sch,
            totalCount: st.cnt,
            motoCount: st.moto,
            otoCount: st.oto,
          });
        }
        dateOptions.push({
          value: dStr,
          label: `${dStr} — Tất cả ${namedSchools.length} đơn vị (${makeSubTag(
            totalMoto,
            totalOto
          )})`,
          date: dStr,
          school: "",
          totalCount: totalCnt,
          motoCount: totalMoto,
          otoCount: totalOto,
        });
      } else if (namedSchools.length === 1) {
        const sch = namedSchools[0];
        const st = schMap.get(sch)!;
        const shortSch = deriveShortTrainingUnitName(sch, shortNameMap);
        dateOptions.push({
          value: `${dStr}|${sch}`,
          label: `${dStr} — ${shortSch} (${makeSubTag(st.moto, st.oto)})`,
          date: dStr,
          school: sch,
          totalCount: totalCnt,
          motoCount: totalMoto,
          otoCount: totalOto,
        });
      } else {
        dateOptions.push({
          value: dStr,
          label: `${dStr} (${makeSubTag(totalMoto, totalOto)})`,
          date: dStr,
          school: "",
          totalCount: totalCnt,
          motoCount: totalMoto,
          otoCount: totalOto,
        });
      }
    }

    return {
      status: "success",
      dates: sortedDates,
      date_options: dateOptions,
    };
  } catch (e: any) {
    return {
      status: "error",
      message: e?.message || String(e),
      dates: [],
      date_options: [],
    };
  }
}

/**
 * Phân tích chi tiết trạng thái Mã VietQR (gốc vs tự nội suy) cho 1 học viên bất kỳ
 */
export function evaluateStudentVietQrDetails(s: StudentDbRecord): {
  isMoto: boolean;
  qrReady: boolean;
  missingQrLabels: string[];
  qrItems: TestingStudentQrItem[];
} {
  const hangStr = String(s.hang || "").trim();
  const isMoto = hangStr ? isMotoHang(hangStr) : true;
  const ndshStr = String(s.ndsh || "").trim();
  const ndshUpper = normalizeNdsh(ndshStr);

  let rawHinh = String(s.qr_hinh || "").trim();
  if (
    isMoto &&
    rawHinh &&
    (rawHinh.includes("5406350000") || rawHinh.includes("350000"))
  ) {
    rawHinh = "";
  }
  const rawDuong = isMoto ? "" : String(s.qr_duong || "").trim();
  const rawGplx = String(s.qr_gplx || "").trim();
  const rawLt = String(s.qr_lt || "").trim();

  // Xác định môn nào BẮT BUỘC cần mã QR theo NĐSH
  let needHinh = false;
  let needDuong = false;
  const needGplx = true;

  if (isMoto) {
    const cSubj = extractNdshSubjects(ndshStr);
    const hasPet = Boolean(
      (s.pet && !["nan", "none"].includes(s.pet.toLowerCase())) ||
        (s.ghep && !["nan", "none"].includes(s.ghep.toLowerCase()))
    );
    if (cSubj) {
      needHinh = cSubj.includes("L") && cSubj.includes("H");
    } else {
      needHinh = !hasPet;
    }
  } else {
    const cleanNdsh = ndshUpper.replace(/\s+/g, "");
    if (
      !cleanNdsh ||
      cleanNdsh.includes("LẦNĐẦU") ||
      cleanNdsh.includes("LANDAU") ||
      (cleanNdsh.includes("L") &&
        cleanNdsh.includes("H") &&
        (cleanNdsh.includes("Đ") || cleanNdsh.includes("D")) &&
        !cleanNdsh.includes("LẠI") &&
        !cleanNdsh.includes("LAI"))
    ) {
      needHinh = true;
      needDuong = true;
    } else if (cleanNdsh.includes("LẠI") || cleanNdsh.includes("LAI")) {
      const subPart = cleanNdsh.replace(/SHLẠI|SHLAI|LẠI|LAI/g, "");
      const parts = subPart.split("+").filter(Boolean);
      if (parts.length >= 3) {
        needHinh = true;
        needDuong = true;
      } else if (parts.length === 2) {
        const mon2 = parts[1];
        if (mon2.includes("Đ") || mon2.includes("D")) needDuong = true;
        else if (mon2.includes("H")) needHinh = true;
      }
    }
  }

  const missingQrLabels: string[] = [];
  if (needHinh && !rawHinh) {
    missingQrLabels.push(isMoto ? "QR Hình 70k" : "QR Hình 350k");
  }
  if (needDuong && !rawDuong) {
    missingQrLabels.push("QR Đường 80k");
  }
  if (needGplx && !rawGplx) {
    missingQrLabels.push("QR GPLX 115k");
  }

  // Nội suy từ baseQr nếu học viên đã có ít nhất 1 mã VietQR gốc
  const baseQr = rawGplx || rawHinh || rawDuong || rawLt || "";
  const qrItems: TestingStudentQrItem[] = [];

  const pushItem = (
    key: "hinh" | "duong" | "gplx" | "lt",
    label: string,
    rawVal: string,
    targetAmt: number,
    isReq: boolean
  ) => {
    let finalStr = rawVal;
    let isDerived = false;
    if (!finalStr && baseQr) {
      finalStr = updateVietQrAmount(baseQr, targetAmt);
      isDerived = true;
    }
    if (!finalStr) return;
    const amt = extractVietQrAmount(finalStr) || targetAmt;
    qrItems.push({
      key,
      label,
      qrString: finalStr,
      amount: amt,
      amountDisplay:
        formatVietQrAmountDisplay(finalStr) ||
        `${amt.toLocaleString("en-US")} VNĐ`,
      isDerived,
      isRequiredByNdsh: isReq,
    });
  };

  if (isMoto) {
    pushItem("hinh", "Mã QR Thi Hình Mô tô", rawHinh, 70000, needHinh);
    pushItem("gplx", "Mã QR Cấp GPLX PET", rawGplx, 115000, needGplx);
    if (rawLt || baseQr) {
      pushItem("lt", "Mã QR Thi Lý thuyết Mô tô", rawLt, 60000, false);
    }
  } else {
    pushItem("hinh", "Mã QR Thi Hình Ô tô", rawHinh, 350000, needHinh);
    pushItem("duong", "Mã QR Thi Đường trường", rawDuong, 80000, needDuong);
    pushItem("gplx", "Mã QR Cấp GPLX PET", rawGplx, 115000, needGplx);
    if (rawLt || baseQr) {
      pushItem("lt", "Mã QR Thi Lý thuyết Ô tô", rawLt, 100000, false);
    }
  }

  return {
    isMoto,
    qrReady: missingQrLabels.length === 0,
    missingQrLabels,
    qrItems,
  };
}

function isSameExamDateValue(a: string, b: string): boolean {
  const ca = String(a || "").trim();
  const cb = String(b || "").trim();
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  return normalizeExamDateKey(ca) === normalizeExamDateKey(cb);
}

/**
 * Lấy danh sách học viên theo Ngày thi / Phân hệ HOẶC Tìm nhanh bất kỳ học viên nào để Xem Nhanh Mã QR
 */
export async function getTestingMinutesStudents(params?: {
  examDateParam?: string;
  subsystem?: TestingSubsystemFilter;
  search?: string;
  globalLookup?: boolean;
  limit?: number;
}): Promise<{
  status: "success" | "error";
  message?: string;
  students: TestingMinutesStudentRow[];
}> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const [{ shortNameMap }, { list: allStudents }, portraitCccdRes] =
      await Promise.all([
        getTestingCatalogItems(pool),
        loadAllStudentsMap(pool),
        pool.request().query(`SELECT cccd FROM dbo.testing_student_portraits`),
      ]);

    const portraitSet = new Set<string>();
    for (const r of portraitCccdRes.recordset) {
      const c = String(r.cccd || "").trim();
      if (c) {
        portraitSet.add(c);
        const nz = stripLeadingZeros(c);
        if (nz) portraitSet.add(nz);
      }
    }

    let realDate = String(params?.examDateParam || "").trim();
    let schoolFilter = "";
    if (realDate.includes("|")) {
      const idx = realDate.indexOf("|");
      schoolFilter = realDate.slice(idx + 1).trim();
      realDate = realDate.slice(0, idx).trim();
    }

    const subsystem = params?.subsystem || "ALL";
    const searchNorm = removeAccentsUpper(params?.search || "");
    const searchRawLower = String(params?.search || "")
      .trim()
      .toLowerCase();
    const isGlobal = Boolean(params?.globalLookup);

    let filtered = allStudents.filter((s) => {
      // Bỏ các bản ghi rác không có tên và không có SBD khi hiển thị danh sách
      if (!s.name && !s.sbd) return false;

      if (!isGlobal && realDate) {
        if (!isSameExamDateValue(s.exam_date, realDate)) return false;
      }
      if (!isGlobal && schoolFilter) {
        if (s.school !== schoolFilter) return false;
      }

      if (subsystem === "MOTO" && !isMotoHang(s.hang)) return false;
      if (subsystem === "OTO" && isMotoHang(s.hang)) return false;

      if (searchRawLower) {
        const hitRaw =
          s.cccd.toLowerCase().includes(searchRawLower) ||
          s.sbd.toLowerCase().includes(searchRawLower) ||
          s.stt.toLowerCase() === searchRawLower ||
          s.name.toLowerCase().includes(searchRawLower) ||
          s.gv.toLowerCase().includes(searchRawLower) ||
          s.exam_date.toLowerCase().includes(searchRawLower);
        const hitNorm =
          searchNorm && removeAccentsUpper(s.name).includes(searchNorm);
        if (!hitRaw && !hitNorm) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const aStt = /^\d+$/.test(a.stt) ? parseInt(a.stt, 10) : 999999;
      const bStt = /^\d+$/.test(b.stt) ? parseInt(b.stt, 10) : 999999;
      if (aStt !== bStt) return aStt - bStt;
      const aSbd = /^\d+$/.test(a.sbd) ? parseInt(a.sbd, 10) : 999999;
      const bSbd = /^\d+$/.test(b.sbd) ? parseInt(b.sbd, 10) : 999999;
      if (aSbd !== bSbd) return aSbd - bSbd;
      return a.name.localeCompare(b.name, "vi");
    });

    const maxItems = Math.min(2000, Math.max(10, Number(params?.limit || 1000)));
    if (filtered.length > maxItems) {
      filtered = filtered.slice(0, maxItems);
    }

    const rows: TestingMinutesStudentRow[] = filtered.map((s) => {
      const qrEval = evaluateStudentVietQrDetails(s);
      const cleanC = cleanCode(s.cccd);
      const hasPortrait =
        portraitSet.has(cleanC) || portraitSet.has(stripLeadingZeros(cleanC));

      return {
        cccd: s.cccd,
        stt: s.stt,
        sbd: s.sbd,
        name: s.name,
        dob: fixDateXml(s.dob) || s.dob,
        school: s.school,
        shortSchool: deriveShortTrainingUnitName(s.school, shortNameMap),
        hang: s.hang,
        isMoto: qrEval.isMoto,
        examDate: s.exam_date,
        ndsh: s.ndsh,
        pet: s.pet,
        ghep: s.ghep,
        gv: s.gv,
        note: s.note,
        dauLuat: s.dau_luat,
        dauHinh: s.dau_hinh,
        hasPortrait,
        qrReady: qrEval.qrReady,
        missingQrLabels: qrEval.missingQrLabels,
        qrItems: qrEval.qrItems,
      };
    });

    return {
      status: "success",
      students: rows,
    };
  } catch (e: any) {
    return {
      status: "error",
      message: e?.message || String(e),
      students: [],
    };
  }
}

function readExcelRowsAutoHeader(
  buffer: Buffer,
  headerKeywords: string[],
  scanMaxRows = 15
): { headersUpper: string[]; dataRows: string[][] } {
  const wb = XLSX.read(buffer, { type: "buffer", raw: false });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { headersUpper: [], dataRows: [] };

  const allRows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[sheetName], {
    header: 1,
    defval: "",
    raw: false,
  });
  if (allRows.length === 0) return { headersUpper: [], dataRows: [] };

  let headerIdx = 0;
  const maxScan = Math.min(scanMaxRows, allRows.length);
  for (let i = 0; i < maxScan; i++) {
    const rowStr = (allRows[i] || [])
      .map((x) => String(x || "").toUpperCase())
      .join(" ");
    if (headerKeywords.some((kw) => rowStr.includes(kw))) {
      headerIdx = i;
      break;
    }
  }

  const headersUpper = (allRows[headerIdx] || []).map((h) =>
    String(h ?? "")
      .trim()
      .toUpperCase()
  );
  const dataRows = allRows.slice(headerIdx + 1);
  return { headersUpper, dataRows };
}

function cleanCellStr(val: unknown): string {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  if (["nan", "none", "null", "undefined"].includes(s.toLowerCase())) return "";
  return s;
}

/**
 * 3. Upload Danh Sách Gốc (upload_base)
 */
export async function processUploadBaseExcel(
  filename: string,
  buffer: Buffer,
  createdBy?: string
): Promise<{ status: "success" | "error"; message: string }> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const mergeMap = await loadCccdMergeMap(pool);
    const { donViItems } = await getTestingCatalogItems(pool);
    const { headersUpper: headers, dataRows } = readExcelRowsAutoHeader(
      buffer,
      ["CCCD", "CHỨNG MINH", "SO_CMT", "CMND", "STT"],
      10
    );

    const iStt = headers.findIndex(
      (h) => ["STT", "SỐ TT", "SO TT", "TT"].includes(h) || h.includes("STT")
    );
    let iName = headers.findIndex((h) =>
      ["HO_VA_TEN_IN", "HO_VA_TEN", "HỌ VÀ TÊN", "HỌ TÊN", "HO TEN"].includes(h)
    );
    if (iName === -1) {
      const idx = headers.findIndex(
        (h) =>
          (h.includes("TÊN") || h.includes("TEN")) &&
          ![
            "ĐỆM",
            "DEM",
            "TRƯỜNG",
            "TRUONG",
            "FILE",
            "KHOA",
            "PHIEN",
            "QUOC_TICH",
            "BC",
          ].some((k) => h.includes(k))
      );
      iName = idx !== -1 ? idx : 2;
    }
    const findOrDefault = (pred: (h: string) => boolean, def: number) => {
      const idx = headers.findIndex(pred);
      return idx !== -1 ? idx : def;
    };

    const iDob = findOrDefault(
      (h) => h.includes("SINH") || h.includes("NS"),
      3
    );
    const iCccd = findOrDefault(
      (h) =>
        [
          "CCCD",
          "CHỨNG MINH",
          "CHUNG MINH",
          "SO_CMT",
          "SỐ CMT",
          "CMND",
          "ĐỊNH DANH",
          "DINH DANH",
        ].some((k) => h.includes(k)) &&
        !h.includes("NGAY") &&
        !h.includes("NOI"),
      4
    );
    const iHang = findOrDefault(
      (h) =>
        ["HẠNG", "HANG", "HANG_DE_NGHI_SH", "HANG_GPLX"].includes(h) ||
        (h.includes("HẠNG") && !h.includes("ĐÃ CÓ") && !h.includes("PET")),
      5
    );
    const iSchool = headers.findIndex(
      (h) =>
        h.includes("TRƯỜNG") || h.includes("SCHOOL") || h.includes("TEN_CSDT")
    );
    const iExamDate = headers.findIndex(
      (h) => h.includes("NGÀY THI") || h.includes("NGAY THI")
    );
    const iGv = headers.findIndex(
      (h) =>
        h.includes("GIÁO VIÊN") || h.includes("GIAO VIEN") || h.includes("GV")
    );
    const iGhep = headers.findIndex(
      (h) => h.includes("GHÉP") || h.includes("GHEP")
    );
    const iPetNum = headers.findIndex((h) =>
      [
        "SO_GPLX_DA_CO",
        "SỐ GPLX",
        "SO GPLX",
        "SỐ PET",
        "SO PET",
        "SO_PET",
      ].some((k) => h.includes(k))
    );
    const iPetClass = headers.findIndex(
      (h) =>
        h === "PET" ||
        (h.includes("PET") && !h.includes("SỐ") && !h.includes("SO")) ||
        ["HANG_GPLX_DA_CO", "HẠNG GPLX ĐÃ CÓ", "HANG GPLX DA CO"].some((k) =>
          h.includes(k)
        )
    );
    const iNote = headers.findIndex((h) =>
      ["NOTE", "GHI CHÚ", "GHI CHU", "GHI_CHU"].some((k) => h.includes(k))
    );
    const iSbd = headers.findIndex((h) =>
      [
        "SBD",
        "SO_BAO_DANH",
        "SỐ BÁO DANH",
        "SO BAO DANH",
        "SỐ BD",
        "SO BD",
      ].includes(h)
    );
    let iNdsh = headers.findIndex((h) => h === "DIENGIAI_SH");
    if (iNdsh === -1) {
      iNdsh = headers.findIndex((h) =>
        ["NĐSH", "NDSH", "NỘI DUNG", "NOI DUNG"].some((k) => h.includes(k))
      );
    }

    const { byExact, byStripped } = await loadAllStudentsMap(pool);
    const dirty = new Set<string>();
    let savedRows = 0;
    let detectedDate = "";
    let detectedSchool = "";

    for (const rList of dataRows) {
      const cccd =
        iCccd < rList.length ? cleanCccdWithMap(rList[iCccd], mergeMap) : "";
      if (!cccd) continue;

      const s = resolveOrCreateInMemory(cccd, byExact, byStripped, dirty);
      if (!s) continue;

      if (iStt !== -1 && iStt < rList.length) {
        let sttVal = cleanCellStr(rList[iStt]);
        if (sttVal.endsWith(".0")) sttVal = sttVal.slice(0, -2);
        if (sttVal) s.stt = sttVal;
      }
      if (iSbd !== -1 && iSbd < rList.length) {
        let sbdVal = cleanCellStr(rList[iSbd]);
        if (sbdVal.endsWith(".0")) sbdVal = sbdVal.slice(0, -2);
        if (sbdVal) s.sbd = sbdVal;
      }
      if (iNdsh !== -1 && iNdsh < rList.length) {
        const ndshVal = cleanCellStr(rList[iNdsh]);
        if (ndshVal) s.ndsh = ndshVal;
      }
      if (iName !== -1 && iName < rList.length) {
        s.name = cleanCellStr(rList[iName]) || s.name;
      }
      s.dob = iDob < rList.length ? cleanCellStr(rList[iDob]) : s.dob;
      s.hang = iHang < rList.length ? cleanCellStr(rList[iHang]) : s.hang;

      if (s.hang && s.hang.toUpperCase().startsWith("A")) {
        s.qr_duong = "";
        if (
          s.qr_hinh &&
          (s.qr_hinh.includes("5406350000") || s.qr_hinh.includes("350000"))
        ) {
          s.qr_hinh = "";
        }
      }

      let dfSchool =
        iSchool !== -1 && iSchool < rList.length
          ? cleanCellStr(rList[iSchool])
          : "";
      if (!dfSchool) {
        const fnUpper = filename.toUpperCase();
        const matchedCatalog = donViItems.find(
          (dv) =>
            fnUpper.includes(dv.shortName.toUpperCase()) ||
            fnUpper.includes(dv.name.toUpperCase())
        );
        if (matchedCatalog) {
          dfSchool = matchedCatalog.name;
        } else if (fnUpper.startsWith("TT") || fnUpper.includes(" TT")) {
          dfSchool = "TRUNG TÂM GDNN TIẾN THÀNH";
        } else if (fnUpper.startsWith("DP") || fnUpper.includes(" DP")) {
          dfSchool = "TRUNG TÂM GDNN ĐẠI PHÁT";
        }
      }
      if (dfSchool) {
        s.school = dfSchool;
        if (!detectedSchool) detectedSchool = dfSchool;
      }

      let dfExamDate =
        iExamDate !== -1 && iExamDate < rList.length
          ? cleanCellStr(rList[iExamDate])
          : "";
      if (!dfExamDate && filename) {
        const dm = filename.match(/(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})/);
        if (dm) dfExamDate = dm[1].replace(/\./g, "-");
      }
      if (dfExamDate) {
        s.exam_date = dfExamDate;
        if (!detectedDate) detectedDate = dfExamDate;
      }

      if (iGv !== -1 && iGv < rList.length) {
        const gvVal = cleanCellStr(rList[iGv]);
        if (gvVal) s.gv = gvVal;
      }
      if (iGhep !== -1 && iGhep < rList.length) {
        const ghepVal = cleanCellStr(rList[iGhep]);
        if (ghepVal) s.ghep = ghepVal;
      }

      const petClass =
        iPetClass !== -1 && iPetClass < rList.length
          ? cleanCellStr(rList[iPetClass])
          : "";
      let petNum =
        iPetNum !== -1 && iPetNum < rList.length
          ? cleanCellStr(rList[iPetNum])
          : "";
      if (petNum.endsWith(".0")) petNum = petNum.slice(0, -2);
      if (petNum && petClass) s.pet = `${petNum} (${petClass})`;
      else if (petNum) s.pet = petNum;
      else if (petClass) s.pet = `(${petClass})`;
      if (petClass) s.ghep = petClass;

      if (iNote !== -1 && iNote < rList.length) {
        const nVal = cleanCellStr(rList[iNote]);
        if (nVal) s.note = nVal;
      }
      savedRows += 1;
    }

    await flushDirtyStudents(pool, byExact, dirty);
    await saveTestingArchiveArtifact({
      pool,
      artifactType: "HO_SO_UPLOAD",
      examDate: detectedDate,
      school: detectedSchool,
      title: `Nạp Danh Sách Gốc (${savedRows} HV) — ${filename}`,
      fileName: filename,
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileBuffer: buffer,
      studentCount: savedRows,
      createdBy,
    });

    return {
      status: "success",
      message: `Đã lưu thành công ${savedRows} dòng Danh Sách Gốc & lưu trữ bản gốc.`,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

/**
 * 4. Upload Cập nhật SBD (upload_sbd)
 */
export async function processUploadSbdExcel(
  filename: string,
  buffer: Buffer,
  createdBy?: string
): Promise<{ status: "success" | "error"; message: string }> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const mergeMap = await loadCccdMergeMap(pool);
    const { donViItems } = await getTestingCatalogItems(pool);
    const { headersUpper: headers, dataRows } = readExcelRowsAutoHeader(
      buffer,
      ["CCCD", "CHỨNG MINH", "SO_CMT", "CMND", "SBD", "SO_BAO_DANH"],
      10
    );

    let iSbd = headers.findIndex((h) =>
      [
        "SBD",
        "SO_BAO_DANH",
        "SỐ BÁO DANH",
        "SO BAO DANH",
        "SỐ BD",
        "SO BD",
      ].includes(h)
    );
    if (iSbd === -1) {
      iSbd = headers.findIndex(
        (h) =>
          (h.includes("SBD") ||
            h.includes("BÁO DANH") ||
            h.includes("BAO_DANH")) &&
          !["PHÍ", "TIỀN", "LỆ"].some((k) => h.includes(k))
      );
    }

    const iStt = headers.findIndex(
      (h) =>
        ["STT", "SỐ TT", "SO TT", "TT"].includes(h) ||
        (h.includes("STT") && !["PHÍ", "TIỀN", "LỆ"].some((k) => h.includes(k)))
    );
    let iName = headers.findIndex((h) =>
      ["HO_VA_TEN_IN", "HO_VA_TEN", "HỌ VÀ TÊN", "HỌ TÊN", "HO TEN"].includes(h)
    );
    if (iName === -1) {
      iName = headers.findIndex(
        (h) =>
          (h.includes("HỌ VÀ TÊN") ||
            h.includes("HỌ TÊN") ||
            h.includes("TÊN") ||
            h.includes("HO_VA_TEN")) &&
          ![
            "ĐỆM",
            "DEM",
            "TRƯỜNG",
            "TRUONG",
            "FILE",
            "KHOA",
            "PHIEN",
            "QUOC_TICH",
            "BC",
          ].some((k) => h.includes(k))
      );
    }
    const iGv = headers.findIndex(
      (h) =>
        h.includes("GIÁO VIÊN") || h.includes("GIAO VIEN") || h.includes("GV")
    );
    const iSchool = headers.findIndex(
      (h) =>
        h.includes("TRƯỜNG") || h.includes("SCHOOL") || h.includes("TEN_CSDT")
    );
    const iCccd = headers.findIndex(
      (h) =>
        [
          "CCCD",
          "CHỨNG MINH",
          "CHUNG MINH",
          "SO_CMT",
          "SỐ CMT",
          "CMND",
          "ĐỊNH DANH",
          "DINH DANH",
        ].some((k) => h.includes(k)) &&
        !h.includes("NGAY") &&
        !h.includes("NOI")
    );

    if (iCccd === -1) {
      return {
        status: "error",
        message: "Không tìm thấy cột CCCD trong file SBD.",
      };
    }

    let iNdsh = headers.findIndex((h) => h === "DIENGIAI_SH");
    if (iNdsh === -1) {
      iNdsh = headers.findIndex(
        (h) =>
          ["NĐSH", "NDSH", "NỘI DUNG", "NOI DUNG", "NĐ", "ND"].some((k) =>
            h.includes(k)
          ) && h !== "NOI_DUNG_SH"
      );
    }
    const iHang = headers.findIndex(
      (h) =>
        ["HẠNG", "HANG", "HANG_DE_NGHI_SH", "HANG_GPLX"].includes(h) ||
        ((h.includes("HẠNG") || h.includes("HANG_GPLX")) &&
          !h.includes("ĐÃ CÓ") &&
          !h.includes("DA_CO") &&
          !h.includes("PET"))
    );
    let iPetNum = headers.findIndex((h) =>
      [
        "SO_GPLX_DA_CO",
        "SỐ GPLX ĐÃ CÓ",
        "SO GPLX DA CO",
        "SỐ GPLX CÓ",
        "SO GPLX CO",
      ].some((k) => h.includes(k))
    );
    if (iPetNum === -1) {
      iPetNum = headers.findIndex((h) =>
        ["SỐ GPLX", "SO GPLX", "SỐ PET", "SO PET", "SO_PET"].some((k) =>
          h.includes(k)
        )
      );
    }
    let iPetClass = headers.findIndex((h) =>
      ["PET", "HANG_GPLX_DA_CO"].includes(h)
    );
    if (iPetClass === -1) {
      iPetClass = headers.findIndex(
        (h) =>
          [
            "HẠNG PET",
            "HANG PET",
            "HẠNG GPLX ĐÃ CÓ",
            "HANG GPLX DA CO",
            "HANG_GPLX_DA_CO",
          ].some((k) => h.includes(k)) ||
          (h.includes("PET") &&
            !["SỐ", "SO", "NUMBER", "NO"].some((k) => h.includes(k)))
      );
    }
    if (iPetClass === -1) {
      iPetClass = headers.findIndex(
        (h) => h.includes("GHÉP") || h.includes("GHEP")
      );
    }
    const iExamDate = headers.findIndex(
      (h) => h.includes("NGÀY THI") || h.includes("NGAY THI")
    );
    const iGhep = headers.findIndex(
      (h) => h.includes("GHÉP") || h.includes("GHEP")
    );
    const iDob = headers.findIndex(
      (h) => h.includes("SINH") || h.includes("NS")
    );

    const { byExact, byStripped } = await loadAllStudentsMap(pool);
    const dirty = new Set<string>();
    let updatedCount = 0;
    let detectedDate = "";
    let detectedSchool = "";

    for (const rList of dataRows) {
      const cccd = cleanCccdWithMap(rList[iCccd], mergeMap);
      if (!cccd) continue;

      const s = resolveOrCreateInMemory(cccd, byExact, byStripped, dirty);
      if (!s) continue;

      const fnUpper = filename.toUpperCase();
      const matchedCatalog = donViItems.find(
        (dv) =>
          fnUpper.includes(dv.shortName.toUpperCase()) ||
          fnUpper.includes(dv.name.toUpperCase())
      );
      if (matchedCatalog) {
        s.school = matchedCatalog.name;
      } else if (fnUpper.startsWith("TT") || fnUpper.includes(" TT")) {
        s.school = "TRUNG TÂM GDNN TIẾN THÀNH";
      } else if (fnUpper.startsWith("DP") || fnUpper.includes(" DP")) {
        s.school = "TRUNG TÂM GDNN ĐẠI PHÁT";
      }

      if (iSchool !== -1 && iSchool < rList.length) {
        const schVal = cleanCellStr(rList[iSchool]);
        if (schVal) {
          const low = schVal.toLowerCase();
          const catHit = donViItems.find(
            (dv) =>
              low.includes(dv.shortName.toLowerCase()) ||
              low === dv.name.toLowerCase()
          );
          s.school = catHit ? catHit.name : schVal;
        }
      }
      if (s.school && !detectedSchool) detectedSchool = s.school;

      if (!s.exam_date && filename) {
        const dm = filename.match(/(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})/);
        if (dm) s.exam_date = dm[1].replace(/\./g, "-");
      }

      if (iSbd !== -1 && iSbd < rList.length) {
        let sbdVal = cleanCellStr(rList[iSbd]);
        if (sbdVal.endsWith(".0")) sbdVal = sbdVal.slice(0, -2);
        if (
          sbdVal.split(".").length === 2 &&
          sbdVal.split(".")[1].length === 3
        ) {
          sbdVal = sbdVal.replace(".", "");
        }
        s.sbd = sbdVal;
      }

      if (iStt !== -1 && iStt < rList.length) {
        let sttVal = cleanCellStr(rList[iStt]);
        if (sttVal.endsWith(".0")) sttVal = sttVal.slice(0, -2);
        if (sttVal) s.stt = sttVal;
      }
      if (iName !== -1 && iName < rList.length) {
        const nameVal = cleanCellStr(rList[iName]);
        if (nameVal) s.name = nameVal;
      }
      if (iGv !== -1 && iGv < rList.length) {
        const gvVal = cleanCellStr(rList[iGv]);
        if (gvVal) s.gv = gvVal;
      }
      if (iNdsh !== -1 && iNdsh < rList.length) {
        const ndVal = cleanCellStr(rList[iNdsh]);
        if (ndVal) s.ndsh = ndVal;
      }
      if (iHang !== -1 && iHang < rList.length) {
        const hVal = cleanCellStr(rList[iHang]);
        if (hVal) {
          s.hang = hVal;
          if (s.hang.toUpperCase().startsWith("A")) {
            s.qr_duong = "";
            if (
              s.qr_hinh &&
              (s.qr_hinh.includes("5406350000") || s.qr_hinh.includes("350000"))
            ) {
              s.qr_hinh = "";
            }
          }
        }
      }

      const petClass =
        iPetClass !== -1 && iPetClass < rList.length
          ? cleanCellStr(rList[iPetClass])
          : "";
      let petNum =
        iPetNum !== -1 && iPetNum < rList.length
          ? cleanCellStr(rList[iPetNum])
          : "";
      if (petNum.endsWith(".0")) petNum = petNum.slice(0, -2);
      if (petNum.includes("|")) petNum = petNum.split("|")[0].trim();

      if (petNum && petClass) s.pet = `${petNum} (${petClass})`;
      else if (petNum) s.pet = petNum;
      else if (petClass) s.pet = `(${petClass})`;

      if (petClass) s.ghep = petClass;
      if (iGhep !== -1 && iGhep < rList.length) {
        const ghepVal = cleanCellStr(rList[iGhep]);
        if (ghepVal && !s.ghep) s.ghep = ghepVal;
      }
      if (iDob !== -1 && iDob < rList.length) {
        const dobVal = cleanCellStr(rList[iDob]);
        if (dobVal) s.dob = dobVal;
      }

      let dfExamDate =
        iExamDate !== -1 && iExamDate < rList.length
          ? cleanCellStr(rList[iExamDate])
          : "";
      if (!dfExamDate && filename) {
        const dm = filename.match(/(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})/);
        if (dm) dfExamDate = dm[1].replace(/\./g, "-");
      }
      if (dfExamDate) s.exam_date = dfExamDate;
      if (s.exam_date && !detectedDate) detectedDate = s.exam_date;

      updatedCount += 1;
    }

    await flushDirtyStudents(pool, byExact, dirty);
    await saveTestingArchiveArtifact({
      pool,
      artifactType: "HO_SO_UPLOAD",
      examDate: detectedDate,
      school: detectedSchool,
      title: `Cập nhật SBD (${updatedCount} HV) — ${filename}`,
      fileName: filename,
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileBuffer: buffer,
      studentCount: updatedCount,
      createdBy,
    });

    return {
      status: "success",
      message: `Đã cập nhật thành công ${updatedCount} dòng SBD & lưu trữ bản gốc.`,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

/**
 * 5. Upload Mẫu 06 - Danh Sách Sát Hạch (upload_hphuong)
 */
export async function processUploadMau06Excel(
  filename: string,
  buffer: Buffer,
  createdBy?: string
): Promise<{ status: "success" | "error"; message: string }> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const mergeMap = await loadCccdMergeMap(pool);
    const { headersUpper: headers, dataRows } = readExcelRowsAutoHeader(
      buffer,
      ["ĐỊNH DANH", "DINH DANH", "CMND", "CCCD", "SO_CMT", "CHỨNG MINH"],
      15
    );

    const iCccd = headers.findIndex(
      (h) =>
        [
          "CCCD",
          "CMND",
          "SO_CMT",
          "SỐ CMT",
          "CHỨNG MINH",
          "ĐỊNH DANH",
          "DINH DANH",
        ].some((k) => h.includes(k)) &&
        !h.includes("NGAY") &&
        !h.includes("NOI")
    );
    const iStt = headers.findIndex((h) => h.includes("STT"));
    const iNdsh = headers.findIndex((h) =>
      ["NĐSH", "NDSH", "NĐ", "ND", "NỘI DUNG", "NOI DUNG"].some((k) =>
        h.includes(k)
      )
    );
    const iDat = headers.findIndex(
      (h) => h.includes("ĐẠT") || h.includes("DAT")
    );

    if (iCccd === -1) {
      return {
        status: "error",
        message: "Không tìm thấy cột CCCD trong file Mẫu 06.",
      };
    }

    const { byExact, byStripped } = await loadAllStudentsMap(pool);
    const dirty = new Set<string>();
    let count = 0;
    let detectedDate = "";

    for (const rList of dataRows) {
      const cccd = cleanCccdWithMap(rList[iCccd], mergeMap);
      if (!cccd) continue;
      const s = resolveOrCreateInMemory(cccd, byExact, byStripped, dirty);
      if (!s) continue;
      if (s.exam_date && !detectedDate) detectedDate = s.exam_date;

      if (iStt !== -1 && iStt < rList.length) {
        let sttVal = cleanCellStr(rList[iStt]);
        if (sttVal.endsWith(".0")) sttVal = sttVal.slice(0, -2);
        if (sttVal) s.stt = sttVal;
      }
      if (iNdsh !== -1 && iNdsh < rList.length) {
        const ndshVal = cleanCellStr(rList[iNdsh]);
        if (ndshVal) s.ndsh = ndshVal;
      }
      if (iDat !== -1 && iDat < rList.length) {
        const datVal = cleanCellStr(rList[iDat]);
        if (datVal) {
          const ndshChk = normalizeNdsh(s.ndsh || "");
          if (
            ["SH LẠI H", "SH LAI H", "SH HÌNH", "SH HINH"].some((k) =>
              ndshChk.includes(k)
            )
          ) {
            s.dau_luat = datVal;
          } else if (
            [
              "SH LẠI L",
              "SH LAI L",
              "SH ĐƯỜNG",
              "SH DUONG",
              "SH LẠI Đ",
              "SH LAI D",
            ].some((k) => ndshChk.includes(k))
          ) {
            s.dau_hinh = datVal;
          }
        }
      }
      count += 1;
    }

    await flushDirtyStudents(pool, byExact, dirty);
    await saveTestingArchiveArtifact({
      pool,
      artifactType: "HO_SO_UPLOAD",
      examDate: detectedDate,
      title: `Nạp Mẫu 06 Sát hạch (${count} HV) — ${filename}`,
      fileName: filename,
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileBuffer: buffer,
      studentCount: count,
      createdBy,
    });

    return {
      status: "success",
      message: `Đã cập nhật thành công Mẫu 06 (${count} dòng) & lưu trữ bản gốc.`,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

/**
 * 6. Upload Danh Sách Giáo Viên (upload_gv)
 */
export async function processUploadGvExcel(
  filename: string,
  buffer: Buffer,
  createdBy?: string
): Promise<{ status: "success" | "error"; message: string }> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const mergeMap = await loadCccdMergeMap(pool);
    const { headersUpper: headers, dataRows } = readExcelRowsAutoHeader(
      buffer,
      ["ĐỊNH DANH", "DINH DANH", "CMND", "CCCD", "SO_CMT", "CHỨNG MINH"],
      15
    );

    const iCccd = headers.findIndex(
      (h) =>
        [
          "CCCD",
          "CMND",
          "SO_CMT",
          "SỐ CMT",
          "CHỨNG MINH",
          "ĐỊNH DANH",
          "DINH DANH",
        ].some((k) => h.includes(k)) &&
        !h.includes("NGAY") &&
        !h.includes("NOI")
    );
    let iGv = headers.findIndex(
      (h) => h.includes("GV") || h.includes("GIAO") || h.includes("GIÁO")
    );

    if (iGv === -1 && headers.length > 0) {
      for (let i = headers.length - 1; i >= 0; i--) {
        if (
          headers[i] === "" ||
          headers[i].includes("UNNAMED") ||
          headers[i].includes("__EMPTY")
        ) {
          iGv = i;
          break;
        }
      }
    }

    if (iCccd === -1 || iGv === -1) {
      return {
        status: "error",
        message:
          "Không tìm thấy cột CCCD/ĐỊNH DANH hoặc cột Giáo Viên trong file.",
      };
    }

    const iDobGv = headers.findIndex(
      (h) => h.includes("SINH") || h.includes("NS")
    );
    const iNameGv = headers.findIndex(
      (h) =>
        ["HỌ", "TÊN", "TEN"].some((k) => h.includes(k)) &&
        !["TRƯỜNG", "TRUONG", "GV", "GIÁO"].some((k) => h.includes(k))
    );

    const { byExact, byStripped } = await loadAllStudentsMap(pool);
    const dirty = new Set<string>();
    let count = 0;
    let detectedDate = "";

    for (const rList of dataRows) {
      const rawCccdCell =
        iCccd < rList.length ? String(rList[iCccd] || "").trim() : "";
      let cccd = cleanCccdWithMap(rawCccdCell, mergeMap);

      if (
        (cccd.length < 9 ||
          rawCccdCell.includes("/") ||
          rawCccdCell.includes("-")) &&
        iDobGv !== -1 &&
        iDobGv < rList.length
      ) {
        const altCell = String(rList[iDobGv] || "").trim();
        const altCccd = cleanCccdWithMap(altCell, mergeMap);
        if (
          altCccd.length >= 9 &&
          !altCell.includes("/") &&
          !altCell.includes("-")
        ) {
          cccd = altCccd;
        }
      }

      const gvVal = iGv < rList.length ? cleanCellStr(rList[iGv]) : "";
      if (!cccd || !gvVal) continue;

      const s = resolveOrCreateInMemory(cccd, byExact, byStripped, dirty);
      if (s) {
        s.gv = gvVal;
        if (s.exam_date && !detectedDate) detectedDate = s.exam_date;
        if (iNameGv !== -1 && iNameGv < rList.length && !s.name) {
          const nm = cleanCellStr(rList[iNameGv]);
          if (nm) s.name = nm;
        }
        count += 1;
      }
    }

    await flushDirtyStudents(pool, byExact, dirty);
    await saveTestingArchiveArtifact({
      pool,
      artifactType: "HO_SO_UPLOAD",
      examDate: detectedDate,
      title: `Nạp Danh Sách Giáo Viên (${count} HV) — ${filename}`,
      fileName: filename,
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      fileBuffer: buffer,
      studentCount: count,
      createdBy,
    });

    return {
      status: "success",
      message: `Đã cập nhật thành công GV (${count} dòng) & lưu trữ bản gốc.`,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

/**
 * 7. Upload Hồ Sơ Gốc XML / Excel có ảnh — LƯU VĨNH VIỄN VÀO CSDL (không tự ý xoá kỳ cũ để phục vụ kiểm tra lại!)
 */
export async function processUploadSourceFiles(
  files: Array<{ filename: string; buffer: Buffer }>,
  createdBy?: string
): Promise<{
  status: "success" | "error";
  message: string;
  source_files?: string[];
}> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const mergeMap = await loadCccdMergeMap(pool);
    const { byExact, byStripped } = await loadAllStudentsMap(pool);

    const findExamDatesForCccds = (cccds: string[]): Set<string> => {
      const dates = new Set<string>();
      for (const c of cccds) {
        const mapped = cleanCccdWithMap(c, mergeMap);
        const stu =
          byExact.get(mapped) ||
          (/^\d+$/.test(mapped)
            ? byStripped.get(stripLeadingZeros(mapped))
            : undefined);
        if (stu?.exam_date) {
          dates.add(stu.exam_date);
        }
      }
      return dates;
    };

    const portraitBatch: Array<{ cccd: string; jpegBuffer: Buffer }> = [];
    let totalStudentsSaved = 0;

    for (const f of files) {
      const safeName = path.basename(f.filename);
      const low = safeName.toLowerCase();
      let recs: SourceStudentRecord[] = [];
      let ext = "xml";

      if (low.endsWith(".xml")) {
        recs = await parseXmlToRecords(f.buffer);
        ext = "xml";
      } else if (low.endsWith(".xlsx") || low.endsWith(".xls")) {
        recs = await parseExcelToRecords(f.buffer);
        ext = low.endsWith(".xls") ? "xls" : "xlsx";
      }

      const fileCccds = recs.map((r) => r.cccd_clean).filter(Boolean);
      const sampleCccds =
        fileCccds.length > 0
          ? fileCccds.slice(0, 50)
          : extractSampleCccdsFromSourceBuffer(safeName, f.buffer, mergeMap);
      const fileDates = findExamDatesForCccds(sampleCccds);

      for (const r of recs) {
        if (r.cccd_clean && r.img_buffer) {
          portraitBatch.push({ cccd: r.cccd_clean, jpegBuffer: r.img_buffer });
        }
      }

      totalStudentsSaved += recs.length;
      const serializableRecords = recs.map(
        ({ img_buffer: _omit, ...rest }) => rest
      );
      const datesCsv = Array.from(fileDates).join(",");

      await pool
        .request()
        .input("fn", sql.NVarChar(255), safeName.slice(0, 255))
        .input("ext", sql.VarChar(15), ext)
        .input("dates", sql.NVarChar(500), datesCsv.slice(0, 500))
        .input("cnt", sql.Int, serializableRecords.length)
        .input(
          "json",
          sql.NVarChar(sql.MAX),
          JSON.stringify(serializableRecords)
        ).query(`
          MERGE dbo.testing_source_files AS target
          USING (SELECT @fn AS file_name) AS src
          ON target.file_name = src.file_name
          WHEN MATCHED THEN
            UPDATE SET
              file_ext = @ext,
              exam_dates_csv = @dates,
              student_count = @cnt,
              records_json = @json,
              uploaded_at = GETDATE()
          WHEN NOT MATCHED THEN
            INSERT (file_name, file_ext, exam_dates_csv, student_count, records_json, uploaded_at)
            VALUES (@fn, @ext, @dates, @cnt, @json, GETDATE());
        `);

      await saveTestingArchiveArtifact({
        pool,
        artifactType: "HO_SO_UPLOAD",
        examDate: Array.from(fileDates)[0] || "",
        title: `Hồ Sơ Gốc (${serializableRecords.length} HV) — ${safeName}`,
        fileName: safeName,
        mimeType:
          ext === "xml"
            ? "application/xml"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        fileBuffer: f.buffer,
        studentCount: serializableRecords.length,
        createdBy,
      });
    }

    await upsertPortraitsToDb(pool, portraitBatch);

    const kept = await listUploadedTestingSourceFiles(pool);
    return {
      status: "success",
      message: `Đã lưu vĩnh viễn vào CSDL ${files.length} file (${totalStudentsSaved} hồ sơ, trích xuất ${portraitBatch.length} ảnh 3x4).`,
      source_files: kept,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

/**
 * 8. Upload Thư mục / Danh sách file Word Mã QR (.docx hoặc .zip chứa .docx) & Lưu trữ để kiểm tra lại
 */
export async function processUploadQrFiles(
  files: Array<{ filename: string; buffer: Buffer }>,
  createdBy?: string
): Promise<{ status: "success" | "error"; message: string }> {
  try {
    const pool = await ensureTestingMinutesSchema();
    const mergeMap = await loadCccdMergeMap(pool);

    const docxPayloads: Array<{ filename: string; buffer: Buffer }> = [];
    for (const f of files) {
      const base = path.basename(f.filename);
      if (base.startsWith("~$")) continue;
      const low = base.toLowerCase();
      if (low.endsWith(".docx")) {
        docxPayloads.push({ filename: base, buffer: f.buffer });
      } else if (low.endsWith(".zip")) {
        const z = await JSZip.loadAsync(f.buffer);
        for (const [entryPath, entry] of Object.entries(z.files)) {
          if (entry.dir) continue;
          const entryBase = path.posix.basename(entryPath);
          if (
            !entryBase.startsWith("~$") &&
            entryBase.toLowerCase().endsWith(".docx")
          ) {
            const buf = await entry.async("nodebuffer");
            docxPayloads.push({ filename: entryBase, buffer: buf });
          }
        }
      }
    }

    if (docxPayloads.length === 0) {
      return {
        status: "error",
        message:
          "Không tìm thấy file Word (.docx) nào trong thư mục / tệp đã chọn.",
      };
    }

    const { byExact, byStripped } = await loadAllStudentsMap(pool);
    const dirty = new Set<string>();
    let qrScannedCount = 0;
    const touchedStudents = new Set<string>();
    let detectedDate = "";

    for (const item of docxPayloads) {
      const entries = await scanQrCodesFromDocxBuffer(item.buffer, mergeMap);
      for (const qr of entries) {
        if (!qr.cccd || !qr.qrType) continue;
        const s = resolveOrCreateInMemory(qr.cccd, byExact, byStripped, dirty);
        if (!s) continue;
        s[qr.qrType] = qr.qrString;
        qrScannedCount += 1;
        touchedStudents.add(s.cccd);
        if (s.exam_date && !detectedDate) detectedDate = s.exam_date;
      }
    }

    await flushDirtyStudents(pool, byExact, dirty);

    // Đóng gói & Lưu trữ toàn bộ file Word QR gốc đã quét vào kho hậu kiểm
    const qrArchiveZip = new JSZip();
    for (const item of docxPayloads) {
      qrArchiveZip.file(item.filename, item.buffer);
    }
    const zipBuf = await qrArchiveZip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });
    const archiveFileName =
      docxPayloads.length === 1
        ? `${docxPayloads[0].filename}.zip`
        : `Bo_File_Word_Ma_QR_(${docxPayloads.length}_files).zip`;

    await saveTestingArchiveArtifact({
      pool,
      artifactType: "FILE_QR_WORD",
      examDate: detectedDate,
      title: `Bộ File Word Mã VietQR (${qrScannedCount} mã QR / ${touchedStudents.size} HV từ ${docxPayloads.length} file)`,
      fileName: archiveFileName,
      mimeType: "application/zip",
      fileBuffer: zipBuf,
      studentCount: touchedStudents.size,
      summaryReport: `Đã quét ${qrScannedCount} mã VietQR của ${
        touchedStudents.size
      } học viên từ các tệp:\n${docxPayloads
        .map((d) => `• ${d.filename}`)
        .join("\n")}`,
      createdBy,
    });

    return {
      status: "success",
      message: `Đã quét & lưu trữ thành công ${qrScannedCount} mã QR (${touchedStudents.size} HV) từ ${docxPayloads.length} file Word.`,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

function isSubsequence(shortS: string, longS: string): boolean {
  if (!shortS || !longS || shortS.length >= longS.length) return false;
  let sIdx = 0;
  for (let lIdx = 0; lIdx < longS.length && sIdx < shortS.length; lIdx++) {
    if (longS[lIdx] === shortS[sIdx]) sIdx += 1;
  }
  return sIdx === shortS.length;
}

function isShortOrPaddedTypoCccd(cStr: string): boolean {
  const digits = String(cStr || "").replace(/\D/g, "");
  if (!digits) return false;
  if (digits.length < 12) return true;
  if (
    digits.startsWith("00") &&
    !["001", "002", "004", "006", "008"].includes(digits.slice(0, 3))
  ) {
    return true;
  }
  return false;
}

function extractQrMeta(record: StudentDbRecord): {
  qrName: string;
  qrDate: string;
  qrTypes: string[];
  combined: string;
} {
  const blobs = [
    record.qr_hinh,
    record.qr_duong,
    record.qr_gplx,
    record.qr_lt,
  ].filter(Boolean);
  const combined = blobs.join(" ");
  let qrName = "";
  let qrDate = "";
  const m = combined.match(/([A-Z]{4,})\s+([0-9]{9,13})\s+(202[0-9]{5})/);
  if (m) {
    qrName = m[1];
    qrDate = m[3];
  }
  const qrTypes: string[] = [];
  if (record.qr_hinh) qrTypes.push("Hình");
  if (record.qr_duong) qrTypes.push("Đường");
  if (record.qr_gplx) qrTypes.push("GPLX");
  if (record.qr_lt) qrTypes.push("Lý thuyết");
  return { qrName, qrDate, qrTypes, combined };
}

/**
 * 9. Kiểm tra dữ liệu ngày thi & phát hiện CCCD thiếu số / lệch mã QR
 */
export async function checkTestingExamData(
  examDateParam: string,
  subsystem: TestingSubsystemFilter = "ALL"
): Promise<TestingCheckExamResult> {
  if (!examDateParam) {
    return { status: "error", message: "Vui lòng chọn ngày thi." };
  }
  try {
    let realDate = String(examDateParam).trim();
    let schoolFilter = "";
    if (realDate.includes("|")) {
      const idx = realDate.indexOf("|");
      schoolFilter = realDate.slice(idx + 1).trim();
      realDate = realDate.slice(0, idx).trim();
    }

    const pool = await ensureTestingMinutesSchema();
    const [{ shortNameMap }, { list: allDbRecords, byExact }] =
      await Promise.all([
        getTestingCatalogItems(pool),
        loadAllStudentsMap(pool),
      ]);

    let allStudentsOnDate = allDbRecords.filter((s) =>
      isSameExamDateValue(s.exam_date, realDate)
    );
    const valid12Map = new Map<string, StudentDbRecord>();
    for (const s of allStudentsOnDate) {
      if (s.cccd && s.cccd.length === 12) {
        valid12Map.set(s.cccd, s);
      }
    }

    const dirty = new Set<string>();
    const toDeleteCccds: string[] = [];
    for (const o of [...allDbRecords]) {
      const cStr = o.cccd;
      if (cStr.length === 11 && valid12Map.has("0" + cStr)) {
        const targetS = valid12Map.get("0" + cStr)!;
        const attrs: Array<keyof StudentDbRecord> = [
          "stt",
          "gv",
          "qr_hinh",
          "qr_duong",
          "qr_gplx",
          "qr_lt",
          "dau_luat",
          "dau_hinh",
        ];
        for (const attr of attrs) {
          if (o[attr] && !targetS[attr]) {
            targetS[attr] = o[attr];
          }
        }
        dirty.add(targetS.cccd);
        toDeleteCccds.push(cStr);
      }
    }

    if (dirty.size > 0 || toDeleteCccds.length > 0) {
      await flushDirtyStudents(pool, byExact, dirty);
      for (const delCccd of toDeleteCccds) {
        await pool
          .request()
          .input("c", sql.VarChar(30), delCccd)
          .query(`DELETE FROM dbo.students WHERE cccd = @c`);
      }
      const deletedSet = new Set(toDeleteCccds);
      allStudentsOnDate = allStudentsOnDate.filter(
        (s) => !deletedSet.has(s.cccd)
      );
    }

    const schoolsOnDate = new Map<string, StudentDbRecord[]>();
    for (const s of allStudentsOnDate) {
      const schKey = s.school || "Chưa phân trường";
      const arr = schoolsOnDate.get(schKey) || [];
      arr.push(s);
      schoolsOnDate.set(schKey, arr);
    }

    const schoolBreakdown = Array.from(schoolsOnDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([schKey, sList]) => {
        const sbdC = sList.filter((x) => Boolean(x.sbd)).length;
        const gvC = sList.filter((x) => Boolean(x.gv)).length;
        return `• ${schKey}: ${sList.length} HV (SBD: ${sbdC}/${sList.length}, GV: ${gvC}/${sList.length})`;
      });

    let students = schoolFilter
      ? allStudentsOnDate.filter((s) => s.school === schoolFilter)
      : allStudentsOnDate;

    if (subsystem === "MOTO") {
      students = students.filter((s) => isMotoHang(s.hang));
    } else if (subsystem === "OTO") {
      students = students.filter((s) => !isMotoHang(s.hang));
    }

    const total = students.length;
    const missingSbd: string[] = [];
    const missingQr: string[] = [];
    const missingGv: string[] = [];
    const unmatchedStudents: TestingUnmatchedStudent[] = [];

    let sbdCount = 0;
    let qrCount = 0;
    let qrGplxCount = 0;
    let qrHinhCount = 0;
    let qrDuongCount = 0;
    let gvCount = 0;

    for (const s of students) {
      const sbdStr = s.sbd;
      const nameStr = s.name;
      const cccdStr = s.cccd;
      const hangStr = s.hang;
      const ndshStr = s.ndsh;
      const schStr = s.school;

      const infoParts: string[] = [];
      if (!schoolFilter && schoolsOnDate.size > 1 && schStr) {
        infoParts.push(
          `[${deriveShortTrainingUnitName(schStr, shortNameMap)}]`
        );
      }
      if (sbdStr) infoParts.push(`SBD ${sbdStr}`);
      if (nameStr) infoParts.push(nameStr);
      infoParts.push(`CCCD: ${cccdStr}`);
      const infoLabel = infoParts.join(" - ");

      const extraInfo: string[] = [];
      if (hangStr) extraInfo.push(hangStr);
      if (ndshStr) extraInfo.push(ndshStr);
      const extraStr = extraInfo.length > 0 ? ` [${extraInfo.join(" - ")}]` : "";

      if (sbdStr) sbdCount += 1;
      else missingSbd.push(`• ${infoLabel}`);

      const qrEval = evaluateStudentVietQrDetails(s);
      const isMoto = qrEval.isMoto;
      let hasHinh = Boolean(s.qr_hinh);
      if (
        isMoto &&
        hasHinh &&
        (s.qr_hinh.includes("5406350000") || s.qr_hinh.includes("350000"))
      ) {
        hasHinh = false;
      }
      const hasGplx = Boolean(s.qr_gplx);
      const hasDuong = Boolean(s.qr_duong) && !isMoto;

      if (hasGplx) qrGplxCount += 1;
      if (hasHinh) qrHinhCount += 1;
      if (hasDuong) qrDuongCount += 1;

      if (!qrEval.qrReady) {
        missingQr.push(
          `• ${infoLabel}${extraStr}\n  -> Thiếu: ${qrEval.missingQrLabels.join(
            " + "
          )}`
        );
      } else {
        qrCount += 1;
      }

      const hasGv = Boolean(s.gv);
      if (hasGv) gvCount += 1;
      else missingGv.push(`• ${infoLabel}${extraStr}`);

      if (!qrEval.qrReady || !hasGv) {
        const statusTags: string[] = [];
        if (!qrEval.qrReady) {
          statusTags.push("Thiếu QR: " + qrEval.missingQrLabels.join(" + "));
        }
        if (!hasGv) statusTags.push("Thiếu GV");
        unmatchedStudents.push({
          cccd: cccdStr,
          name: nameStr,
          sbd: sbdStr,
          stt: s.stt,
          hang: hangStr,
          ndsh: ndshStr,
          school: schStr,
          missing_qr: !qrEval.qrReady,
          missing_qr_desc: qrEval.missingQrLabels.join(" + "),
          missing_gv: !hasGv,
          label: `${sbdStr ? "SBD " + sbdStr + " - " : ""}${
            nameStr || "(Chưa có tên)"
          } (${cccdStr}) [${statusTags.join(" | ")}]`,
        });
      }
    }

    let dateTagYyyymmdd = "";
    const dParts = realDate.split(/[-/.]/);
    if (dParts.length === 3) {
      if (dParts[0].length === 4) {
        dateTagYyyymmdd = `${dParts[0]}${dParts[1].padStart(
          2,
          "0"
        )}${dParts[2].padStart(2, "0")}`;
      } else {
        dateTagYyyymmdd = `${dParts[2]}${dParts[1].padStart(
          2,
          "0"
        )}${dParts[0].padStart(2, "0")}`;
      }
    }

    const validCompleteCccds = new Set<string>(
      allStudentsOnDate
        .filter((s) => s.cccd && !isShortOrPaddedTypoCccd(s.cccd) && s.sbd)
        .map((s) => s.cccd)
    );
    const deletedSet = new Set(toDeleteCccds);
    const remainingDbRecords = allDbRecords.filter(
      (x) => !deletedSet.has(x.cccd)
    );
    const allCccdSet = new Set(remainingDbRecords.map((x) => x.cccd));

    const candidateGroups = new Map<
      string,
      {
        primary_cccd: string;
        variant_cccds: string[];
        display_cccd: string;
        qr_name: string;
        name: string;
        gv: string;
        stt: string;
        qr_types: Set<string>;
        is_short: boolean;
        suggested_target_cccd: string;
      }
    >();

    const sortedUnmatchedForMatch = [...unmatchedStudents].sort((a, b) => {
      if (a.missing_qr !== b.missing_qr) return a.missing_qr ? -1 : 1;
      return a.sbd.localeCompare(b.sbd);
    });

    for (const o of remainingDbRecords) {
      const cStr = o.cccd;
      if (!cStr || validCompleteCccds.has(cStr)) continue;
      const isShort = isShortOrPaddedTypoCccd(cStr);
      if (!isShort) continue;

      const { qrName, qrDate, qrTypes, combined } = extractQrMeta(o);
      const hasAnyPayload = Boolean(
        qrTypes.length > 0 || o.gv || o.stt || o.name
      );
      if (!hasAnyPayload) continue;

      const strippedKey = stripLeadingZeros(cStr) || cStr;
      if (strippedKey.length === 11 && allCccdSet.has("0" + strippedKey)) {
        continue;
      }

      const matchesDateQr = Boolean(
        dateTagYyyymmdd &&
          (combined.includes(dateTagYyyymmdd) || qrDate === dateTagYyyymmdd)
      );
      const matchesExamDate = isSameExamDateValue(o.exam_date, realDate);
      const noExamDateOrOtherQr =
        !o.exam_date && (!qrDate || qrDate === dateTagYyyymmdd);

      let matchedTarget = "";
      const oNormName = qrName || removeAccentsUpper(o.name || "");
      for (const u of sortedUnmatchedForMatch) {
        const uStripped = stripLeadingZeros(u.cccd);
        const uNormName = removeAccentsUpper(u.name);
        if (
          (oNormName && uNormName && oNormName === uNormName) ||
          isSubsequence(strippedKey, uStripped) ||
          isSubsequence(strippedKey, u.cccd)
        ) {
          matchedTarget = u.cccd;
          break;
        }
      }

      if (
        !(
          matchesDateQr ||
          matchesExamDate ||
          matchedTarget ||
          noExamDateOrOtherQr
        )
      ) {
        continue;
      }

      const grp = candidateGroups.get(strippedKey) || {
        primary_cccd: cStr,
        variant_cccds: [],
        display_cccd: cStr,
        qr_name: "",
        name: "",
        gv: "",
        stt: "",
        qr_types: new Set<string>(),
        is_short: isShort,
        suggested_target_cccd: "",
      };

      if (!grp.variant_cccds.includes(cStr)) {
        grp.variant_cccds.push(cStr);
      }
      for (const vc of grp.variant_cccds) {
        if (vc.length < 12 && vc.startsWith("0")) {
          grp.display_cccd = vc;
          break;
        }
      }
      if (qrName && !grp.qr_name) grp.qr_name = qrName;
      if (o.name && !grp.name) grp.name = o.name;
      if (o.gv && !grp.gv) grp.gv = o.gv;
      if (o.stt && !grp.stt) grp.stt = o.stt;
      for (const qt of qrTypes) grp.qr_types.add(qt);
      if (matchedTarget && !grp.suggested_target_cccd) {
        grp.suggested_target_cccd = matchedTarget;
      }
      candidateGroups.set(strippedKey, grp);
    }

    unmatchedStudents.sort((a, b) => {
      if (a.missing_qr !== b.missing_qr) return a.missing_qr ? -1 : 1;
      const aNum = /^\d+$/.test(a.sbd) ? parseInt(a.sbd, 10) : 999999;
      const bNum = /^\d+$/.test(b.sbd) ? parseInt(b.sbd, 10) : 999999;
      return aNum - bNum;
    });

    const shortCccdCandidates: TestingShortCccdCandidate[] = Array.from(
      candidateGroups.values()
    ).map((grp) => ({
      source_cccd: grp.primary_cccd,
      display_cccd: grp.display_cccd,
      variant_cccds: grp.variant_cccds,
      qr_name: grp.qr_name || grp.name || "(Không rõ tên)",
      gv: grp.gv,
      stt: grp.stt,
      qr_types: Array.from(grp.qr_types).sort(),
      is_short: grp.is_short,
      suggested_target_cccd: grp.suggested_target_cccd,
    }));

    return {
      status: "success",
      exam_date: realDate,
      school_filter: schoolFilter,
      school_breakdown: schoolBreakdown,
      total,
      sbd_count: sbdCount,
      qr_count: qrCount,
      qr_gplx_count: qrGplxCount,
      qr_hinh_count: qrHinhCount,
      qr_duong_count: qrDuongCount,
      gv_count: gvCount,
      missing_sbd: missingSbd,
      missing_qr: missingQr,
      missing_gv: missingGv,
      unmatched_students: unmatchedStudents,
      short_cccd_candidates: shortCccdCandidates,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

/**
 * 10. Kết hợp CCCD thiếu số / lệch số vào học viên chuẩn
 */
export async function mergeTestingShortCccd(
  sourceCccdRaw: string,
  targetCccdRaw: string
): Promise<{ status: "success" | "error"; message: string }> {
  const sourceCccd = String(sourceCccdRaw || "").trim();
  const targetCccd = String(targetCccdRaw || "").trim();
  if (!sourceCccd || !targetCccd) {
    return {
      status: "error",
      message: "Vui lòng chọn mã CCCD bị thiếu và học viên cần kết hợp.",
    };
  }
  if (sourceCccd === targetCccd) {
    return { status: "error", message: "Mã CCCD nguồn và đích trùng nhau." };
  }

  try {
    const pool = await ensureTestingMinutesSchema();
    const { list: allRecords, byExact } = await loadAllStudentsMap(pool);

    const targetStudent = byExact.get(targetCccd);
    if (!targetStudent) {
      return {
        status: "error",
        message: `Không tìm thấy học viên đích có CCCD ${targetCccd}.`,
      };
    }

    const strippedSrc = stripLeadingZeros(sourceCccd);
    const sourceRecords = allRecords.filter(
      (r) =>
        r.cccd &&
        r.cccd !== targetCccd &&
        (r.cccd === sourceCccd ||
          (strippedSrc && stripLeadingZeros(r.cccd) === strippedSrc))
    );

    if (sourceRecords.length === 0) {
      return {
        status: "error",
        message: `Không tìm thấy bản ghi CCCD thiếu (${sourceCccd}) trong CSDL.`,
      };
    }

    const fieldDefs: Array<[keyof StudentDbRecord, string]> = [
      ["qr_hinh", "QR Hình"],
      ["qr_duong", "QR Đường"],
      ["qr_gplx", "QR GPLX"],
      ["qr_lt", "QR Lý thuyết"],
      ["gv", "Giáo viên"],
      ["stt", "STT Mẫu 06"],
      ["dau_luat", "Đậu Luật"],
      ["dau_hinh", "Đậu Hình"],
    ];

    const mergedFields: string[] = [];
    const mergedVariants: string[] = [];

    for (const src of sourceRecords) {
      mergedVariants.push(src.cccd);
      for (const [attr, label] of fieldDefs) {
        const val = src[attr];
        if (val) {
          targetStudent[attr] = val;
          if (!mergedFields.includes(label)) mergedFields.push(label);
        }
      }
    }

    await flushDirtyStudents(pool, byExact, new Set([targetStudent.cccd]));
    for (const vCccd of mergedVariants) {
      await pool
        .request()
        .input("c", sql.VarChar(30), vCccd)
        .query(`DELETE FROM dbo.students WHERE cccd = @c`);
      await saveCccdMergeMapping(pool, vCccd, targetCccd);
    }
    if (strippedSrc) {
      await saveCccdMergeMapping(pool, "0" + strippedSrc, targetCccd);
      await saveCccdMergeMapping(pool, "00" + strippedSrc, targetCccd);
    }

    const fieldsStr =
      mergedFields.length > 0 ? mergedFields.join(", ") : "thông tin";
    const targetName = targetStudent.name || targetCccd;
    return {
      status: "success",
      message: `Đã kết hợp (${fieldsStr}) từ CCCD thiếu [${mergedVariants.join(
        ", "
      )}] vào học viên ${targetName} (${targetCccd})!`,
    };
  } catch (e: any) {
    return { status: "error", message: e?.message || String(e) };
  }
}

/**
 * 11. Xuất Danh Sách Thi Sát Hạch chuẩn (ĐÃ SỬA LỖI: lọc đúng Ngày thi / Đơn vị / Phân hệ / Học viên chọn,
 * sắp xếp đúng số STT/SBD, giữ số 0 đầu CCCD, và tự động lưu trữ hậu kiểm vào Kho Lưu Trữ!)
 */
export async function exportTestingExamListBuffer(params?: {
  examDateParam?: string;
  donVi?: string;
  ttSh?: string;
  subsystem?: TestingSubsystemFilter;
  selectedCccds?: string[];
  createdBy?: string;
}): Promise<{
  status: "success" | "error";
  message?: string;
  buffer?: Buffer;
  fileName?: string;
  studentCount?: number;
}> {
  const pool = await ensureTestingMinutesSchema();
  const [{ shortNameMap }, { list: allStudents }] = await Promise.all([
    getTestingCatalogItems(pool),
    loadAllStudentsMap(pool),
  ]);

  let realDate = String(params?.examDateParam || "").trim();
  let schoolFilter = "";
  if (realDate.includes("|")) {
    const idx = realDate.indexOf("|");
    schoolFilter = realDate.slice(idx + 1).trim();
    realDate = realDate.slice(0, idx).trim();
  }
  const subsystem = params?.subsystem || "ALL";
  const selectedSet =
    params?.selectedCccds && params.selectedCccds.length > 0
      ? new Set(params.selectedCccds.map((c) => stripLeadingZeros(cleanCode(c))))
      : null;

  const filtered = allStudents.filter((s) => {
    if (!s.name && !s.sbd) return false;
    if (selectedSet) {
      return selectedSet.has(stripLeadingZeros(cleanCode(s.cccd)));
    }
    if (realDate && !isSameExamDateValue(s.exam_date, realDate)) return false;
    if (schoolFilter && s.school !== schoolFilter) return false;
    if (subsystem === "MOTO" && !isMotoHang(s.hang)) return false;
    if (subsystem === "OTO" && isMotoHang(s.hang)) return false;
    return true;
  });

  if (filtered.length === 0) {
    return {
      status: "error",
      message:
        "Không có học viên nào khớp với bộ lọc Ngày thi / Đơn vị / Phân hệ đang chọn để xuất danh sách.",
    };
  }

  filtered.sort((a, b) => {
    const aStt = /^\d+$/.test(a.stt) ? parseInt(a.stt, 10) : 999999;
    const bStt = /^\d+$/.test(b.stt) ? parseInt(b.stt, 10) : 999999;
    if (aStt !== bStt) return aStt - bStt;
    const aSbd = /^\d+$/.test(a.sbd) ? parseInt(a.sbd, 10) : 999999;
    const bSbd = /^\d+$/.test(b.sbd) ? parseInt(b.sbd, 10) : 999999;
    if (aSbd !== bSbd) return aSbd - bSbd;
    return a.name.localeCompare(b.name, "vi");
  });

  const displaySchool =
    String(params?.donVi || "").trim() ||
    schoolFilter ||
    "TẤT CẢ ĐƠN VỊ ĐÀO TẠO";
  const displayDate = realDate || "Tất cả kỳ thi";
  const displayTtSh = params?.ttSh || "";

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Danh_Sach_Thi_Sat_Hach");

  // Tiêu đề trang in chuyên nghiệp
  ws.mergeCells("A1:M1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `DANH SÁCH HỌC VIÊN DỰ THI SÁT HẠCH LÁI XE${
    subsystem === "MOTO"
      ? " MÔ TÔ"
      : subsystem === "OTO"
      ? " Ô TÔ"
      : ""
  }`;
  titleCell.font = { name: "Times New Roman", size: 14, bold: true };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };

  ws.mergeCells("A2:M2");
  const subCell = ws.getCell("A2");
  subCell.value = `Ngày thi: ${displayDate}   |   Đơn vị: ${displaySchool}${
    displayTtSh ? `   |   Sân thi: ${displayTtSh}` : ""
  }   |   Tổng số: ${filtered.length} học viên`;
  subCell.font = { name: "Times New Roman", size: 11, italic: true };
  subCell.alignment = { horizontal: "center", vertical: "middle" };

  const headers = [
    "STT",
    "SBD",
    "Họ và tên",
    "Ngày sinh",
    "Số CCCD",
    "Hạng",
    "Nội dung SH",
    "Hạng PET",
    "Số GPLX đã có",
    "Giáo viên",
    "Đơn vị đào tạo",
    "Ngày thi",
    "Trạng thái Mã QR",
  ];
  const colWidths = [7, 10, 28, 13, 16, 8, 20, 10, 17, 22, 20, 13, 24];

  const headerRow = ws.getRow(4);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: "Times New Roman", size: 11, bold: true };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
    ws.getColumn(i + 1).width = colWidths[i];
  });
  headerRow.height = 24;

  filtered.forEach((s, idx) => {
    const petVal = s.pet || "";
    let petNum = petVal.includes("(") ? petVal.split("(")[0].trim() : petVal;
    if (petNum.endsWith(".0")) petNum = petNum.slice(0, -2);
    let petClass = s.ghep || "";
    if (!petClass && petVal.includes("(")) {
      petClass = petVal.split("(")[1].replace(")", "").trim();
    }
    const qrEval = evaluateStudentVietQrDetails(s);
    const qrStatusStr = qrEval.qrReady
      ? `Đủ QR (${qrEval.qrItems
          .filter((q) => q.isRequiredByNdsh)
          .map((q) => q.key.toUpperCase())
          .join("+")})`
      : `Thiếu: ${qrEval.missingQrLabels.join(", ")}`;

    const r = ws.getRow(5 + idx);
    const values = [
      s.stt ? (Number.isFinite(Number(s.stt)) ? Number(s.stt) : s.stt) : idx + 1,
      s.sbd || "",
      s.name || "",
      formatDobForExcel(s.dob),
      s.cccd || "",
      s.hang || "",
      s.ndsh || "",
      petClass,
      petNum,
      s.gv || "",
      deriveShortTrainingUnitName(s.school, shortNameMap) || s.school || "",
      s.exam_date || "",
      qrStatusStr,
    ];

    values.forEach((val, colIdx) => {
      const c = r.getCell(colIdx + 1);
      c.value = val as any;
      c.font = { name: "Times New Roman", size: 11 };
      if (colIdx === 4 || colIdx === 8) {
        c.numFmt = "@";
      }
      c.alignment = {
        vertical: "middle",
        horizontal: [0, 1, 3, 4, 5, 7, 11].includes(colIdx) ? "center" : "left",
      };
      c.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });
  });

  const out = Buffer.from(await wb.xlsx.writeBuffer());
  const dateSlug = (realDate || "Tat_Ca").replace(/[^0-9A-Za-z_-]/g, "-");
  const shortSch = schoolFilter
    ? deriveShortTrainingUnitName(schoolFilter, shortNameMap).replace(/\s+/g, "_")
    : "TatCa";
  const fileName = `Danh_Sach_Thi_SH_${shortSch}_${dateSlug}_(${filtered.length}_HV).xlsx`;

  await saveTestingArchiveArtifact({
    pool,
    artifactType: "DANH_SACH_THI",
    examDate: realDate,
    school: schoolFilter || params?.donVi || "",
    ttSh: displayTtSh,
    subsystem,
    title: `Danh sách dự thi Sát hạch ngày ${displayDate} (${filtered.length} HV)`,
    fileName,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    fileBuffer: out,
    studentCount: filtered.length,
    summaryReport: `Xuất danh sách dự thi Sát hạch:\n• Ngày thi: ${displayDate}\n• Đơn vị: ${displaySchool}\n• Tổng số học viên: ${filtered.length} HV`,
    createdBy: params?.createdBy,
  });

  return {
    status: "success",
    buffer: out,
    fileName,
    studentCount: filtered.length,
  };
}

/**
 * 12. Tạo Biên Bản / Thẻ Thi / In Tất Cả / In Lẻ + Tự động lưu trữ hậu kiểm vào Kho Lưu Trữ
 */
export async function executeTestingPrintDocs(params: {
  printType: TestingPrintType;
  config: TestingPrintConfig;
  isTestPrint?: boolean;
  testIdFilter?: string;
  examDate?: string;
  createdBy?: string;
}): Promise<{
  status: "success" | "error";
  message: string;
  summary_report?: string;
  fileBuffer?: Buffer;
  fileName?: string;
  mimeType?: string;
}> {
  const { printType, isTestPrint = false } = params;
  const config: TestingPrintConfig = { ...params.config };
  let realDate = String(params.examDate || "").trim();
  let schoolFilter = "";

  if (realDate.includes("|")) {
    const idx = realDate.indexOf("|");
    schoolFilter = realDate.slice(idx + 1).trim();
    realDate = realDate.slice(0, idx).trim();
    if (schoolFilter && !String(config.don_vi || "").trim()) {
      config.don_vi = schoolFilter;
    }
  } else {
    schoolFilter = "";
  }
  config.exam_date = realDate;

  try {
    const pool = await ensureTestingMinutesSchema();
    const [{ shortNameMap }, mergeMap, sourceRowsRes, { list: dbStudents }] =
      await Promise.all([
        getTestingCatalogItems(pool),
        loadCccdMergeMap(pool),
        pool.request().query(`
          SELECT file_name, records_json
          FROM dbo.testing_source_files
          ORDER BY uploaded_at DESC, file_name ASC
        `),
        loadAllStudentsMap(pool),
      ]);

    config.don_vi_short = deriveShortTrainingUnitName(
      config.don_vi,
      shortNameMap
    );

    const subsystem = config.subsystem || "ALL";
    const selectedCccdsSet =
      config.selected_cccds && config.selected_cccds.length > 0
        ? new Set(
            config.selected_cccds.map((c) => stripLeadingZeros(cleanCode(c)))
          )
        : null;

    // Gộp toàn bộ hồ sơ gốc đã nạp theo CCCD (ưu tiên bản mới nhất)
    const sourceRecordByStrippedCccd = new Map<string, SourceStudentRecord>();
    const allSourceRecordsOrdered: SourceStudentRecord[] = [];

    for (const sRow of sourceRowsRes.recordset || []) {
      let parsedRecs: SourceStudentRecord[] = [];
      try {
        parsedRecs = JSON.parse(String(sRow.records_json || "[]"));
      } catch {
        parsedRecs = [];
      }
      for (const rec of parsedRecs) {
        const key = stripLeadingZeros(
          cleanCccdWithMap(rec.cccd_clean || rec.cccd_raw, mergeMap)
        );
        if (key && !sourceRecordByStrippedCccd.has(key)) {
          sourceRecordByStrippedCccd.set(key, rec);
          allSourceRecordsOrdered.push(rec);
        }
      }
    }

    const rawTestId = String(params.testIdFilter || "").trim();
    const testIdNorm = stripLeadingZeros(rawTestId.toLowerCase());

    // Xác định tập học viên mục tiêu từ CSDL + Hồ Sơ Gốc (tự tổng hợp từ CSDL nếu ngày thi chưa có XML riêng!)
    let records: SourceStudentRecord[] = [];

    const buildRecordFromDbStudent = (
      s: StudentDbRecord,
      idxFallback: number
    ): SourceStudentRecord => {
      const petVal = s.pet || "";
      let petNum = petVal.includes("(") ? petVal.split("(")[0].trim() : petVal;
      if (petNum.endsWith(".0")) petNum = petNum.slice(0, -2);
      let petClass = s.ghep || "";
      if (!petClass && petVal.includes("(")) {
        petClass = petVal.split("(")[1].replace(")", "").trim();
      }
      const rank = normalizeRank(s.hang);
      return {
        name: s.name || s.cccd,
        cccd_raw: s.cccd,
        cccd_clean: cleanCode(s.cccd),
        ngay_sinh: s.dob,
        dob: fixDateXml(s.dob),
        hang: rank,
        rank,
        ndsh: s.ndsh || "",
        hang_gplx_da_co: petClass,
        so_gplx_da_co: petNum,
        tt_xml: s.stt || String(idxFallback + 1),
        note: s.note || "",
      };
    };

    if (selectedCccdsSet && selectedCccdsSet.size > 0) {
      const targetDb = dbStudents.filter((s) =>
        selectedCccdsSet.has(stripLeadingZeros(cleanCode(s.cccd)))
      );
      targetDb.forEach((s, idx) => {
        const key = stripLeadingZeros(cleanCode(s.cccd));
        const fromSrc = sourceRecordByStrippedCccd.get(key);
        records.push(
          fromSrc ? { ...fromSrc } : buildRecordFromDbStudent(s, idx)
        );
      });
    } else if (realDate) {
      const dateDbStudents = dbStudents.filter((s) => {
        if (!s.cccd || (!s.name && !s.sbd)) return false;
        if (!isSameExamDateValue(s.exam_date, realDate)) return false;
        if (schoolFilter && s.school !== schoolFilter) return false;
        if (subsystem === "MOTO" && !isMotoHang(s.hang)) return false;
        if (subsystem === "OTO" && isMotoHang(s.hang)) return false;
        return true;
      });

      dateDbStudents.forEach((s, idx) => {
        const key = stripLeadingZeros(cleanCode(s.cccd));
        const fromSrc = sourceRecordByStrippedCccd.get(key);
        records.push(
          fromSrc ? { ...fromSrc } : buildRecordFromDbStudent(s, idx)
        );
      });
    } else if (allSourceRecordsOrdered.length > 0) {
      records = allSourceRecordsOrdered.filter((r) => {
        if (subsystem === "MOTO" && !isMotoHang(r.rank || r.hang)) return false;
        if (subsystem === "OTO" && isMotoHang(r.rank || r.hang)) return false;
        return true;
      });
    }

    // Lọc In Lẻ theo STT / SBD / CCCD
    if (testIdNorm) {
      const poolRows = realDate
        ? dbStudents.filter((s) => isSameExamDateValue(s.exam_date, realDate))
        : dbStudents;

      let matchedStudent: StudentDbRecord | undefined;
      for (const row of poolRows) {
        if (schoolFilter && row.school && row.school !== schoolFilter) continue;
        const cNorm = stripLeadingZeros(cleanCode(row.cccd).toLowerCase());
        const sttNorm = stripLeadingZeros(String(row.stt || "").toLowerCase());
        const sbdNorm = stripLeadingZeros(String(row.sbd || "").toLowerCase());
        if (
          cNorm &&
          (testIdNorm === cNorm ||
            testIdNorm === sttNorm ||
            testIdNorm === sbdNorm)
        ) {
          matchedStudent = row;
          break;
        }
      }

      if (matchedStudent) {
        const key = stripLeadingZeros(cleanCode(matchedStudent.cccd));
        const fromSrc = sourceRecordByStrippedCccd.get(key);
        records = [
          fromSrc
            ? { ...fromSrc }
            : buildRecordFromDbStudent(matchedStudent, 0),
        ];
      } else {
        records = records.filter((r) => {
          const ttXml = stripLeadingZeros(String(r.tt_xml || "").toLowerCase());
          const cccd = stripLeadingZeros(r.cccd_clean.toLowerCase());
          return testIdNorm === ttXml || testIdNorm === cccd;
        });
        if (records.length > 1) records = records.slice(0, 1);
      }
    } else if (isTestPrint && records.length > 0) {
      records = records.slice(0, 1);
    }

    if (records.length === 0) {
      return {
        status: "error",
        message: rawTestId
          ? `Không tìm thấy học viên khớp với STT / SBD / CCCD "${rawTestId}".`
          : "Không có học viên nào khớp với Ngày thi / Đơn vị / Phân hệ đang chọn. Vui lòng chọn Ngày thi hoặc nạp Hồ Sơ Gốc.",
      };
    }

    // Nạp hàng loạt ảnh chân dung từ dbo.testing_student_portraits
    const dbPortraitMap = await loadPortraitsMapFromDb(
      pool,
      records.map((r) => r.cccd_clean || r.cccd_raw)
    );
    for (const r of records) {
      if (!r.img_buffer) {
        const clean = cleanCode(r.cccd_clean || r.cccd_raw);
        const noZero = stripLeadingZeros(clean);
        r.img_buffer =
          dbPortraitMap.get(clean) ||
          (noZero ? dbPortraitMap.get(noZero) : undefined) ||
          null;
      }
    }

    const recordsGplxInfo = new Map<
      string,
      { hang: string; so: string; rank: string }
    >();
    const recordsCccdCleanMap = new Map<string, string>();
    for (const r of records) {
      if (r.cccd_clean) {
        recordsCccdCleanMap.set(stripLeadingZeros(r.cccd_clean), r.cccd_clean);
        recordsGplxInfo.set(r.cccd_clean, {
          hang: r.hang_gplx_da_co || "",
          so: r.so_gplx_da_co || "",
          rank: r.hang || r.rank || "",
        });
      }
    }

    const dbSbd: Record<string, DbSbdMapEntry> = {};
    const dbGv: Record<string, string> = {};
    const dbQrs: Record<string, DbQrMapEntry> = {};

    for (const s of dbStudents) {
      if (!s.cccd) continue;
      const dbCccdStripped = stripLeadingZeros(cleanCode(s.cccd));
      const cccdClean =
        recordsCccdCleanMap.get(dbCccdStripped) || dbCccdStripped;

      let hangVal = s.ghep || "";
      if (["nan", "none"].includes(hangVal.toLowerCase())) hangVal = "";
      let soVal = "";

      if (s.pet) {
        const petStr = s.pet.trim();
        if (!["nan", "none"].includes(petStr.toLowerCase())) {
          const m1 = petStr.match(/(\d{9,12})\s*\((.*?)\)/);
          const m2 = petStr.match(/(.*?)\s*\((\d{9,12})\)/);
          if (m1) {
            soVal = m1[1];
            if (!hangVal) hangVal = m1[2];
          } else if (m2) {
            soVal = m2[2];
            if (!hangVal) hangVal = m2[1];
          } else {
            const cleanP = petStr.replace(/[^0-9]/g, "");
            if (cleanP.length >= 8) {
              soVal = cleanP;
            } else {
              const mHang = petStr.match(/\(([a-zA-Z0-9]+)\)/);
              if (mHang && !hangVal) hangVal = mHang[1];
              else soVal = petStr;
            }
          }
        }
      }

      const rInfo = recordsGplxInfo.get(cccdClean);
      if (!s.sbd && !s.ghep && !s.pet && rInfo) {
        if (!hangVal) hangVal = rInfo.hang || "";
        if (!soVal) soVal = rInfo.so || "";
      }

      if (soVal.includes("|")) soVal = soVal.split("|")[0].trim();
      if (soVal.endsWith(".0")) soVal = soVal.slice(0, -2);
      soVal = soVal.trim();
      if (["nan", "none"].includes(soVal.toLowerCase())) soVal = "";

      let cleanHang = hangVal.replace(/^(?:hạng|hang)\s*/i, "").trim();
      if (["nan", "none"].includes(cleanHang.toLowerCase())) cleanHang = "";

      const studRank = s.hang || rInfo?.rank || "";
      const isMoto = Boolean(
        studRank && studRank.toUpperCase().trim().startsWith("A")
      );

      const ndshNorm = normalizeNdsh(s.ndsh || "");
      const sCond = ndshNorm.replace(/\s+/g, "");
      const cSubjMoto = extractNdshSubjects(s.ndsh || "");

      let soPetVal = "";
      let dauLuatVal = "";
      let dauHinhVal = "";
      let dauDuongVal = "";

      const hasBothLH = cSubjMoto.includes("L") && cSubjMoto.includes("H");
      const isShLaiL = cSubjMoto.includes("L") && !cSubjMoto.includes("H");
      const isShLaiH = cSubjMoto.includes("H") && !cSubjMoto.includes("L");

      if (isMoto) {
        if (soVal || cleanHang) {
          dauLuatVal = cleanHang ? `HV có PET hạng ${cleanHang}` : "HV có PET";
          soPetVal = soVal;
          dauHinhVal = "";
        } else {
          soPetVal = "";
          if (ndshNorm.includes("GPLX")) {
            dauLuatVal = "HỌC VIÊN ĐẬU LUẬT";
            dauHinhVal = "HỌC VIÊN ĐẬU HÌNH";
          } else if (isShLaiH) {
            dauLuatVal = "HỌC VIÊN ĐẬU LUẬT";
            dauHinhVal = "";
          } else if (isShLaiL) {
            dauLuatVal = "";
            dauHinhVal = "HỌC VIÊN ĐẬU HÌNH";
          } else if (hasBothLH) {
            dauLuatVal = "";
            dauHinhVal = "";
          } else {
            if (s.dau_luat) dauLuatVal = "HỌC VIÊN ĐẬU LUẬT";
            if (s.dau_hinh) dauHinhVal = "HỌC VIÊN ĐẬU HÌNH";
          }
        }
      } else {
        soPetVal = "";
        cleanHang = "";
        const cSubj = ndshNorm.replace(/SH|LẦN ĐẦU|LẠI|LAN DAU|LAI|\s+/g, "");

        if (
          cSubj === "L+H+Đ" ||
          (cSubj.includes("L") &&
            cSubj.includes("H") &&
            (cSubj.includes("Đ") || cSubj.includes("D")))
        ) {
          dauLuatVal = "";
          dauHinhVal = "";
          dauDuongVal = "";
        } else if (ndshNorm.includes("GPLX")) {
          dauLuatVal = "HỌC VIÊN ĐẬU LUẬT";
          dauHinhVal = "HỌC VIÊN ĐẬU HÌNH";
          dauDuongVal = "HỌC VIÊN ĐẬU ĐƯỜNG";
        } else if (
          cSubj === "H+Đ" ||
          (cSubj.includes("H") && (cSubj.includes("Đ") || cSubj.includes("D")))
        ) {
          dauLuatVal = "HỌC VIÊN ĐẬU LUẬT";
        } else if (cSubj === "Đ" || cSubj === "D") {
          dauLuatVal = "HỌC VIÊN ĐẬU LUẬT";
          dauHinhVal = "HỌC VIÊN ĐẬU HÌNH";
        } else if (cSubj === "H") {
          dauLuatVal = "HỌC VIÊN ĐẬU LUẬT";
        } else if (cSubj === "L") {
          dauHinhVal = "HỌC VIÊN ĐẬU HÌNH";
        } else if (
          cSubj === "L+H" ||
          (cSubj.includes("L") && cSubj.includes("H"))
        ) {
          dauLuatVal = "";
          dauHinhVal = "";
          dauDuongVal = "";
        } else if (
          cSubj === "L+Đ" ||
          (cSubj.includes("L") && (cSubj.includes("Đ") || cSubj.includes("D")))
        ) {
          dauHinhVal = "HỌC VIÊN ĐẬU HÌNH";
        }
      }

      dbSbd[cccdClean] = {
        sbd: s.sbd || "",
        stt: s.stt || "",
        ndsh: s.ndsh || "",
        school: s.school || "",
        dau_luat: dauLuatVal,
        dau_hinh: dauHinhVal,
        dau_duong: dauDuongVal,
        so_pet: isMoto ? soPetVal : "",
        hang_pet: isMoto ? cleanHang : "",
      };
      dbGv[cccdClean] = s.gv || "";

      const baseQr = s.qr_hinh || s.qr_duong || s.qr_gplx || s.qr_lt || "";
      let gplx = s.qr_gplx || "";
      let hinh = s.qr_hinh || "";
      if (
        isMoto &&
        hinh &&
        (hinh.includes("5406350000") || hinh.includes("350000"))
      ) {
        hinh = "";
      }
      let duong = s.qr_duong || "";

      if (baseQr) {
        if (isMoto) {
          if (!gplx) gplx = updateVietQrAmount(baseQr, 115000);
          if (!hinh) hinh = updateVietQrAmount(baseQr, 70000);
        } else {
          if (!gplx) gplx = updateVietQrAmount(baseQr, 115000);
          if (!hinh) hinh = updateVietQrAmount(baseQr, 350000);
          if (!duong) duong = updateVietQrAmount(baseQr, 80000);
        }
      }

      if (isMoto) {
        duong = "";
        if (
          (cSubjMoto && !hasBothLH) ||
          (!cSubjMoto && Boolean(soVal || cleanHang))
        ) {
          hinh = "";
        }
      } else if (ndshNorm) {
        const isShLai =
          ndshNorm.includes("SH LẠI") || ndshNorm.includes("SH LAI");
        const isLanDau =
          ndshNorm.includes("LẦN ĐẦU") || ndshNorm.includes("LAN DAU");
        if (isShLai && !isLanDau) {
          if (sCond.includes("L+H+Đ") || sCond.includes("L+H+D")) {
            // giữ cả 3
          } else if (sCond.includes("L+H")) {
            duong = "";
          } else if (sCond.includes("L+Đ") || sCond.includes("L+D")) {
            hinh = "";
          } else if (sCond.includes("H+Đ") || sCond.includes("H+D")) {
            hinh = "";
          } else {
            hinh = "";
            duong = "";
          }
        }
      }

      dbQrs[cccdClean] = { hinh, duong, gplx };
    }

    let targetExamDate = realDate;
    if (!targetExamDate && records.length > 0) {
      const recCccds = new Set(
        records
          .filter((r) => r.cccd_clean)
          .map((r) => stripLeadingZeros(r.cccd_clean))
      );
      const dateCounts = new Map<string, number>();
      for (const s of dbStudents) {
        if (
          s.cccd &&
          s.exam_date &&
          recCccds.has(stripLeadingZeros(cleanCode(s.cccd)))
        ) {
          dateCounts.set(s.exam_date, (dateCounts.get(s.exam_date) || 0) + 1);
        }
      }
      let bestCnt = 0;
      for (const [dt, cnt] of dateCounts.entries()) {
        if (cnt > bestCnt) {
          bestCnt = cnt;
          targetExamDate = dt;
        }
      }
    }

    const expectedStudentsInfo: Array<{
      cccd_key: string;
      cccd: string;
      name: string;
      sbd: string;
      stt: string;
      hang: string;
      is_moto: boolean;
    }> = [];

    if (targetExamDate) {
      let expectedDbList = dbStudents.filter((s) =>
        isSameExamDateValue(s.exam_date, targetExamDate)
      );
      if (schoolFilter) {
        const schFiltered = expectedDbList.filter(
          (s) => s.school === schoolFilter
        );
        if (schFiltered.length > 0) expectedDbList = schFiltered;
      }
      if (subsystem === "MOTO") {
        expectedDbList = expectedDbList.filter((s) => isMotoHang(s.hang));
      } else if (subsystem === "OTO") {
        expectedDbList = expectedDbList.filter((s) => !isMotoHang(s.hang));
      }

      for (const s of expectedDbList) {
        if (s.cccd && (s.name || s.sbd)) {
          expectedStudentsInfo.push({
            cccd_key: stripLeadingZeros(cleanCode(s.cccd)),
            cccd: s.cccd,
            name: s.name || "",
            sbd: s.sbd || "",
            stt: s.stt || "",
            hang: s.hang || "",
            is_moto: isMotoHang(s.hang),
          });
        }
      }
    }

    const fallbackPortraitResolver = async (cccd: string) => {
      try {
        return await resolveStudentPortraitBuffer({ cccd });
      } catch {
        return null;
      }
    };

    const distinctBatchSchools = new Set<string>();
    for (const r of records) {
      const key = stripLeadingZeros(cleanCode(r.cccd_clean || r.cccd_raw));
      const sch = String(dbSbd[r.cccd_clean]?.school || dbSbd[key]?.school || "")
        .trim()
        .toUpperCase();
      if (sch) distinctBatchSchools.add(sch);
    }
    config.preserve_student_school =
      !schoolFilter && distinctBatchSchools.size > 1;

    const isSelectivePrint =
      isTestPrint || Boolean(testIdNorm) || Boolean(selectedCccdsSet);
    const runCards =
      printType === "cards" || printType === "both" || Boolean(testIdNorm);
    const runDocs =
      printType === "docs" || printType === "both" || Boolean(testIdNorm);

    let cardsResult: Awaited<
      ReturnType<typeof generateTestingCardsArchive>
    > | null = null;
    let docsResult: Awaited<
      ReturnType<typeof generateTestingDocsArchive>
    > | null = null;
    const generatedZips: string[] = [];

    if (runCards) {
      cardsResult = await generateTestingCardsArchive({
        records,
        dbSbd,
        dbGv,
        config,
        fallbackPortraitResolver,
      });
      generatedZips.push(`THE_DuSatHach_${config.day}_${config.month}.zip`);
    }

    if (runDocs) {
      docsResult = await generateTestingDocsArchive({
        records,
        dbSbd,
        dbGv,
        dbQrs,
        config,
        fallbackPortraitResolver,
      });
      generatedZips.push(`BB_HoSoSatHach_${config.day}_${config.month}.zip`);
    }

    const primaryStats = docsResult?.stats || cardsResult?.stats;
    if (!primaryStats) {
      return { status: "error", message: "Không tạo được file nào." };
    }

    const printedCount = primaryStats.printed_students;
    const printedCccds = new Set(primaryStats.printed_cccds);
    const expectedTotal = expectedStudentsInfo.length;

    const formatRankBreakdown = (mCnt: number, oCnt: number) => {
      if (mCnt > 0 && oCnt > 0) return ` (Mô tô: ${mCnt} HV, Ô tô: ${oCnt} HV)`;
      if (mCnt > 0) return ` (Phân hệ: Mô tô - ${mCnt} HV)`;
      if (oCnt > 0) return ` (Phân hệ: Ô tô - ${oCnt} HV)`;
      return "";
    };

    const dateLabel =
      targetExamDate ||
      `${config.day || ""}-${config.month || ""}-${new Date().getFullYear()}`;
    const schoolLabel =
      String(config.don_vi || "").trim() || schoolFilter || "Tất cả đơn vị";

    const reportLines: string[] = [
      "THỐNG KÊ KẾT QUẢ IN HỒ SƠ SÁT HẠCH",
      `• Ngày thi: ${dateLabel}`,
      `• Đơn vị: ${schoolLabel}`,
      `• Sân thi / TTSH: ${config.tt_sh || ""}`,
      "",
    ];

    if (docsResult) {
      const ds = docsResult.stats;
      const dBr = formatRankBreakdown(ds.moto_count, ds.oto_count);
      reportLines.push(
        "[1] BIÊN BẢN SÁT HẠCH:",
        `  • Tổng số học viên đã in: ${ds.printed_students} học viên${dBr}`,
        `  • Tổng số tờ in: ${ds.total_sheets_2sided} tờ A4 (in 2 mặt)  |  ${ds.total_pages} trang`,
        ""
      );
    }

    if (cardsResult) {
      const cs = cardsResult.stats;
      const cBr = formatRankBreakdown(cs.moto_count, cs.oto_count);
      const idxLbl = docsResult ? "[2]" : "[1]";
      reportLines.push(
        `${idxLbl} THẺ DỰ SÁT HẠCH:`,
        `  • Tổng số học viên đã in: ${cs.printed_students} học viên (${cs.printed_students} thẻ)${cBr}`,
        `  • Tổng số tờ in: ${cs.total_pages} tờ A4 (10 thẻ/tờ, gồm ${cs.total_files} file PDF)`,
        ""
      );
    }

    reportLines.push("[ĐỐI CHIẾU SỐ LƯỢNG HỌC VIÊN NGÀY THI]:");
    if (isSelectivePrint) {
      reportLines.push(
        `  • Chế độ in chọn lọc / in lẻ: Đã in ${printedCount} học viên`
      );
      if (expectedTotal > 0) {
        reportLines.push(
          `  • Tổng số học viên ngày ${dateLabel} trên hệ thống: ${expectedTotal} học viên`
        );
      }
    } else if (expectedTotal > 0) {
      const expMoto = expectedStudentsInfo.filter((x) => x.is_moto).length;
      const expOto = expectedTotal - expMoto;
      const expBr = formatRankBreakdown(expMoto, expOto);
      reportLines.push(
        `  • Tổng số HV ngày ${dateLabel} trên hệ thống: ${expectedTotal} học viên${expBr}`,
        `  • Tổng số HV đã in thực tế: ${printedCount} học viên`
      );
      const missingInPrint = expectedStudentsInfo.filter(
        (x) => !printedCccds.has(x.cccd_key)
      );
      if (printedCount === expectedTotal && missingInPrint.length === 0) {
        reportLines.push(
          `  => ✅ CHÍNH XÁC 100%: Đã in đầy đủ ${printedCount}/${expectedTotal} học viên của ngày thi!`
        );
      } else {
        const diffCnt = Math.abs(expectedTotal - printedCount);
        reportLines.push(
          `  => ⚠️ CHÊNH LỆCH: Đã in ${printedCount}/${expectedTotal} học viên (Lệch ${diffCnt} HV)!`
        );
        if (missingInPrint.length > 0) {
          reportLines.push(
            `\n[DANH SÁCH ${missingInPrint.length} HV TRONG NGÀY THI CHƯA ĐƯỢC IN]:`
          );
          for (const mItem of missingInPrint.slice(0, 15)) {
            const sbdLbl = mItem.sbd
              ? `SBD ${mItem.sbd}`
              : `STT ${mItem.stt || "?"}`;
            reportLines.push(
              `  - ${sbdLbl} | ${mItem.name} | CCCD: ${mItem.cccd} (${mItem.hang})`
            );
          }
          if (missingInPrint.length > 15) {
            reportLines.push(
              `  ... và ${missingInPrint.length - 15} học viên khác.`
            );
          }
        }
      }
    } else {
      reportLines.push(`  • Tổng số HV đã in thực tế: ${printedCount} học viên`);
    }

    const summaryReport = reportLines.join("\n");
    const dateSlug = (
      targetExamDate || `${config.day || "00"}-${config.month || "00"}`
    ).replace(/[^0-9A-Za-z_-]/g, "-");
    const shortDonViSlug = deriveShortTrainingUnitName(
      schoolLabel,
      shortNameMap
    )
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_");

    let finalBuffer: Buffer;
    let finalFileName: string;
    let archiveType: TestingArchiveType = "BIEN_BAN";
    let archiveTitle = "";

    if (docsResult && cardsResult) {
      const masterZip = new JSZip();
      masterZip.file(
        `BB_HoSoSatHach_${shortDonViSlug}_${dateSlug}.zip`,
        docsResult.zipBuffer
      );
      masterZip.file(
        `THE_DuSatHach_${shortDonViSlug}_${dateSlug}.zip`,
        cardsResult.zipBuffer
      );
      if (docsResult.mergedDocxBuffer) {
        masterZip.file(
          docsResult.singleDocxFileName ||
            `HoSo_BienBan_${config.day || ""}_${config.month || ""}.docx`,
          docsResult.mergedDocxBuffer
        );
      }
      if (cardsResult.singlePdfBuffer && cardsResult.singlePdfFileName) {
        masterZip.file(
          `THE_${cardsResult.singlePdfFileName}`,
          cardsResult.singlePdfBuffer
        );
      }
      finalBuffer = await masterZip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE",
      });
      if (testIdNorm || isTestPrint) {
        finalFileName = `IN_LE_${rawTestId || printedCount + "HV"}_${dateSlug}.zip`;
        archiveType = "IN_LE";
        archiveTitle = `In lẻ Biên bản & Thẻ (${
          records[0]?.name || rawTestId
        }) — Ngày ${dateLabel}`;
      } else {
        finalFileName = `TRON_BO_BIEN_BAN_THE_SH_${shortDonViSlug}_${dateSlug}.zip`;
        archiveType = "TRON_BO";
        archiveTitle = `Trọn bộ Biên bản & Thẻ SH ngày ${dateLabel} (${printedCount} HV)`;
      }
    } else if (docsResult) {
      finalBuffer = docsResult.zipBuffer;
      finalFileName = `BB_HoSoSatHach_${shortDonViSlug}_${dateSlug}.zip`;
      archiveType = isSelectivePrint ? "IN_LE" : "BIEN_BAN";
      archiveTitle = `Biên bản Sát hạch ngày ${dateLabel} (${printedCount} HV)`;
    } else {
      finalBuffer = cardsResult!.zipBuffer;
      finalFileName = `THE_DuSatHach_${shortDonViSlug}_${dateSlug}.zip`;
      archiveType = "THE_THI";
      archiveTitle = `Thẻ dự Sát hạch ngày ${dateLabel} (${printedCount} HV)`;
    }

    // Tự động lưu trữ hậu kiểm vào Kho Lưu Trữ CSDL & Ổ đĩa
    await saveTestingArchiveArtifact({
      pool,
      artifactType: archiveType,
      examDate: targetExamDate || realDate,
      school: schoolFilter || config.don_vi || "",
      ttSh: config.tt_sh || "",
      subsystem,
      title: archiveTitle,
      fileName: finalFileName,
      mimeType: "application/zip",
      fileBuffer: finalBuffer,
      studentCount: printedCount,
      summaryReport,
      createdBy: params.createdBy,
    });

    return {
      status: "success",
      message: `Đã kết xuất & lưu trữ xong ${printedCount} HV (${generatedZips.join(
        ", "
      )})`,
      summary_report: summaryReport,
      fileBuffer: finalBuffer,
      fileName: finalFileName,
      mimeType: "application/zip",
    };
  } catch (e: any) {
    return {
      status: "error",
      message: e?.message || String(e),
    };
  }
}
