"use server";

import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import {
  cleanCccd,
  evaluateKqshOutcome,
  isMotoTestingClass,
  normalizeTestingDateVariants,
} from "@/lib/testing-logic";

let schemaEnsured = false;

export async function ensureTestingSchema(pool?: sql.ConnectionPool) {
  if (schemaEnsured) return;
  const shPool = pool || (await getDbConnection("DP_SH_System"));
  await shPool.request().query(`
    IF COL_LENGTH('dbo.students', 'score_mp') IS NULL
      ALTER TABLE dbo.students ADD score_mp NVARCHAR(50) NULL;
    IF COL_LENGTH('dbo.students', 'result_mp') IS NULL
      ALTER TABLE dbo.students ADD result_mp NVARCHAR(50) NULL;
    IF COL_LENGTH('dbo.students', 'sh_status') IS NULL
      ALTER TABLE dbo.students ADD sh_status NVARCHAR(20) NULL;
    IF COL_LENGTH('dbo.students', 'passed_exam_date') IS NULL
      ALTER TABLE dbo.students ADD passed_exam_date NVARCHAR(20) NULL;

    IF COL_LENGTH('dbo.kqsh_results', 'score_mp') IS NULL
      ALTER TABLE dbo.kqsh_results ADD score_mp NVARCHAR(50) NULL;
    IF COL_LENGTH('dbo.kqsh_results', 'result_mp') IS NULL
      ALTER TABLE dbo.kqsh_results ADD result_mp NVARCHAR(50) NULL;
    IF COL_LENGTH('dbo.kqsh_results', 'normalized_status') IS NULL
      ALTER TABLE dbo.kqsh_results ADD normalized_status NVARCHAR(20) NULL;
  `);
  schemaEnsured = true;
}

function revalidateTestingPaths() {
  revalidatePath("/exams/testing/eligibility");
  revalidatePath("/exams/testing/students");
  revalidatePath("/exams/testing/supervision");
  revalidatePath("/exams/testing/scores");
  revalidatePath("/exams/testing/stats");
}

export async function getTestingStudents(scheduleId?: string) {
  try {
    await requireModulePermission(["sat_hach", "cap_bang"]);
    const pool = await getDbConnection("DP_SH_System");
    await ensureTestingSchema(pool);

    let query = `
      SELECT 
        s.cccd, s.stt, s.sbd, s.name, s.dob, s.school, s.hang, s.pet, s.exam_date,
        s.ndsh, s.ghep, s.note, s.gv,
        s.score_lt, s.result_lt,
        s.score_mp, s.result_mp,
        s.score_hinh, s.result_hinh,
        s.score_duong, s.result_duong,
        s.kq_final, s.sh_status, s.passed_exam_date,
        s.is_health_check, s.is_profile_valid,
        g.exam_date as tn_exam_date,
        g.kq_final as tn_kq_final
      FROM students s
      OUTER APPLY (
        SELECT TOP 1 g.exam_date, g.kq_final
        FROM graduation_students g
        WHERE LTRIM(RTRIM(g.cccd)) = LTRIM(RTRIM(s.cccd))
        ORDER BY g.exam_date DESC, g.id DESC
      ) g
    `;

    const request = pool.request();

    if (scheduleId) {
      let rawDate = scheduleId;
      const parsedId = Number(scheduleId);
      if (Number.isInteger(parsedId) && parsedId > 0) {
        const schRes = await pool
          .request()
          .input("sid", sql.Int, parsedId)
          .query(`SELECT exam_date FROM exam_schedules WHERE id = @sid`);
        if (schRes.recordset.length > 0 && schRes.recordset[0].exam_date) {
          rawDate = String(schRes.recordset[0].exam_date).trim();
        }
      }

      const { variants } = normalizeTestingDateVariants(rawDate);
      const matchList = variants.length > 0 ? variants : [rawDate];
      const placeholders = matchList.map((v, idx) => {
        const key = `ed_${idx}`;
        request.input(key, sql.NVarChar(50), v);
        return `@${key}`;
      });
      query += ` WHERE LTRIM(RTRIM(ISNULL(s.exam_date, ''))) IN (${placeholders.join(", ")})`;
    }

    query += ` ORDER BY TRY_CAST(s.sbd AS INT) ASC, TRY_CAST(s.stt AS INT) ASC, s.name ASC`;

    const result = await request.query(query);
    return { success: true, data: result.recordset };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách học viên sát hạch:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function getTestingStudentsForSelect() {
  try {
    await requireModulePermission(["sat_hach", "cap_bang", "vang_rot"]);
    const pool = await getDbConnection("DP_SH_System");
    const result = await pool.request().query(`
      SELECT cccd, sbd, name, hang
      FROM students
      WHERE name IS NOT NULL AND LTRIM(RTRIM(name)) != ''
      ORDER BY name ASC
    `);
    return { success: true, data: result.recordset };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách rút gọn học viên sát hạch:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function syncGraduationToTesting() {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    await ensureTestingSchema(pool);

    await pool.request().query(`
      INSERT INTO students (cccd, name, dob, school, hang, ndsh)
      SELECT
        LTRIM(RTRIM(g.cccd)),
        MAX(g.name),
        MAX(g.dob),
        MAX(ISNULL(NULLIF(LTRIM(RTRIM(g.school)), ''), N'Đại Phát')),
        MAX(g.hang),
        CASE
          WHEN UPPER(ISNULL(MAX(g.hang), '')) LIKE 'A%' THEN N'SH lần đầu L+H'
          ELSE N'SH lần đầu L+H+Đ'
        END
      FROM graduation_students g
      LEFT JOIN students s ON LTRIM(RTRIM(g.cccd)) = LTRIM(RTRIM(s.cccd))
      WHERE (LTRIM(RTRIM(UPPER(g.kq_final))) = N'ĐẠT' OR LTRIM(RTRIM(UPPER(g.kq_final))) = 'DAT')
        AND UPPER(LTRIM(RTRIM(ISNULL(g.hang, '')))) NOT LIKE 'A%'
        AND s.cccd IS NULL
        AND g.cccd IS NOT NULL
        AND LTRIM(RTRIM(g.cccd)) != ''
      GROUP BY LTRIM(RTRIM(g.cccd))
    `);

    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi đồng bộ dữ liệu TN -> SH:", error);
    return { success: false, error: error.message };
  }
}

export async function getMotoCoursesForTesting() {
  try {
    await requireModulePermission("sat_hach");
    const dpPool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const res = await dpPool.request().query(`
      SELECT
        LTRIM(RTRIM(k.MaKhoa)) AS MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(k.MaKhoa))) AS TenKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), N'A1') AS Hang,
        ISNULL(LTRIM(RTRIM(k.TinhTrang)), N'') AS TinhTrang,
        ISNULL(LTRIM(RTRIM(k.NgayKhaiGiang)), N'') AS NgayKhaiGiang,
        COUNT(h.CCCD) AS studentCount
      FROM dbo.App_Khoa k
      LEFT JOIN dbo.App_HocVien_V2 h
        ON (LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            OR (NULLIF(LTRIM(RTRIM(k.TenKhoa)), N'') IS NOT NULL AND LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(k.TenKhoa))))
        AND ISNULL(LTRIM(RTRIM(h.CCCD)), '') != ''
      WHERE (
          UPPER(LTRIM(RTRIM(ISNULL(k.Hang, '')))) LIKE 'A%'
          OR k.MaKhoa LIKE '79162%'
          OR UPPER(ISNULL(k.TenKhoa, '')) LIKE '%A1%'
        )
        AND LTRIM(RTRIM(ISNULL(k.MaKhoa, N''))) <> N'HANG_CHO'
        AND ISNULL(LTRIM(RTRIM(k.TinhTrang)), N'Đang đào tạo') NOT IN (N'Đang tuyển sinh', N'Mới tạo', N'Chờ duyệt')
      GROUP BY k.Id, k.MaKhoa, k.TenKhoa, k.Hang, k.TinhTrang, k.NgayKhaiGiang
      HAVING COUNT(h.CCCD) > 0
      ORDER BY k.Id DESC, k.MaKhoa DESC
    `);
    return { success: true, data: res.recordset };
  } catch (error: any) {
    console.error("Lỗi tải danh sách khóa Mô tô:", error);
    return { success: false, error: error.message, data: [] };
  }
}

export async function pullMotoCourseToTesting(maKhoa: string) {
  try {
    await requireModulePermission("sat_hach");
    const cleanKhoa = String(maKhoa || "").trim();
    if (!cleanKhoa) {
      return { success: false, error: "Vui lòng chọn khóa Mô tô cần kéo học viên" };
    }

    const [dpPool, shPool] = await Promise.all([
      getDbConnection(process.env.SQL_DATABASE || "dp_system"),
      getDbConnection("DP_SH_System"),
    ]);
    await ensureTestingSchema(shPool);

    const hvRes = await dpPool
      .request()
      .input("maKhoa", sql.NVarChar(50), cleanKhoa)
      .query(`
        SELECT
          h.CCCD,
          h.MaDK,
          h.HoTen,
          h.NgaySinh,
          ISNULL(NULLIF(LTRIM(RTRIM(h.HangDangKy)), ''), ISNULL(k.Hang, 'A1')) AS Hang,
          ISNULL(NULLIF(LTRIM(RTRIM(h.TrungTamDangKy)), ''), N'Đại Phát') AS TrungTam,
          ISNULL(h.GiaoVien, '') AS GiaoVien
        FROM dbo.App_HocVien_V2 h
        LEFT JOIN dbo.App_Khoa k ON h.MaKhoa = k.MaKhoa
        WHERE h.MaKhoa = @maKhoa
          AND ISNULL(LTRIM(RTRIM(h.CCCD)), '') != ''
      `);

    let inserted = 0;
    let skipped = 0;
    for (const r of hvRes.recordset) {
      const cccd = cleanCccd(r.CCCD);
      if (!cccd) continue;

      const existRes = await shPool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .query(`SELECT TOP 1 cccd FROM students WHERE LTRIM(RTRIM(cccd)) = @cccd`);

      if (existRes.recordset.length > 0) {
        skipped++;
        continue;
      }

      const hang = String(r.Hang || "A1").trim();
      await shPool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("name", sql.NVarChar(255), String(r.HoTen || "").trim())
        .input("dob", sql.VarChar(50), String(r.NgaySinh || "").trim())
        .input("school", sql.NVarChar(255), String(r.TrungTam || "Đại Phát").trim())
        .input("hang", sql.VarChar(50), hang)
        .input("gv", sql.NVarChar(255), String(r.GiaoVien || "").trim())
        .input("ma_dk", sql.VarChar(100), String(r.MaDK || "").trim())
        .input("ndsh", sql.NVarChar(255), isMotoTestingClass(hang) ? "SH lần đầu L+H" : "SH lần đầu L+H+Đ")
        .input("is_health_check", sql.Bit, 1)
        .input("is_profile_valid", sql.Bit, 1)
        .query(`
          INSERT INTO students (
            cccd, name, dob, school, hang, gv, ma_dk, ndsh, is_health_check, is_profile_valid
          )
          VALUES (
            @cccd, @name, @dob, @school, @hang, @gv, @ma_dk, @ndsh, @is_health_check, @is_profile_valid
          )
        `);
      inserted++;
    }

    revalidateTestingPaths();
    return {
      success: true,
      inserted,
      skipped,
      message: `Đã kéo khóa ${cleanKhoa}: thêm mới ${inserted} học viên vào Phòng chờ Xét ĐK Sát hạch (${skipped} học viên đã có sẵn).`,
    };
  } catch (error: any) {
    console.error("Lỗi kéo khóa Mô tô sang Sát hạch:", error);
    return { success: false, error: error.message };
  }
}

export async function bulkMarkTestingEligible(cccds: string[], value: boolean = true) {
  try {
    await requireModulePermission("sat_hach");
    if (!cccds || cccds.length === 0) {
      return { success: false, error: "Chưa chọn học viên nào" };
    }
    const pool = await getDbConnection("DP_SH_System");
    const bitVal = value ? 1 : 0;

    for (const raw of cccds) {
      const cccd = cleanCccd(raw);
      if (!cccd) continue;
      await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("val", sql.Bit, bitVal)
        .query(`
          UPDATE students
          SET is_health_check = @val,
              is_profile_valid = @val
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);
    }

    revalidateTestingPaths();
    return { success: true, count: cccds.length };
  } catch (error: any) {
    console.error("Lỗi đánh dấu hàng loạt ĐK Sát hạch:", error);
    return { success: false, error: error.message };
  }
}

export async function addTestingStudents(students: any[]) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    await ensureTestingSchema(pool);
    let addedCount = 0;

    for (const st of students) {
      const cccd = cleanCccd(st.cccd);
      if (!cccd) continue;
      const normDate = st.exam_date ? normalizeTestingDateVariants(st.exam_date).iso : "";

      const checkRes = await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .query(`SELECT TOP 1 cccd FROM students WHERE LTRIM(RTRIM(cccd)) = @cccd`);

      if (checkRes.recordset.length > 0) {
        await pool
          .request()
          .input("cccd", sql.VarChar(25), cccd)
          .input("stt", sql.VarChar(50), st.stt || "")
          .input("sbd", sql.VarChar(50), st.sbd || "")
          .input("name", sql.NVarChar(255), st.name || "")
          .input("dob", sql.VarChar(50), st.dob || "")
          .input("school", sql.NVarChar(255), st.school || "")
          .input("hang", sql.VarChar(50), st.hang || "")
          .input("exam_date", sql.NVarChar(50), normDate)
          .input("ma_dk", sql.VarChar(100), st.ma_dk || "")
          .input("gv", sql.NVarChar(255), st.gv || "")
          .input("ndsh", sql.NVarChar(255), st.ndsh || "")
          .query(`
            UPDATE students 
            SET stt = @stt, sbd = @sbd, name = @name, dob = @dob, school = @school,
                hang = @hang, exam_date = @exam_date, ma_dk = @ma_dk, gv = @gv, ndsh = @ndsh
            WHERE LTRIM(RTRIM(cccd)) = @cccd
          `);
      } else {
        await pool
          .request()
          .input("cccd", sql.VarChar(25), cccd)
          .input("stt", sql.VarChar(50), st.stt || "")
          .input("sbd", sql.VarChar(50), st.sbd || "")
          .input("name", sql.NVarChar(255), st.name || "")
          .input("dob", sql.VarChar(50), st.dob || "")
          .input("school", sql.NVarChar(255), st.school || "")
          .input("hang", sql.VarChar(50), st.hang || "")
          .input("exam_date", sql.NVarChar(50), normDate)
          .input("ma_dk", sql.VarChar(100), st.ma_dk || "")
          .input("gv", sql.NVarChar(255), st.gv || "")
          .input("ndsh", sql.NVarChar(255), st.ndsh || "")
          .query(`
            INSERT INTO students (cccd, stt, sbd, name, dob, school, hang, exam_date, ma_dk, gv, ndsh)
            VALUES (@cccd, @stt, @sbd, @name, @dob, @school, @hang, @exam_date, @ma_dk, @gv, @ndsh)
          `);
        addedCount++;
      }
    }

    revalidateTestingPaths();
    return { success: true, message: `Đã xử lý ${students.length} học viên. Thêm mới ${addedCount}.` };
  } catch (error: any) {
    console.error("Lỗi khi thêm danh sách học viên sát hạch:", error);
    return { success: false, error: error.message };
  }
}

export async function updateSbdNdsh(students: any[]) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    let updatedCount = 0;

    for (const st of students) {
      const cccd = cleanCccd(st.cccd);
      if (!cccd) continue;

      await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("sbd", sql.VarChar(50), st.sbd || "")
        .input("ndsh", sql.NVarChar(255), st.ndsh || "")
        .input("gv", sql.NVarChar(255), st.gv || "")
        .query(`
          UPDATE students 
          SET sbd = @sbd, ndsh = @ndsh, gv = @gv 
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);
      updatedCount++;
    }
    revalidateTestingPaths();
    return { success: true, message: `Đã cập nhật ${updatedCount} học viên.` };
  } catch (error: any) {
    console.error("Lỗi cập nhật SBD/NDSH:", error);
    return { success: false, error: error.message };
  }
}

export async function updateQrCodes(exam_date: string, qrType: string, qrDataList: { cccd: string; qr_data: string }[]) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");

    let updatedCount = 0;
    const qrColumn = qrType === "hinh" ? "qr_hinh" : qrType === "duong" ? "qr_duong" : "qr_gplx";

    for (const item of qrDataList) {
      const cccd = cleanCccd(item.cccd);
      if (!cccd || !item.qr_data) continue;

      const res = await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("qr_data", sql.NVarChar, item.qr_data)
        .input("exam_date", sql.VarChar(50), exam_date)
        .query(`UPDATE students SET ${qrColumn} = @qr_data WHERE LTRIM(RTRIM(cccd)) = @cccd`);
      if (res.rowsAffected[0] > 0) {
        updatedCount++;
      }
    }

    return { success: true, message: `Đã cập nhật ${updatedCount} mã QR ${qrType.toUpperCase()}.` };
  } catch (error: any) {
    console.error("Lỗi cập nhật mã QR:", error);
    return { success: false, error: error.message };
  }
}

export async function updateStudentXmlData(xmlDataList: any[]) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    let updatedCount = 0;

    for (const data of xmlDataList) {
      const cccd = cleanCccd(data.cccd);
      if (!cccd || !data.pet) continue;

      await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("pet", sql.VarChar(50), String(data.pet))
        .query(`UPDATE students SET pet = @pet WHERE LTRIM(RTRIM(cccd)) = @cccd`);
      updatedCount++;
    }

    revalidateTestingPaths();
    return {
      success: true,
      message: `Đã xử lý ${xmlDataList.length} file XML. Cập nhật thành công ${updatedCount} học viên.`,
    };
  } catch (error: any) {
    console.error("Lỗi cập nhật dữ liệu XML:", error);
    return { success: false, error: error.message };
  }
}

export async function updateSTTData(sttDataList: { cccd: string; stt: string }[]) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    let updatedCount = 0;

    for (const data of sttDataList) {
      const cccd = cleanCccd(data.cccd);
      if (!cccd || !data.stt) continue;

      const res = await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("stt", sql.VarChar(50), String(data.stt))
        .query(`UPDATE students SET stt = @stt WHERE LTRIM(RTRIM(cccd)) = @cccd`);
      if (res.rowsAffected[0] > 0) {
        updatedCount++;
      }
    }

    revalidateTestingPaths();
    return { success: true, message: `Cập nhật thành công STT cho ${updatedCount} học viên.` };
  } catch (error: any) {
    console.error("Lỗi cập nhật STT:", error);
    return { success: false, error: error.message };
  }
}

export async function assignTestingExamDates(cccds: string[], examDate: string) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    await ensureTestingSchema(pool);

    const normalizedExamDate = normalizeTestingDateVariants(examDate).iso || examDate.trim();

    for (const rawCccd of cccds) {
      const cccd = cleanCccd(rawCccd);
      if (!cccd) continue;

      const curRes = await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .query(`
          SELECT TOP 1
            hang, ndsh, score_lt, result_lt, score_mp, result_mp,
            score_hinh, result_hinh, score_duong, result_duong, kq_final
          FROM students
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);
      const cur = curRes.recordset[0] || {};
      const prevEval = evaluateKqshOutcome(cur);
      const nextNdsh =
        prevEval.status === "RỚT" || prevEval.status === "VẮNG"
          ? prevEval.recommendedRetakeNdsh
          : String(cur.ndsh || "").trim() ||
            (isMotoTestingClass(cur.hang) ? "SH lần đầu L+H" : "SH lần đầu L+H+Đ");

      await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("exam_date", sql.NVarChar(50), normalizedExamDate)
        .input("ndsh", sql.NVarChar(255), nextNdsh)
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
    }

    revalidateTestingPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xếp lịch thi SH:", error);
    return { success: false, error: error.message };
  }
}

export async function unassignTestingExamDate(cccd: string) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    await pool
      .request()
      .input("cccd", sql.VarChar(25), cleanCccd(cccd))
      .query(`
        UPDATE students 
        SET exam_date = NULL
        WHERE LTRIM(RTRIM(cccd)) = @cccd
      `);
    revalidateTestingPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi hủy lịch thi SH:", error);
    return { success: false, error: error.message };
  }
}

export async function updateTestingCheck(
  cccd: string,
  field: "is_health_check" | "is_profile_valid",
  value: boolean
) {
  try {
    await requireModulePermission("sat_hach");
    if (field !== "is_health_check" && field !== "is_profile_valid") {
      return { success: false, error: "Trường cập nhật không hợp lệ" };
    }
    const pool = await getDbConnection("DP_SH_System");
    await pool
      .request()
      .input("cccd", sql.VarChar(25), cleanCccd(cccd))
      .input("val", sql.Bit, value ? 1 : 0)
      .query(`
        UPDATE students 
        SET ${field} = @val
        WHERE LTRIM(RTRIM(cccd)) = @cccd
      `);
    return { success: true };
  } catch (error: any) {
    console.error(`Lỗi cập nhật ${field}:`, error);
    return { success: false, error: error.message };
  }
}

export async function importTestingExcelRows(rows: any[], defaultExamDate?: string) {
  try {
    await requireModulePermission("sat_hach");
    const pool = await getDbConnection("DP_SH_System");
    await ensureTestingSchema(pool);
    let inserted = 0;
    let updated = 0;

    const fallbackDateIso = defaultExamDate
      ? normalizeTestingDateVariants(defaultExamDate).iso
      : "";

    for (const row of rows) {
      const cccd = cleanCccd(row.cccd);
      if (!cccd) continue;

      const checkRes = await pool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .query(`SELECT TOP 1 cccd FROM students WHERE LTRIM(RTRIM(cccd)) = @cccd`);

      const stt = row.stt != null ? String(row.stt).trim() : "";
      const sbd = row.sbd != null ? String(row.sbd).trim() : "";
      const name = row.name != null ? String(row.name).trim() : "";
      const dob = row.dob != null ? String(row.dob).trim() : "";
      const school = row.school != null ? String(row.school).trim() : "";
      const hang = row.hang != null ? String(row.hang).trim() : "";
      const ndsh = row.ndsh != null ? String(row.ndsh).trim() : "";
      const gv = row.gv != null ? String(row.gv).trim() : "";
      const ghep = row.ghep != null ? String(row.ghep).trim() : "";
      const pet = row.pet != null ? String(row.pet).trim() : "";
      const note = row.note != null ? String(row.note).trim() : "";
      const ma_dk = row.ma_dk != null ? String(row.ma_dk).trim() : "";
      const rawRowDate = row.exam_date != null ? String(row.exam_date).trim() : "";
      const exam_date = rawRowDate
        ? normalizeTestingDateVariants(rawRowDate).iso
        : fallbackDateIso;

      if (checkRes.recordset.length > 0) {
        const req = pool.request();
        req.input("cccd", sql.VarChar(25), cccd);
        const sets: string[] = [];
        const addField = (col: string, val: string, type: any) => {
          if (val !== "") {
            req.input(col, type, val);
            sets.push(`${col} = @${col}`);
          }
        };
        addField("stt", stt, sql.VarChar(50));
        addField("sbd", sbd, sql.VarChar(50));
        addField("name", name, sql.NVarChar(255));
        addField("dob", dob, sql.VarChar(50));
        addField("school", school, sql.NVarChar(255));
        addField("hang", hang, sql.VarChar(50));
        addField("ndsh", ndsh, sql.NVarChar(255));
        addField("gv", gv, sql.NVarChar(255));
        addField("ghep", ghep, sql.NVarChar(255));
        addField("pet", pet, sql.VarChar(50));
        addField("note", note, sql.NVarChar(255));
        addField("ma_dk", ma_dk, sql.VarChar(100));
        addField("exam_date", exam_date, sql.NVarChar(50));

        if (sets.length > 0) {
          await req.query(`UPDATE students SET ${sets.join(", ")} WHERE LTRIM(RTRIM(cccd)) = @cccd`);
          updated++;
        }
      } else {
        await pool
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
          .input("ghep", sql.NVarChar(255), ghep)
          .input("pet", sql.VarChar(50), pet)
          .input("note", sql.NVarChar(255), note)
          .input("ma_dk", sql.VarChar(100), ma_dk)
          .input("exam_date", sql.NVarChar(50), exam_date)
          .query(`
            INSERT INTO students (cccd, stt, sbd, name, dob, school, hang, ndsh, gv, ghep, pet, note, ma_dk, exam_date)
            VALUES (@cccd, @stt, @sbd, @name, @dob, @school, @hang, @ndsh, @gv, @ghep, @pet, @note, @ma_dk, @exam_date)
          `);
        inserted++;
      }
    }

    revalidateTestingPaths();
    return {
      success: true,
      message: `Đã xử lý file Excel: thêm mới ${inserted}, cập nhật ${updated} học viên.`,
    };
  } catch (error: any) {
    console.error("Lỗi import danh sách SBD/dự thi từ Excel:", error);
    return { success: false, error: error.message };
  }
}
