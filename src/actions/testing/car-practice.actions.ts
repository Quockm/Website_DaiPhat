"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";

export type CarPracticeStatus = "Đã đăng ký" | "Đã tập" | "Đã hủy";
export type RegistrantType = "teacher" | "agent";

export type CarPracticeSchedule = {
  id: number;
  registrant_type: RegistrantType;
  registrant_id: number;
  registrant_name: string;
  practice_date: string;
  start_hour: number;
  duration_hours: number;
  exam_car_id: number;
  status: CarPracticeStatus;
  created_at: string;
  bien_so?: string;
  hang_xe?: string;
  so_xe?: string;
  exam_site_id?: number;
  ten_san?: string;
};

async function ensureTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='car_practice_schedules' AND xtype='U')
    CREATE TABLE car_practice_schedules (
      id INT IDENTITY(1,1) PRIMARY KEY,
      registrant_type NVARCHAR(10) NOT NULL,
      registrant_id INT NOT NULL,
      registrant_name NVARCHAR(255) NOT NULL,
      practice_date DATE NOT NULL,
      start_hour INT NOT NULL,
      duration_hours INT NOT NULL,
      exam_car_id INT NOT NULL,
      status NVARCHAR(20) NOT NULL DEFAULT N'Đã đăng ký',
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);
}

// Lấy toàn bộ lượt đăng ký trong 1 ngày (dùng cho view lịch theo ngày/khung giờ)
export async function getCarPracticeSchedules(date?: string) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);

    const request = pool.request();
    let query = `
      SELECT c.id, c.registrant_type, c.registrant_id, c.registrant_name,
        CONVERT(varchar, c.practice_date, 23) as practice_date,
        c.start_hour, c.duration_hours, c.exam_car_id, c.status, c.created_at,
        ec.bien_so, ec.hang_xe, ec.so_xe, ec.exam_site_id, es.ten_san
      FROM car_practice_schedules c
      LEFT JOIN exam_cars ec ON ec.id = c.exam_car_id
      LEFT JOIN exam_sites es ON es.id = ec.exam_site_id
    `;
    if (date) {
      request.input("date", sql.Date, date);
      query += ` WHERE c.practice_date = @date`;
    }
    query += ` ORDER BY c.start_hour ASC`;

    const result = await request.query(query);
    return { success: true, data: result.recordset as CarPracticeSchedule[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách đăng ký xe thi:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function addCarPracticeSchedule(data: {
  registrant_type: RegistrantType;
  registrant_id: number;
  registrant_name: string;
  practice_date: string;
  start_hour: number;
  duration_hours: number;
  exam_car_id: number;
}) {
  if (
    !data.registrant_type ||
    !data.registrant_id ||
    !data.registrant_name ||
    !data.practice_date ||
    !data.start_hour ||
    !data.duration_hours ||
    !data.exam_car_id
  ) {
    return { success: false, error: "Vui lòng nhập đầy đủ thông tin đăng ký!" };
  }
  if (data.duration_hours <= 0) {
    return { success: false, error: "Thời lượng tập không hợp lệ!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);

    // Kiểm tra trùng khung giờ của cùng 1 xe trong ngày
    const conflictCheck = await pool
      .request()
      .input("exam_car_id", sql.Int, data.exam_car_id)
      .input("practice_date", sql.Date, data.practice_date)
      .input("start_hour", sql.Int, data.start_hour)
      .input("end_hour", sql.Int, data.start_hour + data.duration_hours)
      .query(`
        SELECT COUNT(*) as cnt FROM car_practice_schedules
        WHERE exam_car_id = @exam_car_id
          AND practice_date = @practice_date
          AND status != N'Đã hủy'
          AND start_hour < @end_hour
          AND (start_hour + duration_hours) > @start_hour
      `);
    if (conflictCheck.recordset[0].cnt > 0) {
      return { success: false, error: "Xe này đã được đăng ký trong khung giờ này!" };
    }

    await pool
      .request()
      .input("registrant_type", sql.NVarChar, data.registrant_type)
      .input("registrant_id", sql.Int, data.registrant_id)
      .input("registrant_name", sql.NVarChar, data.registrant_name)
      .input("practice_date", sql.Date, data.practice_date)
      .input("start_hour", sql.Int, data.start_hour)
      .input("duration_hours", sql.Int, data.duration_hours)
      .input("exam_car_id", sql.Int, data.exam_car_id)
      .query(`
        INSERT INTO car_practice_schedules
          (registrant_type, registrant_id, registrant_name, practice_date, start_hour, duration_hours, exam_car_id)
        VALUES
          (@registrant_type, @registrant_id, @registrant_name, @practice_date, @start_hour, @duration_hours, @exam_car_id)
      `);

    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi đăng ký xe thi:", error);
    return { success: false, error: error.message };
  }
}

export async function updateCarPracticeStatus(id: number, status: CarPracticeStatus) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("status", sql.NVarChar, status)
      .query(`UPDATE car_practice_schedules SET status = @status WHERE id = @id`);

    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật trạng thái:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteCarPracticeSchedule(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    await pool.request().input("id", sql.Int, id).query(`DELETE FROM car_practice_schedules WHERE id = @id`);

    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa đăng ký:", error);
    return { success: false, error: error.message };
  }
}
