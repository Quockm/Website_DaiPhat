"use server";

import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { requireRoles } from "@/lib/auth";
import {
  CENTER_NORM_CENTERS,
  CENTER_NORM_HANGS,
  DEFAULT_CENTER_NORMS,
  normalizeCenterName,
  type CenterNormRow,
} from "@/lib/center-norms";

let tableReady = false;

async function ensureCenterNormsTable(pool: sql.ConnectionPool) {
  if (tableReady) return;
  await pool.request().query(`
    IF OBJECT_ID('dbo.App_DinhMuc_TrungTam', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_DinhMuc_TrungTam (
        Id INT IDENTITY(1,1) PRIMARY KEY,
        TrungTam NVARCHAR(80) NOT NULL,
        Hang NVARCHAR(20) NOT NULL,
        SoHocVienTrenXe INT NOT NULL DEFAULT 0,
        LuuLuongToiDa INT NOT NULL DEFAULT 0,
        HocPhi BIGINT NOT NULL DEFAULT 0,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE(),
        UpdatedBy NVARCHAR(150) NULL,
        CONSTRAINT UQ_App_DinhMuc_TrungTam UNIQUE (TrungTam, Hang)
      );
    END
  `);
  for (const d of DEFAULT_CENTER_NORMS) {
    await pool
      .request()
      .input("TrungTam", sql.NVarChar, d.trungTam)
      .input("Hang", sql.NVarChar, d.hang)
      .input("SoHocVienTrenXe", sql.Int, d.soHocVienTrenXe)
      .input("LuuLuongToiDa", sql.Int, d.luuLuongToiDa)
      .input("HocPhi", sql.BigInt, d.hocPhi)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM dbo.App_DinhMuc_TrungTam WHERE TrungTam = @TrungTam AND Hang = @Hang)
          INSERT INTO dbo.App_DinhMuc_TrungTam (TrungTam, Hang, SoHocVienTrenXe, LuuLuongToiDa, HocPhi, UpdatedBy)
          VALUES (@TrungTam, @Hang, @SoHocVienTrenXe, @LuuLuongToiDa, @HocPhi, N'Hệ thống (mặc định)')
      `);
  }
  tableReady = true;
}

export async function getCenterNorms(): Promise<CenterNormRow[]> {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureCenterNormsTable(pool);
    const res = await pool.request().query(`
      SELECT TrungTam, Hang, SoHocVienTrenXe, LuuLuongToiDa, HocPhi, UpdatedAt, UpdatedBy
      FROM dbo.App_DinhMuc_TrungTam
      ORDER BY TrungTam, Hang
    `);
    return res.recordset.map((r: any) => ({
      trungTam: String(r.TrungTam || "").trim(),
      hang: String(r.Hang || "").trim(),
      soHocVienTrenXe: Number(r.SoHocVienTrenXe) || 0,
      luuLuongToiDa: Number(r.LuuLuongToiDa) || 0,
      hocPhi: Number(r.HocPhi) || 0,
      updatedAt: r.UpdatedAt ? new Date(r.UpdatedAt).toISOString() : null,
      updatedBy: r.UpdatedBy || null,
    }));
  } catch (err) {
    console.error("Error getCenterNorms:", err);
    return DEFAULT_CENTER_NORMS.map((d) => ({ ...d }));
  }
}

/** Định mức riêng của 1 trung tâm, dạng { [hang]: row } */
export async function getCenterNormMap(
  trungTam?: string | null
): Promise<Record<string, CenterNormRow>> {
  const center = normalizeCenterName(trungTam);
  const rows = await getCenterNorms();
  const map: Record<string, CenterNormRow> = {};
  for (const r of rows) {
    if (normalizeCenterName(r.trungTam) === center) map[r.hang] = r;
  }
  return map;
}

export async function updateCenterNorms(rows: CenterNormRow[]) {
  try {
    const admin = await requireRoles(["Admin"]);
    const actor = `${admin.fullName} (${admin.username})`;
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureCenterNormsTable(pool);

    const allowedCenters = new Set<string>(CENTER_NORM_CENTERS);
    const allowedHangs = new Set<string>(CENTER_NORM_HANGS);
    const clamp = (n: unknown, max: number) =>
      Math.min(max, Math.max(0, Math.round(Number(n) || 0)));

    for (const r of rows || []) {
      if (!allowedCenters.has(r.trungTam) || !allowedHangs.has(r.hang)) continue;
      await pool
        .request()
        .input("TrungTam", sql.NVarChar, r.trungTam)
        .input("Hang", sql.NVarChar, r.hang)
        .input("SoHocVienTrenXe", sql.Int, clamp(r.soHocVienTrenXe, 100))
        .input("LuuLuongToiDa", sql.Int, clamp(r.luuLuongToiDa, 100000))
        .input("HocPhi", sql.BigInt, clamp(r.hocPhi, 10_000_000_000))
        .input("UpdatedBy", sql.NVarChar, actor)
        .query(`
          IF EXISTS (SELECT 1 FROM dbo.App_DinhMuc_TrungTam WHERE TrungTam = @TrungTam AND Hang = @Hang)
            UPDATE dbo.App_DinhMuc_TrungTam
            SET SoHocVienTrenXe = @SoHocVienTrenXe, LuuLuongToiDa = @LuuLuongToiDa, HocPhi = @HocPhi,
                UpdatedAt = GETDATE(), UpdatedBy = @UpdatedBy
            WHERE TrungTam = @TrungTam AND Hang = @Hang
          ELSE
            INSERT INTO dbo.App_DinhMuc_TrungTam (TrungTam, Hang, SoHocVienTrenXe, LuuLuongToiDa, HocPhi, UpdatedBy)
            VALUES (@TrungTam, @Hang, @SoHocVienTrenXe, @LuuLuongToiDa, @HocPhi, @UpdatedBy)
        `);
    }
    revalidatePath("/settings");
    revalidatePath("/");
    revalidatePath("/calendar");
    return { success: true };
  } catch (err: any) {
    console.error("Error updateCenterNorms:", err);
    return { success: false, error: err?.message || "Không thể lưu định mức theo trung tâm." };
  }
}
