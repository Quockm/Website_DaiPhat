"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import { ensureYardTables, generateYardRandomCode, YardRoundingMode } from "./yard-db";

export type YardSite = {
  id: number;
  ten_san: string;
  dia_diem: string | null;
  start_hour: number;
  end_hour: number;
  grace_minutes: number;
  rounding_mode: YardRoundingMode;
  is_active: boolean;
  so_xe_count?: number;
};

export type YardCar = {
  id: number;
  bien_so: string;
  hang_xe: string;
  so_xe: string | null;
  ten_xe: string | null;
  yard_site_id: number;
  qr_code: string;
  is_active: boolean;
  ten_san?: string | null;
  start_hour?: number;
  end_hour?: number;
};

export type CenterCarSuggestion = {
  Id: number;
  BienSo: string;
  HangXe: string | null;
  LoaiXe: string | null;
  NhanHieu: string | null;
  TrungTam: string | null;
};

export async function getYardSites() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    const result = await pool.request().query(`
      SELECT s.id, s.ten_san, s.dia_diem, s.start_hour, s.end_hour,
        s.grace_minutes, s.rounding_mode, s.is_active,
        (SELECT COUNT(*) FROM yard_cars c WHERE c.yard_site_id = s.id AND c.is_active = 1) as so_xe_count
      FROM yard_sites s
      ORDER BY s.ten_san ASC
    `);
    return { success: true, data: result.recordset as YardSite[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách sân tập:", error);
    return { success: false, error: error.message, data: [] as YardSite[] };
  }
}

export async function addYardSite(data: {
  ten_san: string;
  dia_diem?: string;
  start_hour: number;
  end_hour: number;
  grace_minutes?: number;
  rounding_mode?: YardRoundingMode;
}) {
  if (!data.ten_san?.trim()) {
    return { success: false, error: "Vui lòng nhập tên sân tập!" };
  }
  if (data.start_hour == null || data.end_hour == null || data.start_hour < 0 || data.end_hour <= data.start_hour) {
    return { success: false, error: "Khung giờ hoạt động của sân tập không hợp lệ!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    await pool
      .request()
      .input("ten_san", sql.NVarChar, data.ten_san.trim())
      .input("dia_diem", sql.NVarChar, data.dia_diem?.trim() || null)
      .input("start_hour", sql.Int, data.start_hour)
      .input("end_hour", sql.Int, data.end_hour)
      .input("grace_minutes", sql.Int, data.grace_minutes ?? 15)
      .input("rounding_mode", sql.NVarChar, data.rounding_mode || "half_hour")
      .query(`
        INSERT INTO yard_sites (ten_san, dia_diem, start_hour, end_hour, grace_minutes, rounding_mode, is_active)
        VALUES (@ten_san, @dia_diem, @start_hour, @end_hour, @grace_minutes, @rounding_mode, 1)
      `);
    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi thêm sân tập:", error);
    return { success: false, error: error.message };
  }
}

export async function updateYardSite(
  id: number,
  data: {
    ten_san: string;
    dia_diem?: string;
    start_hour: number;
    end_hour: number;
    grace_minutes?: number;
    rounding_mode?: YardRoundingMode;
    is_active?: boolean;
  }
) {
  if (!data.ten_san?.trim()) {
    return { success: false, error: "Vui lòng nhập tên sân tập!" };
  }
  if (data.start_hour == null || data.end_hour == null || data.start_hour < 0 || data.end_hour <= data.start_hour) {
    return { success: false, error: "Khung giờ hoạt động của sân tập không hợp lệ!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("ten_san", sql.NVarChar, data.ten_san.trim())
      .input("dia_diem", sql.NVarChar, data.dia_diem?.trim() || null)
      .input("start_hour", sql.Int, data.start_hour)
      .input("end_hour", sql.Int, data.end_hour)
      .input("grace_minutes", sql.Int, data.grace_minutes ?? 15)
      .input("rounding_mode", sql.NVarChar, data.rounding_mode || "half_hour")
      .input("is_active", sql.Bit, data.is_active ?? true)
      .query(`
        UPDATE yard_sites
        SET ten_san = @ten_san,
            dia_diem = @dia_diem,
            start_hour = @start_hour,
            end_hour = @end_hour,
            grace_minutes = @grace_minutes,
            rounding_mode = @rounding_mode,
            is_active = @is_active
        WHERE id = @id
      `);
    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật sân tập:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteYardSite(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    await pool.request().input("id", sql.Int, id).query(`DELETE FROM yard_sites WHERE id = @id`);
    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa sân tập:", error);
    return { success: false, error: error.message };
  }
}

export async function getYardCars(opts?: { includeInactive?: boolean }) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    const whereClause = opts?.includeInactive ? "" : "WHERE c.is_active = 1";
    const result = await pool.request().query(`
      SELECT c.id, c.bien_so, c.hang_xe, c.so_xe, c.ten_xe, c.yard_site_id, c.qr_code, c.is_active,
        s.ten_san, s.start_hour, s.end_hour
      FROM yard_cars c
      LEFT JOIN yard_sites s ON s.id = c.yard_site_id
      ${whereClause}
      ORDER BY c.yard_site_id ASC, c.so_xe ASC, c.bien_so ASC
    `);
    return { success: true, data: result.recordset as YardCar[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách xe tập sân:", error);
    return { success: false, error: error.message, data: [] as YardCar[] };
  }
}

async function generateUniqueCarQr(pool: sql.ConnectionPool): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = `yx${generateYardRandomCode(6)}`;
    const check = await pool
      .request()
      .input("qr", sql.NVarChar, candidate)
      .query(`SELECT TOP 1 id FROM yard_cars WHERE qr_code = @qr`);
    if (check.recordset.length === 0) return candidate;
  }
  return `yx${Date.now().toString(36)}`;
}

export async function addYardCar(data: {
  bien_so: string;
  hang_xe: string;
  so_xe?: string;
  ten_xe?: string;
  yard_site_id: number;
}) {
  if (!data.bien_so?.trim() || !data.hang_xe?.trim()) {
    return { success: false, error: "Vui lòng nhập biển số và hạng xe!" };
  }
  if (!data.yard_site_id) {
    return { success: false, error: "Vui lòng chọn sân tập cho xe!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    const qrCode = await generateUniqueCarQr(pool);
    await pool
      .request()
      .input("bien_so", sql.NVarChar, data.bien_so.trim())
      .input("hang_xe", sql.NVarChar, data.hang_xe.trim())
      .input("so_xe", sql.NVarChar, data.so_xe?.trim() || null)
      .input("ten_xe", sql.NVarChar, data.ten_xe?.trim() || null)
      .input("yard_site_id", sql.Int, data.yard_site_id)
      .input("qr_code", sql.NVarChar, qrCode)
      .query(`
        INSERT INTO yard_cars (bien_so, hang_xe, so_xe, ten_xe, yard_site_id, qr_code, is_active)
        VALUES (@bien_so, @hang_xe, @so_xe, @ten_xe, @yard_site_id, @qr_code, 1)
      `);
    revalidatePath("/yard-practice");
    return { success: true, qrCode };
  } catch (error: any) {
    console.error("Lỗi khi thêm xe tập sân:", error);
    return { success: false, error: error.message };
  }
}

export async function updateYardCar(
  id: number,
  data: {
    bien_so: string;
    hang_xe: string;
    so_xe?: string;
    ten_xe?: string;
    yard_site_id: number;
    is_active?: boolean;
  }
) {
  if (!data.bien_so?.trim() || !data.hang_xe?.trim()) {
    return { success: false, error: "Vui lòng nhập biển số và hạng xe!" };
  }
  if (!data.yard_site_id) {
    return { success: false, error: "Vui lòng chọn sân tập cho xe!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("bien_so", sql.NVarChar, data.bien_so.trim())
      .input("hang_xe", sql.NVarChar, data.hang_xe.trim())
      .input("so_xe", sql.NVarChar, data.so_xe?.trim() || null)
      .input("ten_xe", sql.NVarChar, data.ten_xe?.trim() || null)
      .input("yard_site_id", sql.Int, data.yard_site_id)
      .input("is_active", sql.Bit, data.is_active ?? true)
      .query(`
        UPDATE yard_cars
        SET bien_so = @bien_so,
            hang_xe = @hang_xe,
            so_xe = @so_xe,
            ten_xe = @ten_xe,
            yard_site_id = @yard_site_id,
            is_active = @is_active
        WHERE id = @id
      `);
    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật xe tập sân:", error);
    return { success: false, error: error.message };
  }
}

export async function regenerateYardCarQr(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    const qrCode = await generateUniqueCarQr(pool);
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("qr_code", sql.NVarChar, qrCode)
      .query(`UPDATE yard_cars SET qr_code = @qr_code WHERE id = @id`);
    revalidatePath("/yard-practice");
    return { success: true, qrCode };
  } catch (error: any) {
    console.error("Lỗi khi đổi mã QR xe:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteYardCar(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    await pool.request().input("id", sql.Int, id).query(`DELETE FROM yard_cars WHERE id = @id`);
    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa xe tập sân:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Lấy gợi ý danh sách xe đào tạo từ App_PhuongTien (cả Đại Phát & Tiến Thành) để Admin chọn nhanh khi thêm xe tập sân
 */
export async function getCenterCarsSuggestions() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const result = await pool.request().query(`
      SELECT Id, BienSo, HangXe, LoaiXe, NhanHieu, TrungTam
      FROM dp_system.dbo.App_PhuongTien
      WHERE BienSo IS NOT NULL AND LTRIM(RTRIM(BienSo)) != ''
      ORDER BY TrungTam ASC, BienSo ASC
    `);
    return { success: true, data: result.recordset as CenterCarSuggestion[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách xe trung tâm:", error);
    return { success: false, data: [] as CenterCarSuggestion[] };
  }
}

/**
 * Lấy danh sách toàn bộ giáo viên (cả Đại Phát & Tiến Thành) để chọn nhanh trên Admin & trang Quét QR xe
 */
export async function getAllTeachersForYardSelect() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const result = await pool.request().query(`
      SELECT Id, HoTen, SDT, TrungTam
      FROM dp_system.dbo.App_GiaoVien
      WHERE HoTen IS NOT NULL AND LTRIM(RTRIM(HoTen)) != ''
      ORDER BY HoTen ASC
    `);
    return {
      success: true,
      data: result.recordset as Array<{ Id: number; HoTen: string; SDT: string | null; TrungTam: string | null }>,
    };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách giáo viên:", error);
    return {
      success: false,
      data: [] as Array<{ Id: number; HoTen: string; SDT: string | null; TrungTam: string | null }>,
    };
  }
}
