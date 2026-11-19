"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";

export type ExamCar = {
  id: number;
  bien_so: string;
  hang_xe: string;
  so_xe: string | null;
  exam_site_id: number | null;
  ten_san?: string | null;
};

export type ExamSite = {
  id: number;
  ten_san: string;
  dia_diem: string | null;
  start_hour: number;
  end_hour: number;
  so_xe_count?: number;
};

async function ensureTables(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='exam_cars' AND xtype='U')
    CREATE TABLE exam_cars (
      id INT IDENTITY(1,1) PRIMARY KEY,
      bien_so NVARCHAR(20) NOT NULL,
      hang_xe NVARCHAR(20) NOT NULL,
      so_xe NVARCHAR(20) NULL,
      exam_site_id INT NULL,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);
  // Di trú: thêm cột exam_site_id cho bảng exam_cars đã tồn tại từ trước (giữ nguyên dữ liệu cũ)
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sys.columns WHERE object_id = OBJECT_ID('exam_cars') AND name = 'exam_site_id')
    ALTER TABLE exam_cars ADD exam_site_id INT NULL
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='exam_sites' AND xtype='U')
    CREATE TABLE exam_sites (
      id INT IDENTITY(1,1) PRIMARY KEY,
      ten_san NVARCHAR(255) NOT NULL,
      dia_diem NVARCHAR(500) NULL,
      start_hour INT NOT NULL DEFAULT 6,
      end_hour INT NOT NULL DEFAULT 16,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);
}

// ===== Sân thi =====

export async function getExamSites() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    const result = await pool.request().query(`
      SELECT s.id, s.ten_san, s.dia_diem, s.start_hour, s.end_hour,
        (SELECT COUNT(*) FROM exam_cars c WHERE c.exam_site_id = s.id) as so_xe_count
      FROM exam_sites s
      ORDER BY s.ten_san ASC
    `);
    return { success: true, data: result.recordset as ExamSite[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách sân thi:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function addExamSite(data: { ten_san: string; dia_diem?: string; start_hour: number; end_hour: number }) {
  if (!data.ten_san) {
    return { success: false, error: "Vui lòng nhập tên sân thi!" };
  }
  if (data.start_hour == null || data.end_hour == null || data.start_hour < 0 || data.end_hour <= data.start_hour) {
    return { success: false, error: "Khung giờ hoạt động của sân thi không hợp lệ!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    await pool
      .request()
      .input("ten_san", sql.NVarChar, data.ten_san)
      .input("dia_diem", sql.NVarChar, data.dia_diem || null)
      .input("start_hour", sql.Int, data.start_hour)
      .input("end_hour", sql.Int, data.end_hour)
      .query(`INSERT INTO exam_sites (ten_san, dia_diem, start_hour, end_hour) VALUES (@ten_san, @dia_diem, @start_hour, @end_hour)`);
    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi thêm sân thi:", error);
    return { success: false, error: error.message };
  }
}

export async function updateExamSite(
  id: number,
  data: { ten_san: string; dia_diem?: string; start_hour: number; end_hour: number }
) {
  if (data.start_hour == null || data.end_hour == null || data.start_hour < 0 || data.end_hour <= data.start_hour) {
    return { success: false, error: "Khung giờ hoạt động của sân thi không hợp lệ!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("ten_san", sql.NVarChar, data.ten_san)
      .input("dia_diem", sql.NVarChar, data.dia_diem || null)
      .input("start_hour", sql.Int, data.start_hour)
      .input("end_hour", sql.Int, data.end_hour)
      .query(`UPDATE exam_sites SET ten_san = @ten_san, dia_diem = @dia_diem, start_hour = @start_hour, end_hour = @end_hour WHERE id = @id`);
    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật sân thi:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteExamSite(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    await pool.request().input("id", sql.Int, id).query(`DELETE FROM exam_sites WHERE id = @id`);
    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa sân thi:", error);
    return { success: false, error: error.message };
  }
}

// ===== Xe thi (xe dùng khi sát hạch, khác xe đào tạo của trung tâm) =====

export async function getExamCars() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    const result = await pool.request().query(`
      SELECT c.id, c.bien_so, c.hang_xe, c.so_xe, c.exam_site_id, s.ten_san
      FROM exam_cars c
      LEFT JOIN exam_sites s ON s.id = c.exam_site_id
      ORDER BY c.bien_so ASC
    `);
    return { success: true, data: result.recordset as ExamCar[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách xe thi:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function addExamCar(data: { bien_so: string; hang_xe: string; so_xe?: string; exam_site_id: number }) {
  if (!data.bien_so || !data.hang_xe) {
    return { success: false, error: "Vui lòng nhập biển số và hạng xe!" };
  }
  if (!data.exam_site_id) {
    return { success: false, error: "Vui lòng chọn sân thi cho xe!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    await pool
      .request()
      .input("bien_so", sql.NVarChar, data.bien_so)
      .input("hang_xe", sql.NVarChar, data.hang_xe)
      .input("so_xe", sql.NVarChar, data.so_xe || null)
      .input("exam_site_id", sql.Int, data.exam_site_id)
      .query(`INSERT INTO exam_cars (bien_so, hang_xe, so_xe, exam_site_id) VALUES (@bien_so, @hang_xe, @so_xe, @exam_site_id)`);
    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi thêm xe thi:", error);
    return { success: false, error: error.message };
  }
}

export async function updateExamCar(
  id: number,
  data: { bien_so: string; hang_xe: string; so_xe?: string; exam_site_id: number }
) {
  if (!data.exam_site_id) {
    return { success: false, error: "Vui lòng chọn sân thi cho xe!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("bien_so", sql.NVarChar, data.bien_so)
      .input("hang_xe", sql.NVarChar, data.hang_xe)
      .input("so_xe", sql.NVarChar, data.so_xe || null)
      .input("exam_site_id", sql.Int, data.exam_site_id)
      .query(`UPDATE exam_cars SET bien_so = @bien_so, hang_xe = @hang_xe, so_xe = @so_xe, exam_site_id = @exam_site_id WHERE id = @id`);
    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật xe thi:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteExamCar(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTables(pool);
    await pool.request().input("id", sql.Int, id).query(`DELETE FROM exam_cars WHERE id = @id`);
    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa xe thi:", error);
    return { success: false, error: error.message };
  }
}
