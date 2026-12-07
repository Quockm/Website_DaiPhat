"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import { ensureYardTables, YardRoundingMode } from "./yard-db";

export type YardDayView = {
  practice_date: string;
  yard_site_id: number;
  ten_san: string;
  dia_diem: string | null;
  start_hour: number;
  end_hour: number;
  grace_minutes: number;
  rounding_mode: YardRoundingMode;
  is_closed: boolean;
  disabled_car_ids: number[];
};

export type CarCutDateInfo = {
  practice_date: string;
  is_cut: boolean;
  pending_bookings_count: number;
};

function parseNumberListJson(raw?: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number).filter((n) => !Number.isNaN(n)) : [];
  } catch {
    return [];
  }
}

/**
 * Mặc định mở tự động tất cả các ngày cho mọi Sân tập đang hoạt động (is_active = 1),
 * kết hợp ngoại lệ cắt xe (disabled_car_ids) hoặc nghỉ lễ nguyên sân (is_closed) từ yard_day_overrides.
 */
export async function getVirtualYardDays(dateISO: string) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const res = await pool
      .request()
      .input("practice_date", sql.Date, dateISO)
      .query(`
        SELECT s.id as yard_site_id, s.ten_san, s.dia_diem, s.start_hour, s.end_hour,
          s.grace_minutes, s.rounding_mode,
          ISNULL(o.is_closed, 0) as is_closed,
          o.disabled_car_ids
        FROM yard_sites s
        LEFT JOIN yard_day_overrides o
          ON o.yard_site_id = s.id AND o.practice_date = @practice_date
        WHERE s.is_active = 1
        ORDER BY s.ten_san ASC
      `);

    const list: YardDayView[] = res.recordset.map((r) => ({
      practice_date: dateISO,
      yard_site_id: r.yard_site_id,
      ten_san: r.ten_san,
      dia_diem: r.dia_diem,
      start_hour: r.start_hour,
      end_hour: r.end_hour,
      grace_minutes: r.grace_minutes ?? 15,
      rounding_mode: (r.rounding_mode || "half_hour") as YardRoundingMode,
      is_closed: Boolean(r.is_closed),
      disabled_car_ids: parseNumberListJson(r.disabled_car_ids),
    }));

    return { success: true, data: list };
  } catch (error: any) {
    console.error("Lỗi khi lấy lịch ngày sân tập:", error);
    return { success: false, error: error.message, data: [] as YardDayView[] };
  }
}

/**
 * Lấy trạng thái cắt xe của 1 xe trong khoảng ngày (để hiển thị trong hộp thoại Cắt xe theo ngày)
 */
export async function getCarCutStatusInRange(params: {
  carId: number;
  siteId: number;
  fromDateISO: string;
  toDateISO: string;
}) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const [overridesRes, bookingsRes] = await Promise.all([
      pool
        .request()
        .input("siteId", sql.Int, params.siteId)
        .input("fromDate", sql.Date, params.fromDateISO)
        .input("toDate", sql.Date, params.toDateISO)
        .query(`
          SELECT CONVERT(varchar, practice_date, 23) as practice_date, disabled_car_ids
          FROM yard_day_overrides
          WHERE yard_site_id = @siteId
            AND practice_date >= @fromDate
            AND practice_date <= @toDate
        `),
      pool
        .request()
        .input("carId", sql.Int, params.carId)
        .input("fromDate", sql.Date, params.fromDateISO)
        .input("toDate", sql.Date, params.toDateISO)
        .query(`
          SELECT CONVERT(varchar, practice_date, 23) as practice_date, COUNT(*) as cnt
          FROM yard_practice_schedules
          WHERE yard_car_id = @carId
            AND practice_date >= @fromDate
            AND practice_date <= @toDate
            AND status IN (N'Đã đăng ký', N'Đang tập')
          GROUP BY practice_date
        `),
    ]);

    const cutDates = new Set<string>();
    for (const row of overridesRes.recordset) {
      const ids = parseNumberListJson(row.disabled_car_ids);
      if (ids.includes(Number(params.carId))) {
        cutDates.add(row.practice_date);
      }
    }

    const bookingCountMap: Record<string, number> = {};
    for (const row of bookingsRes.recordset) {
      bookingCountMap[row.practice_date] = Number(row.cnt) || 0;
    }

    return {
      success: true,
      cutDates: Array.from(cutDates),
      bookingCountMap,
    };
  } catch (error: any) {
    console.error("Lỗi khi lấy trạng thái cắt xe:", error);
    return { success: false, error: error.message, cutDates: [] as string[], bookingCountMap: {} as Record<string, number> };
  }
}

/**
 * Lưu cấu hình Cắt nguyên xe / Mở lại xe theo danh sách ngày (không có cắt giờ lẻ)
 */
export async function updateCarCutByDates(params: {
  carId: number;
  siteId: number;
  dateCutMap: Record<string, boolean>; // dateISO -> true (bị cắt) / false (mở bình thường)
  cancelPendingOnCutDates?: boolean;
}) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const dates = Object.keys(params.dateCutMap);
    const newlyCutDates: string[] = [];

    for (const dateISO of dates) {
      const shouldCut = Boolean(params.dateCutMap[dateISO]);
      const existing = await pool
        .request()
        .input("siteId", sql.Int, params.siteId)
        .input("date", sql.Date, dateISO)
        .query(`
          SELECT id, is_closed, disabled_car_ids
          FROM yard_day_overrides
          WHERE yard_site_id = @siteId AND practice_date = @date
        `);

      if (existing.recordset.length > 0) {
        const row = existing.recordset[0];
        const set = new Set<number>(parseNumberListJson(row.disabled_car_ids));
        if (shouldCut) {
          set.add(Number(params.carId));
          newlyCutDates.push(dateISO);
        } else {
          set.delete(Number(params.carId));
        }

        const updatedIds = Array.from(set);
        if (updatedIds.length === 0 && !row.is_closed) {
          await pool.request().input("id", sql.Int, row.id).query(`DELETE FROM yard_day_overrides WHERE id = @id`);
        } else {
          await pool
            .request()
            .input("id", sql.Int, row.id)
            .input("disabled_car_ids", sql.NVarChar, JSON.stringify(updatedIds))
            .query(`
              UPDATE yard_day_overrides
              SET disabled_car_ids = @disabled_car_ids, updated_at = GETDATE()
              WHERE id = @id
            `);
        }
      } else if (shouldCut) {
        newlyCutDates.push(dateISO);
        await pool
          .request()
          .input("siteId", sql.Int, params.siteId)
          .input("date", sql.Date, dateISO)
          .input("disabled_car_ids", sql.NVarChar, JSON.stringify([Number(params.carId)]))
          .query(`
            INSERT INTO yard_day_overrides (practice_date, yard_site_id, is_closed, disabled_car_ids)
            VALUES (@date, @siteId, 0, @disabled_car_ids)
          `);
      }
    }

    if (params.cancelPendingOnCutDates && newlyCutDates.length > 0) {
      for (const cutDate of newlyCutDates) {
        await pool
          .request()
          .input("carId", sql.Int, params.carId)
          .input("date", sql.Date, cutDate)
          .query(`
            UPDATE yard_practice_schedules
            SET status = N'Đã hủy', note = ISNULL(note + N' | ', N'') + N'Hủy do cắt xe nghỉ'
            WHERE yard_car_id = @carId
              AND practice_date = @date
              AND status = N'Đã đăng ký'
          `);
      }
    }

    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật cắt xe theo ngày:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Cắt / Mở nhanh nhiều xe của 1 sân ngay trong ngày đang xem
 */
export async function updateSiteDisabledCarsOnDate(params: {
  siteId: number;
  dateISO: string;
  disabledCarIds: number[];
  isClosed?: boolean;
}) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const cleanIds = Array.from(new Set(params.disabledCarIds.map(Number).filter((n) => !Number.isNaN(n))));
    const isClosed = Boolean(params.isClosed);

    const existing = await pool
      .request()
      .input("siteId", sql.Int, params.siteId)
      .input("date", sql.Date, params.dateISO)
      .query(`SELECT id FROM yard_day_overrides WHERE yard_site_id = @siteId AND practice_date = @date`);

    if (cleanIds.length === 0 && !isClosed) {
      if (existing.recordset.length > 0) {
        await pool.request().input("id", sql.Int, existing.recordset[0].id).query(`DELETE FROM yard_day_overrides WHERE id = @id`);
      }
    } else if (existing.recordset.length > 0) {
      await pool
        .request()
        .input("id", sql.Int, existing.recordset[0].id)
        .input("is_closed", sql.Bit, isClosed)
        .input("disabled_car_ids", sql.NVarChar, JSON.stringify(cleanIds))
        .query(`
          UPDATE yard_day_overrides
          SET is_closed = @is_closed, disabled_car_ids = @disabled_car_ids, updated_at = GETDATE()
          WHERE id = @id
        `);
    } else {
      await pool
        .request()
        .input("siteId", sql.Int, params.siteId)
        .input("date", sql.Date, params.dateISO)
        .input("is_closed", sql.Bit, isClosed)
        .input("disabled_car_ids", sql.NVarChar, JSON.stringify(cleanIds))
        .query(`
          INSERT INTO yard_day_overrides (practice_date, yard_site_id, is_closed, disabled_car_ids)
          VALUES (@date, @siteId, @is_closed, @disabled_car_ids)
        `);
    }

    if (cleanIds.length > 0 || isClosed) {
      if (isClosed) {
        await pool
          .request()
          .input("siteId", sql.Int, params.siteId)
          .input("date", sql.Date, params.dateISO)
          .query(`
            UPDATE s
            SET s.status = N'Đã hủy', s.note = ISNULL(s.note + N' | ', N'') + N'Hủy do đóng sân ngày lễ'
            FROM yard_practice_schedules s
            INNER JOIN yard_cars c ON c.id = s.yard_car_id
            WHERE c.yard_site_id = @siteId
              AND s.practice_date = @date
              AND s.status = N'Đã đăng ký'
          `);
      } else {
        for (const carId of cleanIds) {
          await pool
            .request()
            .input("carId", sql.Int, carId)
            .input("date", sql.Date, params.dateISO)
            .query(`
              UPDATE yard_practice_schedules
              SET status = N'Đã hủy', note = ISNULL(note + N' | ', N'') + N'Hủy do cắt xe nghỉ'
              WHERE yard_car_id = @carId
                AND practice_date = @date
                AND status = N'Đã đăng ký'
            `);
        }
      }
    }

    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật trạng thái xe sân trong ngày:", error);
    return { success: false, error: error.message };
  }
}
