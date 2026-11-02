"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import crypto from "crypto";

async function ensureTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='practice_share_settings' AND xtype='U')
    CREATE TABLE practice_share_settings (
      id INT NOT NULL PRIMARY KEY,
      token NVARCHAR(64) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);
}

// Lấy token chia sẻ hiện có, hoặc tạo mới nếu chưa có
export async function getOrCreateShareToken() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const existing = await pool.request().query(`SELECT TOP 1 token FROM practice_share_settings WHERE id = 1`);
    if (existing.recordset.length > 0) {
      return { success: true, token: existing.recordset[0].token as string };
    }
    const token = crypto.randomBytes(20).toString("hex");
    await pool.request().input("token", sql.NVarChar, token).query(`INSERT INTO practice_share_settings (id, token) VALUES (1, @token)`);
    return { success: true, token };
  } catch (error: any) {
    console.error("Lỗi khi lấy liên kết chia sẻ:", error);
    return { success: false, error: error.message };
  }
}

// Tạo lại token mới (vô hiệu hoá mọi liên kết cũ đã chia sẻ trước đó)
export async function regenerateShareToken() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const token = crypto.randomBytes(20).toString("hex");
    const existing = await pool.request().query(`SELECT TOP 1 id FROM practice_share_settings WHERE id = 1`);
    if (existing.recordset.length > 0) {
      await pool.request().input("token", sql.NVarChar, token).query(`UPDATE practice_share_settings SET token = @token, created_at = GETDATE() WHERE id = 1`);
    } else {
      await pool.request().input("token", sql.NVarChar, token).query(`INSERT INTO practice_share_settings (id, token) VALUES (1, @token)`);
    }
    return { success: true, token };
  } catch (error: any) {
    console.error("Lỗi khi tạo lại liên kết chia sẻ:", error);
    return { success: false, error: error.message };
  }
}

// Kiểm tra token có hợp lệ không (dùng cho trang công khai /share/practice)
export async function validateShareToken(token: string) {
  if (!token) return false;
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const result = await pool.request().input("token", sql.NVarChar, token).query(`SELECT TOP 1 id FROM practice_share_settings WHERE token = @token`);
    return result.recordset.length > 0;
  } catch (error) {
    console.error("Lỗi khi kiểm tra liên kết chia sẻ:", error);
    return false;
  }
}
