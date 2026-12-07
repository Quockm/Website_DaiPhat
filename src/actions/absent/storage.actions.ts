"use server";

import { getDbConnection } from "@/lib/db";
import { requireRoles } from "@/lib/auth";
import sql from "mssql";
import { revalidatePath } from "next/cache";

function revalidateStoragePaths() {
  revalidatePath("/absent/storage");
  revalidatePath("/absent/graduation");
  revalidatePath("/absent/testing");
}

export async function getStorageLocations() {
  try {
    await requireRoles(["Admin", "Đào tạo", "Khảo thí", "Lưu trữ", "Kế toán"]);
    const pool = await getDbConnection("DP_SH_System");
    const result = await pool.request().query(`
      SELECT
        l.id,
        l.name,
        l.code,
        l.description,
        l.created_at,
        ISNULL(stats.total_in_stock, 0) AS total_in_stock,
        ISNULL(stats.tn_count, 0) AS tn_count,
        ISNULL(stats.sh_count, 0) AS sh_count
      FROM absent_storage_locations l
      LEFT JOIN (
        SELECT
          LTRIM(RTRIM(storage_location)) AS loc_name,
          COUNT(*) AS total_in_stock,
          SUM(CASE WHEN type = 'TN' THEN 1 ELSE 0 END) AS tn_count,
          SUM(CASE WHEN type = 'SH' THEN 1 ELSE 0 END) AS sh_count
        FROM absent_records_inventory
        WHERE status = N'Đang lưu kho'
          AND ISNULL(LTRIM(RTRIM(storage_location)), '') != ''
        GROUP BY LTRIM(RTRIM(storage_location))
      ) stats ON UPPER(LTRIM(RTRIM(l.name))) = UPPER(stats.loc_name)
      ORDER BY l.name ASC
    `);

    const unassignedRes = await pool.request().query(`
      SELECT
        COUNT(*) AS total_unassigned,
        SUM(CASE WHEN type = 'TN' THEN 1 ELSE 0 END) AS tn_unassigned,
        SUM(CASE WHEN type = 'SH' THEN 1 ELSE 0 END) AS sh_unassigned
      FROM absent_records_inventory
      WHERE status = N'Đang lưu kho'
        AND ISNULL(LTRIM(RTRIM(storage_location)), '') = ''
    `);

    return {
      success: true,
      data: result.recordset,
      unassigned: unassignedRes.recordset[0] || {
        total_unassigned: 0,
        tn_unassigned: 0,
        sh_unassigned: 0,
      },
    };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách ngăn xếp:", error);
    return { success: false, error: error.message };
  }
}

export async function getRecordsInLocation(locationName: string) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    const trimmed = (locationName || "").trim();
    const req = pool.request();

    let query = "";
    if (!trimmed) {
      query = `
        SELECT TOP 300 *
        FROM absent_records_inventory
        WHERE status = N'Đang lưu kho'
          AND ISNULL(LTRIM(RTRIM(storage_location)), '') = ''
        ORDER BY id DESC
      `;
    } else {
      req.input("loc", sql.NVarChar, trimmed);
      query = `
        SELECT *
        FROM absent_records_inventory
        WHERE status = N'Đang lưu kho'
          AND UPPER(LTRIM(RTRIM(storage_location))) = UPPER(@loc)
        ORDER BY type ASC, id DESC
      `;
    }

    const result = await req.query(query);
    return { success: true, data: result.recordset };
  } catch (error: any) {
    console.error("Lỗi khi lấy hồ sơ trong ngăn xếp:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function addStorageLocation(
  name: string,
  code: string = "",
  description: string = ""
) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    const req = pool.request();
    req.input("name", sql.NVarChar, name.trim());
    req.input("code", sql.NVarChar, code.trim());
    req.input("description", sql.NVarChar, description.trim());

    await req.query(`
      INSERT INTO absent_storage_locations (name, code, description)
      VALUES (@name, @code, @description)
    `);
    revalidateStoragePaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi thêm ngăn xếp:", error);
    return { success: false, error: error.message };
  }
}

export async function bulkAddStorageLocations(params: {
  prefix: string;
  codePrefix?: string;
  startNum: number;
  endNum: number;
  padLength?: number;
  description?: string;
}) {
  const { prefix, codePrefix = "", startNum, endNum, padLength = 2, description = "" } = params;
  if (!prefix?.trim() || endNum < startNum || endNum - startNum > 100) {
    return { success: false, error: "Thông số tạo hàng loạt không hợp lệ (tối đa 100 ngăn/lần)!" };
  }
  try {
    const pool = await getDbConnection("DP_SH_System");
    const existingRes = await pool
      .request()
      .query(`SELECT UPPER(LTRIM(RTRIM(name))) AS uname FROM absent_storage_locations`);
    const existingNames = new Set(existingRes.recordset.map((r: any) => r.uname));

    let created = 0;
    for (let i = startNum; i <= endNum; i++) {
      const numStr = padLength > 0 ? String(i).padStart(padLength, "0") : String(i);
      const fullName = `${prefix.trim()} ${numStr}`.trim();
      if (existingNames.has(fullName.toUpperCase())) continue;

      const fullCode = codePrefix.trim() ? `${codePrefix.trim().toUpperCase()}${numStr}` : "";
      await pool
        .request()
        .input("name", sql.NVarChar, fullName)
        .input("code", sql.NVarChar, fullCode)
        .input("description", sql.NVarChar, description.trim())
        .query(`
          INSERT INTO absent_storage_locations (name, code, description)
          VALUES (@name, @code, @description)
        `);
      created++;
    }

    revalidateStoragePaths();
    return { success: true, count: created };
  } catch (error: any) {
    console.error("Lỗi khi tạo hàng loạt ngăn xếp:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteStorageLocation(id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    const locRes = await pool
      .request()
      .input("id", sql.Int, id)
      .query(`SELECT TOP 1 name FROM absent_storage_locations WHERE id = @id`);
    const locName = locRes.recordset[0]?.name;

    if (locName) {
      const countRes = await pool
        .request()
        .input("loc", sql.NVarChar, locName.trim())
        .query(`
          SELECT COUNT(*) AS cnt
          FROM absent_records_inventory
          WHERE status = N'Đang lưu kho'
            AND UPPER(LTRIM(RTRIM(storage_location))) = UPPER(@loc)
        `);
      const cnt = countRes.recordset[0]?.cnt || 0;
      if (cnt > 0) {
        return {
          success: false,
          error: `Ngăn xếp "${locName}" hiện vẫn còn ${cnt} hồ sơ đang lưu kho! Vui lòng chuyển các hồ sơ sang ngăn khác trước khi xóa.`,
        };
      }
    }

    await pool
      .request()
      .input("id", sql.Int, id)
      .query(`DELETE FROM absent_storage_locations WHERE id = @id`);
    revalidateStoragePaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xoá ngăn xếp:", error);
    return { success: false, error: error.message };
  }
}

export async function updateStorageLocation(
  id: number,
  name: string,
  code: string,
  description: string
) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    const oldRes = await pool
      .request()
      .input("id", sql.Int, id)
      .query(`SELECT TOP 1 name FROM absent_storage_locations WHERE id = @id`);
    const oldName = oldRes.recordset[0]?.name?.trim();
    const newName = name.trim();

    await pool
      .request()
      .input("id", sql.Int, id)
      .input("name", sql.NVarChar, newName)
      .input("code", sql.NVarChar, code.trim())
      .input("description", sql.NVarChar, description.trim())
      .query(`
        UPDATE absent_storage_locations
        SET name = @name, code = @code, description = @description
        WHERE id = @id
      `);

    // Đồng bộ tự động tên ngăn xếp mới cho các hồ sơ đang lưu ở ngăn cũ
    if (oldName && oldName.toUpperCase() !== newName.toUpperCase()) {
      await pool
        .request()
        .input("oldName", sql.NVarChar, oldName)
        .input("newName", sql.NVarChar, newName)
        .query(`
          UPDATE absent_records_inventory
          SET storage_location = @newName, updated_at = GETDATE()
          WHERE UPPER(LTRIM(RTRIM(storage_location))) = UPPER(@oldName)
        `);
    }

    revalidateStoragePaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật ngăn xếp:", error);
    return { success: false, error: error.message };
  }
}
