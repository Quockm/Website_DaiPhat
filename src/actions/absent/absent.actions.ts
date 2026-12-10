"use server";

import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import { toDmySlash, toIsoYmd } from "@/lib/date-utils";

function revalidateAbsentPaths() {
  revalidatePath("/absent/testing");
  revalidatePath("/absent/graduation");
  revalidatePath("/absent/storage");
}

function safeStr(val: any, maxLen: number): string {
  if (val == null) return "";
  return String(val).trim().slice(0, maxLen);
}

export async function getAbsentRecords(type: "TN" | "SH", search: string = "") {
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    let query = `SELECT * FROM absent_records_inventory WHERE type = @type`;

    if (search) {
      query += ` AND (name LIKE @search OR cccd LIKE @search OR storage_location LIKE @search OR gv LIKE @search OR note LIKE @search)`;
    }

    query += ` ORDER BY id DESC`;

    const req = pool.request();
    req.input("type", sql.VarChar, type);
    if (search) {
      req.input("search", sql.NVarChar, `%${search}%`);
    }

    const result = await req.query(query);
    return { success: true, data: result.recordset };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách hồ sơ vắng rớt:", error);
    return { success: false, error: error.message };
  }
}

export async function addAbsentRecord(data: any) {
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    const req = pool.request();

    const examDateSlash = data.original_exam_date ? toDmySlash(data.original_exam_date) : "";

    req.input("type", sql.VarChar, safeStr(data.type, 10));
    req.input("cccd", sql.VarChar, safeStr(data.cccd, 20));
    req.input("sbd", sql.VarChar, safeStr(data.sbd, 50));
    req.input("name", sql.NVarChar, safeStr(data.name, 100));
    req.input("hang", sql.VarChar, safeStr(data.hang, 10));
    req.input("original_exam_date", sql.VarChar, safeStr(examDateSlash, 20));
    req.input("result", sql.NVarChar, safeStr(data.result, 50));
    req.input("storage_location", sql.NVarChar, safeStr(data.storage_location, 255));
    req.input("note", sql.NVarChar, data.note ? String(data.note).trim() : "");
    req.input("gv", sql.NVarChar, safeStr(data.gv, 255));

    await req.query(`
      INSERT INTO absent_records_inventory 
      (type, cccd, sbd, name, hang, original_exam_date, result, storage_location, note, gv, status)
      VALUES 
      (@type, @cccd, @sbd, @name, @hang, @original_exam_date, @result, @storage_location, @note, @gv, N'Đang lưu kho')
    `);

    revalidateAbsentPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi thêm hồ sơ vắng rớt:", error);
    return { success: false, error: error.message };
  }
}

export async function checkoutAbsentRecord(
  id: number,
  target_exam_date: string,
  pushToRetakeQueue: boolean = false
) {
  return bulkCheckoutAbsentRecords([id], target_exam_date, pushToRetakeQueue);
}

export async function bulkCheckoutAbsentRecords(
  ids: number[],
  target_exam_date: string,
  pushToRetakeQueue: boolean = false
) {
  if (!ids || ids.length === 0) {
    return { success: false, error: "Chưa chọn hồ sơ nào để xuất kho" };
  }
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    const targetSlash = target_exam_date ? safeStr(toDmySlash(target_exam_date), 20) : "";
    const targetIso = target_exam_date ? toIsoYmd(target_exam_date) : "";

    for (const id of ids) {
      await pool
        .request()
        .input("id", sql.Int, id)
        .input("target_exam_date", sql.VarChar, targetSlash)
        .query(`
          UPDATE absent_records_inventory 
          SET status = N'Đã xuất kho',
              checkout_date = GETDATE(),
              target_exam_date = @target_exam_date,
              updated_at = GETDATE()
          WHERE id = @id
        `);

      if (pushToRetakeQueue && targetIso) {
        const recRes = await pool
          .request()
          .input("id", sql.Int, id)
          .query(`SELECT TOP 1 * FROM absent_records_inventory WHERE id = @id`);
        const rec = recRes.recordset[0];
        if (rec && rec.cccd) {
          if (rec.type === "TN") {
            const checkTn = await pool
              .request()
              .input("cccd", sql.VarChar, rec.cccd)
              .query(`SELECT TOP 1 id FROM graduation_students WHERE cccd = @cccd`);
            if (checkTn.recordset.length > 0) {
              await pool
                .request()
                .input("cccd", sql.VarChar, rec.cccd)
                .input("exam_date", sql.VarChar, targetIso)
                .query(`
                  UPDATE graduation_students
                  SET exam_date = @exam_date, is_retake = 1, kq_final = '', updated_at = GETDATE()
                  WHERE cccd = @cccd
                `);
            } else {
              await pool
                .request()
                .input("cccd", sql.VarChar, rec.cccd)
                .input("name", sql.NVarChar, rec.name || "")
                .input("hang", sql.VarChar, rec.hang || "")
                .input("exam_date", sql.VarChar, targetIso)
                .query(`
                  INSERT INTO graduation_students (cccd, name, hang, exam_date, is_retake, has_5_pdf_lt, has_file_dat, has_file_mp, has_xang_dau)
                  VALUES (@cccd, @name, @hang, @exam_date, 1, 1, 1, 1, 1)
                `);
            }
          } else if (rec.type === "SH") {
            const { cleanCccd, evaluateKqshOutcome, isMotoTestingClass } = await import(
              "@/lib/testing-logic"
            );
            const normCccd = cleanCccd(rec.cccd);
            const curStRes = await pool
              .request()
              .input("cccd", sql.VarChar(25), normCccd)
              .query(`SELECT TOP 1 * FROM students WHERE LTRIM(RTRIM(cccd)) = @cccd`);
            const curSt = curStRes.recordset[0];

            // Bóc gợi ý NDSH thi lại từ ghi chú Kho VR hoặc từ kết quả rớt kỳ trước
            let retakeNdsh = "";
            const noteMatch = String(rec.note || "").match(/Gợi ý thi lại:\s*(SH lại[^\n•]+)/i);
            if (noteMatch) {
              retakeNdsh = noteMatch[1].trim();
            } else if (curSt) {
              retakeNdsh = evaluateKqshOutcome(curSt).recommendedRetakeNdsh;
            }
            if (!retakeNdsh) {
              retakeNdsh = isMotoTestingClass(rec.hang || curSt?.hang)
                ? "SH lại L+H"
                : "SH lại L+H+Đ";
            }

            if (curSt) {
              await pool
                .request()
                .input("cccd", sql.VarChar(25), normCccd)
                .input("exam_date", sql.NVarChar(50), targetIso)
                .input("ndsh", sql.NVarChar(255), retakeNdsh)
                .query(`
                  UPDATE students
                  SET exam_date = @exam_date,
                      ndsh = @ndsh,
                      sbd = NULL,
                      kq_final = NULL,
                      sh_status = NULL,
                      score_lt = NULL,
                      result_lt = NULL,
                      score_mp = NULL,
                      result_mp = NULL,
                      score_hinh = NULL,
                      result_hinh = NULL,
                      score_duong = NULL,
                      result_duong = NULL
                  WHERE LTRIM(RTRIM(cccd)) = @cccd
                `);
            } else {
              await pool
                .request()
                .input("cccd", sql.VarChar(25), normCccd)
                .input("name", sql.NVarChar(255), rec.name || "")
                .input("hang", sql.VarChar(50), rec.hang || "")
                .input("gv", sql.NVarChar(255), rec.gv || "")
                .input("exam_date", sql.NVarChar(50), targetIso)
                .input("ndsh", sql.NVarChar(255), retakeNdsh)
                .query(`
                  INSERT INTO students (
                    cccd, name, hang, gv, exam_date, ndsh, is_health_check, is_profile_valid
                  )
                  VALUES (
                    @cccd, @name, @hang, @gv, @exam_date, @ndsh, 1, 1
                  )
                `);
            }
          }
        }
      }
    }

    revalidateAbsentPaths();
    if (pushToRetakeQueue) {
      revalidatePath("/exams/graduation/students");
      revalidatePath("/exams/testing/students");
    }
    return { success: true, count: ids.length };
  } catch (error: any) {
    console.error("Lỗi khi xuất kho hồ sơ vắng rớt:", error);
    return { success: false, error: error.message };
  }
}

export async function bulkAssignStorageLocation(ids: number[], storage_location: string) {
  if (!ids || ids.length === 0) {
    return { success: false, error: "Chưa chọn hồ sơ nào" };
  }
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    const loc = safeStr(storage_location, 255);
    for (const id of ids) {
      await pool
        .request()
        .input("id", sql.Int, id)
        .input("storage_location", sql.NVarChar, loc)
        .query(`
          UPDATE absent_records_inventory
          SET storage_location = @storage_location,
              status = N'Đang lưu kho',
              updated_at = GETDATE()
          WHERE id = @id
        `);
    }
    revalidateAbsentPaths();
    return { success: true, count: ids.length };
  } catch (error: any) {
    console.error("Lỗi khi gán ngăn xếp hàng loạt:", error);
    return { success: false, error: error.message };
  }
}

export async function returnAbsentRecord(id: number, storage_location: string) {
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    const req = pool.request();

    req.input("id", sql.Int, id);
    req.input("storage_location", sql.NVarChar, safeStr(storage_location, 255));

    await req.query(`
      UPDATE absent_records_inventory 
      SET status = N'Đang lưu kho',
          storage_location = @storage_location,
          checkout_date = NULL,
          target_exam_date = NULL,
          updated_at = GETDATE()
      WHERE id = @id
    `);

    revalidateAbsentPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi nhập lại kho hồ sơ vắng rớt:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteAbsentRecord(id: number) {
  return bulkDeleteAbsentRecords([id]);
}

export async function bulkDeleteAbsentRecords(ids: number[]) {
  if (!ids || ids.length === 0) {
    return { success: false, error: "Chưa chọn hồ sơ để xóa" };
  }
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    for (const id of ids) {
      await pool
        .request()
        .input("id", sql.Int, id)
        .query(`DELETE FROM absent_records_inventory WHERE id = @id`);
    }
    revalidateAbsentPaths();
    return { success: true, count: ids.length };
  } catch (error: any) {
    console.error("Lỗi khi xoá hồ sơ vắng rớt:", error);
    return { success: false, error: error.message };
  }
}

export async function updateAbsentRecordLocation(id: number, storage_location: string) {
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("storage_location", sql.NVarChar, safeStr(storage_location, 255))
      .query(`
        UPDATE absent_records_inventory 
        SET storage_location = @storage_location, updated_at = GETDATE()
        WHERE id = @id
      `);

    revalidateAbsentPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật vị trí lưu kho:", error);
    return { success: false, error: error.message };
  }
}

export async function updateAbsentRecord(id: number, data: any) {
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    const req = pool.request();

    req.input("id", sql.Int, id);
    req.input("hang", sql.VarChar, safeStr(data.hang, 10));
    req.input(
      "original_exam_date",
      sql.VarChar,
      data.original_exam_date ? safeStr(toDmySlash(data.original_exam_date), 20) : ""
    );
    req.input("result", sql.NVarChar, safeStr(data.result, 50));
    req.input("storage_location", sql.NVarChar, safeStr(data.storage_location, 255));
    req.input("note", sql.NVarChar, data.note ? String(data.note).trim() : "");
    req.input("gv", sql.NVarChar, safeStr(data.gv, 255));

    await req.query(`
      UPDATE absent_records_inventory 
      SET 
        hang = @hang,
        original_exam_date = @original_exam_date,
        result = @result,
        storage_location = @storage_location,
        note = @note,
        gv = @gv,
        updated_at = GETDATE()
      WHERE id = @id
    `);

    revalidateAbsentPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật hồ sơ:", error);
    return { success: false, error: error.message };
  }
}

export async function searchStudentsByCCCD(queryStr: string, type?: "TN" | "SH") {
  try {
    await requireModulePermission(["vang_rot", "tot_nghiep", "sat_hach", "cap_bang"]);
    const cleanQuery = queryStr ? queryStr.trim() : "";
    if (cleanQuery.length < 2) return { success: true, data: [] };

    if (type === "TN" || type === "SH") {
      const pool = await getDbConnection("DP_SH_System");
      const req = pool.request();
      req.input("queryStr", sql.NVarChar, `%${cleanQuery}%`);

      let query = "";
      if (type === "TN") {
        query = `
          SELECT TOP 10 
            cccd, sbd, name, hang, exam_date as original_exam_date, kq_final as result,
            CAST('' AS NVARCHAR(100)) as gv
          FROM graduation_students 
          WHERE cccd LIKE @queryStr OR name LIKE @queryStr
          ORDER BY id DESC
        `;
      } else {
        query = `
          SELECT TOP 10 
            cccd, sbd, name, hang, exam_date as original_exam_date, kq_final as result, gv 
          FROM students 
          WHERE cccd LIKE @queryStr OR name LIKE @queryStr
          ORDER BY cccd ASC
        `;
      }

      const result = await req.query(query);
      if (result.recordset.length > 0) {
        return { success: true, data: result.recordset };
      }
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const req = pool.request();
    req.input("queryStr", sql.NVarChar, `%${cleanQuery}%`);

    const result = await req.query(`
      SELECT TOP 8 
        v.CCCD as cccd, 
        v.HoTen as name, 
        a.Hang as hang,
        v.GiaoVien as gv
      FROM App_HocVien_V2 v
      LEFT JOIN App_Khoa a ON v.MaKhoa = a.MaKhoa
      WHERE v.CCCD LIKE @queryStr OR v.HoTen LIKE @queryStr
    `);
    return { success: true, data: result.recordset };
  } catch (error: any) {
    console.error("Lỗi khi tìm học viên:", error);
    return { success: false, error: error.message };
  }
}

function summarizeShFailureReason(row: any): string {
  const parts: string[] = [];
  const check = (val: any, label: string) => {
    const s = String(val || "").trim().toLowerCase();
    if (!s) return;
    if (s.includes("vắng")) parts.push(`Vắng ${label}`);
    else if (s.includes("rớt") || s.includes("trượt") || s.includes("không") || s.includes("hỏng")) {
      parts.push(`Rớt ${label}`);
    }
  };
  check(row.result_lt, "LT");
  check(row.result_hinh, "Hình");
  check(row.result_duong, "Đường");

  if (parts.length > 0) return parts.join(", ");
  const finalStr = String(row.kq_final || "").trim();
  if (finalStr.toLowerCase().includes("vắng")) return "Vắng SH";
  return finalStr || "Rớt SH";
}

/**
 * Quét danh sách học viên Vắng / Rớt từ kết quả thi (TN hoặc SH) chưa có trong kho lưu trữ
 */
export async function previewExamFailuresForSync(type: "TN" | "SH") {
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");

    const existingRes = await pool
      .request()
      .input("type", sql.VarChar, type)
      .query(`SELECT cccd FROM absent_records_inventory WHERE type = @type AND status = N'Đang lưu kho'`);
    const existingInStockSet = new Set(
      existingRes.recordset.map((r: any) => String(r.cccd || "").trim()).filter(Boolean)
    );

    if (type === "TN") {
      const tnRes = await pool.request().query(`
        SELECT cccd, sbd, name, hang, exam_date, kq_final
        FROM graduation_students
        WHERE kq_final IS NOT NULL
          AND (
            UPPER(kq_final) LIKE N'%RỚT%'
            OR UPPER(kq_final) LIKE N'%TRƯỢT%'
            OR UPPER(kq_final) LIKE N'%VẮNG%'
            OR UPPER(kq_final) LIKE N'%KHÔNG%'
          )
        ORDER BY exam_date DESC, id DESC
      `);

      const seen = new Set<string>();
      const candidates: any[] = [];
      for (const r of tnRes.recordset) {
        const cccd = String(r.cccd || "").trim();
        if (!cccd || existingInStockSet.has(cccd) || seen.has(cccd)) continue;
        seen.add(cccd);
        candidates.push({
          cccd,
          sbd: r.sbd || "",
          name: r.name || "",
          hang: r.hang || "",
          original_exam_date: r.exam_date || "",
          result: String(r.kq_final || "Rớt TN").trim(),
          gv: "",
        });
      }
      return { success: true, data: candidates };
    } else {
      // Quét từ cả kqsh_results và students
      const kqRes = await pool.request().query(`
        SELECT cccd, sbd, name, hang, exam_date, result_lt, result_hinh, result_duong, kq_final, gv
        FROM kqsh_results
        WHERE (
          LOWER(ISNULL(kq_final, '')) LIKE N'%rớt%'
          OR LOWER(ISNULL(kq_final, '')) LIKE N'%trượt%'
          OR LOWER(ISNULL(kq_final, '')) LIKE N'%vắng%'
          OR LOWER(ISNULL(kq_final, '')) LIKE N'%không%'
          OR LOWER(ISNULL(result_lt, '')) LIKE N'%vắng%'
          OR LOWER(ISNULL(result_hinh, '')) LIKE N'%vắng%'
          OR LOWER(ISNULL(result_duong, '')) LIKE N'%vắng%'
          OR LOWER(ISNULL(result_lt, '')) LIKE N'%trượt%'
          OR LOWER(ISNULL(result_hinh, '')) LIKE N'%trượt%'
          OR LOWER(ISNULL(result_duong, '')) LIKE N'%trượt%'
        )
        ORDER BY id DESC
      `);

      const stRes = await pool.request().query(`
        SELECT cccd, sbd, name, hang, exam_date, result_lt, result_hinh, result_duong, kq_final, gv
        FROM students
        WHERE (
          LOWER(ISNULL(kq_final, '')) LIKE N'%rớt%'
          OR LOWER(ISNULL(kq_final, '')) LIKE N'%trượt%'
          OR LOWER(ISNULL(kq_final, '')) LIKE N'%vắng%'
          OR LOWER(ISNULL(kq_final, '')) LIKE N'%không%'
        )
      `);

      const seen = new Set<string>();
      const candidates: any[] = [];
      for (const r of [...kqRes.recordset, ...stRes.recordset]) {
        const cccd = String(r.cccd || "").trim();
        if (!cccd || existingInStockSet.has(cccd) || seen.has(cccd)) continue;
        seen.add(cccd);
        candidates.push({
          cccd,
          sbd: r.sbd || "",
          name: r.name || "",
          hang: r.hang || "",
          original_exam_date: r.exam_date || "",
          result: summarizeShFailureReason(r),
          gv: r.gv || "",
        });
      }
      return { success: true, data: candidates };
    }
  } catch (error: any) {
    console.error("Lỗi khi quét học viên vắng rớt từ KQ thi:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function syncExamFailuresToInventory(
  type: "TN" | "SH",
  items: Array<{
    cccd: string;
    sbd?: string;
    name: string;
    hang?: string;
    original_exam_date?: string;
    result?: string;
    gv?: string;
    note?: string;
  }>,
  defaultLocation: string = ""
) {
  if (!items || items.length === 0) {
    return { success: false, error: "Không có hồ sơ nào được chọn" };
  }
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    let inserted = 0;

    for (const item of items) {
      const examDateSlash = item.original_exam_date ? toDmySlash(item.original_exam_date) : "";
      await pool
        .request()
        .input("type", sql.VarChar, safeStr(type, 10))
        .input("cccd", sql.VarChar, safeStr(item.cccd, 20))
        .input("sbd", sql.VarChar, safeStr(item.sbd, 50))
        .input("name", sql.NVarChar, safeStr(item.name, 100))
        .input("hang", sql.VarChar, safeStr(item.hang, 10))
        .input("original_exam_date", sql.VarChar, safeStr(examDateSlash, 20))
        .input("result", sql.NVarChar, safeStr(item.result || "Vắng/Rớt", 50))
        .input("storage_location", sql.NVarChar, safeStr(defaultLocation, 255))
        .input("gv", sql.NVarChar, safeStr(item.gv, 255))
        .input("note", sql.NVarChar, item.note ? String(item.note).trim() : "")
        .query(`
          INSERT INTO absent_records_inventory
          (type, cccd, sbd, name, hang, original_exam_date, result, storage_location, gv, note, status)
          VALUES
          (@type, @cccd, @sbd, @name, @hang, @original_exam_date, @result, @storage_location, @gv, @note, N'Đang lưu kho')
        `);
      inserted++;
    }

    revalidateAbsentPaths();
    return { success: true, count: inserted };
  } catch (error: any) {
    console.error("Lỗi khi đồng bộ hồ sơ vắng rớt:", error);
    return { success: false, error: error.message };
  }
}

export async function importAbsentRecordsBatch(
  type: "TN" | "SH",
  rows: Array<{
    cccd?: string;
    sbd?: string;
    name: string;
    hang?: string;
    original_exam_date?: string;
    result?: string;
    storage_location?: string;
    gv?: string;
    note?: string;
  }>
) {
  if (!rows || rows.length === 0) {
    return { success: false, error: "File Excel không có dòng dữ liệu hợp lệ" };
  }
  try {
    await requireModulePermission("vang_rot");
    const pool = await getDbConnection("DP_SH_System");
    let count = 0;
    for (const r of rows) {
      if (!r.name?.trim()) continue;
      const examDateSlash = r.original_exam_date ? toDmySlash(r.original_exam_date) : "";
      await pool
        .request()
        .input("type", sql.VarChar, safeStr(type, 10))
        .input("cccd", sql.VarChar, safeStr(r.cccd, 20))
        .input("sbd", sql.VarChar, safeStr(r.sbd, 50))
        .input("name", sql.NVarChar, safeStr(r.name, 100))
        .input("hang", sql.VarChar, safeStr(r.hang, 10))
        .input("original_exam_date", sql.VarChar, safeStr(examDateSlash, 20))
        .input("result", sql.NVarChar, safeStr(r.result || "Vắng/Rớt", 50))
        .input("storage_location", sql.NVarChar, safeStr(r.storage_location, 255))
        .input("gv", sql.NVarChar, safeStr(r.gv, 255))
        .input("note", sql.NVarChar, r.note ? String(r.note).trim() : "")
        .query(`
          INSERT INTO absent_records_inventory
          (type, cccd, sbd, name, hang, original_exam_date, result, storage_location, gv, note, status)
          VALUES
          (@type, @cccd, @sbd, @name, @hang, @original_exam_date, @result, @storage_location, @gv, @note, N'Đang lưu kho')
        `);
      count++;
    }
    revalidateAbsentPaths();
    return { success: true, count };
  } catch (error: any) {
    console.error("Lỗi khi import Excel hồ sơ vắng rớt:", error);
    return { success: false, error: error.message };
  }
}
