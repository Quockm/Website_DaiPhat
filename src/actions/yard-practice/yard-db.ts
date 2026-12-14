import sql from "mssql";
import crypto from "crypto";

export type YardRoundingMode = "exact" | "half_hour" | "hour";

const QR_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateYardRandomCode(length = 8) {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += QR_ALPHABET[bytes[i] % QR_ALPHABET.length];
  }
  return out;
}

export function getVietnamNowParts(d: Date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const rawHour = Number(get("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get("minute"));
  const second = Number(get("second"));
  return {
    dateISO: `${year}-${month}-${day}`,
    hour,
    minute,
    second,
    hm: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

export function formatVietnamHM(isoOrDate?: string | Date | null): string | null {
  if (!isoOrDate) return null;
  const dt = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) return null;
  return getVietnamNowParts(dt).hm;
}

/**
 * Quy đổi số phút thực tế sang số giờ tính tiền theo cấu hình của Sân tập
 */
export function computeBilledHours(
  actualMinutes: number,
  roundingMode: YardRoundingMode = "half_hour",
  graceMinutes = 15
): number {
  const mins = Math.max(1, Math.round(actualMinutes));
  if (roundingMode === "exact") {
    return Math.round((mins / 60) * 100) / 100;
  }
  if (roundingMode === "half_hour") {
    // Tối thiểu 0.5 giờ; mỗi nấc 30 phút có ân hạn nhỏ (tối đa min(graceMinutes, 10) phút)
    const stepGrace = Math.min(Math.max(0, graceMinutes), 10);
    if (mins <= 30 + stepGrace) return 0.5;
    const extraBlocks = Math.ceil(Math.max(0, mins - 30 - stepGrace) / 30);
    return (1 + extraBlocks) * 0.5;
  }
  // roundingMode === "hour": tối thiểu 1 giờ, lố quá graceMinutes mới tính sang giờ tiếp theo
  const hourGrace = Math.min(Math.max(0, graceMinutes), 29);
  if (mins <= 60 + hourGrace) return 1;
  return 1 + Math.ceil((mins - 60 - hourGrace) / 60);
}

/**
 * Khởi tạo an toàn toàn bộ bảng thuộc phân hệ Thuê xe tập trong sân (tách biệt hoàn toàn với Sát hạch)
 */
export async function ensureYardTables(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='yard_sites' AND xtype='U')
    CREATE TABLE yard_sites (
      id INT IDENTITY(1,1) PRIMARY KEY,
      ten_san NVARCHAR(255) NOT NULL,
      dia_diem NVARCHAR(500) NULL,
      start_hour INT NOT NULL DEFAULT 6,
      end_hour INT NOT NULL DEFAULT 18,
      grace_minutes INT NOT NULL DEFAULT 15,
      rounding_mode NVARCHAR(20) NOT NULL DEFAULT 'half_hour',
      is_active BIT NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    );

    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='yard_cars' AND xtype='U')
    CREATE TABLE yard_cars (
      id INT IDENTITY(1,1) PRIMARY KEY,
      bien_so NVARCHAR(30) NOT NULL,
      hang_xe NVARCHAR(20) NOT NULL,
      so_xe NVARCHAR(20) NULL,
      ten_xe NVARCHAR(100) NULL,
      yard_site_id INT NOT NULL,
      qr_code NVARCHAR(32) NOT NULL,
      is_active BIT NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    );

    IF COL_LENGTH('dbo.yard_cars', 'ten_xe') IS NULL
    BEGIN
      ALTER TABLE yard_cars ADD ten_xe NVARCHAR(100) NULL;
    END

    IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'UX_yard_cars_qr_code' AND object_id = OBJECT_ID('yard_cars'))
    CREATE UNIQUE INDEX UX_yard_cars_qr_code ON yard_cars(qr_code);

    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='yard_practice_schedules' AND xtype='U')
    CREATE TABLE yard_practice_schedules (
      id INT IDENTITY(1,1) PRIMARY KEY,
      registrant_type NVARCHAR(10) NOT NULL,
      registrant_id INT NOT NULL DEFAULT -1,
      registrant_name NVARCHAR(255) NOT NULL,
      practice_date DATE NOT NULL,
      start_hour INT NOT NULL,
      duration_hours INT NOT NULL,
      yard_car_id INT NOT NULL,
      status NVARCHAR(20) NOT NULL DEFAULT N'Đã đăng ký',
      booking_source NVARCHAR(20) NOT NULL DEFAULT 'admin',
      check_in_at DATETIME2 NULL,
      check_out_at DATETIME2 NULL,
      actual_minutes INT NULL,
      billed_hours DECIMAL(8,2) NULL,
      note NVARCHAR(500) NULL,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    );

    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='yard_day_overrides' AND xtype='U')
    CREATE TABLE yard_day_overrides (
      id INT IDENTITY(1,1) PRIMARY KEY,
      practice_date DATE NOT NULL,
      yard_site_id INT NOT NULL,
      is_closed BIT NOT NULL DEFAULT 0,
      disabled_car_ids NVARCHAR(MAX) NULL,
      updated_at DATETIME NOT NULL DEFAULT GETDATE(),
      CONSTRAINT UX_yard_day_overrides UNIQUE (practice_date, yard_site_id)
    );

    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='yard_practice_rates' AND xtype='U')
    CREATE TABLE yard_practice_rates (
      hang_xe NVARCHAR(20) PRIMARY KEY,
      price_per_hour INT NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT GETDATE()
    );

    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='yard_share_settings' AND xtype='U')
    CREATE TABLE yard_share_settings (
      id INT NOT NULL PRIMARY KEY,
      token NVARCHAR(64) NOT NULL,
      short_code NVARCHAR(16) NULL,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    );
  `);
}
