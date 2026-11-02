"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";

export type PracticeDay = {
  id: number;
  practice_date: string;
  exam_site_id: number;
  ten_san: string;
  dia_diem: string | null;
  start_hour: number;
  end_hour: number;
};

async function ensureTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='practice_days' AND xtype='U')
    CREATE TABLE practice_days (
      id INT IDENTITY(1,1) PRIMARY KEY,
      practice_date DATE NOT NULL,
      exam_site_id INT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT GETDATE(),
      CONSTRAINT UQ_practice_days_date_site UNIQUE (practice_date, exam_site_id)
    )
  `);
}

// Toàn bộ "Ngày tập xe" đã mở (mọi ngày, mọi sân) — dùng để hiển thị trên Lịch biểu chung
export async function getAllPracticeDays() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const result = await pool.request().query(`
      SELECT p.id, CONVERT(varchar, p.practice_date, 23) as practice_date, p.exam_site_id,
        s.ten_san, s.dia_diem, s.start_hour, s.end_hour
      FROM practice_days p
      JOIN exam_sites s ON s.id = p.exam_site_id
      ORDER BY p.practice_date ASC
    `);
    return { success: true, data: result.recordset as PracticeDay[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy toàn bộ ngày tập xe:", error);
    return { success: false, error: error.message, data: [] };
  }
}

// Danh sách các "Ngày tập xe" (sân thi đã mở cho ngày đó) của 1 ngày cụ thể
export async function getPracticeDays(date: string) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const result = await pool
      .request()
      .input("date", sql.Date, date)
      .query(`
        SELECT p.id, CONVERT(varchar, p.practice_date, 23) as practice_date, p.exam_site_id,
          s.ten_san, s.dia_diem, s.start_hour, s.end_hour
        FROM practice_days p
        JOIN exam_sites s ON s.id = p.exam_site_id
        WHERE p.practice_date = @date
        ORDER BY s.ten_san ASC
      `);
    return { success: true, data: result.recordset as PracticeDay[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách ngày tập xe:", error);
    return { success: false, error: error.message, data: [] };
  }
}

// Tạo "Ngày tập xe": mở 1 sân thi cho 1 ngày cụ thể
export async function addPracticeDay(date: string, examSiteId: number) {
  if (!date || !examSiteId) {
    return { success: false, error: "Vui lòng chọn ngày và sân thi!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);

    const existing = await pool
      .request()
      .input("date", sql.Date, date)
      .input("exam_site_id", sql.Int, examSiteId)
      .query(`SELECT id FROM practice_days WHERE practice_date = @date AND exam_site_id = @exam_site_id`);
    if (existing.recordset.length > 0) {
      return { success: false, error: "Sân thi này đã được mở cho ngày đã chọn!" };
    }

    await pool
      .request()
      .input("date", sql.Date, date)
      .input("exam_site_id", sql.Int, examSiteId)
      .query(`INSERT INTO practice_days (practice_date, exam_site_id) VALUES (@date, @exam_site_id)`);

    revalidatePath("/exams/testing/practice");
    revalidatePath("/calendar");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi tạo ngày tập xe:", error);
    return { success: false, error: error.message };
  }
}

export async function deletePracticeDay(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    await pool.request().input("id", sql.Int, id).query(`DELETE FROM practice_days WHERE id = @id`);
    revalidatePath("/exams/testing/practice");
    revalidatePath("/calendar");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa ngày tập xe:", error);
    return { success: false, error: error.message };
  }
}
