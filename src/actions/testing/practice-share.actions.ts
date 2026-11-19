"use server";

import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import crypto from "crypto";

const SHORT_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function generateShortCode(length = 6) {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SHORT_ALPHABET[bytes[i] % SHORT_ALPHABET.length];
  }
  return out;
}

async function ensureTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='practice_share_settings' AND xtype='U')
    CREATE TABLE practice_share_settings (
      id INT NOT NULL PRIMARY KEY,
      token NVARCHAR(64) NOT NULL,
      short_code NVARCHAR(16) NULL,
      created_at DATETIME NOT NULL DEFAULT GETDATE()
    );

    IF COL_LENGTH('practice_share_settings', 'short_code') IS NULL
    ALTER TABLE practice_share_settings ADD short_code NVARCHAR(16) NULL;
  `);
}

// Lấy mã chia sẻ rút gọn hiện có (ví dụ 6 ký tự: /s/dp8k2x), hoặc tự tạo mới nếu chưa có
export async function getOrCreateShareToken() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const existing = await pool
      .request()
      .query(`SELECT TOP 1 token, short_code FROM practice_share_settings WHERE id = 1`);

    if (existing.recordset.length > 0) {
      const row = existing.recordset[0];
      let shortCode = row.short_code as string | null;
      if (!shortCode) {
        shortCode = generateShortCode(6);
        await pool
          .request()
          .input("short_code", sql.NVarChar, shortCode)
          .query(`UPDATE practice_share_settings SET short_code = @short_code WHERE id = 1`);
      }
      return { success: true, token: row.token as string, shortCode };
    }

    const token = crypto.randomBytes(16).toString("hex");
    const shortCode = generateShortCode(6);
    await pool
      .request()
      .input("token", sql.NVarChar, token)
      .input("short_code", sql.NVarChar, shortCode)
      .query(`INSERT INTO practice_share_settings (id, token, short_code) VALUES (1, @token, @short_code)`);
    return { success: true, token, shortCode };
  } catch (error: any) {
    console.error("Lỗi khi lấy liên kết chia sẻ:", error);
    return { success: false, error: error.message };
  }
}

// Tạo lại liên kết rút gọn mới (vô hiệu hoá mọi liên kết cũ đã chia sẻ trước đó)
export async function regenerateShareToken() {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const token = crypto.randomBytes(16).toString("hex");
    const shortCode = generateShortCode(6);
    const existing = await pool.request().query(`SELECT TOP 1 id FROM practice_share_settings WHERE id = 1`);
    if (existing.recordset.length > 0) {
      await pool
        .request()
        .input("token", sql.NVarChar, token)
        .input("short_code", sql.NVarChar, shortCode)
        .query(`UPDATE practice_share_settings SET token = @token, short_code = @short_code, created_at = GETDATE() WHERE id = 1`);
    } else {
      await pool
        .request()
        .input("token", sql.NVarChar, token)
        .input("short_code", sql.NVarChar, shortCode)
        .query(`INSERT INTO practice_share_settings (id, token, short_code) VALUES (1, @token, @short_code)`);
    }
    return { success: true, token, shortCode };
  } catch (error: any) {
    console.error("Lỗi khi tạo lại liên kết chia sẻ:", error);
    return { success: false, error: error.message };
  }
}

// Kiểm tra mã rút gọn (/s/[code]) hoặc token cũ (/share/practice?token=...) có hợp lệ không
export async function validateShareToken(codeOrToken: string) {
  const clean = (codeOrToken || "").trim();
  if (!clean) return false;
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTable(pool);
    const result = await pool
      .request()
      .input("val", sql.NVarChar, clean)
      .query(`SELECT TOP 1 id FROM practice_share_settings WHERE short_code = @val OR token = @val`);
    return result.recordset.length > 0;
  } catch (error) {
    console.error("Lỗi khi kiểm tra liên kết chia sẻ:", error);
    return false;
  }
}
