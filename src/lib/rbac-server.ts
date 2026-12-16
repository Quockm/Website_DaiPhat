import fs from "fs";
import os from "os";
import path from "path";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import {
  DEFAULT_ROLE_MATRIX,
  getDefaultRbacMatrixMap,
  isMotoLicenseHang,
  isTienThanhOtoScopedRole,
  normalizeRole,
  ROLES,
  TIEN_THANH_CENTER_NAME,
  type RbacMatrixMap,
} from "@/lib/permissions";

function formatDmyDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

const SNAPSHOT_FILE = path.join(os.tmpdir(), "daiphat_rbac_matrix_v1.json");
const DB_REFRESH_TTL_MS = 15_000;

let schemaReady = false;
let cachedMatrix: RbacMatrixMap | null = null;
let cachedMeta: { updatedBy: string | null; updatedAt: string | null } = {
  updatedBy: null,
  updatedAt: null,
};
let cachedAt = 0;
let cachedFileMtime = 0;

function writeLocalSnapshot(data: {
  matrix: RbacMatrixMap;
  updatedBy: string | null;
  updatedAt: string | null;
}) {
  try {
    const tmp = `${SNAPSHOT_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), "utf8");
    fs.renameSync(tmp, SNAPSHOT_FILE);
    const st = fs.statSync(SNAPSHOT_FILE);
    cachedFileMtime = st.mtimeMs;
    cachedMatrix = data.matrix;
    cachedMeta = { updatedBy: data.updatedBy, updatedAt: data.updatedAt };
    cachedAt = Date.now();
  } catch {
    // Ignore snapshot write error
  }
}

function tryReadFreshLocalSnapshot(): {
  matrix: RbacMatrixMap;
  updatedBy: string | null;
  updatedAt: string | null;
} | null {
  try {
    if (!fs.existsSync(SNAPSHOT_FILE)) return null;
    const st = fs.statSync(SNAPSHOT_FILE);
    if (cachedMatrix && st.mtimeMs === cachedFileMtime && Date.now() - cachedAt < DB_REFRESH_TTL_MS) {
      return {
        matrix: cachedMatrix,
        updatedBy: cachedMeta.updatedBy,
        updatedAt: cachedMeta.updatedAt,
      };
    }
    if (st.mtimeMs !== cachedFileMtime || !cachedMatrix) {
      const parsed = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, "utf8"));
      if (parsed && parsed.matrix && typeof parsed.matrix === "object") {
        cachedMatrix = parsed.matrix;
        cachedMeta = {
          updatedBy: parsed.updatedBy || null,
          updatedAt: parsed.updatedAt || null,
        };
        cachedFileMtime = st.mtimeMs;
        cachedAt = Date.now();
        return {
          matrix: cachedMatrix!,
          updatedBy: cachedMeta.updatedBy,
          updatedAt: cachedMeta.updatedAt,
        };
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

async function ensureRbacSchema(pool: sql.ConnectionPool): Promise<void> {
  if (schemaReady) return;
  await pool.request().query(`
    IF OBJECT_ID('dbo.App_RBAC_Matrix', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_RBAC_Matrix (
        FunctionId VARCHAR(80) NOT NULL PRIMARY KEY,
        AllowedRolesJson NVARCHAR(MAX) NOT NULL,
        UpdatedBy NVARCHAR(150) NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END
  `);
  schemaReady = true;
}

export function invalidateRbacMatrixCache() {
  cachedMatrix = null;
  cachedAt = 0;
  cachedFileMtime = 0;
  try {
    if (fs.existsSync(SNAPSHOT_FILE)) {
      fs.unlinkSync(SNAPSHOT_FILE);
    }
  } catch {
    // Ignore
  }
}

function sanitizeRoleList(rawRoles: unknown, adminOnly?: boolean): string[] {
  if (adminOnly) return ["Admin"];
  const validSet = new Set<string>(ROLES as readonly string[]);
  const next = new Set<string>(["Admin"]);
  if (Array.isArray(rawRoles)) {
    for (const r of rawRoles) {
      const norm = normalizeRole(String(r || ""));
      if (validSet.has(norm) && !isTienThanhOtoScopedRole(norm)) {
        next.add(norm);
      }
    }
  }
  return Array.from(next);
}

export async function getLiveRbacMatrixWithMeta(): Promise<{
  matrix: RbacMatrixMap;
  updatedBy: string | null;
  updatedAt: string | null;
}> {
  // Đọc đồng bộ tức thời giữa Proxy context và Server Action / Route Handler context
  const fromSnap = tryReadFreshLocalSnapshot();
  if (fromSnap && Date.now() - cachedAt < DB_REFRESH_TTL_MS) {
    return fromSnap;
  }

  const base = getDefaultRbacMatrixMap();

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureRbacSchema(pool);

    const res = await pool.request().query(`
      SELECT FunctionId, AllowedRolesJson, UpdatedBy, UpdatedAt
      FROM dbo.App_RBAC_Matrix
    `);

    let latestDate: Date | null = null;
    let latestActor: string | null = null;

    for (const row of res.recordset) {
      const fid = String(row.FunctionId || "").trim();
      const def = DEFAULT_ROLE_MATRIX.find((d) => d.id === fid);
      if (!def) continue;

      try {
        const parsed = JSON.parse(String(row.AllowedRolesJson || "[]"));
        base[fid] = sanitizeRoleList(parsed, def.adminOnly);
      } catch {
        // Giữ mặc định nếu JSON lỗi
      }

      if (row.UpdatedAt) {
        const dt = new Date(row.UpdatedAt);
        if (!latestDate || dt.getTime() > latestDate.getTime()) {
          latestDate = dt;
          latestActor = row.UpdatedBy ? String(row.UpdatedBy) : null;
        }
      }
    }

    const result = {
      matrix: base,
      updatedBy: latestActor,
      updatedAt: latestDate ? formatDmyDateTime(latestDate) : null,
    };

    writeLocalSnapshot(result);
    return result;
  } catch (err) {
    console.warn("[RBAC] Tạm thời dùng Ma trận mặc định do lỗi đọc DB:", err);
    return {
      matrix: base,
      updatedBy: null,
      updatedAt: null,
    };
  }
}

export async function getLiveRbacMatrix(): Promise<RbacMatrixMap> {
  const { matrix } = await getLiveRbacMatrixWithMeta();
  return matrix;
}

export async function saveRbacMatrixToDb(
  inputMatrix: RbacMatrixMap,
  actorLabel: string
): Promise<{
  matrix: RbacMatrixMap;
  updatedBy: string | null;
  updatedAt: string | null;
}> {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureRbacSchema(pool);

  const cleanMatrix: RbacMatrixMap = getDefaultRbacMatrixMap();
  const batchRows: Array<{ fid: string; rolesJson: string }> = [];

  for (const def of DEFAULT_ROLE_MATRIX) {
    if (def.adminOnly) {
      cleanMatrix[def.id] = ["Admin"];
    } else if (inputMatrix && Array.isArray(inputMatrix[def.id])) {
      cleanMatrix[def.id] = sanitizeRoleList(inputMatrix[def.id], false);
    }
    batchRows.push({
      fid: def.id,
      rolesJson: JSON.stringify(cleanMatrix[def.id]),
    });
  }

  // Ghi toàn bộ 20 phân hệ chỉ trong 1 truy vấn MERGE / OPENJSON duy nhất (~30ms)
  await pool
    .request()
    .input("BatchJson", sql.NVarChar(sql.MAX), JSON.stringify(batchRows))
    .input("UpdatedBy", sql.NVarChar(150), actorLabel)
    .query(`
      MERGE dbo.App_RBAC_Matrix AS target
      USING (
        SELECT fid AS FunctionId, rolesJson AS AllowedRolesJson
        FROM OPENJSON(@BatchJson)
        WITH (
          fid VARCHAR(80) '$.fid',
          rolesJson NVARCHAR(MAX) '$.rolesJson'
        )
      ) AS source
      ON target.FunctionId = source.FunctionId
      WHEN MATCHED THEN
        UPDATE SET
          AllowedRolesJson = source.AllowedRolesJson,
          UpdatedBy = @UpdatedBy,
          UpdatedAt = GETDATE()
      WHEN NOT MATCHED THEN
        INSERT (FunctionId, AllowedRolesJson, UpdatedBy, UpdatedAt)
        VALUES (source.FunctionId, source.AllowedRolesJson, @UpdatedBy, GETDATE());
    `);

  const nowDisplay = formatDmyDateTime(new Date());
  const result = {
    matrix: cleanMatrix,
    updatedBy: actorLabel,
    updatedAt: nowDisplay,
  };

  writeLocalSnapshot(result);
  return result;
}

export async function resetRbacMatrixToDefault(actorLabel: string) {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureRbacSchema(pool);
  await pool.request().query("DELETE FROM dbo.App_RBAC_Matrix");
  const defaults = getDefaultRbacMatrixMap();
  const result = {
    matrix: defaults,
    updatedBy: actorLabel,
    updatedAt: formatDmyDateTime(new Date()),
  };
  writeLocalSnapshot(result);
  return result;
}

/**
 * Kiểm tra khóa học có thuộc Trung tâm Tiến Thành (hệ Ô tô) hay không.
 * Dùng để khóa cứng dữ liệu cho vai trò TIEN_THANH_OTO_ROLE trên Server Actions & API Routes.
 */
export async function assertTienThanhOtoCourseOwnership(
  rawMaKhoa: string
): Promise<void> {
  const code = String(rawMaKhoa || "").trim();
  if (!code || code === "HANG_CHO") {
    throw new Error("Mã khóa học không hợp lệ.");
  }
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  const res = await pool
    .request()
    .input("MaKhoa", sql.NVarChar(100), code)
    .query(`
      SELECT TOP 1
        ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') AS TrungTam,
        ISNULL(LTRIM(RTRIM(Hang)), N'') AS Hang
      FROM dbo.App_Khoa
      WHERE LTRIM(RTRIM(MaKhoa)) = @MaKhoa
         OR LTRIM(RTRIM(TenKhoa)) = @MaKhoa
      ORDER BY CASE WHEN LTRIM(RTRIM(MaKhoa)) = @MaKhoa THEN 0 ELSE 1 END ASC
    `);
  const row = res.recordset[0];
  if (!row || row.TrungTam !== TIEN_THANH_CENTER_NAME || isMotoLicenseHang(row.Hang)) {
    throw new Error(
      "Tài khoản Tiến Thành (Ô tô) chỉ được phép thao tác trên các khóa Ô tô thuộc Trung tâm Tiến Thành."
    );
  }
}

export async function assertTienThanhOtoStudentOwnership(
  rawMaDk: string
): Promise<void> {
  const maDk = String(rawMaDk || "").trim();
  if (!maDk) {
    throw new Error("Mã học viên không hợp lệ.");
  }
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  const res = await pool
    .request()
    .input("MaDK", sql.NVarChar(100), maDk)
    .query(`
      SELECT TOP 1
        ISNULL(LTRIM(RTRIM(k.TrungTam)), ISNULL(LTRIM(RTRIM(h.TrungTamDangKy)), N'Đại Phát')) AS TrungTam,
        ISNULL(LTRIM(RTRIM(k.Hang)), ISNULL(LTRIM(RTRIM(h.HangDangKy)), N'')) AS Hang
      FROM dbo.App_HocVien_V2 h
      LEFT JOIN dbo.App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
      WHERE LTRIM(RTRIM(h.MaDK)) = @MaDK
    `);
  const row = res.recordset[0];
  if (!row || row.TrungTam !== TIEN_THANH_CENTER_NAME || isMotoLicenseHang(row.Hang)) {
    throw new Error(
      "Tài khoản Tiến Thành (Ô tô) chỉ được phép thao tác trên học viên Ô tô thuộc Trung tâm Tiến Thành."
    );
  }
}
