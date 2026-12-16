"use server";

import crypto from "crypto";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { requireAuth, requireModulePermission } from "@/lib/auth";
import {
  isMotoLicenseHang,
  isTienThanhOtoScopedRole,
} from "@/lib/permissions";
import { toDmyDash } from "@/lib/date-utils";

export interface SharedCourseProgressData {
  maKhoa: string;
  tenKhoa: string;
  hangXe: string;
  trungTam: string;
  isMoto: boolean;
  luuLuong: number;
  soHocVien: number;
  soXe: number;
  soGV: number;
  tongNgay: string;
  ghiChu: string;
  rawStatus: string;
  khaiGiang: string;
  beGiang: string;
  totNghiep: string;
  satHach: string;
  lt: { bd: string; kt: string };
  sh: { bd: string; kt: string };
  cb: { bd: string; kt: string };
  dat: { bd: string; kt: string };
  teachers: Array<{ name: string; hangGplx: string }>;
  cars: Array<{ bienSo: string; brand: string; hangXe: string; chuXe: string }>;
  todayIso: string;
  fetchedAtDisplay: string;
  baseCode: string;
  zaloGroup?: { name: string; link: string } | null;
}

const DEFAULT_BASE_CODE = "tiendo";
const SHORT_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function generateRandomBaseCode(): string {
  const bytes = crypto.randomBytes(4);
  let out = "td";
  for (let i = 0; i < 4; i++) {
    out += SHORT_ALPHABET[bytes[i] % SHORT_ALPHABET.length];
  }
  return out;
}

function getVietnamTodayAndTimestamp(): { todayIso: string; fetchedAtDisplay: string } {
  const vnNow = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" })
  );
  const pad = (n: number) => String(n).padStart(2, "0");
  const y = vnNow.getFullYear();
  const m = pad(vnNow.getMonth() + 1);
  const d = pad(vnNow.getDate());
  const hh = pad(vnNow.getHours());
  const mm = pad(vnNow.getMinutes());
  return {
    todayIso: `${y}-${m}-${d}`,
    fetchedAtDisplay: `${d}-${m}-${y} ${hh}:${mm}`,
  };
}

let shareSettingsReady = false;

async function ensureCourseShareSettingsSchema(pool: sql.ConnectionPool) {
  if (shareSettingsReady) return;
  await pool.request().query(`
    IF OBJECT_ID('dbo.App_Course_Share_Settings', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_Course_Share_Settings (
        Id INT NOT NULL PRIMARY KEY CHECK (Id = 1),
        BaseCode VARCHAR(32) NOT NULL DEFAULT 'tiendo',
        UpdatedBy NVARCHAR(150) NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
      INSERT INTO dbo.App_Course_Share_Settings (Id, BaseCode, UpdatedBy)
      VALUES (1, 'tiendo', N'System');
    END;
  `);
  shareSettingsReady = true;
}

export async function getActiveCourseShareBaseCode(): Promise<string> {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureCourseShareSettingsSchema(pool);
    const res = await pool
      .request()
      .query(`SELECT TOP 1 BaseCode FROM dbo.App_Course_Share_Settings WHERE Id = 1`);
    const code = String(res.recordset[0]?.BaseCode || "").trim();
    if (code) return code;

    await pool.request().query(`
      INSERT INTO dbo.App_Course_Share_Settings (Id, BaseCode, UpdatedBy)
      VALUES (1, 'tiendo', N'System')
    `);
    return DEFAULT_BASE_CODE;
  } catch (err) {
    console.error("Error getActiveCourseShareBaseCode:", err);
    return DEFAULT_BASE_CODE;
  }
}

export async function isCourseShareBaseCode(candidate: string): Promise<boolean> {
  const clean = String(candidate || "").trim().toLowerCase();
  if (!clean) return false;
  const active = await getActiveCourseShareBaseCode();
  return clean === active.toLowerCase();
}

export async function getCourseShareSettingsAction() {
  try {
    const session = await requireAuth();
    if (!isTienThanhOtoScopedRole(session.role)) {
      await requireModulePermission(["dao_tao", "dao_tao_khoa", "tra_cuu_hoc_vien"]);
    }
    const baseCode = await getActiveCourseShareBaseCode();
    return { success: true, baseCode };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Không thể tải cấu hình đường dẫn chia sẻ.",
    };
  }
}

export async function updateCourseShareBaseCodeAction(customCode?: string) {
  try {
    const session = await requireAuth();
    if (!isTienThanhOtoScopedRole(session.role)) {
      await requireModulePermission("dao_tao_khoa");
    }

    let nextCode = String(customCode || "").trim().toLowerCase();
    if (!nextCode) {
      nextCode = generateRandomBaseCode();
    }
    if (!/^[a-z0-9_-]{2,24}$/.test(nextCode) || nextCode.startsWith("yx")) {
      return {
        success: false,
        error:
          "Mã đường dẫn chung chỉ gồm 2–24 ký tự chữ thường không dấu, số, gạch ngang/dưới (VD: tiendo, td2026).",
      };
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureCourseShareSettingsSchema(pool);
    const actor = session.fullName || session.username || "Admin";

    await pool
      .request()
      .input("BaseCode", sql.VarChar(32), nextCode)
      .input("Actor", sql.NVarChar(150), actor)
      .query(`
        MERGE dbo.App_Course_Share_Settings AS target
        USING (SELECT 1 AS Id) AS src
        ON target.Id = src.Id
        WHEN MATCHED THEN
          UPDATE SET BaseCode = @BaseCode, UpdatedBy = @Actor, UpdatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (Id, BaseCode, UpdatedBy) VALUES (1, @BaseCode, @Actor);
      `);

    return { success: true, baseCode: nextCode };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Không thể cập nhật mã đường dẫn chung.",
    };
  }
}

/**
 * Truy vấn công khai tiến độ từng phần của khóa học qua cặp:
 *   baseCode (mã đường dẫn chung, VD: "tiendo") + courseSuffix (hậu tố Mã khóa, VD: "79106K260039" hoặc "B1_K24")
 */
export async function getSharedCourseByBaseAndSuffix(
  baseCode: string,
  courseSuffix: string
): Promise<{
  baseValid: boolean;
  course: SharedCourseProgressData | null;
}> {
  const cleanBase = String(baseCode || "").trim().toLowerCase();
  let cleanSuffix = "";
  try {
    cleanSuffix = decodeURIComponent(String(courseSuffix || "")).trim();
  } catch {
    cleanSuffix = String(courseSuffix || "").trim();
  }

  const activeBase = await getActiveCourseShareBaseCode();
  if (!cleanBase || cleanBase !== activeBase.toLowerCase()) {
    return { baseValid: false, course: null };
  }
  if (!cleanSuffix || cleanSuffix === "HANG_CHO" || cleanSuffix === "79106K26B00XX") {
    return { baseValid: true, course: null };
  }

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");

    // Ưu tiên khớp chính xác MaKhoa (không phân biệt hoa thường), sau đó khớp TenKhoa
    const findRes = await pool
      .request()
      .input("Suffix", sql.NVarChar(80), cleanSuffix)
      .input("CompactSuffix", sql.NVarChar(80), cleanSuffix.replace(/\s+/g, ""))
      .query(`
        SELECT TOP 1 LTRIM(RTRIM(a.MaKhoa)) AS MaKhoa
        FROM dbo.App_Khoa a
        WHERE LTRIM(RTRIM(ISNULL(a.MaKhoa, N''))) NOT IN (N'', N'HANG_CHO', N'79106K26B00XX')
          AND (
            LOWER(LTRIM(RTRIM(a.MaKhoa))) = LOWER(@Suffix)
            OR LOWER(LTRIM(RTRIM(ISNULL(a.TenKhoa, N'')))) = LOWER(@Suffix)
            OR LOWER(REPLACE(LTRIM(RTRIM(ISNULL(a.TenKhoa, N''))), N' ', N'')) = LOWER(@CompactSuffix)
          )
        ORDER BY
          CASE WHEN LOWER(LTRIM(RTRIM(a.MaKhoa))) = LOWER(@Suffix) THEN 0 ELSE 1 END ASC,
          a.Id DESC
      `);

    if (findRes.recordset.length === 0) {
      return { baseValid: true, course: null };
    }

    const maKhoa = String(findRes.recordset[0].MaKhoa || "").trim();
    const course = await queryCourseProgressByMaKhoa(pool, maKhoa, activeBase);
    return { baseValid: true, course };
  } catch (err) {
    console.error("Error getSharedCourseByBaseAndSuffix:", err);
    return { baseValid: true, course: null };
  }
}

async function queryCourseProgressByMaKhoa(
  pool: sql.ConnectionPool,
  maKhoa: string,
  baseCode: string
): Promise<SharedCourseProgressData | null> {
  const [courseRes, teachersRes, carsRes, zaloGroupRes] = await Promise.all([
    pool
      .request()
      .input("MaKhoa", sql.NVarChar(60), maKhoa)
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(a.MaKhoa)) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(a.TenKhoa)), N''), LTRIM(RTRIM(a.MaKhoa))) AS TenKhoa,
          LTRIM(RTRIM(ISNULL(
            NULLIF(LTRIM(RTRIM(a.Hang)), N''),
            CASE
              WHEN a.MaKhoa LIKE '%A1%' THEN N'A1'
              WHEN a.MaKhoa LIKE '%A%' AND a.MaKhoa NOT LIKE '%B%' AND a.MaKhoa NOT LIKE '%C%' THEN N'A'
              WHEN a.MaKhoa LIKE '%B01%' OR a.MaKhoa LIKE '%B1%' THEN N'B-TD'
              WHEN a.MaKhoa LIKE '%C1%' THEN N'C1'
              ELSE N'B-SS'
            END
          ))) AS HangXe,
          ISNULL(a.LuuLuong, 0) AS LuuLuong,
          ISNULL(a.SoXeKeHoach, 0) AS SoXeKeHoach,
          (SELECT COUNT(*) FROM dbo.App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))) AS SoHocVien,
          LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát'))) AS TrungTam,
          ISNULL(NULLIF(LTRIM(RTRIM(a.TinhTrang)), N''), N'Đang đào tạo') AS TinhTrang,
          ISNULL(a.GhiChu, N'') AS GhiChu,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(a.NgayKhaiGiang)), N'')) AS KhaiGiang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), N''), ISNULL(LTRIM(RTRIM(a.NgayBeGiang)), N'')) AS BeGiang,
          ISNULL(LTRIM(RTRIM(a.NgayTotNghiep)), N'') AS TotNghiep,
          ISNULL(LTRIM(RTRIM(a.NgaySatHach)), N'') AS SatHach,
          ISNULL(LTRIM(RTRIM(k.TongNgay)), N'') AS TongNgay,
          ISNULL(LTRIM(RTRIM(k.LtBD)), N'') AS LtBD,
          ISNULL(LTRIM(RTRIM(k.LtKT)), N'') AS LtKT,
          ISNULL(LTRIM(RTRIM(k.ShBD)), N'') AS ShBD,
          ISNULL(LTRIM(RTRIM(k.ShKT)), N'') AS ShKT,
          ISNULL(LTRIM(RTRIM(k.CbBD)), N'') AS CbBD,
          ISNULL(LTRIM(RTRIM(k.CbKT)), N'') AS CbKT,
          ISNULL(LTRIM(RTRIM(k.DatBD)), N'') AS DatBD,
          ISNULL(LTRIM(RTRIM(k.DatKT)), N'') AS DatKT
        FROM dbo.App_Khoa a
        LEFT JOIN dbo.App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
        WHERE LTRIM(RTRIM(a.MaKhoa)) = @MaKhoa
      `),
    pool
      .request()
      .input("MaKhoa", sql.NVarChar(60), maKhoa)
      .query(`
        SELECT g.HoTen, ISNULL(NULLIF(LTRIM(RTRIM(g.HangGVTH)), N''), ISNULL(g.HangGPLX, N'')) AS HangGPLX
        FROM dbo.App_PhanCong_GV pg
        JOIN dbo.App_GiaoVien g ON LTRIM(RTRIM(pg.MaGV)) = CAST(g.Id AS NVARCHAR(50))
        WHERE LTRIM(RTRIM(pg.MaKhoa)) = @MaKhoa
        ORDER BY g.HoTen ASC
      `),
    pool
      .request()
      .input("MaKhoa", sql.NVarChar(60), maKhoa)
      .query(`
        SELECT x.BienSo, ISNULL(x.NhanHieu, N'') AS NhanHieu,
               ISNULL(NULLIF(LTRIM(RTRIM(x.HangDaoTao)), N''), ISNULL(x.HangXe, N'')) AS HangXe,
               ISNULL(x.ChuXe, N'') AS ChuXe
        FROM dbo.App_PhanCong_Xe px
        JOIN dbo.App_PhuongTien x ON LTRIM(RTRIM(px.BienSoXe)) = LTRIM(RTRIM(x.BienSo))
        WHERE LTRIM(RTRIM(px.MaKhoa)) = @MaKhoa
        ORDER BY x.BienSo ASC
      `),
    pool
      .request()
      .input("MaKhoa", sql.NVarChar(60), maKhoa)
      .query(`
        IF OBJECT_ID('dbo.ZaloOA_CourseGroups', 'U') IS NOT NULL
        BEGIN
          SELECT TOP 1 GroupName, GroupLink
          FROM dbo.ZaloOA_CourseGroups
          WHERE LTRIM(RTRIM(MaKhoa)) = @MaKhoa
            AND Status = N'ACTIVE'
            AND NULLIF(LTRIM(RTRIM(GroupLink)), N'') IS NOT NULL
        END
      `),
  ]);

  if (courseRes.recordset.length === 0) return null;
  const r = courseRes.recordset[0];
  const hangXe = String(r.HangXe || "B-SS").trim();
  const isMoto = isMotoLicenseHang(hangXe);
  const { todayIso, fetchedAtDisplay } = getVietnamTodayAndTimestamp();

  const allocatedCars = carsRes.recordset.map((c: any) => ({
    bienSo: String(c.BienSo || "").trim(),
    brand: String(c.NhanHieu || "").trim(),
    hangXe: String(c.HangXe || "").trim(),
    chuXe: String(c.ChuXe || "").trim(),
  }));
  const teachers = teachersRes.recordset.map((t: any) => ({
    name: String(t.HoTen || "").trim(),
    hangGplx: String(t.HangGPLX || "").trim(),
  }));

  const rawGroup = zaloGroupRes?.recordset?.[0];
  const zaloGroup =
    rawGroup && String(rawGroup.GroupLink || "").trim()
      ? {
          name: String(rawGroup.GroupName || r.TenKhoa || r.MaKhoa).trim(),
          link: String(rawGroup.GroupLink).trim(),
        }
      : null;

  return {
    maKhoa: String(r.MaKhoa || "").trim(),
    tenKhoa: String(r.TenKhoa || r.MaKhoa || "").trim(),
    hangXe,
    trungTam: String(r.TrungTam || "Đại Phát").trim(),
    isMoto,
    luuLuong: Number(r.LuuLuong || 0),
    soHocVien: Number(r.SoHocVien || 0),
    soXe: allocatedCars.length > 0 ? allocatedCars.length : Number(r.SoXeKeHoach || 0),
    soGV: teachers.length,
    tongNgay: String(r.TongNgay || "").trim(),
    ghiChu: String(r.GhiChu || "").trim(),
    rawStatus: String(r.TinhTrang || "").trim(),
    khaiGiang: toDmyDash(r.KhaiGiang || "", true),
    beGiang: toDmyDash(r.BeGiang || "", true),
    totNghiep: toDmyDash(r.TotNghiep || "", true),
    satHach: toDmyDash(r.SatHach || "", true),
    lt: {
      bd: toDmyDash(r.LtBD || "", true),
      kt: toDmyDash(r.LtKT || "", true),
    },
    sh: {
      bd: toDmyDash(r.ShBD || "", true),
      kt: toDmyDash(r.ShKT || "", true),
    },
    cb: {
      bd: toDmyDash(r.CbBD || "", true),
      kt: toDmyDash(r.CbKT || "", true),
    },
    dat: {
      bd: toDmyDash(r.DatBD || "", true),
      kt: toDmyDash(r.DatKT || "", true),
    },
    teachers,
    cars: allocatedCars,
    todayIso,
    fetchedAtDisplay,
    baseCode,
    zaloGroup,
  };
}

/**
 * Tương thích ngược nếu có link /s/khXXXXXX cũ đã tạo trước đó
 */
export async function getSharedCourseProgressByCode(
  legacyCode: string
): Promise<SharedCourseProgressData | null> {
  const clean = String(legacyCode || "").trim();
  if (!clean) return null;
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const checkTable = await pool.request().query(`
      SELECT CASE WHEN OBJECT_ID('dbo.App_Course_Share_Links', 'U') IS NOT NULL THEN 1 ELSE 0 END AS HasTable
    `);
    if (!checkTable.recordset[0]?.HasTable) return null;
    const linkRes = await pool
      .request()
      .input("Val", sql.VarChar(64), clean)
      .query(`
        SELECT TOP 1 MaKhoa
        FROM dbo.App_Course_Share_Links
        WHERE IsActive = 1 AND (ShortCode = @Val OR Token = @Val)
      `);
    if (linkRes.recordset.length === 0) return null;
    const activeBase = await getActiveCourseShareBaseCode();
    return await queryCourseProgressByMaKhoa(
      pool,
      String(linkRes.recordset[0].MaKhoa || "").trim(),
      activeBase
    );
  } catch {
    return null;
  }
}
