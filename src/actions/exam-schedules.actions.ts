"use server";

import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import { toDmyDash, toDmySlash, toIsoYmd } from "@/lib/date-utils";
import {
  cleanCccd,
  evaluateKqshOutcome,
  normalizeTestingDateVariants,
} from "@/lib/testing-logic";
import { ensureTestingSchema } from "@/actions/testing/students.actions";

async function requireTestingOrSchedulePermission() {
  try {
    await requireModulePermission("sat_hach");
  } catch {
    await requireModulePermission("quan_ly_ky_thi");
  }
}

function revalidateAfterKqshChange() {
  revalidatePath("/exams/testing/scores");
  revalidatePath("/exams/testing/stats");
  revalidatePath("/exams/testing/eligibility");
  revalidatePath("/exams/testing/students");
  revalidatePath("/absent/testing");
  revalidatePath("/students");
}

export async function getExamSchedules(type?: string | string[]) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    let query = `
      SELECT id, type, exam_date, title, location, student_count, created_at
      FROM exam_schedules
    `;
    const req = pool.request();

    if (Array.isArray(type) && type.length > 0) {
      const paramNames = type.map((t, idx) => {
        const p = `type_${idx}`;
        req.input(p, sql.VarChar, t);
        return `@${p}`;
      });
      query += ` WHERE type IN (${paramNames.join(", ")})`;
    } else if (typeof type === "string" && type) {
      req.input("type", sql.VarChar, type);
      query += ` WHERE type = @type`;
    }
    query += ` ORDER BY exam_date DESC, id DESC`;

    const result = await req.query(query);
    return { success: true, data: result.recordset };
  } catch (error: any) {
    console.error("Error fetching exam schedules:", error);
    return { success: false, error: error.message };
  }
}

export async function addExamSchedule(
  type: string,
  exam_date: string,
  title: string,
  location?: string,
  student_count?: number
) {
  try {
    await requireModulePermission("quan_ly_ky_thi");
    const pool = await getDbConnection("DP_SH_System");
    const normalizedExamDate = toIsoYmd(exam_date, true);
    await pool
      .request()
      .input("type", sql.VarChar, type)
      .input("exam_date", sql.VarChar, normalizedExamDate)
      .input("title", sql.NVarChar, title)
      .input("location", sql.NVarChar, location || null)
      .input("student_count", sql.Int, student_count || null)
      .query(`
        INSERT INTO exam_schedules (type, exam_date, title, location, student_count)
        VALUES (@type, @exam_date, @title, @location, @student_count)
      `);

    const { emitSystemNotification } = await import("@/lib/system-notifications");
    const dmy = toDmyDash(normalizedExamDate, true) || exam_date;
    const isVehicleCheck = type === "KT_XE" || type === "TAP_XE";

    await emitSystemNotification({
      category: isVehicleCheck ? "new_car_check" : "new_exam_date",
      title: isVehicleCheck
        ? `${type === "KT_XE" ? "Lịch kiểm tra xe" : "Lịch tập xe"}: ${title}`
        : `Lịch thi mới: ${title} (${dmy})`,
      message: `${title} — Ngày thực hiện: ${dmy}${location ? ` • Địa điểm: ${location}` : ""}${
        student_count ? ` • Dự kiến ${student_count} HV` : ""
      }.`,
      linkUrl: isVehicleCheck ? "/exams/car-inspection" : "/exams/schedule",
      moduleIds: isVehicleCheck
        ? ["quan_ly_ky_thi", "phuong_tien", "dao_tao"]
        : ["quan_ly_ky_thi", "sat_hach", "tot_nghiep", "dao_tao", "tuyen_sinh"],
    });

    return { success: true, message: "Tạo lịch thi thành công" };
  } catch (error: any) {
    console.error("Error adding exam schedule:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteExamSchedule(id: number) {
  try {
    await requireModulePermission("quan_ly_ky_thi");
    const pool = await getDbConnection("DP_SH_System");
    await pool
      .request()
      .input("id", sql.Int, id)
      .query(`DELETE FROM exam_schedules WHERE id = @id`);
    return { success: true, message: "Đã xóa lịch thi" };
  } catch (error: any) {
    console.error("Error deleting exam schedule:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Xử lý đồng bộ xuyên suốt kết quả KQSH sang:
 * 1) DP_SH_System.dbo.students (điểm, trạng thái ĐẠT/VẮNG/RỚT, và passed_exam_date nếu ĐẠT)
 * 2) dp_system.dbo.App_HocVien_V2 (NgayThiDat_SH & SH_KetQua)
 * 3) DP_SH_System.dbo.absent_records_inventory (tự động đưa VẮNG / RỚT vào Quản lý VR Sát hạch)
 */
async function syncKqshOutcomesAcrossTables(
  shPool: sql.ConnectionPool,
  dpPool: sql.ConnectionPool,
  rows: any[],
  examDateIso: string
) {
  const examDateDmyDash = toDmyDash(examDateIso, true) || examDateIso;
  const examDateSlash = toDmySlash(examDateIso) || examDateDmyDash.replace(/-/g, "/");

  let passCount = 0;
  let failCount = 0;
  let absentCount = 0;
  let vrSyncedCount = 0;

  for (const r of rows) {
    const cccd = cleanCccd(r.cccd);
    const evalRes = evaluateKqshOutcome(r);

    if (evalRes.status === "ĐẠT") passCount++;
    else if (evalRes.status === "VẮNG") absentCount++;
    else if (evalRes.status === "RỚT") failCount++;

    if (!cccd) continue;

    const sbd = String(r.sbd ?? "").trim().slice(0, 50);
    const stt = String(r.stt ?? "").trim().slice(0, 50);
    const name = String(r.name ?? "").trim().slice(0, 255);
    const dob = String(r.ngay_sinh ?? r.dob ?? "").trim().slice(0, 50);
    const hang = String(r.hang ?? "").trim().slice(0, 50);
    const ndsh = String(r.ndsh ?? "").trim().slice(0, 255);
    const gv = String(r.gv ?? "").trim().slice(0, 255);
    const school = String(r.school ?? "").trim().slice(0, 255);
    const scoreLt = String(r.score_lt ?? "").trim();
    const resultLt = String(r.result_lt ?? "").trim();
    const scoreMp = String(r.score_mp ?? "").trim();
    const resultMp = String(r.result_mp ?? "").trim();
    const scoreHinh = String(r.score_hinh ?? "").trim();
    const resultHinh = String(r.result_hinh ?? "").trim();
    const scoreDuong = String(r.score_duong ?? "").trim();
    const resultDuong = String(r.result_duong ?? "").trim();
    const kqFinalText = String(r.kq_final ?? evalRes.displayLabel).trim().slice(0, 255);
    const shStatus = evalRes.status || "";
    const passedDateToSet = evalRes.status === "ĐẠT" ? examDateIso : "";

    // 1. Upsert vào bảng DP_SH_System.dbo.students
    await shPool
      .request()
      .input("cccd", sql.VarChar(25), cccd)
      .input("stt", sql.VarChar(50), stt)
      .input("sbd", sql.VarChar(50), sbd)
      .input("name", sql.NVarChar(255), name)
      .input("dob", sql.VarChar(50), dob)
      .input("school", sql.NVarChar(255), school)
      .input("hang", sql.VarChar(50), hang)
      .input("ndsh", sql.NVarChar(255), ndsh)
      .input("gv", sql.NVarChar(255), gv)
      .input("exam_date", sql.NVarChar(50), examDateIso)
      .input("score_lt", sql.NVarChar, scoreLt)
      .input("result_lt", sql.NVarChar, resultLt)
      .input("score_mp", sql.NVarChar(50), scoreMp)
      .input("result_mp", sql.NVarChar(50), resultMp)
      .input("score_hinh", sql.NVarChar, scoreHinh)
      .input("result_hinh", sql.NVarChar, resultHinh)
      .input("score_duong", sql.NVarChar, scoreDuong)
      .input("result_duong", sql.NVarChar, resultDuong)
      .input("kq_final", sql.NVarChar(255), kqFinalText)
      .input("sh_status", sql.NVarChar(20), shStatus)
      .input("passed_exam_date", sql.NVarChar(20), passedDateToSet)
      .query(`
        MERGE dbo.students AS target
        USING (SELECT @cccd AS cccd) AS src
        ON LTRIM(RTRIM(target.cccd)) = src.cccd
        WHEN MATCHED THEN
          UPDATE SET
            stt = COALESCE(NULLIF(@stt, ''), target.stt),
            sbd = COALESCE(NULLIF(@sbd, ''), target.sbd),
            name = COALESCE(NULLIF(@name, ''), target.name),
            dob = COALESCE(NULLIF(@dob, ''), target.dob),
            school = COALESCE(NULLIF(@school, ''), target.school),
            hang = COALESCE(NULLIF(@hang, ''), target.hang),
            ndsh = COALESCE(NULLIF(@ndsh, ''), target.ndsh),
            gv = COALESCE(NULLIF(@gv, ''), target.gv),
            exam_date = COALESCE(NULLIF(@exam_date, ''), target.exam_date),
            score_lt = @score_lt,
            result_lt = @result_lt,
            score_mp = @score_mp,
            result_mp = @result_mp,
            score_hinh = @score_hinh,
            result_hinh = @result_hinh,
            score_duong = @score_duong,
            result_duong = @result_duong,
            kq_final = @kq_final,
            sh_status = @sh_status,
            passed_exam_date = CASE
              WHEN @passed_exam_date != '' THEN @passed_exam_date
              ELSE target.passed_exam_date
            END
        WHEN NOT MATCHED THEN
          INSERT (
            cccd, stt, sbd, name, dob, school, hang, ndsh, gv, exam_date,
            score_lt, result_lt, score_mp, result_mp, score_hinh, result_hinh,
            score_duong, result_duong, kq_final, sh_status, passed_exam_date,
            is_health_check, is_profile_valid
          )
          VALUES (
            @cccd, @stt, @sbd, @name, @dob, @school, @hang, @ndsh, @gv, @exam_date,
            @score_lt, @result_lt, @score_mp, @result_mp, @score_hinh, @result_hinh,
            @score_duong, @result_duong, @kq_final, @sh_status, NULLIF(@passed_exam_date, ''),
            1, 1
          );
      `);

    // 2. Xử lý phân nhánh ĐẠT vs VẮNG/RỚT
    if (evalRes.status === "ĐẠT") {
      // Ghi nhận Ngày thi đạt Sát hạch & chuyển sang hàng chờ Cấp bằng GPLX vào hồ sơ gốc App_HocVien_V2
      await dpPool
        .request()
        .query(`
          IF COL_LENGTH('dbo.App_HocVien_V2', 'TrangThaiCapBang') IS NULL
            ALTER TABLE dbo.App_HocVien_V2 ADD TrangThaiCapBang NVARCHAR(30) NULL;
        `)
        .catch(() => null);

      await dpPool
        .request()
        .input("cccd", sql.NVarChar(30), cccd)
        .input("ngayDat", sql.NVarChar(50), examDateDmyDash)
        .query(`
          UPDATE dbo.App_HocVien_V2
          SET SH_KetQua = N'ĐẠT',
              NgayThiDat_SH = @ngayDat,
              TrangThaiCapBang = COALESCE(NULLIF(TrangThaiCapBang, N''), N'CHO_CAP')
          WHERE LTRIM(RTRIM(CCCD)) = @cccd
        `)
        .catch(() => null);

      // Nếu trước đó học viên từng nằm trong Kho VR Sát hạch -> chuyển trạng thái sang Đã thi đạt
      await shPool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .query(`
          UPDATE dbo.absent_records_inventory
          SET status = N'Đã thi đạt',
              updated_at = GETDATE()
          WHERE type = 'SH'
            AND LTRIM(RTRIM(cccd)) = @cccd
            AND status = N'Đang lưu kho'
        `);
    } else if (evalRes.status === "VẮNG" || evalRes.status === "RỚT") {
      // Cập nhật trạng thái SH_KetQua trên App_HocVien_V2 (nếu chưa từng ĐẠT)
      await dpPool
        .request()
        .input("cccd", sql.NVarChar(30), cccd)
        .input("kq", sql.NVarChar(50), evalRes.status)
        .query(`
          UPDATE dbo.App_HocVien_V2
          SET SH_KetQua = @kq
          WHERE LTRIM(RTRIM(CCCD)) = @cccd
            AND UPPER(ISNULL(LTRIM(RTRIM(SH_KetQua)), '')) != N'ĐẠT'
        `)
        .catch(() => null);

      // Đưa tự động vào Quản lý Vắng Rớt Sát hạch (absent_records_inventory, type='SH')
      const shortFailure = (evalRes.failureSummary || evalRes.status).slice(0, 50);
      const autoNote = evalRes.recommendedRetakeNdsh
        ? `KQSH ${examDateDmyDash} • Gợi ý thi lại: ${evalRes.recommendedRetakeNdsh}`
        : `KQSH ${examDateDmyDash}`;

      const existInv = await shPool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("origSlash", sql.VarChar(20), examDateSlash)
        .input("origDash", sql.VarChar(20), examDateDmyDash)
        .input("origIso", sql.VarChar(20), examDateIso)
        .query(`
          SELECT TOP 1 id, note, storage_location
          FROM dbo.absent_records_inventory
          WHERE type = 'SH'
            AND LTRIM(RTRIM(cccd)) = @cccd
            AND (
              original_exam_date IN (@origSlash, @origDash, @origIso)
              OR status = N'Đang lưu kho'
            )
          ORDER BY id DESC
        `);

      if (existInv.recordset.length > 0) {
        const curInv = existInv.recordset[0];
        await shPool
          .request()
          .input("id", sql.Int, curInv.id)
          .input("sbd", sql.VarChar(50), sbd)
          .input("name", sql.NVarChar(100), name.slice(0, 100))
          .input("hang", sql.VarChar(10), hang.slice(0, 10))
          .input("origDate", sql.VarChar(20), examDateSlash.slice(0, 20))
          .input("result", sql.NVarChar(50), shortFailure)
          .input("gv", sql.NVarChar(255), gv)
          .input("note", sql.NVarChar, curInv.note ? String(curInv.note) : autoNote)
          .query(`
            UPDATE dbo.absent_records_inventory
            SET sbd = COALESCE(NULLIF(@sbd, ''), sbd),
                name = COALESCE(NULLIF(@name, ''), name),
                hang = COALESCE(NULLIF(@hang, ''), hang),
                original_exam_date = @origDate,
                result = @result,
                gv = COALESCE(NULLIF(@gv, ''), gv),
                note = @note,
                status = N'Đang lưu kho',
                updated_at = GETDATE()
            WHERE id = @id
          `);
      } else {
        await shPool
          .request()
          .input("cccd", sql.VarChar(20), cccd.slice(0, 20))
          .input("sbd", sql.VarChar(50), sbd)
          .input("name", sql.NVarChar(100), name.slice(0, 100))
          .input("hang", sql.VarChar(10), hang.slice(0, 10))
          .input("origDate", sql.VarChar(20), examDateSlash.slice(0, 20))
          .input("result", sql.NVarChar(50), shortFailure)
          .input("gv", sql.NVarChar(255), gv)
          .input("note", sql.NVarChar, autoNote)
          .query(`
            INSERT INTO dbo.absent_records_inventory (
              type, cccd, sbd, name, hang, original_exam_date, result,
              storage_location, note, gv, status
            )
            VALUES (
              'SH', @cccd, @sbd, @name, @hang, @origDate, @result,
              N'', @note, @gv, N'Đang lưu kho'
            )
          `);
      }
      vrSyncedCount++;
    }
  }

  return { passCount, failCount, absentCount, vrSyncedCount };
}

export async function saveKqshResults(schedule_id: number, results: any[]) {
  try {
    await requireTestingOrSchedulePermission();
    const [pool, dpPool] = await Promise.all([
      getDbConnection("DP_SH_System"),
      getDbConnection(process.env.SQL_DATABASE || "dp_system"),
    ]);
    await ensureTestingSchema(pool);

    const schRes = await pool
      .request()
      .input("schedule_id", sql.Int, schedule_id)
      .query(`SELECT TOP 1 exam_date, title FROM exam_schedules WHERE id = @schedule_id`);
    const schRow = schRes.recordset[0];
    const scheduleExamDateIso = schRow?.exam_date
      ? normalizeTestingDateVariants(schRow.exam_date).iso
      : results[0]?.exam_date
      ? normalizeTestingDateVariants(results[0].exam_date).iso
      : new Date().toISOString().slice(0, 10);

    // Tra cứu sẵn Giáo viên (GV) và Trường từ students + App_HocVien_V2 nếu file KQSH của Hội đồng không có cột GV
    const cccds = Array.from(
      new Set(results.map((r) => cleanCccd(r.cccd)).filter(Boolean))
    );
    const metaByCccd = new Map<string, { gv: string; school: string }>();

    for (let offset = 0; offset < cccds.length; offset += 200) {
      const chunk = cccds.slice(offset, offset + 200);
      const reqSh = pool.request();
      const reqDp = dpPool.request();
      const ph = chunk.map((c, idx) => {
        const k = `c_${idx}`;
        reqSh.input(k, sql.VarChar(25), c);
        reqDp.input(k, sql.NVarChar(30), c);
        return `@${k}`;
      });

      const [stMeta, hvMeta] = await Promise.all([
        reqSh.query(`
          SELECT cccd, gv, school
          FROM dbo.students
          WHERE LTRIM(RTRIM(cccd)) IN (${ph.join(", ")})
        `),
        reqDp.query(`
          SELECT CCCD, GiaoVien, TrungTamDangKy
          FROM dbo.App_HocVien_V2
          WHERE LTRIM(RTRIM(CCCD)) IN (${ph.join(", ")})
        `),
      ]);

      for (const m of hvMeta.recordset) {
        const c = cleanCccd(m.CCCD);
        if (c) {
          metaByCccd.set(c, {
            gv: String(m.GiaoVien || "").trim(),
            school: String(m.TrungTamDangKy || "").trim(),
          });
        }
      }
      for (const m of stMeta.recordset) {
        const c = cleanCccd(m.cccd);
        if (c) {
          const prev = metaByCccd.get(c);
          metaByCccd.set(c, {
            gv: String(m.gv || "").trim() || prev?.gv || "",
            school: String(m.school || "").trim() || prev?.school || "",
          });
        }
      }
    }

    await pool
      .request()
      .input("schedule_id", sql.Int, schedule_id)
      .query(`DELETE FROM kqsh_results WHERE schedule_id = @schedule_id`);

    const enrichedRows: any[] = [];
    for (const r of results) {
      const cccd = cleanCccd(r.cccd);
      const meta = cccd ? metaByCccd.get(cccd) : undefined;
      const gv = String(r.gv || "").trim() || meta?.gv || "";
      const school = String(r.school || "").trim() || meta?.school || "";
      const rowExamDate = scheduleExamDateIso;
      const evalRes = evaluateKqshOutcome(r);

      const enriched = {
        ...r,
        cccd,
        gv,
        school,
        exam_date: rowExamDate,
        normalized_status: evalRes.status,
      };
      enrichedRows.push(enriched);

      await pool
        .request()
        .input("schedule_id", sql.Int, schedule_id)
        .input("ma_ky_sh", sql.NVarChar(50), r.ma_ky_sh != null ? String(r.ma_ky_sh).slice(0, 50) : "")
        .input("stt", sql.NVarChar(50), r.stt != null ? String(r.stt).slice(0, 50) : "")
        .input("sbd", sql.NVarChar(50), r.sbd != null ? String(r.sbd).slice(0, 50) : "")
        .input("name", sql.NVarChar(200), r.name != null ? String(r.name).slice(0, 200) : "")
        .input("cccd", sql.NVarChar(50), cccd)
        .input("ngay_sinh", sql.NVarChar(50), r.ngay_sinh != null ? String(r.ngay_sinh).slice(0, 50) : "")
        .input("gioi_tinh", sql.NVarChar(50), r.gioi_tinh != null ? String(r.gioi_tinh).slice(0, 50) : "")
        .input("quoc_tich", sql.NVarChar(50), r.quoc_tich != null ? String(r.quoc_tich).slice(0, 50) : "")
        .input("noi_cu_tru", sql.NVarChar, r.noi_cu_tru != null ? String(r.noi_cu_tru) : "")
        .input("hang", sql.NVarChar(50), r.hang != null ? String(r.hang).slice(0, 50) : "")
        .input("ndsh", sql.NVarChar(200), r.ndsh != null ? String(r.ndsh).slice(0, 200) : "")
        .input("score_lt", sql.NVarChar(50), r.score_lt != null ? String(r.score_lt).slice(0, 50) : "")
        .input("result_lt", sql.NVarChar(50), r.result_lt != null ? String(r.result_lt).slice(0, 50) : "")
        .input("score_mp", sql.NVarChar(50), r.score_mp != null ? String(r.score_mp).slice(0, 50) : "")
        .input("result_mp", sql.NVarChar(50), r.result_mp != null ? String(r.result_mp).slice(0, 50) : "")
        .input("score_hinh", sql.NVarChar(50), r.score_hinh != null ? String(r.score_hinh).slice(0, 50) : "")
        .input("result_hinh", sql.NVarChar(50), r.result_hinh != null ? String(r.result_hinh).slice(0, 50) : "")
        .input("score_duong", sql.NVarChar(50), r.score_duong != null ? String(r.score_duong).slice(0, 50) : "")
        .input("result_duong", sql.NVarChar(50), r.result_duong != null ? String(r.result_duong).slice(0, 50) : "")
        .input("kq_final", sql.NVarChar(50), r.kq_final != null ? String(r.kq_final).slice(0, 50) : "")
        .input("normalized_status", sql.NVarChar(20), evalRes.status)
        .input("gv", sql.NVarChar(100), gv.slice(0, 100))
        .input("exam_date", sql.NVarChar(50), rowExamDate)
        .query(`
          INSERT INTO kqsh_results (
            schedule_id, ma_ky_sh, stt, sbd, name, cccd, ngay_sinh, gioi_tinh,
            quoc_tich, noi_cu_tru, hang, ndsh,
            score_lt, result_lt, score_mp, result_mp,
            score_hinh, result_hinh, score_duong, result_duong,
            kq_final, normalized_status, gv, exam_date
          )
          VALUES (
            @schedule_id, @ma_ky_sh, @stt, @sbd, @name, @cccd, @ngay_sinh, @gioi_tinh,
            @quoc_tich, @noi_cu_tru, @hang, @ndsh,
            @score_lt, @result_lt, @score_mp, @result_mp,
            @score_hinh, @result_hinh, @score_duong, @result_duong,
            @kq_final, @normalized_status, @gv, @exam_date
          )
        `);
    }

    const stats = await syncKqshOutcomesAcrossTables(
      pool,
      dpPool,
      enrichedRows,
      scheduleExamDateIso
    );

    revalidateAfterKqshChange();
    const dmy = toDmyDash(scheduleExamDateIso, true) || scheduleExamDateIso;
    return {
      success: true as const,
      examDate: scheduleExamDateIso,
      totalCount: enrichedRows.length,
      ...stats,
      message: `Đã xử lý KQSH kỳ ${dmy} (${enrichedRows.length} HV): ĐẠT ${stats.passCount} HV (đã lưu Ngày đạt SH) • RỚT ${stats.failCount} HV • VẮNG ${stats.absentCount} HV (đã tự động chuyển ${stats.vrSyncedCount} hồ sơ vào Quản lý VR Sát hạch)!`,
    };
  } catch (error: any) {
    console.error("Error saving kqsh results:", error);
    return { success: false as const, error: error.message };
  }
}

/**
 * Đồng bộ lại trạng thái ĐẠT (Ngày đạt SH) & VẮNG/RỚT (Kho VR SH) cho kỳ KQSH đã upload trước đó
 */
export async function reprocessScheduleKqsh(schedule_id: number) {
  try {
    await requireTestingOrSchedulePermission();
    const [pool, dpPool] = await Promise.all([
      getDbConnection("DP_SH_System"),
      getDbConnection(process.env.SQL_DATABASE || "dp_system"),
    ]);
    await ensureTestingSchema(pool);

    const [schRes, kqRes] = await Promise.all([
      pool
        .request()
        .input("schedule_id", sql.Int, schedule_id)
        .query(`SELECT TOP 1 exam_date FROM exam_schedules WHERE id = @schedule_id`),
      pool
        .request()
        .input("schedule_id", sql.Int, schedule_id)
        .query(`SELECT * FROM kqsh_results WHERE schedule_id = @schedule_id ORDER BY id ASC`),
    ]);

    if (kqRes.recordset.length === 0) {
      return { success: false as const, error: "Kỳ Sát hạch này chưa có dữ liệu KQSH để đồng bộ!" };
    }

    const scheduleExamDateIso = schRes.recordset[0]?.exam_date
      ? normalizeTestingDateVariants(schRes.recordset[0].exam_date).iso
      : normalizeTestingDateVariants(kqRes.recordset[0].exam_date).iso;

    const stats = await syncKqshOutcomesAcrossTables(
      pool,
      dpPool,
      kqRes.recordset,
      scheduleExamDateIso
    );

    await pool
      .request()
      .input("schedule_id", sql.Int, schedule_id)
      .input("ed", sql.NVarChar(50), scheduleExamDateIso)
      .query(`UPDATE kqsh_results SET exam_date = @ed WHERE schedule_id = @schedule_id`);

    revalidateAfterKqshChange();
    const dmy = toDmyDash(scheduleExamDateIso, true) || scheduleExamDateIso;
    return {
      success: true as const,
      examDate: scheduleExamDateIso,
      totalCount: kqRes.recordset.length,
      ...stats,
      message: `Đã đồng bộ lại KQSH kỳ ${dmy}: ĐẠT ${stats.passCount} HV (đã lưu Ngày đạt SH) • VẮNG/RỚT ${stats.vrSyncedCount} hồ sơ đã đưa vào Kho VR Sát hạch!`,
    };
  } catch (error: any) {
    console.error("Error reprocessing kqsh results:", error);
    return { success: false as const, error: error.message };
  }
}

export async function getKqshResults(schedule_id: number) {
  try {
    const pool = await getDbConnection("DP_SH_System");
    await ensureTestingSchema(pool);

    const result = await pool
      .request()
      .input("schedule_id", sql.Int, schedule_id)
      .query(`
        SELECT
          k.*,
          s.school,
          s.passed_exam_date,
          s.sh_status
        FROM kqsh_results k
        LEFT JOIN students s ON LTRIM(RTRIM(s.cccd)) = LTRIM(RTRIM(k.cccd))
        WHERE k.schedule_id = @schedule_id 
        ORDER BY TRY_CAST(k.sbd AS INT) ASC, TRY_CAST(k.stt AS INT) ASC, k.stt ASC
      `);

    if (result.recordset.length > 0) {
      return { success: true, hasKqshFile: true, data: result.recordset };
    }

    const schRes = await pool
      .request()
      .input("schedule_id", sql.Int, schedule_id)
      .query(`SELECT exam_date FROM exam_schedules WHERE id = @schedule_id`);

    const examDate = schRes.recordset[0]?.exam_date;
    if (!examDate) {
      return { success: true, hasKqshFile: false, data: [] };
    }

    const { variants } = normalizeTestingDateVariants(examDate);
    const req = pool.request();
    const ph = variants.map((v, idx) => {
      const key = `v_${idx}`;
      req.input(key, sql.NVarChar(50), v);
      return `@${key}`;
    });

    const studRes = await req.query(`
      SELECT
        stt, sbd, name, cccd, dob as ngay_sinh, school, hang, ndsh,
        score_lt, result_lt, score_mp, result_mp,
        score_hinh, result_hinh, score_duong, result_duong,
        kq_final, sh_status, passed_exam_date, gv, exam_date
      FROM students
      WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) IN (${ph.join(", ")})
      ORDER BY TRY_CAST(sbd AS INT) ASC, TRY_CAST(stt AS INT) ASC, stt ASC
    `);

    return { success: true, hasKqshFile: false, data: studRes.recordset };
  } catch (error: any) {
    console.error("Error getting kqsh results:", error);
    return { success: false, error: error.message, hasKqshFile: false, data: [] };
  }
}

export async function deleteKqshResults(schedule_id: number) {
  try {
    await requireTestingOrSchedulePermission();
    const pool = await getDbConnection("DP_SH_System");
    await ensureTestingSchema(pool);

    const kqRes = await pool
      .request()
      .input("schedule_id", sql.Int, schedule_id)
      .query(`SELECT cccd, exam_date FROM kqsh_results WHERE schedule_id = @schedule_id`);

    const cccds = Array.from(
      new Set(kqRes.recordset.map((r: any) => cleanCccd(r.cccd)).filter(Boolean))
    );
    const examDateRaw = kqRes.recordset[0]?.exam_date || "";
    const { iso: examDateIso, dmySlash } = normalizeTestingDateVariants(examDateRaw);

    await pool
      .request()
      .input("schedule_id", sql.Int, schedule_id)
      .query(`DELETE FROM kqsh_results WHERE schedule_id = @schedule_id`);

    // Làm sạch trạng thái kỳ này trên bảng students để đồng nhất dữ liệu
    for (let offset = 0; offset < cccds.length; offset += 200) {
      const chunk = cccds.slice(offset, offset + 200);
      const req = pool.request();
      req.input("edIso", sql.NVarChar(20), examDateIso);
      const ph = chunk.map((c, idx) => {
        const k = `c_${idx}`;
        req.input(k, sql.VarChar(25), c);
        return `@${k}`;
      });
      await req.query(`
        UPDATE dbo.students
        SET score_lt = NULL,
            result_lt = NULL,
            score_mp = NULL,
            result_mp = NULL,
            score_hinh = NULL,
            result_hinh = NULL,
            score_duong = NULL,
            result_duong = NULL,
            kq_final = NULL,
            sh_status = NULL,
            passed_exam_date = CASE WHEN passed_exam_date = @edIso THEN NULL ELSE passed_exam_date END
        WHERE LTRIM(RTRIM(cccd)) IN (${ph.join(", ")})
      `);
    }

    // Xóa các dòng VR SH tự động chưa xếp ngăn lưu trữ của đúng kỳ vừa hủy
    if (dmySlash) {
      await pool
        .request()
        .input("origSlash", sql.VarChar(20), dmySlash)
        .query(`
          DELETE FROM dbo.absent_records_inventory
          WHERE type = 'SH'
            AND original_exam_date = @origSlash
            AND status = N'Đang lưu kho'
            AND ISNULL(LTRIM(RTRIM(storage_location)), '') = ''
        `);
    }

    revalidateAfterKqshChange();
    return { success: true, message: "Đã xóa dữ liệu Kết Quả Sát Hạch của kỳ thi" };
  } catch (error: any) {
    console.error("Error deleting kqsh results:", error);
    return { success: false, error: error.message };
  }
}
