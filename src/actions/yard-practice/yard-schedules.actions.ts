"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import {
  ensureYardTables,
  formatVietnamHM,
  computeBilledHours,
  YardRoundingMode,
} from "./yard-db";
import { notifyYardPracticeTelegram } from "@/lib/telegram-notify";

export type YardPracticeStatus = "Đã đăng ký" | "Đang tập" | "Đã tập" | "Đã hủy";
export type YardRegistrantType = "teacher" | "agent";
export type YardBookingSource = "admin" | "share_link" | "qr_walkin";

export type YardPracticeSchedule = {
  id: number;
  registrant_type: YardRegistrantType;
  registrant_id: number;
  registrant_name: string;
  practice_date: string;
  start_hour: number;
  duration_hours: number;
  yard_car_id: number;
  status: YardPracticeStatus;
  booking_source: YardBookingSource;
  check_in_at: string | null;
  check_out_at: string | null;
  check_in_hm?: string | null;
  check_out_hm?: string | null;
  actual_minutes: number | null;
  billed_hours: number | null;
  note: string | null;
  created_at: string;
  bien_so?: string;
  hang_xe?: string;
  so_xe?: string;
  ten_xe?: string | null;
  qr_code?: string;
  yard_site_id?: number;
  ten_san?: string;
};

function mapScheduleRow(r: any): YardPracticeSchedule {
  const checkInIso = r.check_in_at ? new Date(r.check_in_at).toISOString() : null;
  const checkOutIso = r.check_out_at ? new Date(r.check_out_at).toISOString() : null;
  return {
    id: r.id,
    registrant_type: r.registrant_type,
    registrant_id: r.registrant_id,
    registrant_name: r.registrant_name,
    practice_date: r.practice_date,
    start_hour: Number(r.start_hour),
    duration_hours: Number(r.duration_hours),
    yard_car_id: Number(r.yard_car_id),
    status: r.status,
    booking_source: r.booking_source || "admin",
    check_in_at: checkInIso,
    check_out_at: checkOutIso,
    check_in_hm: formatVietnamHM(r.check_in_at),
    check_out_hm: formatVietnamHM(r.check_out_at),
    actual_minutes: r.actual_minutes != null ? Number(r.actual_minutes) : null,
    billed_hours: r.billed_hours != null ? Number(r.billed_hours) : null,
    note: r.note || null,
    created_at: r.created_at ? new Date(r.created_at).toISOString() : "",
    bien_so: r.bien_so,
    hang_xe: r.hang_xe,
    so_xe: r.so_xe,
    ten_xe: r.ten_xe || null,
    qr_code: r.qr_code,
    yard_site_id: r.yard_site_id != null ? Number(r.yard_site_id) : undefined,
    ten_san: r.ten_san,
  };
}

export async function getYardPracticeSchedules(dateISO: string) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const result = await pool
      .request()
      .input("date", sql.Date, dateISO)
      .query(`
        SELECT s.id, s.registrant_type, s.registrant_id, s.registrant_name,
          CONVERT(varchar, s.practice_date, 23) as practice_date,
          s.start_hour, s.duration_hours, s.yard_car_id, s.status, s.booking_source,
          s.check_in_at, s.check_out_at, s.actual_minutes, s.billed_hours, s.note, s.created_at,
          c.bien_so, c.hang_xe, c.so_xe, c.ten_xe, c.qr_code, c.yard_site_id, ys.ten_san
        FROM yard_practice_schedules s
        LEFT JOIN yard_cars c ON c.id = s.yard_car_id
        LEFT JOIN yard_sites ys ON ys.id = c.yard_site_id
        WHERE s.practice_date = @date
        ORDER BY s.start_hour ASC, s.id ASC
      `);

    return { success: true, data: result.recordset.map(mapScheduleRow) };
  } catch (error: any) {
    console.error("Lỗi khi lấy lịch tập sân:", error);
    return { success: false, error: error.message, data: [] as YardPracticeSchedule[] };
  }
}

export async function getYardPracticeSchedulesRange(fromDateISO: string, toDateISO: string) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const result = await pool
      .request()
      .input("fromDate", sql.Date, fromDateISO)
      .input("toDate", sql.Date, toDateISO)
      .query(`
        SELECT s.id, s.registrant_type, s.registrant_id, s.registrant_name,
          CONVERT(varchar, s.practice_date, 23) as practice_date,
          s.start_hour, s.duration_hours, s.yard_car_id, s.status, s.booking_source,
          s.check_in_at, s.check_out_at, s.actual_minutes, s.billed_hours, s.note, s.created_at,
          c.bien_so, c.hang_xe, c.so_xe, c.ten_xe, c.qr_code, c.yard_site_id, ys.ten_san
        FROM yard_practice_schedules s
        LEFT JOIN yard_cars c ON c.id = s.yard_car_id
        LEFT JOIN yard_sites ys ON ys.id = c.yard_site_id
        WHERE s.practice_date >= @fromDate AND s.practice_date <= @toDate
        ORDER BY s.practice_date ASC, s.start_hour ASC
      `);

    return { success: true, data: result.recordset.map(mapScheduleRow) };
  } catch (error: any) {
    console.error("Lỗi khi lấy lịch tập sân theo khoảng ngày:", error);
    return { success: false, error: error.message, data: [] as YardPracticeSchedule[] };
  }
}

export async function addYardPracticeSchedule(data: {
  registrant_type: YardRegistrantType;
  registrant_id: number;
  registrant_name: string;
  practice_date: string;
  start_hour: number;
  duration_hours: number;
  yard_car_id: number;
  booking_source?: YardBookingSource;
  note?: string;
}) {
  if (
    !data.registrant_type ||
    !data.registrant_id ||
    !data.registrant_name?.trim() ||
    !data.practice_date ||
    data.start_hour == null ||
    data.start_hour < 0 ||
    !data.duration_hours ||
    !data.yard_car_id
  ) {
    return { success: false, error: "Vui lòng nhập đầy đủ thông tin đăng ký!" };
  }
  if (data.duration_hours <= 0) {
    return { success: false, error: "Thời lượng tập không hợp lệ!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const carCheck = await pool
      .request()
      .input("carId", sql.Int, data.yard_car_id)
      .input("date", sql.Date, data.practice_date)
      .query(`
        SELECT c.id, c.yard_site_id, c.so_xe, c.bien_so, c.hang_xe, c.is_active as car_active,
          ys.ten_san, ys.start_hour, ys.end_hour, ys.is_active as site_active,
          ISNULL(o.is_closed, 0) as is_closed,
          o.disabled_car_ids
        FROM yard_cars c
        LEFT JOIN yard_sites ys ON ys.id = c.yard_site_id
        LEFT JOIN yard_day_overrides o ON o.yard_site_id = c.yard_site_id AND o.practice_date = @date
        WHERE c.id = @carId
      `);

    if (carCheck.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy xe tập sân đã chọn!" };
    }

    const row = carCheck.recordset[0];
    if (!row.car_active || !row.site_active) {
      return { success: false, error: "Sân tập hoặc xe này hiện đang tạm ngưng hoạt động!" };
    }
    if (row.is_closed) {
      return { success: false, error: `Sân ${row.ten_san} đóng cửa nghỉ trong ngày đã chọn!` };
    }
    if (row.disabled_car_ids) {
      try {
        const disabledIds: number[] = JSON.parse(row.disabled_car_ids);
        if (Array.isArray(disabledIds) && disabledIds.map(Number).includes(Number(data.yard_car_id))) {
          return { success: false, error: "Xe này đã bị cắt lịch nghỉ trong ngày đã chọn!" };
        }
      } catch {
        // ignore invalid json
      }
    }
    if (row.start_hour != null && row.end_hour != null) {
      if (data.start_hour < row.start_hour || data.start_hour + data.duration_hours > row.end_hour) {
        return {
          success: false,
          error: `Khung giờ vượt quá giờ hoạt động của ${row.ten_san || "sân tập"} (${row.start_hour}:00 - ${row.end_hour}:00)!`,
        };
      }
    }

    const conflictCheck = await pool
      .request()
      .input("carId", sql.Int, data.yard_car_id)
      .input("date", sql.Date, data.practice_date)
      .input("startHour", sql.Int, data.start_hour)
      .input("endHour", sql.Int, data.start_hour + data.duration_hours)
      .query(`
        SELECT COUNT(*) as cnt
        FROM yard_practice_schedules
        WHERE yard_car_id = @carId
          AND practice_date = @date
          AND status != N'Đã hủy'
          AND start_hour < @endHour
          AND (start_hour + duration_hours) > @startHour
      `);

    if (conflictCheck.recordset[0].cnt > 0) {
      return { success: false, error: "Xe này đã có người đăng ký hoặc đang tập trong khung giờ này!" };
    }

    const source: YardBookingSource = data.booking_source || (data.registrant_id === -1 ? "share_link" : "admin");

    await pool
      .request()
      .input("registrant_type", sql.NVarChar, data.registrant_type)
      .input("registrant_id", sql.Int, data.registrant_id)
      .input("registrant_name", sql.NVarChar, data.registrant_name.trim())
      .input("practice_date", sql.Date, data.practice_date)
      .input("start_hour", sql.Int, data.start_hour)
      .input("duration_hours", sql.Int, data.duration_hours)
      .input("yard_car_id", sql.Int, data.yard_car_id)
      .input("booking_source", sql.NVarChar, source)
      .input("note", sql.NVarChar, data.note?.trim() || null)
      .query(`
        INSERT INTO yard_practice_schedules
          (registrant_type, registrant_id, registrant_name, practice_date, start_hour, duration_hours, yard_car_id, status, booking_source, note)
        VALUES
          (@registrant_type, @registrant_id, @registrant_name, @practice_date, @start_hour, @duration_hours, @yard_car_id, N'Đã đăng ký', @booking_source, @note)
      `);

    void notifyYardPracticeTelegram({
      event_type: "booking",
      registrant_type: data.registrant_type,
      registrant_id: data.registrant_id,
      registrant_name: data.registrant_name.trim(),
      booking_source: source,
      practice_date: data.practice_date,
      start_hour: data.start_hour,
      duration_hours: data.duration_hours,
      so_xe: row.so_xe,
      bien_so: row.bien_so,
      hang_xe: row.hang_xe,
      ten_san: row.ten_san,
    });

    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi đăng ký xe tập sân:", error);
    return { success: false, error: error.message };
  }
}

export async function updateYardPracticeStatus(id: number, status: YardPracticeStatus) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    if (status === "Đang tập") {
      await pool
        .request()
        .input("id", sql.Int, id)
        .input("now", sql.DateTime2, new Date())
        .query(`
          UPDATE yard_practice_schedules
          SET status = N'Đang tập',
              check_in_at = ISNULL(check_in_at, @now)
          WHERE id = @id
        `);
    } else if (status === "Đã tập") {
      // Nếu ca đang có check_in_at nhưng chưa có check_out_at (Admin chốt hộ trên lưới)
      const cur = await pool
        .request()
        .input("id", sql.Int, id)
        .query(`
          SELECT s.check_in_at, s.check_out_at, s.duration_hours,
            ys.grace_minutes, ys.rounding_mode
          FROM yard_practice_schedules s
          LEFT JOIN yard_cars c ON c.id = s.yard_car_id
          LEFT JOIN yard_sites ys ON ys.id = c.yard_site_id
          WHERE s.id = @id
        `);
      const row = cur.recordset[0];
      if (row?.check_in_at && !row?.check_out_at) {
        const now = new Date();
        const inDate = new Date(row.check_in_at);
        const actualMinutes = Math.max(1, Math.round((now.getTime() - inDate.getTime()) / 60000));
        const billedHours = computeBilledHours(
          actualMinutes,
          (row.rounding_mode || "half_hour") as YardRoundingMode,
          row.grace_minutes ?? 15
        );
        await pool
          .request()
          .input("id", sql.Int, id)
          .input("now", sql.DateTime2, now)
          .input("mins", sql.Int, actualMinutes)
          .input("billed", sql.Decimal(8, 2), billedHours)
          .query(`
            UPDATE yard_practice_schedules
            SET status = N'Đã tập',
                check_out_at = @now,
                actual_minutes = @mins,
                billed_hours = @billed
            WHERE id = @id
          `);
      } else {
        await pool
          .request()
          .input("id", sql.Int, id)
          .query(`
            UPDATE yard_practice_schedules
            SET status = N'Đã tập',
                billed_hours = ISNULL(billed_hours, duration_hours)
            WHERE id = @id
          `);
      }
    } else {
      await pool
        .request()
        .input("id", sql.Int, id)
        .input("status", sql.NVarChar, status)
        .query(`UPDATE yard_practice_schedules SET status = @status WHERE id = @id`);
    }

    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật trạng thái lịch tập sân:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Cho phép Admin điều chỉnh thủ công giờ tập / chốt giờ thực tế khi GV báo quên quét QR
 */
export async function manualAdjustYardSchedule(
  id: number,
  params: {
    start_hour: number;
    duration_hours: number;
    billed_hours?: number | null;
    actual_minutes?: number | null;
    status: YardPracticeStatus;
    note?: string;
  }
) {
  if (params.duration_hours <= 0 || params.start_hour < 0) {
    return { success: false, error: "Khung giờ điều chỉnh không hợp lệ!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const curRes = await pool
      .request()
      .input("id", sql.Int, id)
      .query(`SELECT yard_car_id, CONVERT(varchar, practice_date, 23) as practice_date FROM yard_practice_schedules WHERE id = @id`);

    if (curRes.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy ca tập!" };
    }
    const cur = curRes.recordset[0];

    if (params.status !== "Đã hủy") {
      const conflict = await pool
        .request()
        .input("id", sql.Int, id)
        .input("carId", sql.Int, cur.yard_car_id)
        .input("date", sql.Date, cur.practice_date)
        .input("startHour", sql.Int, params.start_hour)
        .input("endHour", sql.Int, params.start_hour + params.duration_hours)
        .query(`
          SELECT COUNT(*) as cnt
          FROM yard_practice_schedules
          WHERE id != @id
            AND yard_car_id = @carId
            AND practice_date = @date
            AND status != N'Đã hủy'
            AND start_hour < @endHour
            AND (start_hour + duration_hours) > @startHour
        `);
      if (conflict.recordset[0].cnt > 0) {
        return { success: false, error: "Khung giờ điều chỉnh bị trùng với một ca tập khác trên xe này!" };
      }
    }

    await pool
      .request()
      .input("id", sql.Int, id)
      .input("start_hour", sql.Int, params.start_hour)
      .input("duration_hours", sql.Int, params.duration_hours)
      .input("billed_hours", sql.Decimal(8, 2), params.billed_hours != null ? params.billed_hours : null)
      .input("actual_minutes", sql.Int, params.actual_minutes != null ? params.actual_minutes : null)
      .input("status", sql.NVarChar, params.status)
      .input("note", sql.NVarChar, params.note?.trim() || null)
      .query(`
        UPDATE yard_practice_schedules
        SET start_hour = @start_hour,
            duration_hours = @duration_hours,
            billed_hours = @billed_hours,
            actual_minutes = @actual_minutes,
            status = @status,
            note = @note
        WHERE id = @id
      `);

    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi điều chỉnh ca tập sân:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteYardPracticeSchedule(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    await pool.request().input("id", sql.Int, id).query(`DELETE FROM yard_practice_schedules WHERE id = @id`);
    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xóa ca tập sân:", error);
    return { success: false, error: error.message };
  }
}
