"use server";

import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";
import { toDmyDash, toDmySlash, toIsoYmd } from "@/lib/date-utils";
import {
  evaluateAutoGraduationOutcome,
  isMotoGraduationClass,
  isTienThanhGraduationCenter,
} from "@/lib/graduation-logic";
import { ensureGraduationStudentColumns } from "@/lib/graduation-student-schema";
import { normalizeCccd12, resolveCourseCodePair } from "@/lib/graduation-excel-parser";
import { extractBaseNasCourseCode } from "@/lib/training-cards";

function revalidateGraduationPaths() {
  revalidatePath("/exams/graduation/upload");
  revalidatePath("/exams/graduation/eligibility");
  revalidatePath("/exams/graduation/minutes");
  revalidatePath("/exams/graduation/students");
  revalidatePath("/exams/graduation/checkin");
  revalidatePath("/exams/graduation/scores");
  revalidatePath("/exams/graduation/stats");
}

/**
 * Chuẩn hóa và lưu cố định cột STT (1..N) cho toàn bộ học viên Ô tô Đại Phát của một Ngày thi Tốt nghiệp.
 */
export async function resequenceGraduationExamDateSttInternal(
  pool: sql.ConnectionPool,
  rawExamDate: string,
  forceResequence = false
): Promise<number> {
  const cleanDate = toIsoYmd(rawExamDate, true) || String(rawExamDate || "").trim();
  if (!cleanDate) return 0;

  const res = await pool
    .request()
    .input("ed", sql.VarChar(30), cleanDate)
    .query(`
      SELECT id, LTRIM(RTRIM(ISNULL(cccd, ''))) AS cccd, LTRIM(RTRIM(ISNULL(stt, ''))) AS stt,
             ISNULL(name, N'') AS name, ISNULL(school, N'Đại Phát') AS school, ISNULL(hang, '') AS hang
      FROM dbo.graduation_students
      WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) = @ed
      ORDER BY
        CASE WHEN TRY_CAST(LTRIM(RTRIM(stt)) AS INT) > 0 THEN 0 ELSE 1 END ASC,
        TRY_CAST(LTRIM(RTRIM(stt)) AS INT) ASC,
        ISNULL(name, N'') ASC,
        id ASC
    `);

  const rows = res.recordset.filter(
    (r: any) =>
      !isMotoGraduationClass(r.hang, "") &&
      !isTienThanhGraduationCenter(r.school, "")
  );
  if (rows.length === 0) return 0;

  if (forceResequence) {
    rows.sort((a: any, b: any) => {
      const byName = String(a.name || "").localeCompare(String(b.name || ""), "vi");
      if (byName !== 0) return byName;
      return Number(a.id) - Number(b.id);
    });
  }

  const used = new Set<number>();
  const assignments: Array<{ id: number; cccd: string; nextStt: number }> = [];

  if (!forceResequence) {
    const needsAssign: any[] = [];
    for (const r of rows) {
      const n = parseInt(String(r.stt || ""), 10);
      if (Number.isFinite(n) && n > 0 && n <= rows.length && !used.has(n)) {
        used.add(n);
      } else {
        needsAssign.push(r);
      }
    }
    let cursor = 1;
    for (const r of needsAssign) {
      while (used.has(cursor)) cursor++;
      used.add(cursor);
      assignments.push({ id: Number(r.id), cccd: r.cccd, nextStt: cursor });
    }
  } else {
    rows.forEach((r: any, idx: number) => {
      const target = idx + 1;
      if (String(r.stt) !== String(target)) {
        assignments.push({ id: Number(r.id), cccd: r.cccd, nextStt: target });
      }
    });
  }

  for (const item of assignments) {
    await pool
      .request()
      .input("id", sql.Int, item.id)
      .input("stt", sql.VarChar(20), String(item.nextStt))
      .query(`UPDATE dbo.graduation_students SET stt = @stt WHERE id = @id`);
  }

  await pool
    .request()
    .input("ed", sql.VarChar(30), cleanDate)
    .query(`
      IF OBJECT_ID('dbo.graduation_checkin_records', 'U') IS NOT NULL
      BEGIN
        UPDATE c
        SET c.stt = TRY_CAST(g.stt AS INT)
        FROM dbo.graduation_checkin_records c
        INNER JOIN dbo.graduation_students g
          ON LTRIM(RTRIM(g.cccd)) = LTRIM(RTRIM(c.cccd))
         AND LTRIM(RTRIM(ISNULL(g.exam_date, ''))) = c.exam_date
        WHERE c.exam_date = @ed AND TRY_CAST(g.stt AS INT) > 0;
      END
    `)
    .catch(() => null);

  return rows.length;
}

export async function normalizeGraduationExamDateStt(
  examDate: string,
  forceResequence = true
) {
  try {
    await requireModulePermission(["tot_nghiep", "checkin_tot_nghiep"]);
    const pool = await getDbConnection("DP_SH_System");
    const total = await resequenceGraduationExamDateSttInternal(
      pool,
      examDate,
      forceResequence
    );
    revalidateGraduationPaths();
    return {
      success: true,
      total,
      message: `Đã chuẩn hóa STT liên tục (1..${total}) cho kỳ thi Tốt nghiệp ${toDmyDash(examDate) || examDate}.`,
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getGraduationStudents() {
  try {
    await requireModulePermission("tot_nghiep");
    const pool = await getDbConnection("DP_SH_System");
    await ensureGraduationStudentColumns(pool);
    const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
      /[^a-zA-Z0-9_]/g,
      ""
    );

    const result = await pool.request().query(`
      SELECT 
        g.id,
        LTRIM(RTRIM(ISNULL(g.cccd, ''))) AS cccd,
        g.stt,
        LTRIM(RTRIM(ISNULL(g.stt_goc, ''))) AS stt_goc,
        g.sbd,
        g.name,
        g.dob,
        ISNULL(NULLIF(LTRIM(RTRIM(g.school)), N''), ISNULL(hv.TrungTam, N'Đại Phát')) AS school,
        ISNULL(NULLIF(LTRIM(RTRIM(g.hang)), ''), ISNULL(hv.Hang, '')) AS hang,
        LTRIM(RTRIM(ISNULL(g.exam_date, ''))) AS exam_date,
        g.files_data,
        ISNULL(g.has_5_pdf_lt, 0) AS has_5_pdf_lt,
        ISNULL(g.has_file_dat, 0) AS has_file_dat,
        ISNULL(g.has_file_mp, 0) AS has_file_mp,
        ISNULL(g.has_xang_dau, 0) AS has_xang_dau,
        g.diem_luat,
        g.diem_mo_phong,
        g.diem_hinh,
        g.diem_duong,
        ISNULL(g.kq_final, N'') AS kq_final,
        ISNULL(g.is_retake, 0) AS is_retake,
        g.file_completion_date,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ma_dk)), N''), hv.MaDK, N'') AS ma_dk,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ma_khoa)), N''), hv.MaKhoa, N'') AS khoa,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ten_khoa)), N''), hv.TenKhoa, N'') AS ten_khoa,
        COALESCE(NULLIF(LTRIM(RTRIM(g.dia_chi)), N''), hv.DiaChi, N'') AS dia_chi,
        LTRIM(RTRIM(ISNULL(g.hang_gplx_da_co, N''))) AS hang_gplx_da_co,
        COALESCE(NULLIF(LTRIM(RTRIM(g.nguoi_phu_trach)), N''), hv.GiaoVien, N'') AS nguoi_phu_trach,
        COALESCE(NULLIF(LTRIM(RTRIM(g.so_hop_dong)), N''), hv.SoHopDong_Oto, N'') AS so_hop_dong,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ngay_ky_hd)), N''), hv.NgayKyHD_Oto, N'') AS ngay_ky_hd,
        COALESCE(NULLIF(LTRIM(RTRIM(g.so_tlhd)), N''), hv.SoTLHD_Oto, N'') AS so_tlhd,
        COALESCE(NULLIF(LTRIM(RTRIM(g.ngay_ky_tlhd)), N''), hv.NgayKyTLHD_Oto, N'') AS ngay_ky_tlhd,
        CAST(CASE WHEN COALESCE(NULLIF(LTRIM(RTRIM(g.so_hop_dong)), N''), hv.SoHopDong_Oto, N'') <> N'' OR EXISTS (
          SELECT 1 FROM DP_SH_System.dbo.print_logs p
          WHERE p.entity_type = 'STUDENT' AND LTRIM(RTRIM(p.entity_id)) = LTRIM(RTRIM(g.cccd)) AND p.document_type = 'HOP_DONG'
        ) THEN 1 ELSE 0 END AS BIT) AS in_hop_dong,
        CAST(CASE WHEN COALESCE(NULLIF(LTRIM(RTRIM(g.so_tlhd)), N''), hv.SoTLHD_Oto, N'') <> N'' OR EXISTS (
          SELECT 1 FROM DP_SH_System.dbo.print_logs p
          WHERE p.entity_type = 'STUDENT' AND LTRIM(RTRIM(p.entity_id)) = LTRIM(RTRIM(g.cccd)) AND p.document_type = 'THANH_LY'
        ) THEN 1 ELSE 0 END AS BIT) AS in_thanh_ly,
        CAST(CASE WHEN EXISTS (
          SELECT 1 FROM DP_SH_System.dbo.print_logs p
          WHERE p.entity_type = 'STUDENT' AND LTRIM(RTRIM(p.entity_id)) = LTRIM(RTRIM(g.cccd)) AND p.document_type = 'PHIEU_THU'
        ) THEN 1 ELSE 0 END AS BIT) AS in_phieu_thu
      FROM DP_SH_System.dbo.graduation_students g
      OUTER APPLY (
        SELECT TOP 1
          LTRIM(RTRIM(ISNULL(h.MaDK, N''))) AS MaDK,
          ISNULL(k.MaKhoa, h.MaKhoa) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), ISNULL(k.MaKhoa, h.MaKhoa)) AS TenKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), ISNULL(h.HangDangKy, N'')) AS Hang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), N'Đại Phát') AS TrungTam,
          LTRIM(RTRIM(ISNULL(h.DiaChi, N''))) AS DiaChi,
          LTRIM(RTRIM(ISNULL(h.GiaoVien, N''))) AS GiaoVien,
          LTRIM(RTRIM(ISNULL(h.SoHopDong_Oto, N''))) AS SoHopDong_Oto,
          LTRIM(RTRIM(ISNULL(h.NgayKyHD_Oto, N''))) AS NgayKyHD_Oto,
          LTRIM(RTRIM(ISNULL(h.SoTLHD_Oto, N''))) AS SoTLHD_Oto,
          LTRIM(RTRIM(ISNULL(h.NgayKyTLHD_Oto, N''))) AS NgayKyTLHD_Oto
        FROM ${defaultDb}.dbo.App_HocVien_V2 h
        LEFT JOIN ${defaultDb}.dbo.App_Khoa k
          ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        WHERE LTRIM(RTRIM(h.CCCD)) = LTRIM(RTRIM(g.cccd))
           OR (NULLIF(LTRIM(RTRIM(g.ma_dk)), N'') IS NOT NULL AND LTRIM(RTRIM(h.MaDK)) = LTRIM(RTRIM(g.ma_dk)))
        ORDER BY
          CASE WHEN NULLIF(LTRIM(RTRIM(g.ma_dk)), N'') IS NOT NULL AND LTRIM(RTRIM(h.MaDK)) = LTRIM(RTRIM(g.ma_dk)) THEN 0 ELSE 1 END ASC,
          CASE WHEN NULLIF(LTRIM(RTRIM(g.ma_khoa)), N'') IS NOT NULL AND LTRIM(RTRIM(ISNULL(k.MaKhoa, h.MaKhoa))) = LTRIM(RTRIM(g.ma_khoa)) THEN 0 ELSE 1 END ASC,
          CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(k.Hang, ISNULL(h.HangDangKy, N''))))) NOT LIKE 'A%' THEN 0 ELSE 1 END ASC,
          h.NgayNhap DESC,
          h.MaDK DESC
      ) hv
      WHERE UPPER(LTRIM(RTRIM(COALESCE(NULLIF(LTRIM(RTRIM(g.hang)), ''), hv.Hang, '')))) NOT LIKE 'A%'
      ORDER BY TRY_CAST(g.stt AS INT) ASC, g.id DESC
    `);

    return {
      success: true,
      data: result.recordset.filter(
        (r: any) =>
          !isMotoGraduationClass(r.hang, r.khoa) &&
          !isTienThanhGraduationCenter(r.school, r.khoa)
      ),
    };
  } catch (error: any) {
    console.error("Lỗi khi lấy danh sách học viên tốt nghiệp:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Lấy danh sách các khóa đào tạo để nạp trực tiếp học viên sang Phòng chờ Xét điều kiện Tốt nghiệp
 */
export async function getCoursesForGraduationPull() {
  try {
    await requireModulePermission("tot_nghiep");
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const res = await pool.request().query(`
      SELECT
        LTRIM(RTRIM(k.MaKhoa)) AS maKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(k.MaKhoa))) AS tenKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), N'B') AS hang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), N'Đại Phát') AS trungTam,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(LTRIM(RTRIM(k.NgayBeGiang)), N'')) AS beGiang,
        ISNULL(LTRIM(RTRIM(k.NgayTotNghiep)), N'') AS totNghiep,
        (
          SELECT COUNT(*)
          FROM dbo.App_HocVien_V2 h
          WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
             OR (NULLIF(LTRIM(RTRIM(k.TenKhoa)), N'') IS NOT NULL AND LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(k.TenKhoa)))
        ) AS siSo
      FROM dbo.App_Khoa k
      LEFT JOIN dbo.App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      WHERE k.MaKhoa IS NOT NULL
        AND LTRIM(RTRIM(k.MaKhoa)) <> N''
        AND LTRIM(RTRIM(k.MaKhoa)) <> N'HANG_CHO'
        AND LTRIM(RTRIM(k.MaKhoa)) <> N'79106K26B00XX'
        AND LTRIM(RTRIM(k.MaKhoa)) NOT LIKE N'79162%'
        AND UPPER(LTRIM(RTRIM(ISNULL(k.Hang, N'')))) NOT LIKE N'A%'
        AND ISNULL(LTRIM(RTRIM(k.TinhTrang)), N'Đang đào tạo') NOT IN (N'Đang tuyển sinh', N'Mới tạo', N'Chờ duyệt')
      ORDER BY k.Id DESC
    `);

    return {
      success: true,
      courses: res.recordset
        .filter(
          (r: any) =>
            !isMotoGraduationClass(r.hang, r.maKhoa) &&
            !isTienThanhGraduationCenter(r.trungTam, r.maKhoa)
        )
        .map((r: any) => ({
          maKhoa: r.maKhoa,
          tenKhoa: r.tenKhoa,
          hang: r.hang,
          trungTam: r.trungTam,
          beGiang: toDmyDash(r.beGiang || "", true),
          totNghiep: toDmyDash(r.totNghiep || "", true),
          siSo: Number(r.siSo) || 0,
        })),
    };
  } catch (err: any) {
    return { success: false, courses: [], error: err.message };
  }
}

/**
 * Nạp toàn bộ học viên của 1 Khóa đào tạo vào Phòng chờ Xét điều kiện Tốt nghiệp
 * (Tự động kế thừa trạng thái 8 môn học phần từ bảng App_HocVien_V2 nếu đã đánh dấu)
 */
export async function pullCourseToGraduationEligibility(
  maKhoa: string,
  markAllEligibleByDefault = false
) {
  try {
    await requireModulePermission("tot_nghiep");
    const cleanMaKhoa = String(maKhoa || "").trim();
    if (!cleanMaKhoa) {
      return { success: false, error: "Vui lòng chọn khóa đào tạo." };
    }

    const dpPool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const shPool = await getDbConnection("DP_SH_System");
    await ensureGraduationStudentColumns(shPool);

    const courseRes = await dpPool
      .request()
      .input("MaKhoa", sql.NVarChar(100), cleanMaKhoa)
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(MaKhoa)) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(TenKhoa)), N''), LTRIM(RTRIM(MaKhoa))) AS TenKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(Hang)), N''), N'B') AS Hang,
          ISNULL(NULLIF(LTRIM(RTRIM(TrungTam)), N''), N'Đại Phát') AS TrungTam
        FROM dbo.App_Khoa
        WHERE LTRIM(RTRIM(MaKhoa)) = @MaKhoa
      `);

    const course = courseRes.recordset[0];
    if (!course) {
      return { success: false, error: `Không tìm thấy khóa ${cleanMaKhoa}.` };
    }

    if (isMotoGraduationClass(course.Hang, course.MaKhoa)) {
      return {
        success: false,
        error: `Khóa ${course.TenKhoa} thuộc hạng Mô tô (${course.Hang}). Phân hệ Tốt nghiệp chỉ áp dụng cho hạng Ô tô — vui lòng kéo khóa Mô tô trực tiếp ở phân hệ Sát hạch!`,
      };
    }
    if (isTienThanhGraduationCenter(course.TrungTam, course.MaKhoa)) {
      return {
        success: false,
        error: `Khóa ${course.TenKhoa} thuộc cơ sở Tiến Thành. Phân hệ Thi Tốt nghiệp chỉ áp dụng cho học viên Ô tô của Đại Phát!`,
      };
    }

    const studentsRes = await dpPool
      .request()
      .input("MaKhoa", sql.NVarChar(100), course.MaKhoa)
      .input("TenKhoa", sql.NVarChar(100), course.TenKhoa)
      .query(`
        SELECT
          LTRIM(RTRIM(ISNULL(MaDK, N''))) AS MaDK,
          LTRIM(RTRIM(ISNULL(CCCD, N''))) AS CCCD,
          LTRIM(RTRIM(ISNULL(HoTen, N''))) AS HoTen,
          LTRIM(RTRIM(ISNULL(NgaySinh, N''))) AS NgaySinh,
          LTRIM(RTRIM(ISNULL(DiaChi, N''))) AS DiaChi,
          LTRIM(RTRIM(ISNULL(GiaoVien, N''))) AS GiaoVien,
          LTRIM(RTRIM(ISNULL(HangDangKy, N''))) AS HangDangKy,
          LTRIM(RTRIM(ISNULL(SoHopDong_Oto, N''))) AS SoHopDong_Oto,
          LTRIM(RTRIM(ISNULL(NgayKyHD_Oto, N''))) AS NgayKyHD_Oto,
          LTRIM(RTRIM(ISNULL(SoTLHD_Oto, N''))) AS SoTLHD_Oto,
          LTRIM(RTRIM(ISNULL(NgayKyTLHD_Oto, N''))) AS NgayKyTLHD_Oto,
          KT_XangDau, DT_LT_PhapLuat, DT_LT_KyThuat, DT_LT_DaoDuc, DT_LT_CauTao, DT_LT_MoPhong, DT_Cabin, DT_DAT
        FROM dbo.App_HocVien_V2
        WHERE (
          LTRIM(RTRIM(MaKhoa)) = @MaKhoa
          OR (@TenKhoa <> N'' AND LTRIM(RTRIM(MaKhoa)) = @TenKhoa)
        )
          AND CCCD IS NOT NULL
          AND LTRIM(RTRIM(CCCD)) <> N''
        ORDER BY HoTen ASC
      `);

    if (studentsRes.recordset.length === 0) {
      return {
        success: false,
        error: `Khóa ${course.TenKhoa} [${course.MaKhoa}] hiện chưa có học viên có số CCCD trong CSDL.`,
      };
    }

    const isMoto = isMotoGraduationClass(course.Hang, course.MaKhoa);
    let inserted = 0;
    let updated = 0;

    for (let i = 0; i < studentsRes.recordset.length; i++) {
      const s = studentsRes.recordset[i];
      const cccd = String(s.CCCD || "").trim();
      if (!cccd) continue;

      const ltDone = Boolean(
        markAllEligibleByDefault ||
          (s.DT_LT_PhapLuat &&
            s.DT_LT_KyThuat &&
            s.DT_LT_DaoDuc &&
            s.DT_LT_CauTao)
      );
      const datDone = Boolean(markAllEligibleByDefault || isMoto || s.DT_DAT);
      const mpDone = Boolean(
        markAllEligibleByDefault || isMoto || (s.DT_LT_MoPhong && s.DT_Cabin)
      );
      const xdDone = Boolean(markAllEligibleByDefault || isMoto || s.KT_XangDau);
      const allDone = ltDone && datDone && mpDone && xdDone;

      const checkRes = await shPool
        .request()
        .input("cccd", sql.VarChar(30), cccd)
        .query(
          `SELECT TOP 1 id, exam_date, kq_final FROM graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccd`
        );

      if (checkRes.recordset.length > 0) {
        const existing = checkRes.recordset[0];
        // Không ghi đè học viên đã thi ĐẠT
        if (String(existing.kq_final || "").trim().toUpperCase() === "ĐẠT") {
          continue;
        }
        await shPool
          .request()
          .input("cccd", sql.VarChar(30), cccd)
          .input("name", sql.NVarChar(200), s.HoTen)
          .input("dob", sql.VarChar(30), s.NgaySinh)
          .input("hang", sql.VarChar(20), s.HangDangKy || course.Hang)
          .input("school", sql.NVarChar(100), course.TrungTam)
          .input("ma_dk", sql.NVarChar(80), s.MaDK || "")
          .input("ma_khoa", sql.NVarChar(80), course.MaKhoa || "")
          .input("ten_khoa", sql.NVarChar(150), course.TenKhoa || "")
          .input("dia_chi", sql.NVarChar(500), s.DiaChi || "")
          .input("nguoi_phu_trach", sql.NVarChar(200), s.GiaoVien || "")
          .input("so_hop_dong", sql.NVarChar(100), s.SoHopDong_Oto || "")
          .input("ngay_ky_hd", sql.NVarChar(30), s.NgayKyHD_Oto || "")
          .input("so_tlhd", sql.NVarChar(100), s.SoTLHD_Oto || "")
          .input("ngay_ky_tlhd", sql.NVarChar(30), s.NgayKyTLHD_Oto || "")
          .input("lt", sql.Bit, ltDone ? 1 : 0)
          .input("dat", sql.Bit, datDone ? 1 : 0)
          .input("mp", sql.Bit, mpDone ? 1 : 0)
          .input("xd", sql.Bit, xdDone ? 1 : 0)
          .query(`
            UPDATE graduation_students
            SET name = COALESCE(NULLIF(@name, N''), name),
                dob = COALESCE(NULLIF(@dob, ''), dob),
                hang = COALESCE(NULLIF(@hang, ''), hang),
                school = @school,
                ma_dk = COALESCE(NULLIF(@ma_dk, N''), ma_dk),
                ma_khoa = COALESCE(NULLIF(@ma_khoa, N''), ma_khoa),
                ten_khoa = COALESCE(NULLIF(@ten_khoa, N''), ten_khoa),
                dia_chi = COALESCE(NULLIF(@dia_chi, N''), dia_chi),
                nguoi_phu_trach = COALESCE(NULLIF(@nguoi_phu_trach, N''), nguoi_phu_trach),
                so_hop_dong = COALESCE(NULLIF(@so_hop_dong, N''), so_hop_dong),
                ngay_ky_hd = COALESCE(NULLIF(@ngay_ky_hd, N''), ngay_ky_hd),
                so_tlhd = COALESCE(NULLIF(@so_tlhd, N''), so_tlhd),
                ngay_ky_tlhd = COALESCE(NULLIF(@ngay_ky_tlhd, N''), ngay_ky_tlhd),
                has_5_pdf_lt = CASE WHEN @lt = 1 THEN 1 ELSE ISNULL(has_5_pdf_lt, 0) END,
                has_file_dat = CASE WHEN @dat = 1 THEN 1 ELSE ISNULL(has_file_dat, 0) END,
                has_file_mp = CASE WHEN @mp = 1 THEN 1 ELSE ISNULL(has_file_mp, 0) END,
                has_xang_dau = CASE WHEN @xd = 1 THEN 1 ELSE ISNULL(has_xang_dau, 0) END,
                file_completion_date = CASE WHEN ${allDone ? 1 : 0} = 1 AND ISNULL(file_completion_date, '') = '' THEN CONVERT(VARCHAR(10), GETDATE(), 120) ELSE file_completion_date END,
                updated_at = GETDATE()
            WHERE LTRIM(RTRIM(cccd)) = @cccd
          `);
        updated++;
      } else {
        await shPool
          .request()
          .input("cccd", sql.VarChar(30), cccd)
          .input("stt", sql.VarChar(20), String(i + 1))
          .input("name", sql.NVarChar(200), s.HoTen)
          .input("dob", sql.VarChar(30), s.NgaySinh)
          .input("school", sql.NVarChar(100), course.TrungTam)
          .input("hang", sql.VarChar(20), s.HangDangKy || course.Hang)
          .input("ma_dk", sql.NVarChar(80), s.MaDK || "")
          .input("ma_khoa", sql.NVarChar(80), course.MaKhoa || "")
          .input("ten_khoa", sql.NVarChar(150), course.TenKhoa || "")
          .input("dia_chi", sql.NVarChar(500), s.DiaChi || "")
          .input("nguoi_phu_trach", sql.NVarChar(200), s.GiaoVien || "")
          .input("so_hop_dong", sql.NVarChar(100), s.SoHopDong_Oto || "")
          .input("ngay_ky_hd", sql.NVarChar(30), s.NgayKyHD_Oto || "")
          .input("so_tlhd", sql.NVarChar(100), s.SoTLHD_Oto || "")
          .input("ngay_ky_tlhd", sql.NVarChar(30), s.NgayKyTLHD_Oto || "")
          .input("lt", sql.Bit, ltDone ? 1 : 0)
          .input("dat", sql.Bit, datDone ? 1 : 0)
          .input("mp", sql.Bit, mpDone ? 1 : 0)
          .input("xd", sql.Bit, xdDone ? 1 : 0)
          .query(`
            INSERT INTO graduation_students (
              cccd, stt, sbd, name, dob, school, hang, exam_date, is_retake,
              ma_dk, ma_khoa, ten_khoa, dia_chi, nguoi_phu_trach,
              so_hop_dong, ngay_ky_hd, so_tlhd, ngay_ky_tlhd,
              has_5_pdf_lt, has_file_dat, has_file_mp, has_xang_dau, file_completion_date
            )
            VALUES (
              @cccd, @stt, '', @name, @dob, @school, @hang, '', 0,
              NULLIF(@ma_dk, N''), NULLIF(@ma_khoa, N''), NULLIF(@ten_khoa, N''), NULLIF(@dia_chi, N''), NULLIF(@nguoi_phu_trach, N''),
              NULLIF(@so_hop_dong, N''), NULLIF(@ngay_ky_hd, N''), NULLIF(@so_tlhd, N''), NULLIF(@ngay_ky_tlhd, N''),
              @lt, @dat, @mp, @xd,
              ${allDone ? "CONVERT(VARCHAR(10), GETDATE(), 120)" : "NULL"}
            )
          `);
        inserted++;
      }
    }

    revalidateGraduationPaths();
    return {
      success: true,
      inserted,
      updated,
      total: studentsRes.recordset.length,
      message: `Đã nạp khóa ${course.TenKhoa} (${studentsRes.recordset.length} HV): thêm mới ${inserted}, cập nhật ${updated} học viên vào Phòng chờ Xét điều kiện.`,
    };
  } catch (error: any) {
    console.error("Lỗi khi nạp khóa sang xét tốt nghiệp:", error);
    return { success: false, error: error.message };
  }
}

async function ensureDpSyncSupportTables(dpPool: sql.ConnectionPool) {
  await dpPool.request().query(`
    IF OBJECT_ID(N'dbo.App_TrainingCard_StudentMap', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_TrainingCard_StudentMap (
        NasFolderCode NVARCHAR(80) NOT NULL,
        MaDK NVARCHAR(80) NOT NULL,
        SoTT INT NOT NULL DEFAULT 0,
        HoTen NVARCHAR(200) NOT NULL,
        CCCD NVARCHAR(40) NULL,
        NgaySinh NVARCHAR(40) NULL,
        Hang NVARCHAR(20) NULL,
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT PK_App_TrainingCard_StudentMap PRIMARY KEY (NasFolderCode, MaDK)
      );
      CREATE INDEX IX_App_TrainingCard_StudentMap_MaDK
        ON dbo.App_TrainingCard_StudentMap (MaDK);
    END;
    IF COL_LENGTH('dbo.App_HocVien_V2', 'DiaChi') IS NULL
      ALTER TABLE dbo.App_HocVien_V2 ADD DiaChi NVARCHAR(500) NULL;
    IF COL_LENGTH('dbo.App_HocVien_V2', 'HangDangKy') IS NULL
      ALTER TABLE dbo.App_HocVien_V2 ADD HangDangKy NVARCHAR(20) NULL;
    IF COL_LENGTH('dbo.App_HocVien_V2', 'TrungTamDangKy') IS NULL
      ALTER TABLE dbo.App_HocVien_V2 ADD TrungTamDangKy NVARCHAR(100) NULL;
    IF COL_LENGTH('dbo.App_HocVien_V2', 'SoHopDong_Oto') IS NULL
      ALTER TABLE dbo.App_HocVien_V2 ADD SoHopDong_Oto NVARCHAR(50) NULL;
    IF COL_LENGTH('dbo.App_HocVien_V2', 'NgayKyHD_Oto') IS NULL
      ALTER TABLE dbo.App_HocVien_V2 ADD NgayKyHD_Oto NVARCHAR(50) NULL;
    IF COL_LENGTH('dbo.App_HocVien_V2', 'SoTLHD_Oto') IS NULL
      ALTER TABLE dbo.App_HocVien_V2 ADD SoTLHD_Oto NVARCHAR(50) NULL;
    IF COL_LENGTH('dbo.App_HocVien_V2', 'NgayKyTLHD_Oto') IS NULL
      ALTER TABLE dbo.App_HocVien_V2 ADD NgayKyTLHD_Oto NVARCHAR(50) NULL;
  `);
}

async function syncGraduationStudentToDpSystem(
  dpPool: sql.ConnectionPool,
  item: {
    cccd: string;
    sttNum: number;
    maDk: string;
    hoTen: string;
    dob: string;
    diaChi: string;
    hang: string;
    maKhoa: string;
    tenKhoa: string;
    school: string;
    nguoiPhuTrach: string;
    soHopDong: string;
    ngayKyHd: string;
    soTlhd: string;
    ngayKyTlhd: string;
  }
) {
  const maKhoa = item.maKhoa.trim();
  const maDk = item.maDk.trim();
  if (!item.cccd || (!maKhoa && !maDk)) return;

  // 1. Đồng bộ sang App_TrainingCard_StudentMap để ghép ảnh NAS ANH_CM/<NasFolderCode>/<MaDK>.*
  if (maDk && maKhoa) {
    const folderCode = extractBaseNasCourseCode(maKhoa).toUpperCase();
    if (folderCode) {
      await dpPool
        .request()
        .input("FolderCode", sql.NVarChar(80), folderCode)
        .input("MaDK", sql.NVarChar(80), maDk.toUpperCase())
        .input("SoTT", sql.Int, item.sttNum || 0)
        .input("HoTen", sql.NVarChar(200), (item.hoTen || "").trim().toUpperCase())
        .input("CCCD", sql.NVarChar(40), item.cccd)
        .input("NgaySinh", sql.NVarChar(40), item.dob || "")
        .input("Hang", sql.NVarChar(20), item.hang || "B")
        .query(`
          MERGE dbo.App_TrainingCard_StudentMap AS target
          USING (SELECT @FolderCode AS NasFolderCode, @MaDK AS MaDK) AS src
          ON target.NasFolderCode = src.NasFolderCode AND target.MaDK = src.MaDK
          WHEN MATCHED THEN
            UPDATE SET
              SoTT = CASE WHEN @SoTT > 0 THEN @SoTT ELSE target.SoTT END,
              HoTen = CASE WHEN @HoTen <> N'' THEN @HoTen ELSE target.HoTen END,
              CCCD = CASE WHEN @CCCD <> N'' THEN @CCCD ELSE target.CCCD END,
              NgaySinh = CASE WHEN @NgaySinh <> N'' THEN @NgaySinh ELSE target.NgaySinh END,
              Hang = CASE WHEN @Hang <> N'' THEN @Hang ELSE target.Hang END,
              UpdatedAt = SYSDATETIME()
          WHEN NOT MATCHED THEN
            INSERT (NasFolderCode, MaDK, SoTT, HoTen, CCCD, NgaySinh, Hang, UpdatedAt)
            VALUES (@FolderCode, @MaDK, @SoTT, @HoTen, @CCCD, @NgaySinh, @Hang, SYSDATETIME());
        `)
        .catch(() => null);
    }
  }

  // 2. Đồng bộ sang App_HocVien_V2 (chỉ khớp đúng MaDK hoặc đúng khóa Ô tô, không ghi đè khóa Mô tô cũ)
  const effectiveMaKhoa = maKhoa || item.tenKhoa.trim();
  const targetCourseKey = effectiveMaKhoa || "";
  const existingHv = await dpPool
    .request()
    .input("MaDK", sql.NVarChar(50), maDk.slice(0, 50))
    .input("CCCD", sql.NVarChar(20), item.cccd.slice(0, 20))
    .input("MaKhoa", sql.NVarChar(50), targetCourseKey.slice(0, 50))
    .input("TenKhoa", sql.NVarChar(50), item.tenKhoa.trim().slice(0, 50))
    .query(`
      SELECT TOP 1 LTRIM(RTRIM(MaDK)) AS MaDK, LTRIM(RTRIM(ISNULL(MaKhoa, N''))) AS MaKhoa
      FROM dbo.App_HocVien_V2
      WHERE (@MaDK <> N'' AND LTRIM(RTRIM(MaDK)) = @MaDK)
         OR (
           LTRIM(RTRIM(CCCD)) = @CCCD
           AND @MaKhoa <> N''
           AND (LTRIM(RTRIM(MaKhoa)) = @MaKhoa OR (@TenKhoa <> N'' AND LTRIM(RTRIM(MaKhoa)) = @TenKhoa))
         )
      ORDER BY CASE WHEN @MaDK <> N'' AND LTRIM(RTRIM(MaDK)) = @MaDK THEN 0 ELSE 1 END ASC
    `);

  const dobDash = item.dob ? toDmyDash(item.dob, true) || item.dob : "";
  const hdDateDash = item.ngayKyHd ? toDmyDash(item.ngayKyHd, true) || item.ngayKyHd : "";
  const tlDateDash = item.ngayKyTlhd ? toDmyDash(item.ngayKyTlhd, true) || item.ngayKyTlhd : "";

  if (existingHv.recordset.length > 0) {
    const row = existingHv.recordset[0];
    const oldMaDk = String(row.MaDK || "").trim();
    const isTempKey = /^(WEB|GRAD)-/i.test(oldMaDk);
    const canSwapMaDk =
      Boolean(maDk) &&
      isTempKey &&
      oldMaDk.toUpperCase() !== maDk.toUpperCase();

    let nextMaDk = oldMaDk;
    if (canSwapMaDk) {
      const dupCheck = await dpPool
        .request()
        .input("CheckMaDK", sql.NVarChar(50), maDk.slice(0, 50))
        .query(`SELECT 1 FROM dbo.App_HocVien_V2 WHERE LTRIM(RTRIM(MaDK)) = @CheckMaDK`);
      if (dupCheck.recordset.length === 0) {
        nextMaDk = maDk.slice(0, 50);
      }
    }

    await dpPool
      .request()
      .input("OldMaDK", sql.NVarChar(50), oldMaDk)
      .input("NewMaDK", sql.NVarChar(50), nextMaDk)
      .input("MaKhoa", sql.NVarChar(50), targetCourseKey.slice(0, 50))
      .input("HoTen", sql.NVarChar(255), item.hoTen.slice(0, 255))
      .input("NgaySinh", sql.VarChar(20), dobDash.slice(0, 20))
      .input("DiaChi", sql.NVarChar(500), item.diaChi.slice(0, 500))
      .input("GiaoVien", sql.NVarChar(255), item.nguoiPhuTrach.slice(0, 255))
      .input("Hang", sql.NVarChar(20), item.hang.slice(0, 20))
      .input("TrungTam", sql.NVarChar(100), item.school.slice(0, 100))
      .input("SoHD", sql.NVarChar(50), item.soHopDong.slice(0, 50))
      .input("NgayHD", sql.NVarChar(50), hdDateDash.slice(0, 50))
      .input("SoTL", sql.NVarChar(50), item.soTlhd.slice(0, 50))
      .input("NgayTL", sql.NVarChar(50), tlDateDash.slice(0, 50))
      .query(`
        UPDATE dbo.App_HocVien_V2
        SET MaDK = @NewMaDK,
            MaKhoa = COALESCE(NULLIF(@MaKhoa, N''), MaKhoa),
            HoTen = COALESCE(NULLIF(@HoTen, N''), HoTen),
            NgaySinh = COALESCE(NULLIF(@NgaySinh, ''), NgaySinh),
            DiaChi = COALESCE(NULLIF(@DiaChi, N''), DiaChi),
            GiaoVien = COALESCE(NULLIF(@GiaoVien, N''), GiaoVien),
            NguoiNop = COALESCE(NULLIF(NguoiNop, N''), NULLIF(@GiaoVien, N'')),
            HangDangKy = COALESCE(NULLIF(@Hang, N''), HangDangKy),
            TrungTamDangKy = COALESCE(NULLIF(@TrungTam, N''), TrungTamDangKy),
            SoHopDong_Oto = COALESCE(NULLIF(@SoHD, N''), SoHopDong_Oto),
            NgayKyHD_Oto = COALESCE(NULLIF(@NgayHD, N''), NgayKyHD_Oto),
            SoTLHD_Oto = COALESCE(NULLIF(@SoTL, N''), SoTLHD_Oto),
            NgayKyTLHD_Oto = COALESCE(NULLIF(@NgayTL, N''), NgayKyTLHD_Oto),
            HS_HopDong = CASE WHEN @SoHD <> N'' THEN 1 ELSE ISNULL(HS_HopDong, 0) END,
            HS_ThanhLy = CASE WHEN @SoTL <> N'' THEN 1 ELSE ISNULL(HS_ThanhLy, 0) END
        WHERE LTRIM(RTRIM(MaDK)) = @OldMaDK
      `)
      .catch(() => null);
  } else {
    let insertKey = (maDk || `GRAD-${item.cccd}-${effectiveMaKhoa}`).slice(0, 50);
    const keyDup = await dpPool
      .request()
      .input("Key", sql.NVarChar(50), insertKey)
      .query(`SELECT 1 FROM dbo.App_HocVien_V2 WHERE LTRIM(RTRIM(MaDK)) = @Key`);
    if (keyDup.recordset.length > 0) {
      insertKey = `GRAD-${item.cccd}-${Date.now().toString().slice(-6)}`.slice(0, 50);
    }

    await dpPool
      .request()
      .input("MaDK", sql.NVarChar(50), insertKey)
      .input("MaKhoa", sql.NVarChar(50), targetCourseKey.slice(0, 50))
      .input("HoTen", sql.NVarChar(255), item.hoTen.slice(0, 255))
      .input("NgaySinh", sql.VarChar(20), dobDash.slice(0, 20))
      .input("CCCD", sql.NVarChar(20), item.cccd.slice(0, 20))
      .input("DiaChi", sql.NVarChar(500), item.diaChi.slice(0, 500))
      .input("GiaoVien", sql.NVarChar(255), item.nguoiPhuTrach.slice(0, 255))
      .input("Hang", sql.NVarChar(20), item.hang.slice(0, 20))
      .input("TrungTam", sql.NVarChar(100), item.school.slice(0, 100))
      .input("SoHD", sql.NVarChar(50), item.soHopDong.slice(0, 50))
      .input("NgayHD", sql.NVarChar(50), hdDateDash.slice(0, 50))
      .input("SoTL", sql.NVarChar(50), item.soTlhd.slice(0, 50))
      .input("NgayTL", sql.NVarChar(50), tlDateDash.slice(0, 50))
      .input("HasHD", sql.Int, item.soHopDong ? 1 : 0)
      .input("HasTL", sql.Int, item.soTlhd ? 1 : 0)
      .query(`
        INSERT INTO dbo.App_HocVien_V2 (
          MaDK, MaKhoa, HoTen, NgaySinh, CCCD, DiaChi, GiaoVien, NguoiNop,
          HangDangKy, TrungTamDangKy, NgayNhap,
          SoHopDong_Oto, NgayKyHD_Oto, SoTLHD_Oto, NgayKyTLHD_Oto,
          HS_HopDong, HS_ThanhLy
        )
        VALUES (
          @MaDK, NULLIF(@MaKhoa, N''), @HoTen, NULLIF(@NgaySinh, ''), @CCCD, NULLIF(@DiaChi, N''), NULLIF(@GiaoVien, N''), NULLIF(@GiaoVien, N''),
          NULLIF(@Hang, N''), NULLIF(@TrungTam, N''), GETDATE(),
          NULLIF(@SoHD, N''), NULLIF(@NgayHD, N''), NULLIF(@SoTL, N''), NULLIF(@NgayTL, N''),
          @HasHD, @HasTL
        )
      `)
      .catch(() => null);
  }
}

/**
 * Thêm / cập nhật học viên từ file Excel Upload (hỗ trợ đầy đủ 16 trường & đồng bộ App_HocVien_V2 + App_TrainingCard_StudentMap)
 */
export async function addGraduationStudents(
  students: any[],
  isRetake = false,
  targetExamDate = ""
) {
  try {
    await requireModulePermission("tot_nghiep");
    const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
      /[^a-zA-Z0-9_]/g,
      ""
    );
    const [pool, dpPool] = await Promise.all([
      getDbConnection("DP_SH_System"),
      getDbConnection(defaultDb),
    ]);
    await ensureGraduationStudentColumns(pool);
    await ensureDpSyncSupportTables(dpPool);

    // Nạp bảng tra cứu khóa để chuẩn hóa cặp MaKhoa / TenKhoa / Hang / TrungTam
    const courseRows = await dpPool
      .request()
      .query(`SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, LTRIM(RTRIM(ISNULL(TenKhoa, N''))) AS TenKhoa, LTRIM(RTRIM(ISNULL(Hang, N''))) AS Hang, LTRIM(RTRIM(ISNULL(TrungTam, N''))) AS TrungTam FROM dbo.App_Khoa`)
      .catch(() => ({ recordset: [] as any[] }));
    const courseByKey = new Map<
      string,
      { maKhoa: string; tenKhoa: string; hang: string; trungTam: string }
    >();
    for (const c of courseRows.recordset) {
      const info = {
        maKhoa: String(c.MaKhoa || "").trim(),
        tenKhoa: String(c.TenKhoa || "").trim(),
        hang: String(c.Hang || "").trim(),
        trungTam: String(c.TrungTam || "").trim(),
      };
      if (info.maKhoa) courseByKey.set(info.maKhoa.toUpperCase(), info);
      if (info.tenKhoa) courseByKey.set(info.tenKhoa.toUpperCase(), info);
    }

    let addedCount = 0;
    let updatedCount = 0;
    let skippedMotoCount = 0;

    const cleanSchedule = targetExamDate
      ? toIsoYmd(targetExamDate, true) || targetExamDate.trim()
      : "";

    for (const st of students) {
      const cleanCccd = normalizeCccd12(st.cccd);
      if (!cleanCccd) continue;

      const pair = resolveCourseCodePair(st.ma_khoa || st.khoa, st.ten_khoa);
      const matchedCourse =
        courseByKey.get(pair.maKhoa.toUpperCase()) ||
        courseByKey.get(pair.tenKhoa.toUpperCase());

      const finalMaKhoa = (matchedCourse?.maKhoa || pair.maKhoa || "").trim();
      const finalTenKhoa = (
        pair.tenKhoa ||
        matchedCourse?.tenKhoa ||
        finalMaKhoa
      ).trim();
      const finalHang = String(st.hang || matchedCourse?.hang || "").trim();
      const finalSchool = String(
        st.school || matchedCourse?.trungTam || "Đại Phát"
      ).trim();

      if (isMotoGraduationClass(finalHang, finalMaKhoa)) {
        skippedMotoCount++;
        continue;
      }

      const rowExamDate = st.exam_date
        ? toIsoYmd(String(st.exam_date), true) || String(st.exam_date).trim()
        : cleanSchedule;

      const maDk = String(st.ma_dk || st.maDk || "").trim();
      const sttGoc = String(st.stt_goc || "").trim();
      const diaChi = String(st.dia_chi || "").trim();
      const hangGplxDaCo = String(st.hang_gplx_da_co || "").trim();
      const nguoiPhuTrach = String(st.nguoi_phu_trach || "").trim();
      const soHopDong = String(st.so_hop_dong || "").trim();
      const ngayKyHd = String(st.ngay_ky_hd || "").trim();
      const soTlhd = String(st.so_tlhd || "").trim();
      const ngayKyTlhd = String(st.ngay_ky_tlhd || "").trim();

      const checkRes = await pool
        .request()
        .input("cccd", sql.VarChar(30), cleanCccd)
        .query(
          `SELECT TOP 1 id, exam_date, kq_final FROM graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccd`
        );

      if (checkRes.recordset.length > 0) {
        const prev = checkRes.recordset[0];
        const prevDate = String(prev.exam_date || "").trim();
        const shouldResetScores =
          isRetake || (Boolean(rowExamDate) && rowExamDate !== prevDate);

        const updReq = pool.request();
        updReq.input("cccd", sql.VarChar(30), cleanCccd);
        updReq.input("stt", sql.VarChar(20), String(st.stt || ""));
        updReq.input("stt_goc", sql.VarChar(20), sttGoc);
        updReq.input("sbd", sql.VarChar(50), String(st.sbd || ""));
        updReq.input("name", sql.NVarChar(200), String(st.name || ""));
        updReq.input("dob", sql.VarChar(30), String(st.dob || ""));
        updReq.input("school", sql.NVarChar(100), finalSchool);
        updReq.input("hang", sql.VarChar(20), finalHang);
        updReq.input("exam_date", sql.VarChar(30), rowExamDate);
        updReq.input("is_retake", sql.Bit, isRetake ? 1 : 0);
        updReq.input("ma_dk", sql.NVarChar(80), maDk);
        updReq.input("ma_khoa", sql.NVarChar(80), finalMaKhoa);
        updReq.input("ten_khoa", sql.NVarChar(150), finalTenKhoa);
        updReq.input("dia_chi", sql.NVarChar(500), diaChi);
        updReq.input("hang_gplx_da_co", sql.NVarChar(50), hangGplxDaCo);
        updReq.input("nguoi_phu_trach", sql.NVarChar(200), nguoiPhuTrach);
        updReq.input("so_hop_dong", sql.NVarChar(100), soHopDong);
        updReq.input("ngay_ky_hd", sql.NVarChar(30), ngayKyHd);
        updReq.input("so_tlhd", sql.NVarChar(100), soTlhd);
        updReq.input("ngay_ky_tlhd", sql.NVarChar(30), ngayKyTlhd);

        await updReq.query(`
          UPDATE graduation_students 
          SET stt = COALESCE(NULLIF(@stt, ''), stt),
              stt_goc = COALESCE(NULLIF(@stt_goc, ''), stt_goc),
              sbd = COALESCE(NULLIF(@sbd, ''), sbd),
              name = COALESCE(NULLIF(@name, N''), name),
              dob = COALESCE(NULLIF(@dob, ''), dob),
              school = COALESCE(NULLIF(@school, N''), school),
              hang = COALESCE(NULLIF(@hang, ''), hang),
              ma_dk = COALESCE(NULLIF(@ma_dk, N''), ma_dk),
              ma_khoa = COALESCE(NULLIF(@ma_khoa, N''), ma_khoa),
              ten_khoa = COALESCE(NULLIF(@ten_khoa, N''), ten_khoa),
              dia_chi = COALESCE(NULLIF(@dia_chi, N''), dia_chi),
              hang_gplx_da_co = COALESCE(NULLIF(@hang_gplx_da_co, N''), hang_gplx_da_co),
              nguoi_phu_trach = COALESCE(NULLIF(@nguoi_phu_trach, N''), nguoi_phu_trach),
              so_hop_dong = COALESCE(NULLIF(@so_hop_dong, N''), so_hop_dong),
              ngay_ky_hd = COALESCE(NULLIF(@ngay_ky_hd, N''), ngay_ky_hd),
              so_tlhd = COALESCE(NULLIF(@so_tlhd, N''), so_tlhd),
              ngay_ky_tlhd = COALESCE(NULLIF(@ngay_ky_tlhd, N''), ngay_ky_tlhd),
              exam_date = ${isRetake ? "@exam_date" : "CASE WHEN @exam_date <> '' THEN @exam_date ELSE exam_date END"},
              is_retake = @is_retake,
              ${
                isRetake
                  ? "has_5_pdf_lt = 1, has_file_dat = 1, has_file_mp = 1, has_xang_dau = 1, file_completion_date = COALESCE(NULLIF(file_completion_date, ''), CONVERT(VARCHAR(10), GETDATE(), 120)),"
                  : ""
              }
              ${
                shouldResetScores
                  ? "diem_luat = NULL, diem_mo_phong = NULL, diem_hinh = NULL, diem_duong = NULL, kq_final = N'',"
                  : ""
              }
              updated_at = GETDATE()
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);
        updatedCount++;
      } else {
        const insReq = pool.request();
        insReq.input("cccd", sql.VarChar(30), cleanCccd);
        insReq.input("stt", sql.VarChar(20), String(st.stt || ""));
        insReq.input("stt_goc", sql.VarChar(20), sttGoc);
        insReq.input("sbd", sql.VarChar(50), String(st.sbd || ""));
        insReq.input("name", sql.NVarChar(200), String(st.name || ""));
        insReq.input("dob", sql.VarChar(30), String(st.dob || ""));
        insReq.input("school", sql.NVarChar(100), finalSchool);
        insReq.input("hang", sql.VarChar(20), finalHang);
        insReq.input("exam_date", sql.VarChar(30), rowExamDate);
        insReq.input("is_retake", sql.Bit, isRetake ? 1 : 0);
        insReq.input("ma_dk", sql.NVarChar(80), maDk);
        insReq.input("ma_khoa", sql.NVarChar(80), finalMaKhoa);
        insReq.input("ten_khoa", sql.NVarChar(150), finalTenKhoa);
        insReq.input("dia_chi", sql.NVarChar(500), diaChi);
        insReq.input("hang_gplx_da_co", sql.NVarChar(50), hangGplxDaCo);
        insReq.input("nguoi_phu_trach", sql.NVarChar(200), nguoiPhuTrach);
        insReq.input("so_hop_dong", sql.NVarChar(100), soHopDong);
        insReq.input("ngay_ky_hd", sql.NVarChar(30), ngayKyHd);
        insReq.input("so_tlhd", sql.NVarChar(100), soTlhd);
        insReq.input("ngay_ky_tlhd", sql.NVarChar(30), ngayKyTlhd);
        const autoTrueForRetakeOrMoto = isRetake ? 1 : 0;

        await insReq.query(`
          INSERT INTO graduation_students (
            cccd, stt, stt_goc, sbd, name, dob, school, hang, exam_date, is_retake,
            ma_dk, ma_khoa, ten_khoa, dia_chi, hang_gplx_da_co, nguoi_phu_trach,
            so_hop_dong, ngay_ky_hd, so_tlhd, ngay_ky_tlhd,
            has_5_pdf_lt, has_file_dat, has_file_mp, has_xang_dau, file_completion_date
          )
          VALUES (
            @cccd, @stt, NULLIF(@stt_goc, ''), @sbd, @name, @dob, @school, @hang, @exam_date, @is_retake,
            NULLIF(@ma_dk, N''), NULLIF(@ma_khoa, N''), NULLIF(@ten_khoa, N''), NULLIF(@dia_chi, N''), NULLIF(@hang_gplx_da_co, N''), NULLIF(@nguoi_phu_trach, N''),
            NULLIF(@so_hop_dong, N''), NULLIF(@ngay_ky_hd, N''), NULLIF(@so_tlhd, N''), NULLIF(@ngay_ky_tlhd, N''),
            ${autoTrueForRetakeOrMoto}, ${autoTrueForRetakeOrMoto}, ${autoTrueForRetakeOrMoto}, ${autoTrueForRetakeOrMoto},
            ${isRetake ? "CONVERT(VARCHAR(10), GETDATE(), 120)" : "NULL"}
          )
        `);
        addedCount++;
      }

      // Đồng bộ 2 chiều sang App_TrainingCard_StudentMap & App_HocVien_V2 để tìm ảnh NAS + hiển thị đầy đủ trên Hồ sơ/Thẻ
      await syncGraduationStudentToDpSystem(dpPool, {
        cccd: cleanCccd,
        sttNum: parseInt(String(st.sbd || st.stt || "0"), 10) || 0,
        maDk,
        hoTen: String(st.name || ""),
        dob: String(st.dob || ""),
        diaChi,
        hang: finalHang,
        maKhoa: finalMaKhoa,
        tenKhoa: finalTenKhoa,
        school: finalSchool,
        nguoiPhuTrach,
        soHopDong,
        ngayKyHd,
        soTlhd,
        ngayKyTlhd,
      });
    }

    if (cleanSchedule) {
      await resequenceGraduationExamDateSttInternal(pool, cleanSchedule, false);
    }

    revalidateGraduationPaths();
    const motoNotice =
      skippedMotoCount > 0
        ? ` (Đã bỏ qua ${skippedMotoCount} hồ sơ hạng Mô tô — Mô tô chuyển thẳng sang Sát hạch)`
        : "";
    return {
      success: true,
      message: `Đã xử lý danh sách Ô tô: Thêm mới ${addedCount}, Cập nhật ${updatedCount} học viên.${motoNotice}`,
    };
  } catch (error: any) {
    console.error("Lỗi khi thêm danh sách thi tốt nghiệp:", error);
    return { success: false, error: error.message };
  }
}

export async function updateEligibility(cccd: string, data: any) {
  try {
    await requireModulePermission("tot_nghiep");
    const pool = await getDbConnection("DP_SH_System");
    const cleanCccd = String(cccd || "").trim();
    const req = pool.request();
    req.input("cccd", sql.VarChar(30), cleanCccd);

    const updates: string[] = [];
    if (data.has_5_pdf_lt !== undefined) {
      req.input("has_5_pdf_lt", sql.Bit, data.has_5_pdf_lt ? 1 : 0);
      updates.push("has_5_pdf_lt = @has_5_pdf_lt");
    }
    if (data.has_file_dat !== undefined) {
      req.input("has_file_dat", sql.Bit, data.has_file_dat ? 1 : 0);
      updates.push("has_file_dat = @has_file_dat");
    }
    if (data.has_file_mp !== undefined) {
      req.input("has_file_mp", sql.Bit, data.has_file_mp ? 1 : 0);
      updates.push("has_file_mp = @has_file_mp");
    }
    if (data.has_xang_dau !== undefined) {
      req.input("has_xang_dau", sql.Bit, data.has_xang_dau ? 1 : 0);
      updates.push("has_xang_dau = @has_xang_dau");
    }
    if (data.files_data !== undefined) {
      req.input("files_data", sql.NVarChar, data.files_data);
      updates.push("files_data = @files_data");
    }

    if (updates.length === 0) return { success: true };

    updates.push("updated_at = GETDATE()");
    await req.query(
      `UPDATE graduation_students SET ${updates.join(", ")} WHERE LTRIM(RTRIM(cccd)) = @cccd`
    );

    // Tự động ghi nhận ngày hoàn tất hồ sơ khi đã tick đủ các mục
    await pool
      .request()
      .input("cccd", sql.VarChar(30), cleanCccd)
      .query(`
        UPDATE graduation_students
        SET file_completion_date = CASE
          WHEN ISNULL(has_5_pdf_lt, 0) = 1
           AND (UPPER(ISNULL(hang, '')) LIKE 'A%' OR (ISNULL(has_file_dat, 0) = 1 AND ISNULL(has_file_mp, 0) = 1 AND ISNULL(has_xang_dau, 0) = 1))
          THEN COALESCE(NULLIF(file_completion_date, ''), CONVERT(VARCHAR(10), GETDATE(), 120))
          ELSE file_completion_date
        END
        WHERE LTRIM(RTRIM(cccd)) = @cccd
      `);

    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật điều kiện:", error);
    return { success: false, error: error.message };
  }
}

export async function bulkMarkGraduationEligible(
  cccds: string[],
  eligible = true
) {
  try {
    await requireModulePermission("tot_nghiep");
    if (!cccds || cccds.length === 0) {
      return { success: false, error: "Chưa chọn học viên nào." };
    }
    const pool = await getDbConnection("DP_SH_System");
    const bitVal = eligible ? 1 : 0;

    for (const raw of cccds) {
      const cccd = String(raw || "").trim();
      if (!cccd) continue;
      await pool
        .request()
        .input("cccd", sql.VarChar(30), cccd)
        .query(`
          UPDATE graduation_students
          SET has_5_pdf_lt = ${bitVal},
              has_file_dat = ${bitVal},
              has_file_mp = ${bitVal},
              has_xang_dau = ${bitVal},
              file_completion_date = ${
                eligible ? "CONVERT(VARCHAR(10), GETDATE(), 120)" : "NULL"
              },
              updated_at = GETDATE()
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);
    }

    revalidateGraduationPaths();
    return { success: true, count: cccds.length };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

async function syncPassedStudentBackToDpSystem(cccd: string, examDate?: string) {
  try {
    const dpPool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const dmy = examDate ? toDmyDash(examDate, true) || examDate : toDmyDash(new Date().toISOString().slice(0, 10), true);
    await dpPool
      .request()
      .input("cccd", sql.NVarChar(30), cccd)
      .input("ngayDat", sql.NVarChar(30), dmy)
      .query(`
        UPDATE dbo.App_HocVien_V2
        SET NgayThiDat_TN = @ngayDat
        WHERE LTRIM(RTRIM(CCCD)) = @cccd
      `);
  } catch (err) {
    console.warn("[Graduation] Không thể cập nhật NgayThiDat_TN:", err);
  }
}

export async function updateScores(cccd: string, data: any) {
  try {
    await requireModulePermission("tot_nghiep");
    const pool = await getDbConnection("DP_SH_System");
    const cleanCccd = String(cccd || "").trim();

    const curRes = await pool
      .request()
      .input("cccd", sql.VarChar(30), cleanCccd)
      .query(
        `SELECT TOP 1 hang, exam_date FROM graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccd`
      );
    const cur = curRes.recordset[0] || {};

    // Nếu người chấm không chọn tay kq_final, tự động tính theo thang điểm chuẩn
    let finalOutcome =
      data.kq_final !== undefined ? String(data.kq_final || "").trim() : undefined;
    if (!finalOutcome) {
      const autoKq = evaluateAutoGraduationOutcome({
        hang: cur.hang,
        diem_luat: data.diem_luat,
        diem_mo_phong: data.diem_mo_phong,
        diem_hinh: data.diem_hinh,
        diem_duong: data.diem_duong,
      });
      if (autoKq) finalOutcome = autoKq;
    }

    const req = pool.request();
    req.input("cccd", sql.VarChar(30), cleanCccd);

    const updates: string[] = [];
    if (data.diem_luat !== undefined) {
      req.input("diem_luat", sql.VarChar(20), String(data.diem_luat ?? "").trim());
      updates.push("diem_luat = @diem_luat");
    }
    if (data.diem_mo_phong !== undefined) {
      req.input("diem_mo_phong", sql.VarChar(20), String(data.diem_mo_phong ?? "").trim());
      updates.push("diem_mo_phong = @diem_mo_phong");
    }
    if (data.diem_hinh !== undefined) {
      req.input("diem_hinh", sql.VarChar(20), String(data.diem_hinh ?? "").trim());
      updates.push("diem_hinh = @diem_hinh");
    }
    if (data.diem_duong !== undefined) {
      req.input("diem_duong", sql.VarChar(20), String(data.diem_duong ?? "").trim());
      updates.push("diem_duong = @diem_duong");
    }
    if (finalOutcome !== undefined) {
      req.input("kq_final", sql.NVarChar(30), finalOutcome);
      updates.push("kq_final = @kq_final");
    }

    if (updates.length === 0) return { success: true };

    updates.push("updated_at = GETDATE()");
    await req.query(
      `UPDATE graduation_students SET ${updates.join(", ")} WHERE LTRIM(RTRIM(cccd)) = @cccd`
    );

    if (finalOutcome === "ĐẠT") {
      await syncPassedStudentBackToDpSystem(cleanCccd, cur.exam_date);
      const { syncGraduationToTesting } = await import(
        "@/actions/testing/students.actions"
      );
      await syncGraduationToTesting().catch(() => null);
    }

    revalidateGraduationPaths();
    return { success: true, kq_final: finalOutcome };
  } catch (error: any) {
    console.error("Lỗi khi cập nhật điểm:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Import hàng loạt bảng điểm & kết quả thi Tốt nghiệp từ Excel
 */
export async function batchImportGraduationScores(
  rows: Array<{
    cccd: string;
    sbd?: string;
    diem_luat?: string;
    diem_mo_phong?: string;
    diem_hinh?: string;
    diem_duong?: string;
    kq_final?: string;
  }>
) {
  try {
    await requireModulePermission("tot_nghiep");
    if (!rows || rows.length === 0) {
      return { success: false, error: "File Excel không có dữ liệu điểm hợp lệ." };
    }

    const pool = await getDbConnection("DP_SH_System");
    let updated = 0;
    let passedCount = 0;

    for (const r of rows) {
      const cleanCccd = String(r.cccd || "").trim();
      if (!cleanCccd) continue;

      const curRes = await pool
        .request()
        .input("cccd", sql.VarChar(30), cleanCccd)
        .query(
          `SELECT TOP 1 hang, exam_date FROM graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccd`
        );
      if (curRes.recordset.length === 0) continue;
      const cur = curRes.recordset[0];

      let normalizedKq = String(r.kq_final || "").trim().toUpperCase();
      if (normalizedKq.includes("ĐẠT") || normalizedKq === "DAT") {
        normalizedKq = "ĐẠT";
      } else if (
        normalizedKq.includes("RỚT") ||
        normalizedKq.includes("TRƯỢT") ||
        normalizedKq.includes("KHÔNG")
      ) {
        normalizedKq = "RỚT";
      } else if (normalizedKq.includes("VẮNG") || normalizedKq === "VANG") {
        normalizedKq = "VẮNG";
      } else {
        normalizedKq = evaluateAutoGraduationOutcome({
          hang: cur.hang,
          diem_luat: r.diem_luat,
          diem_mo_phong: r.diem_mo_phong,
          diem_hinh: r.diem_hinh,
          diem_duong: r.diem_duong,
        });
      }

      await pool
        .request()
        .input("cccd", sql.VarChar(30), cleanCccd)
        .input("sbd", sql.VarChar(50), String(r.sbd || "").trim())
        .input("luat", sql.VarChar(20), String(r.diem_luat ?? "").trim())
        .input("mp", sql.VarChar(20), String(r.diem_mo_phong ?? "").trim())
        .input("hinh", sql.VarChar(20), String(r.diem_hinh ?? "").trim())
        .input("duong", sql.VarChar(20), String(r.diem_duong ?? "").trim())
        .input("kq", sql.NVarChar(30), normalizedKq)
        .query(`
          UPDATE graduation_students
          SET sbd = COALESCE(NULLIF(@sbd, ''), sbd),
              diem_luat = @luat,
              diem_mo_phong = @mp,
              diem_hinh = @hinh,
              diem_duong = @duong,
              kq_final = @kq,
              updated_at = GETDATE()
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);

      updated++;
      if (normalizedKq === "ĐẠT") {
        passedCount++;
        await syncPassedStudentBackToDpSystem(cleanCccd, cur.exam_date);
      }
    }

    if (passedCount > 0) {
      const { syncGraduationToTesting } = await import(
        "@/actions/testing/students.actions"
      );
      await syncGraduationToTesting().catch(() => null);
    }

    revalidateGraduationPaths();
    return {
      success: true,
      updated,
      passedCount,
      message: `Đã cập nhật điểm cho ${updated} học viên (${passedCount} HV Đạt đã tự động liên thông sang Sát hạch).`,
    };
  } catch (error: any) {
    console.error("Lỗi khi import bảng điểm TN:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Liên thông 1-click sau kỳ thi Tốt nghiệp:
 * - Học viên ĐẠT -> Đẩy sang bảng `students` của phân hệ Sát hạch (/exams/testing/eligibility)
 * - Học viên RỚT / VẮNG -> Đẩy vào Kho lưu trữ Vắng Rớt TN (/absent/graduation)
 */
export async function handoffGraduationResults(filterExamDate?: string) {
  try {
    await requireModulePermission("tot_nghiep");
    const pool = await getDbConnection("DP_SH_System");

    // 1. Đẩy các học viên ĐẠT sang Sát hạch (đếm chính xác số mới được đẩy sang)
    const shInsertRes = await pool.request().query(`
      INSERT INTO students (cccd, name, dob, school, hang)
      SELECT LTRIM(RTRIM(g.cccd)), g.name, g.dob, g.school, g.hang
      FROM graduation_students g
      LEFT JOIN students s ON LTRIM(RTRIM(g.cccd)) = LTRIM(RTRIM(s.cccd))
      WHERE (LTRIM(RTRIM(UPPER(g.kq_final))) = N'ĐẠT' OR LTRIM(RTRIM(UPPER(g.kq_final))) = 'DAT')
        AND s.cccd IS NULL
        AND g.cccd IS NOT NULL
        AND LTRIM(RTRIM(g.cccd)) <> ''
    `);
    const syncedToShCount = shInsertRes.rowsAffected?.[0] || 0;

    // 2. Đẩy các học viên RỚT / VẮNG chưa có trong Kho VR TN sang absent_records_inventory
    const existingVrRes = await pool
      .request()
      .query(
        `SELECT LTRIM(RTRIM(cccd)) AS cccd FROM absent_records_inventory WHERE type = 'TN' AND status = N'Đang lưu kho'`
      );
    const inStockSet = new Set<string>(
      existingVrRes.recordset.map((r: any) => String(r.cccd || "")).filter(Boolean)
    );

    const failReq = pool.request();
    let dateClause = "";
    if (filterExamDate) {
      failReq.input("examDate", sql.VarChar(30), filterExamDate);
      dateClause = "AND LTRIM(RTRIM(ISNULL(exam_date, ''))) = @examDate";
    }

    const failedRes = await failReq.query(`
      SELECT LTRIM(RTRIM(cccd)) AS cccd, sbd, name, hang, exam_date, kq_final
      FROM graduation_students
      WHERE kq_final IS NOT NULL
        AND (
          UPPER(kq_final) LIKE N'%RỚT%'
          OR UPPER(kq_final) LIKE N'%TRƯỢT%'
          OR UPPER(kq_final) LIKE N'%VẮNG%'
          OR UPPER(kq_final) LIKE N'%KHÔNG%'
        )
        ${dateClause}
      ORDER BY id DESC
    `);

    let syncedToVrCount = 0;
    const seen = new Set<string>();
    for (const r of failedRes.recordset) {
      const cccd = String(r.cccd || "").trim();
      if (!cccd || inStockSet.has(cccd) || seen.has(cccd)) continue;
      seen.add(cccd);

      const examSlash = r.exam_date ? toDmySlash(r.exam_date) : "";
      await pool
        .request()
        .input("cccd", sql.VarChar(20), cccd.slice(0, 20))
        .input("sbd", sql.VarChar(50), String(r.sbd || "").slice(0, 50))
        .input("name", sql.NVarChar(100), String(r.name || "").slice(0, 100))
        .input("hang", sql.VarChar(10), String(r.hang || "").slice(0, 10))
        .input("origDate", sql.VarChar(20), String(examSlash || "").slice(0, 20))
        .input("result", sql.NVarChar(50), String(r.kq_final || "Rớt TN").slice(0, 50))
        .query(`
          INSERT INTO absent_records_inventory
            (type, cccd, sbd, name, hang, original_exam_date, result, storage_location, gv, note, status)
          VALUES
            ('TN', @cccd, @sbd, @name, @hang, @origDate, @result, N'', N'', N'Đồng bộ tự động từ kỳ thi Tốt nghiệp', N'Đang lưu kho')
        `);
      syncedToVrCount++;
    }

    revalidateGraduationPaths();
    revalidatePath("/exams/testing/eligibility");
    revalidatePath("/absent/graduation");

    return {
      success: true,
      syncedToShCount,
      syncedToVrCount,
      message: `Liên thông hoàn tất: Đã chuyển mới ${syncedToShCount} HV Đạt sang Sát hạch và đưa ${syncedToVrCount} HV Rớt/Vắng vào Kho VR TN.`,
    };
  } catch (error: any) {
    console.error("Lỗi khi liên thông kết quả TN:", error);
    return { success: false, error: error.message };
  }
}

export async function assignExamDates(cccds: string[], examDate: string) {
  try {
    await requireModulePermission("tot_nghiep");
    const pool = await getDbConnection("DP_SH_System");
    const cleanDate = toIsoYmd(examDate, true) || examDate.trim();

    for (const rawCccd of cccds) {
      const cccd = String(rawCccd || "").trim();
      if (!cccd) continue;
      const req = pool.request();
      req.input("cccd", sql.VarChar(30), cccd);
      req.input("exam_date", sql.VarChar(30), cleanDate);
      await req.query(`
        UPDATE graduation_students 
        SET exam_date = @exam_date,
            kq_final = CASE WHEN UPPER(ISNULL(kq_final, N'')) = N'ĐẠT' THEN kq_final ELSE N'' END,
            updated_at = GETDATE()
        WHERE LTRIM(RTRIM(cccd)) = @cccd
      `);
    }

    await resequenceGraduationExamDateSttInternal(pool, cleanDate, false);
    revalidateGraduationPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi xếp lịch thi:", error);
    return { success: false, error: error.message };
  }
}

export async function unassignExamDate(cccd: string) {
  return bulkUnassignExamDates([cccd]);
}

export async function bulkUnassignExamDates(cccds: string[]) {
  try {
    await requireModulePermission("tot_nghiep");
    const pool = await getDbConnection("DP_SH_System");

    for (const rawCccd of cccds) {
      const cccd = String(rawCccd || "").trim();
      if (!cccd) continue;
      await pool
        .request()
        .input("cccd", sql.VarChar(30), cccd)
        .query(`
          UPDATE graduation_students 
          SET exam_date = NULL, stt = '', updated_at = GETDATE()
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);
    }

    revalidateGraduationPaths();
    return { success: true };
  } catch (error: any) {
    console.error("Lỗi khi hủy lịch thi:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Liên thông từ Check-in Tốt nghiệp sang Nhập điểm:
 * Tự động đánh dấu VẮNG cho các học viên Ô tô Đại Phát trong kỳ thi chưa có điểm/kết quả và KHÔNG Check-in.
 */
export async function markGraduationAbsentFromCheckin(examDate: string) {
  try {
    await requireModulePermission(["tot_nghiep", "checkin_tot_nghiep"]);
    const cleanDate = toIsoYmd(examDate, true) || String(examDate || "").trim();
    if (!cleanDate) {
      return {
        success: false,
        error: "Vui lòng chọn Ngày thi Tốt nghiệp cần đối soát Vắng.",
      };
    }

    const pool = await getDbConnection("DP_SH_System");
    const res = await pool
      .request()
      .input("ed", sql.VarChar(30), cleanDate)
      .query(`
        IF OBJECT_ID('dbo.graduation_checkin_records', 'U') IS NULL
        BEGIN
          SELECT 0 AS has_table;
        END
        ELSE
        BEGIN
          UPDATE g
          SET g.kq_final = N'VẮNG',
              g.updated_at = GETDATE()
          FROM dbo.graduation_students g
          LEFT JOIN dbo.graduation_checkin_records c
            ON c.exam_date = @ed
           AND LTRIM(RTRIM(c.cccd)) = LTRIM(RTRIM(g.cccd))
           AND ISNULL(c.checked_in, 0) = 1
          WHERE LTRIM(RTRIM(ISNULL(g.exam_date, ''))) = @ed
            AND c.cccd IS NULL
            AND ISNULL(LTRIM(RTRIM(g.kq_final)), N'') = N''
            AND ISNULL(LTRIM(RTRIM(g.diem_luat)), '') = ''
            AND ISNULL(LTRIM(RTRIM(g.diem_mo_phong)), '') = ''
            AND ISNULL(LTRIM(RTRIM(g.diem_hinh)), '') = ''
            AND ISNULL(LTRIM(RTRIM(g.diem_duong)), '') = '';
          SELECT @@ROWCOUNT AS affected;
        END
      `);

    const row0 = res.recordset?.[0] || {};
    if (row0.has_table === 0) {
      return {
        success: false,
        error:
          "Kỳ thi này chưa phát sinh dữ liệu Check-in Tốt nghiệp để đối soát Vắng.",
      };
    }

    const count = Number(row0.affected) || 0;
    revalidateGraduationPaths();
    return {
      success: true,
      count,
      message:
        count > 0
          ? `Đã tự động gán kết quả VẮNG cho ${count} học viên không Check-in trong kỳ thi ${toDmyDash(cleanDate) || cleanDate}.`
          : "Không có học viên nào cần gán VẮNG (tất cả HV chưa có điểm đều đã Check-in hoặc đã có kết quả).",
    };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
