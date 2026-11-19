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
  allowed_car_ids: number[] | null;
  // Bản đồ các giờ bị cắt/khóa theo từng xe trong ngày: { [carId]: [12, 13, 14] }
  blocked_car_hours: Record<string, number[]> | null;
};

export type SiteDayBookingCount = {
  practice_date: string;
  exam_car_id: number;
  active_count: number;
  pending_count: number;
};

export type SiteDayPendingSlot = {
  id: number;
  practice_date: string;
  exam_car_id: number;
  start_hour: number;
  duration_hours: number;
  registrant_name: string;
};

function parseAllowedCarIds(raw: unknown): number[] | null {
  if (raw == null || raw === "") return null;
  if (Array.isArray(raw)) return raw.map(Number).filter((n) => Number.isFinite(n));
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(Number).filter((n) => Number.isFinite(n));
      }
    } catch {
      return null;
    }
  }
  return null;
}

function parseBlockedCarHours(raw: unknown): Record<string, number[]> | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const out: Record<string, number[]> = {};
        for (const [carId, hrs] of Object.entries(parsed)) {
          if (Array.isArray(hrs)) {
            const clean = Array.from(
              new Set(hrs.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n < 24))
            ).sort((a, b) => a - b);
            if (clean.length > 0) out[String(carId)] = clean;
          }
        }
        return Object.keys(out).length > 0 ? out : null;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function serializeBlockedCarHours(map: Record<string, number[]> | null | undefined): string | null {
  if (!map) return null;
  const cleanObj: Record<string, number[]> = {};
  for (const [carId, hrs] of Object.entries(map)) {
    if (!Array.isArray(hrs)) continue;
    const clean = Array.from(
      new Set(hrs.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n < 24))
    ).sort((a, b) => a - b);
    if (clean.length > 0) {
      cleanObj[String(Number(carId))] = clean;
    }
  }
  return Object.keys(cleanObj).length > 0 ? JSON.stringify(cleanObj) : null;
}

function mapPracticeDayRow(row: any): PracticeDay {
  return {
    id: row.id,
    practice_date: row.practice_date,
    exam_site_id: row.exam_site_id,
    ten_san: row.ten_san,
    dia_diem: row.dia_diem ?? null,
    start_hour: row.start_hour,
    end_hour: row.end_hour,
    allowed_car_ids: parseAllowedCarIds(row.allowed_car_ids),
    blocked_car_hours: parseBlockedCarHours(row.blocked_car_hours),
  };
}

async function ensureTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='practice_days' AND xtype='U')
    CREATE TABLE practice_days (
      id INT IDENTITY(1,1) PRIMARY KEY,
      practice_date DATE NOT NULL,
      exam_site_id INT NOT NULL,
      allowed_car_ids NVARCHAR(MAX) NULL,
      blocked_car_hours NVARCHAR(MAX) NULL,
      created_at DATETIME NOT NULL DEFAULT GETDATE(),
      CONSTRAINT UQ_practice_days_date_site UNIQUE (practice_date, exam_site_id)
    );

    IF COL_LENGTH('practice_days', 'allowed_car_ids') IS NULL
    ALTER TABLE practice_days ADD allowed_car_ids NVARCHAR(MAX) NULL;

    IF COL_LENGTH('practice_days', 'blocked_car_hours') IS NULL
    ALTER TABLE practice_days ADD blocked_car_hours NVARCHAR(MAX) NULL;
  `);
}

export async function getAllPracticeDays() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const result = await pool.request().query(`
      SELECT p.id, CONVERT(varchar, p.practice_date, 23) as practice_date, p.exam_site_id,
        p.allowed_car_ids, p.blocked_car_hours,
        s.ten_san, s.dia_diem, s.start_hour, s.end_hour
      FROM practice_days p
      JOIN exam_sites s ON s.id = p.exam_site_id
      ORDER BY p.practice_date ASC
    `);
    return { success: true, data: result.recordset.map(mapPracticeDayRow) };
  } catch (error: any) {
    console.error("Lỗi khi lấy toàn bộ ngày tập xe:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function getPracticeDays(date: string) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const result = await pool
      .request()
      .input("date", sql.Date, date)
      .query(`
        SELECT p.id, CONVERT(varchar, p.practice_date, 23) as practice_date, p.exam_site_id,
          p.allowed_car_ids, p.blocked_car_hours,
          s.ten_san, s.dia_diem, s.start_hour, s.end_hour
        FROM practice_days p
        JOIN exam_sites s ON s.id = p.exam_site_id
        WHERE p.practice_date = @date
        ORDER BY s.ten_san ASC
      `);
    return { success: true, data: result.recordset.map(mapPracticeDayRow) };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách ngày tập xe:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function getSitePracticeDays(examSiteId: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);

    const daysRes = await pool
      .request()
      .input("exam_site_id", sql.Int, examSiteId)
      .query(`
        SELECT p.id, CONVERT(varchar, p.practice_date, 23) as practice_date, p.exam_site_id,
          p.allowed_car_ids, p.blocked_car_hours,
          s.ten_san, s.dia_diem, s.start_hour, s.end_hour
        FROM practice_days p
        JOIN exam_sites s ON s.id = p.exam_site_id
        WHERE p.exam_site_id = @exam_site_id
        ORDER BY p.practice_date ASC
      `);

    const bookingsRes = await pool
      .request()
      .input("exam_site_id", sql.Int, examSiteId)
      .query(`
        IF EXISTS (SELECT * FROM sysobjects WHERE name='car_practice_schedules' AND xtype='U')
        SELECT
          CONVERT(varchar, c.practice_date, 23) as practice_date,
          c.exam_car_id,
          SUM(CASE WHEN c.status != N'Đã hủy' THEN 1 ELSE 0 END) as active_count,
          SUM(CASE WHEN c.status = N'Đã đăng ký' THEN 1 ELSE 0 END) as pending_count
        FROM car_practice_schedules c
        JOIN exam_cars ec ON ec.id = c.exam_car_id
        WHERE ec.exam_site_id = @exam_site_id
        GROUP BY c.practice_date, c.exam_car_id
      `);

    const slotsRes = await pool
      .request()
      .input("exam_site_id", sql.Int, examSiteId)
      .query(`
        IF EXISTS (SELECT * FROM sysobjects WHERE name='car_practice_schedules' AND xtype='U')
        SELECT
          c.id,
          CONVERT(varchar, c.practice_date, 23) as practice_date,
          c.exam_car_id,
          c.start_hour,
          c.duration_hours,
          c.registrant_name
        FROM car_practice_schedules c
        JOIN exam_cars ec ON ec.id = c.exam_car_id
        WHERE ec.exam_site_id = @exam_site_id AND c.status = N'Đã đăng ký'
      `);

    return {
      success: true,
      data: daysRes.recordset.map(mapPracticeDayRow),
      bookingCounts: (bookingsRes.recordset || []) as SiteDayBookingCount[],
      pendingSlots: (slotsRes.recordset || []) as SiteDayPendingSlot[],
    };
  } catch (error: any) {
    console.error("Lỗi khi lấy ngày tập theo sân:", error);
    return { success: false, error: error.message, data: [], bookingCounts: [], pendingSlots: [] };
  }
}

export async function upsertPracticeDaysBatch(params: {
  examSiteId: number;
  dayCars: Array<{ date: string; allowedCarIds: number[] }>;
  cancelPendingForRemovedCars?: boolean;
}) {
  const { examSiteId, dayCars, cancelPendingForRemovedCars = true } = params;
  if (!examSiteId || !Array.isArray(dayCars) || dayCars.length === 0) {
    return { success: false, error: "Vui lòng chọn sân thi và ít nhất 1 ngày tập xe!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);

    const siteCarsRes = await pool
      .request()
      .input("exam_site_id", sql.Int, examSiteId)
      .query(`SELECT id FROM exam_cars WHERE exam_site_id = @exam_site_id`);
    const allSiteCarIds = siteCarsRes.recordset.map((r: any) => Number(r.id));

    let createdCount = 0;
    let updatedCount = 0;
    let cancelledBookings = 0;

    for (const item of dayCars) {
      if (!item.date) continue;
      const cleanIds = Array.from(new Set((item.allowedCarIds || []).map(Number).filter((n) => Number.isFinite(n)))).sort(
        (a, b) => a - b
      );
      const isAllCarsSelected =
        allSiteCarIds.length > 0 &&
        cleanIds.length === allSiteCarIds.length &&
        allSiteCarIds.every((id) => cleanIds.includes(id));
      const serialized = isAllCarsSelected ? null : JSON.stringify(cleanIds);

      const existing = await pool
        .request()
        .input("date", sql.Date, item.date)
        .input("exam_site_id", sql.Int, examSiteId)
        .query(`SELECT id FROM practice_days WHERE practice_date = @date AND exam_site_id = @exam_site_id`);

      if (existing.recordset.length > 0) {
        await pool
          .request()
          .input("id", sql.Int, existing.recordset[0].id)
          .input("allowed_car_ids", sql.NVarChar(sql.MAX), serialized)
          .query(`UPDATE practice_days SET allowed_car_ids = @allowed_car_ids WHERE id = @id`);
        updatedCount += 1;
      } else {
        await pool
          .request()
          .input("date", sql.Date, item.date)
          .input("exam_site_id", sql.Int, examSiteId)
          .input("allowed_car_ids", sql.NVarChar(sql.MAX), serialized)
          .query(`
            INSERT INTO practice_days (practice_date, exam_site_id, allowed_car_ids)
            VALUES (@date, @exam_site_id, @allowed_car_ids)
          `);
        createdCount += 1;
      }

      if (cancelPendingForRemovedCars && !isAllCarsSelected) {
        const excludedIds = allSiteCarIds.filter((id) => !cleanIds.includes(id));
        if (excludedIds.length > 0) {
          const idListSql = excludedIds.map((id) => Number(id)).join(",");
          const cancelRes = await pool
            .request()
            .input("date", sql.Date, item.date)
            .query(`
              IF EXISTS (SELECT * FROM sysobjects WHERE name='car_practice_schedules' AND xtype='U')
              UPDATE car_practice_schedules
              SET status = N'Đã hủy'
              WHERE practice_date = @date
                AND status = N'Đã đăng ký'
                AND exam_car_id IN (${idListSql})
            `);
          cancelledBookings += cancelRes.rowsAffected?.[0] || 0;
        }
      }
    }

    revalidatePath("/exams/testing/practice");
    revalidatePath("/share/practice");
    revalidatePath("/calendar");
    return { success: true, createdCount, updatedCount, cancelledBookings };
  } catch (error: any) {
    console.error("Lỗi khi lưu danh sách ngày tập xe:", error);
    return { success: false, error: error.message };
  }
}

// Cập nhật nhanh cấu hình Cắt giờ tập hoặc Cắt nguyên xe cho 1 chiếc xe trên 1 hoặc nhiều ngày
export async function updateSingleCarCutConfig(params: {
  examSiteId: number;
  carId: number;
  updates: Array<{
    date: string;
    allowCar?: boolean;
    blockedHours?: number[];
  }>;
}) {
  const { examSiteId, carId, updates } = params;
  if (!examSiteId || !carId || !Array.isArray(updates) || updates.length === 0) {
    return { success: false, error: "Thiếu thông tin xe hoặc ngày cập nhật!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);

    const siteCarsRes = await pool
      .request()
      .input("exam_site_id", sql.Int, examSiteId)
      .query(`SELECT id FROM exam_cars WHERE exam_site_id = @exam_site_id`);
    const allSiteCarIds = siteCarsRes.recordset.map((r: any) => Number(r.id));

    for (const u of updates) {
      if (!u.date) continue;
      const rowRes = await pool
        .request()
        .input("date", sql.Date, u.date)
        .input("exam_site_id", sql.Int, examSiteId)
        .query(`SELECT id, allowed_car_ids, blocked_car_hours FROM practice_days WHERE practice_date = @date AND exam_site_id = @exam_site_id`);

      if (rowRes.recordset.length === 0) continue;
      const pdRow = rowRes.recordset[0];

      let currentAllowed = parseAllowedCarIds(pdRow.allowed_car_ids) ?? [...allSiteCarIds];
      const currentBlockedMap = parseBlockedCarHours(pdRow.blocked_car_hours) ?? {};

      if (u.allowCar !== undefined) {
        if (u.allowCar) {
          if (!currentAllowed.includes(carId)) currentAllowed.push(carId);
        } else {
          currentAllowed = currentAllowed.filter((id) => id !== carId);
        }
      }

      if (u.blockedHours !== undefined) {
        const cleanHrs = Array.from(
          new Set(u.blockedHours.map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n < 24))
        ).sort((a, b) => a - b);
        if (cleanHrs.length > 0) {
          currentBlockedMap[String(carId)] = cleanHrs;
        } else {
          delete currentBlockedMap[String(carId)];
        }
      }

      currentAllowed.sort((a, b) => a - b);
      const isAllCars =
        allSiteCarIds.length > 0 &&
        currentAllowed.length === allSiteCarIds.length &&
        allSiteCarIds.every((id) => currentAllowed.includes(id));

      await pool
        .request()
        .input("id", sql.Int, pdRow.id)
        .input("allowed_car_ids", sql.NVarChar(sql.MAX), isAllCars ? null : JSON.stringify(currentAllowed))
        .input("blocked_car_hours", sql.NVarChar(sql.MAX), serializeBlockedCarHours(currentBlockedMap))
        .query(`
          UPDATE practice_days
          SET allowed_car_ids = @allowed_car_ids,
              blocked_car_hours = @blocked_car_hours
          WHERE id = @id
        `);

      // Tự động hủy các ca "Đã đăng ký" của xe nếu xe bị cắt nguyên ngày hoặc trùng vào giờ vừa bị khóa
      if (!currentAllowed.includes(carId)) {
        await pool
          .request()
          .input("date", sql.Date, u.date)
          .input("car_id", sql.Int, carId)
          .query(`
            IF EXISTS (SELECT * FROM sysobjects WHERE name='car_practice_schedules' AND xtype='U')
            UPDATE car_practice_schedules
            SET status = N'Đã hủy'
            WHERE practice_date = @date AND exam_car_id = @car_id AND status = N'Đã đăng ký'
          `);
      } else {
        const blockedForCar = currentBlockedMap[String(carId)] || [];
        for (const bh of blockedForCar) {
          await pool
            .request()
            .input("date", sql.Date, u.date)
            .input("car_id", sql.Int, carId)
            .input("bh", sql.Int, bh)
            .query(`
              IF EXISTS (SELECT * FROM sysobjects WHERE name='car_practice_schedules' AND xtype='U')
              UPDATE car_practice_schedules
              SET status = N'Đã hủy'
              WHERE practice_date = @date
                AND exam_car_id = @car_id
                AND status = N'Đã đăng ký'
                AND start_hour <= @bh
                AND (start_hour + duration_hours) > @bh
            `);
        }
      }
    }

    revalidatePath("/exams/testing/practice");
    revalidatePath("/share/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật cắt giờ / cắt xe:", error);
    return { success: false, error: error.message };
  }
}

export async function addPracticeDay(date: string, examSiteId: number, allowedCarIds?: number[]) {
  if (!date || !examSiteId) {
    return { success: false, error: "Vui lòng chọn ngày và sân thi!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);

    let carIds = allowedCarIds;
    if (!carIds) {
      const carsRes = await pool
        .request()
        .input("exam_site_id", sql.Int, examSiteId)
        .query(`SELECT id FROM exam_cars WHERE exam_site_id = @exam_site_id`);
      carIds = carsRes.recordset.map((r: any) => Number(r.id));
    }

    return await upsertPracticeDaysBatch({
      examSiteId,
      dayCars: [{ date, allowedCarIds: carIds }],
    });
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
    revalidatePath("/share/practice");
    revalidatePath("/calendar");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa ngày tập xe:", error);
    return { success: false, error: error.message };
  }
}
