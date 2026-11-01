"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";

export type PracticeRate = {
  hang_xe: string;
  price_per_hour: number;
};

const DEFAULT_RATES: Record<string, number> = {
  "B.01": 500000,
  B: 600000,
  C1: 800000,
  C: 900000,
  D2: 1000000,
};

async function ensureTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='car_practice_rates' AND xtype='U')
    CREATE TABLE car_practice_rates (
      hang_xe NVARCHAR(20) PRIMARY KEY,
      price_per_hour INT NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  for (const [hang, price] of Object.entries(DEFAULT_RATES)) {
    await pool
      .request()
      .input("hang_xe", sql.NVarChar, hang)
      .input("price_per_hour", sql.Int, price)
      .query(`
        IF NOT EXISTS (SELECT * FROM car_practice_rates WHERE hang_xe = @hang_xe)
        INSERT INTO car_practice_rates (hang_xe, price_per_hour) VALUES (@hang_xe, @price_per_hour)
      `);
  }
}

export async function getPracticeRates() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const result = await pool.request().query(`SELECT hang_xe, price_per_hour FROM car_practice_rates`);
    return { success: true, data: result.recordset as PracticeRate[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy đơn giá tập xe:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function updatePracticeRate(hangXe: string, pricePerHour: number) {
  if (!hangXe || pricePerHour == null || Number.isNaN(pricePerHour) || pricePerHour < 0) {
    return { success: false, error: "Đơn giá không hợp lệ!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    await pool
      .request()
      .input("hang_xe", sql.NVarChar, hangXe)
      .input("price_per_hour", sql.Int, Math.round(pricePerHour))
      .query(`
        IF EXISTS (SELECT * FROM car_practice_rates WHERE hang_xe = @hang_xe)
          UPDATE car_practice_rates SET price_per_hour = @price_per_hour, updated_at = GETDATE() WHERE hang_xe = @hang_xe
        ELSE
          INSERT INTO car_practice_rates (hang_xe, price_per_hour) VALUES (@hang_xe, @price_per_hour)
      `);
    revalidatePath("/exams/testing/practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật đơn giá tập xe:", error);
    return { success: false, error: error.message };
  }
}
