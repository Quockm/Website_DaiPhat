"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import crypto from "crypto";
import { ensureYardTables, generateYardRandomCode } from "./yard-db";

export async function getOrCreateYardShareToken() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);

    const existing = await pool
      .request()
      .query(`SELECT TOP 1 token, short_code FROM yard_share_settings WHERE id = 1`);

    if (existing.recordset.length > 0) {
      const row = existing.recordset[0];
      let shortCode = row.short_code as string | null;
      if (!shortCode) {
        shortCode = `st${generateYardRandomCode(5)}`;
        await pool
          .request()
          .input("short_code", sql.NVarChar, shortCode)
          .query(`UPDATE yard_share_settings SET short_code = @short_code WHERE id = 1`);
      }
      return { success: true, token: row.token as string, shortCode };
    }

    const token = crypto.randomBytes(16).toString("hex");
    const shortCode = `st${generateYardRandomCode(5)}`;
    await pool
      .request()
      .input("token", sql.NVarChar, token)
      .input("short_code", sql.NVarChar, shortCode)
      .query(`INSERT INTO yard_share_settings (id, token, short_code) VALUES (1, @token, @short_code)`);
    return { success: true, token, shortCode };
  } catch (error: any) {
    console.error("Lỗi khi lấy liên kết chia sẻ sân tập:", error);
    return { success: false, error: error.message };
  }
}

export async function regenerateYardShareToken() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    const token = crypto.randomBytes(16).toString("hex");
    const shortCode = `st${generateYardRandomCode(5)}`;
    const existing = await pool.request().query(`SELECT TOP 1 id FROM yard_share_settings WHERE id = 1`);
    if (existing.recordset.length > 0) {
      await pool
        .request()
        .input("token", sql.NVarChar, token)
        .input("short_code", sql.NVarChar, shortCode)
        .query(`UPDATE yard_share_settings SET token = @token, short_code = @short_code, created_at = GETDATE() WHERE id = 1`);
    } else {
      await pool
        .request()
        .input("token", sql.NVarChar, token)
        .input("short_code", sql.NVarChar, shortCode)
        .query(`INSERT INTO yard_share_settings (id, token, short_code) VALUES (1, @token, @short_code)`);
    }
    return { success: true, token, shortCode };
  } catch (error: any) {
    console.error("Lỗi khi tạo lại liên kết chia sẻ sân tập:", error);
    return { success: false, error: error.message };
  }
}

export async function validateYardShareToken(codeOrToken: string) {
  const clean = (codeOrToken || "").trim();
  if (!clean) return false;
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureYardTables(pool);
    const result = await pool
      .request()
      .input("val", sql.NVarChar, clean)
      .query(`SELECT TOP 1 id FROM yard_share_settings WHERE short_code = @val OR token = @val`);
    return result.recordset.length > 0;
  } catch (error) {
    console.error("Lỗi khi kiểm tra liên kết chia sẻ sân tập:", error);
    return false;
  }
}
