"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import {
  ensureYardTables,
  getVietnamNowParts,
  formatVietnamHM,
  computeBilledHours,
  YardRoundingMode,
} from "./yard-db";
import { notifyYardPracticeTelegram } from "@/lib/telegram-notify";
import { getAllTeachersForYardSelect } from "./yard-resources.actions";

export type ActiveCarSession = {
  id: number;
  registrant_name: string;
  registrant_id: number;
  registrant_type: "teacher" | "agent";
  practice_date: string;
  start_hour: number;
  duration_hours: number;
  check_in_at: string;
  check_in_hm: string;
  elapsed_minutes: number;
  is_overdue: boolean;
};

export type TodayCarBookingItem = {
  id: number;
  registrant_name: string;
  start_hour: number;
  duration_hours: number;
  status: string;
  check_in_hm: string | null;
  check_out_hm: string | null;
};

export type YardCheckoutSummary = {
  registrantName: string;
  bienSo: string;
  tenXe: string | null;
  soXe: string | null;
  hangXe: string;
  tenSan: string;
  checkInHM: string;
  checkOutHM: string;
  actualMinutes: number;
  billedHours: number;
  unitPricePerHour: number;
  totalAmount: number;
  gridStartHour: number;
  gridEndHour: number;
};

const FALLBACK_YARD_RATES: Record<string, number> = {
  "B STD": 250000,
  "B SS": 250000,
  "B.01": 250000,
  B: 250000,
  C1: 350000,
  C: 400000,
  D2: 500000,
  A1: 100000,
  A: 150000,
};

function normalizeHangForYardRate(rawHang?: string | null): string {
  const h = (rawHang || "").trim();
  if (!h) return "B SS";
  if (h === "B-TD" || h === "B01" || h === "B.01") return "B STD";
  if (h === "B-SS" || h === "B1" || h === "B2" || h === "B") return "B SS";
  return h;
}

async function resolveYardHourlyRateForHang(
  pool: sql.ConnectionPool,
  rawHang?: string | null
): Promise<number> {
  const raw = (rawHang || "").trim();
  const norm = normalizeHangForYardRate(raw);
  try {
    const res = await pool
      .request()
      .input("raw", sql.NVarChar, raw)
      .input("norm", sql.NVarChar, norm)
      .query(`
        SELECT hang_xe, price_per_hour
        FROM yard_practice_rates
        WHERE hang_xe IN (@raw, @norm)
      `);
    const byRaw = res.recordset.find((r: any) => r.hang_xe === raw);
    if (byRaw && Number(byRaw.price_per_hour) >= 0) {
      return Number(byRaw.price_per_hour);
    }
    const byNorm = res.recordset.find((r: any) => r.hang_xe === norm);
    if (byNorm && Number(byNorm.price_per_hour) >= 0) {
      return Number(byNorm.price_per_hour);
    }
  } catch {
    // fallback below
  }
  return FALLBACK_YARD_RATES[raw] ?? FALLBACK_YARD_RATES[norm] ?? 0;
}

export type YardCarScanState = {
  car: {
    id: number;
    bien_so: string;
    hang_xe: string;
    so_xe: string | null;
    ten_xe: string | null;
    qr_code: string;
    is_active: boolean;
  };
  site: {
    id: number;
    ten_san: string;
    dia_diem: string | null;
    start_hour: number;
    end_hour: number;
    grace_minutes: number;
    rounding_mode: YardRoundingMode;
    is_active: boolean;
  };
  unitPricePerHour: number;
  todayISO: string;
  nowHour: number;
  nowHM: string;
  isCutToday: boolean;
  isSiteClosedToday: boolean;
  activeSession: ActiveCarSession | null;
  matchingReservation: TodayCarBookingItem | null;
  conflictingReservation: TodayCarBookingItem | null;
  maxFreeDurationFromNow: number;
  todayBookings: TodayCarBookingItem[];
  teachers: Array<{ id: number; name: string; sdt: string | null }>;
};

function extractCarQrToken(rawInput: string): string {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return "";
  // Nếu quét nguyên đường dẫn URL dạng http://.../s/car/yxdn9j5j -> tách mã cuối
  const urlMatch = trimmed.match(/\/s\/car\/([^/?#\s]+)/i);
  if (urlMatch?.[1]) {
    return decodeURIComponent(urlMatch[1]).trim().toLowerCase();
  }
  return trimmed.toLowerCase();
}

export async function getYardCarScanState(qrCode: string): Promise<{
  success: boolean;
  error?: string;
  data?: YardCarScanState;
}> {
  const cleanCode = extractCarQrToken(qrCode);
  if (!cleanCode) {
    return { success: false, error: "Mã QR xe không hợp lệ!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const now = new Date();
    const vnNow = getVietnamNowParts(now);

    const carRes = await pool
      .request()
      .input("qr", sql.NVarChar, cleanCode)
      .input("today", sql.Date, vnNow.dateISO)
      .query(`
        SELECT TOP 1
          c.id as car_id, c.bien_so, c.hang_xe, c.so_xe, c.ten_xe, c.qr_code, c.is_active as car_active,
          ys.id as site_id, ys.ten_san, ys.dia_diem, ys.start_hour, ys.end_hour,
          ys.grace_minutes, ys.rounding_mode, ys.is_active as site_active,
          ISNULL(o.is_closed, 0) as is_closed,
          o.disabled_car_ids
        FROM yard_cars c
        INNER JOIN yard_sites ys ON ys.id = c.yard_site_id
        LEFT JOIN yard_day_overrides o ON o.yard_site_id = ys.id AND o.practice_date = @today
        WHERE LOWER(c.qr_code) = @qr
           OR LOWER(REPLACE(REPLACE(REPLACE(c.bien_so, '-', ''), '.', ''), ' ', '')) = REPLACE(REPLACE(REPLACE(@qr, '-', ''), '.', ''), ' ', '')
      `);

    if (carRes.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy xe tập tương ứng với mã QR này (hoặc mã đã được đổi mới)!" };
    }

    const row = carRes.recordset[0];
    let isCutToday = false;
    if (row.disabled_car_ids) {
      try {
        const ids: number[] = JSON.parse(row.disabled_car_ids);
        isCutToday = Array.isArray(ids) && ids.map(Number).includes(Number(row.car_id));
      } catch {
        isCutToday = false;
      }
    }

    // Kiểm tra có ca nào đang ở trạng thái 'Đang tập' trên xe này không (kể cả quên checkout từ trước)
    const [activeRes, todaySchedRes, teachersRes, unitPricePerHour] = await Promise.all([
      pool
        .request()
        .input("carId", sql.Int, row.car_id)
        .query(`
          SELECT TOP 1 id, registrant_name, registrant_id, registrant_type,
            CONVERT(varchar, practice_date, 23) as practice_date,
            start_hour, duration_hours, check_in_at
          FROM yard_practice_schedules
          WHERE yard_car_id = @carId AND status = N'Đang tập'
          ORDER BY check_in_at DESC, id DESC
        `),
      pool
        .request()
        .input("carId", sql.Int, row.car_id)
        .input("today", sql.Date, vnNow.dateISO)
        .query(`
          SELECT id, registrant_name, start_hour, duration_hours, status, check_in_at, check_out_at
          FROM yard_practice_schedules
          WHERE yard_car_id = @carId
            AND practice_date = @today
            AND status != N'Đã hủy'
          ORDER BY start_hour ASC, id ASC
        `),
      getAllTeachersForYardSelect(),
      resolveYardHourlyRateForHang(pool, row.hang_xe),
    ]);

    let activeSession: ActiveCarSession | null = null;
    if (activeRes.recordset.length > 0) {
      const a = activeRes.recordset[0];
      const checkInDate = a.check_in_at ? new Date(a.check_in_at) : now;
      const elapsedMinutes = Math.max(1, Math.round((now.getTime() - checkInDate.getTime()) / 60000));
      const plannedEndHour = Number(a.start_hour) + Number(a.duration_hours);
      const isOverdue =
        a.practice_date < vnNow.dateISO ||
        (a.practice_date === vnNow.dateISO &&
          (vnNow.hour > plannedEndHour || (vnNow.hour === plannedEndHour && vnNow.minute >= 15)));

      activeSession = {
        id: a.id,
        registrant_name: a.registrant_name,
        registrant_id: a.registrant_id,
        registrant_type: a.registrant_type,
        practice_date: a.practice_date,
        start_hour: Number(a.start_hour),
        duration_hours: Number(a.duration_hours),
        check_in_at: checkInDate.toISOString(),
        check_in_hm: formatVietnamHM(checkInDate) || vnNow.hm,
        elapsed_minutes: elapsedMinutes,
        is_overdue: isOverdue,
      };
    }

    const todayBookings: TodayCarBookingItem[] = todaySchedRes.recordset.map((b) => ({
      id: b.id,
      registrant_name: b.registrant_name,
      start_hour: Number(b.start_hour),
      duration_hours: Number(b.duration_hours),
      status: b.status,
      check_in_hm: formatVietnamHM(b.check_in_at),
      check_out_hm: formatVietnamHM(b.check_out_at),
    }));

    // Khung giờ xét Check-in hiện tại (nếu quét lúc 07:45 và ca đặt 08:00 thì cho phép nhận sớm 20p nếu khung 07h đang trống hoặc xét ca khớp)
    const effHour = Math.min(Math.max(vnNow.hour, Number(row.start_hour)), Number(row.end_hour) - 1);

    // Ca đặt trước khớp ngay khung giờ hiện tại (hoặc bắt đầu trong <= 25 phút tới)
    const pendingBookings = todayBookings.filter((b) => b.status === "Đã đăng ký");
    const currentSlotBooking =
      pendingBookings.find((b) => b.start_hour <= vnNow.hour && vnNow.hour < b.start_hour + b.duration_hours) ||
      (vnNow.minute >= 35 ? pendingBookings.find((b) => b.start_hour === vnNow.hour + 1) : undefined) ||
      null;

    // Tính số giờ trống tối đa tính từ effHour (cho trường hợp Walk-in quét nhận xe trực tiếp)
    let maxFree = 0;
    for (let h = effHour; h < Number(row.end_hour); h++) {
      const occupied = todayBookings.some(
        (b) => b.status !== "Đã hủy" && b.start_hour <= h && h < b.start_hour + b.duration_hours
      );
      if (occupied) break;
      maxFree += 1;
    }

    return {
      success: true,
      data: {
        car: {
          id: row.car_id,
          bien_so: row.bien_so,
          hang_xe: row.hang_xe,
          so_xe: row.so_xe,
          ten_xe: row.ten_xe || null,
          qr_code: row.qr_code,
          is_active: Boolean(row.car_active),
        },
        site: {
          id: row.site_id,
          ten_san: row.ten_san,
          dia_diem: row.dia_diem,
          start_hour: Number(row.start_hour),
          end_hour: Number(row.end_hour),
          grace_minutes: Number(row.grace_minutes ?? 15),
          rounding_mode: (row.rounding_mode || "half_hour") as YardRoundingMode,
          is_active: Boolean(row.site_active),
        },
        unitPricePerHour,
        todayISO: vnNow.dateISO,
        nowHour: vnNow.hour,
        nowHM: vnNow.hm,
        isCutToday,
        isSiteClosedToday: Boolean(row.is_closed),
        activeSession,
        matchingReservation: currentSlotBooking,
        conflictingReservation: currentSlotBooking,
        maxFreeDurationFromNow: maxFree,
        todayBookings,
        teachers: (teachersRes.data || []).map((t) => ({
          id: t.Id,
          name: t.HoTen,
          sdt: t.SDT,
        })),
      },
    };
  } catch (error: any) {
    console.error("Lỗi khi tra cứu trạng thái QR xe:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Giáo viên quét mã QR trên xe để BẮT ĐẦU TẬP (CHECK-IN)
 * - Nếu có reservationId khớp ca đặt trước: chuyển sang 'Đang tập' & ghi nhận check_in_at.
 * - Nếu chưa đặt lịch trước (Walk-in tại sân): tự động tạo ca mới trên Lịch tập xe với trạng thái 'Đang tập'.
 */
export async function checkInYardCarByQr(params: {
  qrCode: string;
  registrantName: string;
  registrantId?: number;
  registrantType?: "teacher" | "agent";
  expectedDurationHours?: number;
  reservationId?: number | null;
  forceCloseOverdueSessionId?: number | null;
  note?: string;
}) {
  const cleanCode = extractCarQrToken(params.qrCode);
  let cleanName = (params.registrantName || "").trim().replace(/\s+/g, " ");
  if (!cleanCode) return { success: false, error: "Mã QR không hợp lệ!" };
  if (!cleanName && !params.reservationId) {
    return {
      success: false,
      error: "Vui lòng chọn Giáo viên trước khi bấm Check-in bắt đầu tập!",
    };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const now = new Date();
    const vnNow = getVietnamNowParts(now);

    const carRes = await pool
      .request()
      .input("qr", sql.NVarChar, cleanCode)
      .input("today", sql.Date, vnNow.dateISO)
      .query(`
        SELECT TOP 1
          c.id as car_id, c.bien_so, c.hang_xe, c.so_xe, c.is_active as car_active,
          ys.id as site_id, ys.ten_san, ys.start_hour, ys.end_hour,
          ys.grace_minutes, ys.rounding_mode, ys.is_active as site_active,
          ISNULL(o.is_closed, 0) as is_closed, o.disabled_car_ids
        FROM yard_cars c
        INNER JOIN yard_sites ys ON ys.id = c.yard_site_id
        LEFT JOIN yard_day_overrides o ON o.yard_site_id = ys.id AND o.practice_date = @today
        WHERE LOWER(c.qr_code) = @qr
           OR LOWER(REPLACE(REPLACE(REPLACE(c.bien_so, '-', ''), '.', ''), ' ', '')) = REPLACE(REPLACE(REPLACE(@qr, '-', ''), '.', ''), ' ', '')
      `);

    if (carRes.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy xe tập tương ứng với mã QR này!" };
    }
    const car = carRes.recordset[0];
    if (!car.car_active || !car.site_active) {
      return { success: false, error: "Xe hoặc sân tập hiện đang tạm ngưng hoạt động!" };
    }
    if (car.is_closed) {
      return { success: false, error: `Sân ${car.ten_san} hôm nay đóng cửa nghỉ!` };
    }
    if (car.disabled_car_ids) {
      try {
        const disabledIds: number[] = JSON.parse(car.disabled_car_ids);
        if (Array.isArray(disabledIds) && disabledIds.map(Number).includes(Number(car.car_id))) {
          return { success: false, error: "Xe này hôm nay đang bị cắt lịch nghỉ bảo dưỡng!" };
        }
      } catch {
        // ignore
      }
    }

    // Nếu xe đang có ca cũ quên Check-out và người dùng xác nhận chốt ca cũ quá hạn để nhận xe mới
    if (params.forceCloseOverdueSessionId) {
      const oldRes = await pool
        .request()
        .input("sid", sql.Int, params.forceCloseOverdueSessionId)
        .input("carId", sql.Int, car.car_id)
        .query(`
          SELECT id, registrant_name, registrant_id, registrant_type,
            CONVERT(varchar, practice_date, 23) as practice_date,
            start_hour, duration_hours, check_in_at
          FROM yard_practice_schedules
          WHERE id = @sid AND yard_car_id = @carId AND status = N'Đang tập'
        `);
      if (oldRes.recordset.length > 0) {
        const oldRow = oldRes.recordset[0];
        const plannedMinutes = Math.max(60, Number(oldRow.duration_hours) * 60);
        const billed = computeBilledHours(
          plannedMinutes,
          (car.rounding_mode || "half_hour") as YardRoundingMode,
          Number(car.grace_minutes ?? 15)
        );
        await pool
          .request()
          .input("sid", sql.Int, oldRow.id)
          .input("outAt", sql.DateTime2, now)
          .input("mins", sql.Int, plannedMinutes)
          .input("billed", sql.Decimal(8, 2), billed)
          .query(`
            UPDATE yard_practice_schedules
            SET status = N'Đã tập',
                check_out_at = @outAt,
                actual_minutes = @mins,
                billed_hours = @billed,
                note = ISNULL(note + N' | ', N'') + N'Tự động chốt ca do quên Check-out khi ca sau nhận xe'
            WHERE id = @sid
          `);

        void notifyYardPracticeTelegram({
          event_type: "auto_close",
          registrant_type: oldRow.registrant_type,
          registrant_id: oldRow.registrant_id,
          registrant_name: oldRow.registrant_name,
          practice_date: oldRow.practice_date,
          start_hour: Number(oldRow.start_hour),
          duration_hours: Number(oldRow.duration_hours),
          check_in_hm: formatVietnamHM(oldRow.check_in_at),
          check_out_hm: vnNow.hm,
          actual_minutes: plannedMinutes,
          billed_hours: billed,
          so_xe: car.so_xe,
          bien_so: car.bien_so,
          hang_xe: car.hang_xe,
          ten_san: car.ten_san,
        });
      }
    }

    // Kiểm tra lại xem còn ca nào đang tập không
    const stillActive = await pool
      .request()
      .input("carId", sql.Int, car.car_id)
      .query(`SELECT TOP 1 id, registrant_name FROM yard_practice_schedules WHERE yard_car_id = @carId AND status = N'Đang tập'`);
    if (stillActive.recordset.length > 0) {
      return {
        success: false,
        error: `Xe đang trong ca tập của ${stillActive.recordset[0].registrant_name}. Vui lòng kết thúc ca hiện tại trước!`,
      };
    }

    // TRƯỜNG HỢP 1: Check-in vào đúng ca đã đặt trước (reservationId)
    if (params.reservationId) {
      const resv = await pool
        .request()
        .input("id", sql.Int, params.reservationId)
        .input("carId", sql.Int, car.car_id)
        .query(`
          SELECT id, registrant_name, registrant_id, registrant_type, booking_source,
            CONVERT(varchar, practice_date, 23) as practice_date,
            start_hour, duration_hours, status
          FROM yard_practice_schedules
          WHERE id = @id AND yard_car_id = @carId
        `);

      if (resv.recordset.length === 0 || resv.recordset[0].status !== "Đã đăng ký") {
        return { success: false, error: "Ca đặt trước không còn ở trạng thái chờ nhận xe!" };
      }

      const r = resv.recordset[0];
      let newStartHour = Number(r.start_hour);
      let newDuration = Number(r.duration_hours);

      // Nếu GV lên xe sớm hơn khung giờ đặt (ví dụ đặt 9h nhưng 8h20 đã lên xe và khung 8h đang trống) -> mở rộng lịch về giờ thực tế
      if (vnNow.dateISO === r.practice_date && vnNow.hour >= Number(car.start_hour) && vnNow.hour < newStartHour) {
        const earlyConflict = await pool
          .request()
          .input("carId", sql.Int, car.car_id)
          .input("today", sql.Date, vnNow.dateISO)
          .input("fromH", sql.Int, vnNow.hour)
          .input("toH", sql.Int, newStartHour)
          .input("selfId", sql.Int, r.id)
          .query(`
            SELECT COUNT(*) as cnt
            FROM yard_practice_schedules
            WHERE yard_car_id = @carId
              AND practice_date = @today
              AND id != @selfId
              AND status != N'Đã hủy'
              AND start_hour < @toH
              AND (start_hour + duration_hours) > @fromH
          `);
        if (earlyConflict.recordset[0].cnt === 0) {
          const endHour = newStartHour + newDuration;
          newStartHour = vnNow.hour;
          newDuration = Math.max(1, endHour - newStartHour);
        }
      }

      await pool
        .request()
        .input("id", sql.Int, r.id)
        .input("start_hour", sql.Int, newStartHour)
        .input("duration_hours", sql.Int, newDuration)
        .input("now", sql.DateTime2, now)
        .query(`
          UPDATE yard_practice_schedules
          SET status = N'Đang tập',
              start_hour = @start_hour,
              duration_hours = @duration_hours,
              check_in_at = @now
          WHERE id = @id
        `);

      void notifyYardPracticeTelegram({
        event_type: "checkin",
        registrant_type: r.registrant_type,
        registrant_id: r.registrant_id,
        registrant_name: r.registrant_name,
        booking_source: r.booking_source,
        practice_date: r.practice_date,
        start_hour: newStartHour,
        duration_hours: newDuration,
        check_in_hm: vnNow.hm,
        so_xe: car.so_xe,
        bien_so: car.bien_so,
        hang_xe: car.hang_xe,
        ten_san: car.ten_san,
      });

      revalidatePath("/yard-practice");
      return { success: true, scheduleId: r.id };
    }

    // TRƯỜNG HỢP 2: Chưa đặt trước (Walk-in quét QR trực tiếp trên xe tại sân -> mặc định bắt đầu tập ngay)
    if (!cleanName) {
      cleanName = car.so_xe
        ? `Tập xe Số ${car.so_xe}`
        : `Tập xe ${car.bien_so}`;
    }

    const startHour = Math.min(
      Math.max(Number(car.start_hour), vnNow.hour),
      Math.max(Number(car.start_hour), Number(car.end_hour) - 1)
    );

    // Kiểm tra xem khung giờ hiện tại có lịch đặt trước ('Đã đăng ký') không -> Nếu có thì tự nhận luôn ca đặt trước đó!
    const todayBookingsRes = await pool
      .request()
      .input("carId", sql.Int, car.car_id)
      .input("today", sql.Date, vnNow.dateISO)
      .query(`
        SELECT id, registrant_name, registrant_id, registrant_type, booking_source,
          CONVERT(varchar, practice_date, 23) as practice_date,
          start_hour, duration_hours, status
        FROM yard_practice_schedules
        WHERE yard_car_id = @carId
          AND practice_date = @today
          AND status != N'Đã hủy'
        ORDER BY start_hour ASC
      `);

    const conflictingNow = todayBookingsRes.recordset.find(
      (b) =>
        Number(b.start_hour) <= startHour &&
        startHour < Number(b.start_hour) + Number(b.duration_hours)
    );

    if (conflictingNow) {
      if (conflictingNow.status === "Đã đăng ký") {
        // Nếu đúng người đã đặt lịch lên nhận xe -> chuyển thẳng ca đặt trước sang 'Đang tập'
        // Nếu người khác đến quét nhận xe thực tế ngoài sân -> không chặn lỗi, vẫn mở ca mới theo thực tế
        if (
          conflictingNow.registrant_name.trim().toLowerCase() ===
          cleanName.trim().toLowerCase()
        ) {
          await pool
            .request()
            .input("id", sql.Int, conflictingNow.id)
            .input("now", sql.DateTime2, now)
            .query(`
              UPDATE yard_practice_schedules
              SET status = N'Đang tập',
                  check_in_at = @now
              WHERE id = @id
            `);

          void notifyYardPracticeTelegram({
            event_type: "checkin",
            registrant_type: conflictingNow.registrant_type,
            registrant_id: conflictingNow.registrant_id,
            registrant_name: conflictingNow.registrant_name,
            booking_source: conflictingNow.booking_source,
            practice_date: conflictingNow.practice_date,
            start_hour: Number(conflictingNow.start_hour),
            duration_hours: Number(conflictingNow.duration_hours),
            check_in_hm: vnNow.hm,
            so_xe: car.so_xe,
            bien_so: car.bien_so,
            hang_xe: car.hang_xe,
            ten_san: car.ten_san,
          });

          revalidatePath("/yard-practice");
          return {
            success: true,
            scheduleId: Number(conflictingNow.id),
            registrantName: conflictingNow.registrant_name,
            checkInHM: vnNow.hm,
          };
        }
      } else {
        return {
          success: false,
          error: `Xe đang trong ca tập của ${conflictingNow.registrant_name} (${conflictingNow.start_hour}:00 - ${
            Number(conflictingNow.start_hour) + Number(conflictingNow.duration_hours)
          }:00). Vui lòng Check-out trước!`,
        };
      }
    }

    // Tính số giờ trống tối đa từ startHour đến ca đặt kế tiếp (tối thiểu gán 1 giờ trên lưới để ca tập chạy ngay)
    let maxFreeHours = Math.max(1, Number(car.end_hour) - startHour);
    for (const b of todayBookingsRes.recordset) {
      if (b.status === "Đã đăng ký" && Number(b.start_hour) > startHour) {
        maxFreeHours = Math.max(
          1,
          Math.min(maxFreeHours, Number(b.start_hour) - startHour)
        );
        break;
      }
    }

    const wantedDuration = Math.max(
      1,
      Math.min(Number(params.expectedDurationHours) || 1, maxFreeHours)
    );
    const regId = params.registrantId && params.registrantId > 0 ? params.registrantId : -1;
    const regType = params.registrantType === "agent" ? "agent" : "teacher";
    const cleanNote = (params.note || "").trim() || null;

    const insertRes = await pool
      .request()
      .input("registrant_type", sql.NVarChar, regType)
      .input("registrant_id", sql.Int, regId)
      .input("registrant_name", sql.NVarChar, cleanName)
      .input("practice_date", sql.Date, vnNow.dateISO)
      .input("start_hour", sql.Int, startHour)
      .input("duration_hours", sql.Int, wantedDuration)
      .input("yard_car_id", sql.Int, car.car_id)
      .input("now", sql.DateTime2, now)
      .input("note", sql.NVarChar, cleanNote)
      .query(`
        INSERT INTO yard_practice_schedules
          (registrant_type, registrant_id, registrant_name, practice_date, start_hour, duration_hours, yard_car_id, status, booking_source, check_in_at, note)
        OUTPUT INSERTED.id
        VALUES
          (@registrant_type, @registrant_id, @registrant_name, @practice_date, @start_hour, @duration_hours, @yard_car_id, N'Đang tập', 'qr_walkin', @now, @note)
      `);

    const insertedId = insertRes.recordset[0]?.id;

    void notifyYardPracticeTelegram({
      event_type: "checkin",
      registrant_type: regType,
      registrant_id: regId,
      registrant_name: cleanName,
      booking_source: "qr_walkin",
      practice_date: vnNow.dateISO,
      start_hour: startHour,
      duration_hours: wantedDuration,
      check_in_hm: vnNow.hm,
      so_xe: car.so_xe,
      bien_so: car.bien_so,
      hang_xe: car.hang_xe,
      ten_san: car.ten_san,
    });

    revalidatePath("/yard-practice");
    return {
      success: true,
      scheduleId: insertedId,
      registrantName: cleanName,
      checkInHM: vnNow.hm,
    };
  } catch (error: any) {
    console.error("Lỗi khi Check-in QR xe tập sân:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Giáo viên quét lại mã QR trên xe để KẾT THÚC TẬP (CHECK-OUT)
 * - Ghi nhận check_out_at, actual_minutes, billed_hours
 * - Tự động cập nhật ngược lại start_hour & duration_hours trên Bảng Lịch Tập Xe (giải phóng giờ dư nếu nghỉ sớm hoặc mở rộng nếu tập thêm vào giờ trống)
 */
export async function checkOutYardCarByQr(params: {
  qrCode: string;
  scheduleId: number;
  note?: string;
}) {
  const cleanCode = extractCarQrToken(params.qrCode);
  if (!cleanCode || !params.scheduleId) {
    return { success: false, error: "Thông tin kết thúc ca tập không hợp lệ!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const now = new Date();
    const vnOut = getVietnamNowParts(now);

    const curRes = await pool
      .request()
      .input("id", sql.Int, params.scheduleId)
      .input("qr", sql.NVarChar, cleanCode)
      .query(`
        SELECT s.id, s.registrant_type, s.registrant_id, s.registrant_name, s.booking_source,
          CONVERT(varchar, s.practice_date, 23) as practice_date,
          s.start_hour, s.duration_hours, s.yard_car_id, s.status, s.check_in_at, s.note,
          c.bien_so, c.hang_xe, c.so_xe, c.ten_xe,
          ys.ten_san, ys.start_hour as site_start, ys.end_hour as site_end,
          ys.grace_minutes, ys.rounding_mode
        FROM yard_practice_schedules s
        INNER JOIN yard_cars c ON c.id = s.yard_car_id
        INNER JOIN yard_sites ys ON ys.id = c.yard_site_id
        WHERE s.id = @id
          AND (
            LOWER(c.qr_code) = @qr
            OR LOWER(REPLACE(REPLACE(REPLACE(c.bien_so, '-', ''), '.', ''), ' ', '')) = REPLACE(REPLACE(REPLACE(@qr, '-', ''), '.', ''), ' ', '')
          )
      `);

    if (curRes.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy ca đang tập tương ứng với mã xe này!" };
    }

    const row = curRes.recordset[0];
    if (row.status === "Đã tập") {
      return { success: true, alreadyDone: true };
    }

    const checkInDate = row.check_in_at ? new Date(row.check_in_at) : now;
    const vnIn = getVietnamNowParts(checkInDate);
    const actualMinutes = Math.max(1, Math.round((now.getTime() - checkInDate.getTime()) / 60000));
    const grace = Number(row.grace_minutes ?? 15);
    const roundingMode = (row.rounding_mode || "half_hour") as YardRoundingMode;
    const billedHours = computeBilledHours(actualMinutes, roundingMode, grace);
    const unitPricePerHour = await resolveYardHourlyRateForHang(pool, row.hang_xe);
    const totalAmount = Math.round(billedHours * unitPricePerHour);

    // Đồng bộ khung giờ hiển thị trên Bảng Lưới Lịch Tập (start_hour & duration_hours):
    let updatedStartHour = Number(row.start_hour);
    let updatedDuration = Number(row.duration_hours);

    if (row.practice_date === vnOut.dateISO) {
      const siteStart = Number(row.site_start);
      const siteEnd = Number(row.site_end);

      // Giờ bắt đầu thực tế trên lưới
      const desiredStart = Math.max(siteStart, Math.min(updatedStartHour, vnIn.hour));

      // Giờ kết thúc thực tế trên lưới (có áp dụng ân hạn grace phút đầu giờ kế tiếp để không lấn cột oan)
      let desiredEnd = vnOut.minute > grace ? vnOut.hour + 1 : vnOut.hour;
      if (desiredEnd <= desiredStart) {
        desiredEnd = desiredStart + 1;
      }
      desiredEnd = Math.min(siteEnd, desiredEnd);

      // Kiểm tra các ca khác trong ngày để không ghi đè vào lịch đặt trước của người kế tiếp
      const otherBookingsRes = await pool
        .request()
        .input("carId", sql.Int, row.yard_car_id)
        .input("date", sql.Date, row.practice_date)
        .input("selfId", sql.Int, row.id)
        .query(`
          SELECT start_hour, duration_hours
          FROM yard_practice_schedules
          WHERE yard_car_id = @carId
            AND practice_date = @date
            AND id != @selfId
            AND status != N'Đã hủy'
          ORDER BY start_hour ASC
        `);

      // Giới hạn không đè về trước
      let safeStart = desiredStart;
      for (const ob of otherBookingsRes.recordset) {
        const obEnd = Number(ob.start_hour) + Number(ob.duration_hours);
        if (Number(ob.start_hour) <= updatedStartHour && obEnd > safeStart) {
          safeStart = obEnd;
        }
      }

      // Giới hạn không đè về sau
      let maxAllowedEnd = siteEnd;
      for (const ob of otherBookingsRes.recordset) {
        if (Number(ob.start_hour) >= safeStart) {
          maxAllowedEnd = Math.min(maxAllowedEnd, Number(ob.start_hour));
          break;
        }
      }

      const safeEnd = Math.max(safeStart + 1, Math.min(desiredEnd, maxAllowedEnd));
      if (safeEnd <= maxAllowedEnd) {
        updatedStartHour = safeStart;
        updatedDuration = Math.max(1, safeEnd - safeStart);
      }
    }

    const extraNote = params.note?.trim()
      ? row.note
        ? `${row.note} | ${params.note.trim()}`
        : params.note.trim()
      : row.note;

    await pool
      .request()
      .input("id", sql.Int, row.id)
      .input("start_hour", sql.Int, updatedStartHour)
      .input("duration_hours", sql.Int, updatedDuration)
      .input("outAt", sql.DateTime2, now)
      .input("mins", sql.Int, actualMinutes)
      .input("billed", sql.Decimal(8, 2), billedHours)
      .input("note", sql.NVarChar, extraNote || null)
      .query(`
        UPDATE yard_practice_schedules
        SET status = N'Đã tập',
            start_hour = @start_hour,
            duration_hours = @duration_hours,
            check_out_at = @outAt,
            actual_minutes = @mins,
            billed_hours = @billed,
            note = @note
        WHERE id = @id
      `);

    void notifyYardPracticeTelegram({
      event_type: "checkout",
      registrant_type: row.registrant_type,
      registrant_id: row.registrant_id,
      registrant_name: row.registrant_name,
      booking_source: row.booking_source,
      practice_date: row.practice_date,
      start_hour: updatedStartHour,
      duration_hours: updatedDuration,
      check_in_hm: vnIn.hm,
      check_out_hm: vnOut.hm,
      actual_minutes: actualMinutes,
      billed_hours: billedHours,
      so_xe: row.so_xe,
      bien_so: row.bien_so,
      hang_xe: row.hang_xe,
      ten_san: row.ten_san,
      unit_price: unitPricePerHour,
      total_amount: totalAmount,
    });

    revalidatePath("/yard-practice");
    return {
      success: true,
      summary: {
        registrantName: row.registrant_name,
        bienSo: row.bien_so,
        tenXe: row.ten_xe || null,
        soXe: row.so_xe || null,
        hangXe: row.hang_xe,
        tenSan: row.ten_san,
        checkInHM: vnIn.hm,
        checkOutHM: vnOut.hm,
        actualMinutes,
        billedHours,
        unitPricePerHour,
        totalAmount,
        gridStartHour: updatedStartHour,
        gridEndHour: updatedStartHour + updatedDuration,
      } satisfies YardCheckoutSummary,
    };
  } catch (error: any) {
    console.error("Lỗi khi Check-out QR xe tập sân:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Logic 1 chạm khi quét mã QR của xe (dùng cho cả quét bằng điện thoại /s/car/[code] lẫn súng bắn QR / Camera trên /yard-practice):
 * - Quét lần 1 (xe đang rảnh): Mặc định BẮT ĐẦU TẬP ngay cho xe đó (Check-in).
 * - Quét lần 2 (xe đang tập): Mặc định KẾT THÚC TẬP ngay cho xe đó (Check-out).
 * - Có chống quét đúp ngoài ý muốn trong 8 giây (debounceSeconds) để camera/súng QR không lỡ bật rồi tắt liền trong 1 giây.
 */
export async function toggleYardCarByQrScan(params: {
  qrCode: string;
  registrantName?: string;
  registrantId?: number;
  debounceSeconds?: number;
}): Promise<{
  success: boolean;
  error?: string;
  actionPerformed?: "CHECK_IN" | "CHECK_OUT" | "ALREADY_JUST_CHECKED_IN" | "ALREADY_JUST_CHECKED_OUT";
  car?: YardCarScanState["car"];
  siteName?: string;
  scheduleId?: number;
  registrantName?: string;
  checkInHM?: string;
  checkoutSummary?: YardCheckoutSummary;
  scanState?: YardCarScanState;
}> {
  const cleanCode = extractCarQrToken(params.qrCode);
  if (!cleanCode) {
    return { success: false, error: "Mã QR xe không hợp lệ!" };
  }

  const debounceSec = params.debounceSeconds ?? 8;
  const stateRes = await getYardCarScanState(cleanCode);
  if (!stateRes.success || !stateRes.data) {
    return { success: false, error: stateRes.error || "Không tìm thấy xe tập!" };
  }

  const st = stateRes.data;
  const nowMs = Date.now();

  // 1. Nếu xe ĐANG TRONG CA TẬP -> Quét mã QR là CHECK-OUT (trừ khi vừa mới Check-in cách đây < debounceSec giây)
  if (st.activeSession) {
    const checkInMs = new Date(st.activeSession.check_in_at).getTime();
    if (debounceSec > 0 && nowMs - checkInMs >= 0 && nowMs - checkInMs < debounceSec * 1000) {
      return {
        success: true,
        actionPerformed: "ALREADY_JUST_CHECKED_IN",
        car: st.car,
        siteName: st.site.ten_san,
        scheduleId: st.activeSession.id,
        registrantName: st.activeSession.registrant_name,
        checkInHM: st.activeSession.check_in_hm,
        scanState: st,
      };
    }

    const outRes = await checkOutYardCarByQr({
      qrCode: st.car.qr_code,
      scheduleId: st.activeSession.id,
    });
    if (!outRes.success) {
      return { success: false, error: outRes.error, scanState: st };
    }

    const fresh = await getYardCarScanState(st.car.qr_code);
    return {
      success: true,
      actionPerformed: "CHECK_OUT",
      car: st.car,
      siteName: st.site.ten_san,
      scheduleId: st.activeSession.id,
      registrantName: outRes.summary?.registrantName || st.activeSession.registrant_name,
      checkoutSummary: outRes.summary,
      scanState: fresh.data || st,
    };
  }

  // 2. Xe ĐANG RẢNH: Kiểm tra xem có phải vừa mới Check-out cách đây < debounceSec giây không (tránh quét đúp mở lại ca mới nhầm)
  if (debounceSec > 0) {
    try {
      const pool = await getDbConnection("DP_SH_System");
      const recentOutRes = await pool
        .request()
        .input("carId", sql.Int, st.car.id)
        .query(`
          SELECT TOP 1 id, registrant_name, check_in_at, check_out_at, actual_minutes, billed_hours, start_hour, duration_hours
          FROM yard_practice_schedules
          WHERE yard_car_id = @carId
            AND status = N'Đã tập'
            AND check_out_at IS NOT NULL
          ORDER BY check_out_at DESC, id DESC
        `);
      const ro = recentOutRes.recordset[0];
      if (ro?.check_out_at) {
        const outMs = new Date(ro.check_out_at).getTime();
        if (nowMs - outMs >= 0 && nowMs - outMs < debounceSec * 1000) {
          const roBilled = Number(ro.billed_hours || 0.5);
          return {
            success: true,
            actionPerformed: "ALREADY_JUST_CHECKED_OUT",
            car: st.car,
            siteName: st.site.ten_san,
            scheduleId: Number(ro.id),
            registrantName: ro.registrant_name,
            checkoutSummary: {
              registrantName: ro.registrant_name,
              bienSo: st.car.bien_so,
              tenXe: st.car.ten_xe || null,
              soXe: st.car.so_xe || null,
              hangXe: st.car.hang_xe,
              tenSan: st.site.ten_san,
              checkInHM: formatVietnamHM(ro.check_in_at) || st.nowHM,
              checkOutHM: formatVietnamHM(ro.check_out_at) || st.nowHM,
              actualMinutes: Number(ro.actual_minutes || 1),
              billedHours: roBilled,
              unitPricePerHour: st.unitPricePerHour,
              totalAmount: Math.round(roBilled * st.unitPricePerHour),
              gridStartHour: Number(ro.start_hour),
              gridEndHour: Number(ro.start_hour) + Number(ro.duration_hours),
            },
            scanState: st,
          };
        }
      }
    } catch {
      // Ignore recent checkout check error
    }
  }

  // 3. Mặc định BẮT ĐẦU TẬP NGAY (nếu có lịch đặt trước khớp khung giờ hiện tại thì nhận luôn ca đặt trước, nếu không thì mở ca tập mới ngay)
  const inRes = await checkInYardCarByQr({
    qrCode: st.car.qr_code,
    registrantName: params.registrantName || "",
    registrantId: params.registrantId,
    expectedDurationHours: 1,
    reservationId: st.matchingReservation?.id || null,
  });

  if (!inRes.success) {
    return { success: false, error: inRes.error, scanState: st };
  }

  const fresh = await getYardCarScanState(st.car.qr_code);
  return {
    success: true,
    actionPerformed: "CHECK_IN",
    car: st.car,
    siteName: st.site.ten_san,
    scheduleId: inRes.scheduleId,
    registrantName:
      (inRes as any).registrantName ||
      fresh.data?.activeSession?.registrant_name ||
      "",
    checkInHM: (inRes as any).checkInHM || st.nowHM,
    scanState: fresh.data || st,
  };
}

/**
 * Cho phép gắn / đổi tên Giáo viên cho ca đang tập ngay sau khi quét QR bắt đầu mặc định
 */
export async function updateActiveSessionRegistrantByQr(params: {
  qrCode: string;
  scheduleId: number;
  registrantName: string;
  registrantId?: number;
}) {
  const cleanCode = extractCarQrToken(params.qrCode);
  const cleanName = (params.registrantName || "").trim().replace(/\s+/g, " ");
  if (!cleanCode || !params.scheduleId || !cleanName) {
    return { success: false, error: "Thông tin cập nhật Giáo viên không hợp lệ!" };
  }

  try {
    const pool = await getDbConnection("DP_SH_System");
    const regId = params.registrantId && params.registrantId > 0 ? params.registrantId : -1;
    await pool
      .request()
      .input("id", sql.Int, params.scheduleId)
      .input("name", sql.NVarChar, cleanName)
      .input("regId", sql.Int, regId)
      .query(`
        UPDATE yard_practice_schedules
        SET registrant_name = @name,
            registrant_id = @regId
        WHERE id = @id AND status = N'Đang tập'
      `);

    revalidatePath("/yard-practice");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
