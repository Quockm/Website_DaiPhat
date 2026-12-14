"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import { ensureYardTables } from "./yard-db";

export type YardPracticeRate = {
  hang_xe: string;
  price_per_hour: number;
};

const DEFAULT_YARD_RATES: Record<string, number> = {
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

async function seedDefaultYardRates(pool: sql.ConnectionPool) {
  await ensureYardTables(pool);
  for (const [hang, price] of Object.entries(DEFAULT_YARD_RATES)) {
    await pool
      .request()
      .input("hang_xe", sql.NVarChar, hang)
      .input("price_per_hour", sql.Int, price)
      .query(`
        IF NOT EXISTS (SELECT * FROM yard_practice_rates WHERE hang_xe = @hang_xe)
        INSERT INTO yard_practice_rates (hang_xe, price_per_hour) VALUES (@hang_xe, @price_per_hour)
      `);
  }
}

export async function getYardPracticeRates() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await seedDefaultYardRates(pool);
    const result = await pool.request().query(`SELECT hang_xe, price_per_hour FROM yard_practice_rates`);
    return { success: true, data: result.recordset as YardPracticeRate[] };
  } catch (error: any) {
    console.error("Lỗi khi lấy đơn giá xe tập sân:", error);
    return { success: false, error: error.message, data: [] as YardPracticeRate[] };
  }
}

export async function updateYardPracticeRate(hangXe: string, pricePerHour: number) {
  if (!hangXe || pricePerHour == null || Number.isNaN(pricePerHour) || pricePerHour < 0) {
    return { success: false, error: "Đơn giá không hợp lệ!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    await seedDefaultYardRates(pool);
    await pool
      .request()
      .input("hang_xe", sql.NVarChar, hangXe)
      .input("price_per_hour", sql.Int, Math.round(pricePerHour))
      .query(`
        IF EXISTS (SELECT * FROM yard_practice_rates WHERE hang_xe = @hang_xe)
          UPDATE yard_practice_rates SET price_per_hour = @price_per_hour, updated_at = GETDATE() WHERE hang_xe = @hang_xe
        ELSE
          INSERT INTO yard_practice_rates (hang_xe, price_per_hour) VALUES (@hang_xe, @price_per_hour)
      `);
    revalidatePath("/yard-practice");
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật đơn giá xe tập sân:", error);
    return { success: false, error: error.message };
  }
}
