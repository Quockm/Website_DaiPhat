"use server";

import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRoles } from "@/lib/auth";
import type { RbacMatrixMap } from "@/lib/permissions";
import {
  getLiveRbacMatrixWithMeta,
  resetRbacMatrixToDefault,
  saveRbacMatrixToDb,
} from "@/lib/rbac-server";

export type AllocationNormsMap = {
  B: number;
  C: number;
  D2: number;
};

export async function getAllocationNorms(): Promise<AllocationNormsMap> {
  try {
    await requireAuth();
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM App_CauHinh_Khoa WHERE Hang = N'D2')
      BEGIN
        INSERT INTO App_CauHinh_Khoa (Hang, SoHocVienTrenXe, HocPhi)
        VALUES (N'D2', 8, 7000000);
      END
    `);

    const result = await pool.request().query(`
      SELECT Hang, ISNULL(SoHocVienTrenXe, 0) AS SoHocVienTrenXe
      FROM App_CauHinh_Khoa
    `);

    const byHang: Record<string, number> = {};
    for (const r of result.recordset) {
      byHang[String(r.Hang || "").trim()] = Number(r.SoHocVienTrenXe) || 0;
    }

    return {
      B: byHang["B-SS"] || byHang["B-TD"] || byHang["B2"] || byHang["B1"] || 5,
      C: byHang["C"] || byHang["C1"] || 8,
      D2: byHang["D2"] || 8,
    };
  } catch (err) {
    console.error("Error getAllocationNorms:", err);
    return { B: 5, C: 8, D2: 8 };
  }
}

export async function updateAllocationNorms(norms: AllocationNormsMap) {
  try {
    await requireRoles(["Admin"]);
    const clamp = (val: unknown, fallback: number) => {
      const n = Math.round(Number(val) || 0);
      return n >= 1 ? Math.min(100, n) : fallback;
    };
    const bVal = clamp(norms?.B, 5);
    const cVal = clamp(norms?.C, 8);
    const d2Val = clamp(norms?.D2, 8);

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("B", sql.Int, bVal)
      .input("C", sql.Int, cVal)
      .input("D2", sql.Int, d2Val)
      .query(`
        UPDATE App_CauHinh_Khoa
        SET SoHocVienTrenXe = @B
        WHERE Hang IN (N'B', N'B1', N'B11', N'B2', N'B-SS', N'B-TD', N'B01');

        UPDATE App_CauHinh_Khoa
        SET SoHocVienTrenXe = @C
        WHERE Hang IN (N'C', N'C1');

        IF EXISTS (SELECT 1 FROM App_CauHinh_Khoa WHERE Hang = N'D2')
          UPDATE App_CauHinh_Khoa SET SoHocVienTrenXe = @D2 WHERE Hang = N'D2';
        ELSE
          INSERT INTO App_CauHinh_Khoa (Hang, SoHocVienTrenXe, HocPhi) VALUES (N'D2', @D2, 7000000);

        IF OBJECT_ID('dbo.App_DinhMuc_TrungTam', 'U') IS NOT NULL
          UPDATE dbo.App_DinhMuc_TrungTam
          SET SoHocVienTrenXe = 0, LuuLuongToiDa = 0, HocPhi = 0
          WHERE Hang = N'D2';
      `);

    revalidatePath("/settings");
    revalidatePath("/courses/create");
    revalidatePath("/allocations");
    revalidatePath("/");
    revalidatePath("/calendar");
    return { success: true };
  } catch (err: any) {
    console.error("Error updateAllocationNorms:", err);
    return {
      success: false,
      error: err?.message || "Không thể lưu định mức phân bổ.",
    };
  }
}

export async function getFeeNorms(_trungTam?: string) {
  try {
    await requireAuth();
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const result = await pool.request().query(`
      SELECT Hang, ISNULL(HocPhi, 0) as HocPhi
      FROM App_CauHinh_Khoa
      ORDER BY Hang
    `);

    const norms: Record<string, number> = {};
    for (const r of result.recordset) {
      norms[r.Hang] = parseInt(r.HocPhi) || 0;
    }
    return norms;
  } catch (err) {
    console.error("Error getFeeNorms:", err);
    return {};
  }
}

export async function updateFeeNorms(norms: Record<string, number>) {
  try {
    await requireRoles(["Admin"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    for (const [hang, fee] of Object.entries(norms)) {
      await pool
        .request()
        .input("Hang", sql.NVarChar, hang)
        .input("HocPhi", sql.BigInt, fee)
        .query(`UPDATE App_CauHinh_Khoa SET HocPhi = @HocPhi WHERE Hang = @Hang`);
    }
    revalidatePath("/settings");
    return { success: true };
  } catch (err: any) {
    console.error("Error updateFeeNorms:", err);
    return { success: false, error: err?.message || "Không có quyền thực hiện." };
  }
}

export async function getRbacMatrixConfig() {
  await requireAuth();
  return await getLiveRbacMatrixWithMeta();
}

export async function saveRbacMatrixConfig(matrix: RbacMatrixMap) {
  try {
    const admin = await requireRoles(["Admin"]);
    const actorLabel = `${admin.fullName} (${admin.username})`;
    const saved = await saveRbacMatrixToDb(matrix, actorLabel);
    revalidatePath("/", "layout");
    revalidatePath("/settings");
    return {
      success: true,
      matrix: saved.matrix,
      updatedBy: saved.updatedBy,
      updatedAt: saved.updatedAt,
    };
  } catch (err: any) {
    console.error("Error saveRbacMatrixConfig:", err);
    return {
      success: false,
      error: err?.message || "Không thể lưu Ma trận Phân quyền.",
    };
  }
}

export async function resetRbacMatrixConfig() {
  try {
    const admin = await requireRoles(["Admin"]);
    const actorLabel = `${admin.fullName} (${admin.username})`;
    const reset = await resetRbacMatrixToDefault(actorLabel);
    revalidatePath("/", "layout");
    revalidatePath("/settings");
    return {
      success: true,
      matrix: reset.matrix,
      updatedBy: reset.updatedBy,
      updatedAt: reset.updatedAt,
    };
  } catch (err: any) {
    console.error("Error resetRbacMatrixConfig:", err);
    return {
      success: false,
      error: err?.message || "Không thể khôi phục Ma trận Phân quyền mặc định.",
    };
  }
}
