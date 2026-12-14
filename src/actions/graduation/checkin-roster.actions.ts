"use server";

import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";
import { toDmyDash, toIsoYmd } from "@/lib/date-utils";
import {
  isMotoGraduationClass,
  isTienThanhGraduationCenter,
} from "@/lib/graduation-logic";
import { ensureGraduationStudentColumns } from "@/lib/graduation-student-schema";
import { resequenceGraduationExamDateSttInternal } from "@/actions/graduation/graduation.actions";
import {
  ensureGraduationCheckinSchema,
  standardizeGradCccd,
} from "@/lib/graduation-checkin-live";
import { broadcastGraduationCheckinUpdate } from "@/lib/graduation-checkin-events-bus";
import type { GraduationCandidateType } from "@/lib/graduation-checkin-types";

export interface CheckinRosterCourseOption {
  maKhoa: string;
  tenKhoa: string;
  hang: string;
}

export interface CheckinRosterSearchCandidate {
  cccd: string;
  name: string;
  dob: string;
  hang: string;
  maKhoa: string;
  tenKhoa: string;
  maDk: string;
  gv: string;
  currentExamDate: string;
  currentExamDateDisplay: string;
  alreadyInTargetDate: boolean;
  candidateType: GraduationCandidateType;
  source: "GRADUATION" | "ADMISSIONS";
}

function revalidateAllGradCheckinPaths() {
  revalidatePath("/exams/graduation/checkin");
  revalidatePath("/exams/graduation/checkin/scanner");
  revalidatePath("/exams/graduation/checkin/roster");
  revalidatePath("/exams/graduation/students");
  revalidatePath("/exams/graduation/eligibility");
  revalidatePath("/exams/graduation/minutes");
}

function parseChipCccdQr(raw: string): {
  cccd: string;
  name: string;
  dob: string;
} | null {
  const clean = String(raw || "").trim();
  if (!clean.includes("|")) return null;
  const parts = clean.split("|").map((x) => x.trim());
  const cccd = standardizeGradCccd(parts[0] || "");
  if (cccd.length < 9) return null;

  // Format CCCD chip QR VN: 079...|CMND|HoTen|ddMMyyyy|GioiTinh|DiaChi|NgayCap
  const name = parts[2] || "";
  let dob = "";
  const rawDob = (parts[3] || "").replace(/\D/g, "");
  if (rawDob.length === 8) {
    dob = `${rawDob.slice(0, 2)}-${rawDob.slice(2, 4)}-${rawDob.slice(4, 8)}`;
  }
  return { cccd, name, dob };
}

export async function getDaiPhatOtoCoursesForRoster(): Promise<{
  success: boolean;
  courses: CheckinRosterCourseOption[];
}> {
  try {
    await requireModulePermission(["checkin_tot_nghiep", "tot_nghiep"]);
    const dpPool = await getDbConnection(
      process.env.SQL_DATABASE || "dp_system"
    );
    const res = await dpPool.request().query(`
      SELECT
        LTRIM(RTRIM(MaKhoa)) AS maKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(TenKhoa)), N''), LTRIM(RTRIM(MaKhoa))) AS tenKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(Hang)), N''), N'B') AS hang,
        ISNULL(NULLIF(LTRIM(RTRIM(TrungTam)), N''), N'Đại Phát') AS trungTam
      FROM dbo.App_Khoa
      WHERE MaKhoa IS NOT NULL
        AND LTRIM(RTRIM(MaKhoa)) <> N''
        AND LTRIM(RTRIM(MaKhoa)) <> N'HANG_CHO'
        AND LTRIM(RTRIM(MaKhoa)) <> N'79106K26B00XX'
        AND LTRIM(RTRIM(MaKhoa)) NOT LIKE N'79162%'
        AND UPPER(LTRIM(RTRIM(ISNULL(Hang, N'')))) NOT LIKE N'A%'
      ORDER BY Id DESC
    `);

    const courses: CheckinRosterCourseOption[] = res.recordset
      .filter(
        (r: any) =>
          !isMotoGraduationClass(r.hang, r.maKhoa) &&
          !isTienThanhGraduationCenter(r.trungTam, r.maKhoa)
      )
      .map((r: any) => ({
        maKhoa: String(r.maKhoa || "").trim(),
        tenKhoa: String(r.tenKhoa || "").trim(),
        hang: String(r.hang || "B").trim(),
      }));

    return { success: true, courses };
  } catch (err) {
    console.error("[CheckinRoster] getDaiPhatOtoCoursesForRoster error:", err);
    return { success: false, courses: [] };
  }
}

export async function searchCandidatesForCheckinRoster(
  rawQuery: string,
  examDate: string
): Promise<{
  success: boolean;
  candidates: CheckinRosterSearchCandidate[];
  parsedQr: { cccd: string; name: string; dob: string } | null;
  error?: string;
}> {
  try {
    await requireModulePermission(["checkin_tot_nghiep", "tot_nghiep"]);
    const parsedQr = parseChipCccdQr(rawQuery);
    const cleanQ = (parsedQr?.cccd || rawQuery || "").trim();
    const targetIso = toIsoYmd(examDate, true) || String(examDate || "").trim();
    if (!cleanQ || cleanQ.length < 2) {
      return { success: true, candidates: [], parsedQr };
    }

    const shPool = await ensureGraduationCheckinSchema();
    await ensureGraduationStudentColumns(shPool);
    const dpPool = await getDbConnection(
      process.env.SQL_DATABASE || "dp_system"
    );

    const likeQ = `%${cleanQ}%`;
    const [gradRes, admRes, vrRes] = await Promise.all([
      shPool
        .request()
        .input("q", sql.NVarChar(160), likeQ)
        .query(`
          SELECT TOP 20
            LTRIM(RTRIM(ISNULL(cccd, ''))) AS cccd,
            LTRIM(RTRIM(ISNULL(name, N''))) AS name,
            LTRIM(RTRIM(ISNULL(dob, ''))) AS dob,
            LTRIM(RTRIM(ISNULL(hang, 'B'))) AS hang,
            LTRIM(RTRIM(ISNULL(school, N'Đại Phát'))) AS school,
            LTRIM(RTRIM(ISNULL(ma_khoa, ''))) AS ma_khoa,
            LTRIM(RTRIM(ISNULL(ten_khoa, ''))) AS ten_khoa,
            LTRIM(RTRIM(ISNULL(ma_dk, ''))) AS ma_dk,
            LTRIM(RTRIM(ISNULL(nguoi_phu_trach, N''))) AS gv,
            LTRIM(RTRIM(ISNULL(exam_date, ''))) AS exam_date,
            ISNULL(is_retake, 0) AS is_retake,
            LTRIM(RTRIM(ISNULL(candidate_type, ''))) AS candidate_type,
            LTRIM(RTRIM(ISNULL(kq_final, N''))) AS kq_final
          FROM dbo.graduation_students
          WHERE cccd LIKE @q
             OR name LIKE @q
             OR ma_dk LIKE @q
             OR ma_khoa LIKE @q
             OR ten_khoa LIKE @q
          ORDER BY id DESC
        `),
      dpPool
        .request()
        .input("q", sql.NVarChar(160), likeQ)
        .query(`
          SELECT TOP 20
            LTRIM(RTRIM(ISNULL(h.CCCD, ''))) AS cccd,
            LTRIM(RTRIM(ISNULL(h.HoTen, N''))) AS name,
            LTRIM(RTRIM(ISNULL(h.NgaySinh, ''))) AS dob,
            ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), ISNULL(LTRIM(RTRIM(h.HangDangKy)), N'B')) AS hang,
            ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), ISNULL(NULLIF(LTRIM(RTRIM(h.TrungTamDangKy)), N''), N'Đại Phát')) AS school,
            LTRIM(RTRIM(ISNULL(k.MaKhoa, ISNULL(h.MaKhoa, N'')))) AS ma_khoa,
            ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(ISNULL(k.MaKhoa, ISNULL(h.MaKhoa, N''))))) AS ten_khoa,
            LTRIM(RTRIM(ISNULL(h.MaDK, N''))) AS ma_dk,
            LTRIM(RTRIM(ISNULL(h.GiaoVien, N''))) AS gv
          FROM dbo.App_HocVien_V2 h
          LEFT JOIN dbo.App_Khoa k
            ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
            OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          WHERE LTRIM(RTRIM(ISNULL(h.CCCD, ''))) <> ''
            AND (
              h.CCCD LIKE @q
              OR h.HoTen LIKE @q
              OR h.MaDK LIKE @q
              OR h.MaKhoa LIKE @q
            )
          ORDER BY h.NgayNhap DESC, h.MaDK DESC
        `),
      shPool
        .request()
        .query(`
          IF OBJECT_ID('dbo.absent_records_inventory', 'U') IS NOT NULL
            SELECT LTRIM(RTRIM(ISNULL(cccd, ''))) AS cccd,
                   LTRIM(RTRIM(ISNULL(result, N''))) AS result
            FROM dbo.absent_records_inventory
            WHERE type = 'TN'
            ORDER BY id DESC
          ELSE
            SELECT '' AS cccd, N'' AS result WHERE 1 = 0
        `)
        .catch(() => ({ recordset: [] as any[] })),
    ]);

    const vrByCccd = new Map<string, string>();
    for (const r of vrRes.recordset) {
      const std = standardizeGradCccd(r.cccd);
      if (std && !vrByCccd.has(std)) vrByCccd.set(std, String(r.result || ""));
    }

    const byCccd = new Map<string, CheckinRosterSearchCandidate>();

    for (const r of gradRes.recordset) {
      const hang = String(r.hang || "B").trim();
      const maKhoa = String(r.ma_khoa || "").trim();
      const school = String(r.school || "Đại Phát").trim();
      if (isMotoGraduationClass(hang, maKhoa)) continue;
      if (isTienThanhGraduationCenter(school, maKhoa)) continue;

      const cccd = standardizeGradCccd(r.cccd);
      if (!cccd) continue;

      const curIso = toIsoYmd(r.exam_date || "", true) || String(r.exam_date || "").trim();
      const expl = String(r.candidate_type || "").trim().toUpperCase();
      const vr = vrByCccd.get(cccd) || "";
      const kq = String(r.kq_final || "").toUpperCase();
      let candidateType: GraduationCandidateType = "NEW";
      if (expl === "NEW" || expl === "ABSENT" || expl === "FAILED") {
        candidateType = expl;
      } else if (r.is_retake) {
        candidateType = vr.toLowerCase().includes("vắng") || vr.toLowerCase().includes("vang") || kq.includes("VẮNG")
          ? "ABSENT"
          : "FAILED";
      }

      byCccd.set(cccd, {
        cccd,
        name: String(r.name || "").trim(),
        dob: toDmyDash(r.dob || "", true) || String(r.dob || ""),
        hang,
        maKhoa,
        tenKhoa: String(r.ten_khoa || maKhoa).trim(),
        maDk: String(r.ma_dk || "").trim(),
        gv: String(r.gv || "").trim(),
        currentExamDate: curIso,
        currentExamDateDisplay: curIso ? toDmyDash(curIso, true) || curIso : "",
        alreadyInTargetDate: Boolean(targetIso && curIso === targetIso),
        candidateType,
        source: "GRADUATION",
      });
    }

    for (const r of admRes.recordset) {
      const hang = String(r.hang || "B").trim();
      const maKhoa = String(r.ma_khoa || "").trim();
      const school = String(r.school || "Đại Phát").trim();
      if (isMotoGraduationClass(hang, maKhoa)) continue;
      if (isTienThanhGraduationCenter(school, maKhoa)) continue;

      const cccd = standardizeGradCccd(r.cccd);
      if (!cccd || byCccd.has(cccd)) continue;

      byCccd.set(cccd, {
        cccd,
        name: String(r.name || "").trim(),
        dob: toDmyDash(r.dob || "", true) || String(r.dob || ""),
        hang,
        maKhoa,
        tenKhoa: String(r.ten_khoa || maKhoa).trim(),
        maDk: String(r.ma_dk || "").trim(),
        gv: String(r.gv || "").trim(),
        currentExamDate: "",
        currentExamDateDisplay: "",
        alreadyInTargetDate: false,
        candidateType: "NEW",
        source: "ADMISSIONS",
      });
    }

    return {
      success: true,
      candidates: Array.from(byCccd.values()).slice(0, 25),
      parsedQr,
    };
  } catch (err: any) {
    return {
      success: false,
      candidates: [],
      parsedQr: null,
      error: err?.message || "Lỗi tìm kiếm học viên.",
    };
  }
}

export async function saveCheckinRosterStudent(input: {
  examDate: string;
  originalCccd?: string;
  cccd: string;
  stt?: number | null;
  name: string;
  dob?: string;
  hang: string;
  maKhoa?: string;
  tenKhoa?: string;
  maDk?: string;
  gv?: string;
  candidateType: GraduationCandidateType;
  markEligible?: boolean;
}) {
  try {
    const user = await requireModulePermission([
      "checkin_tot_nghiep",
      "tot_nghiep",
    ]);
    const actor = user?.fullName || user?.username || "Cán bộ Check-in TN";

    const examDateIso = toIsoYmd(input.examDate, true);
    if (!examDateIso) {
      return {
        success: false,
        error: "Vui lòng chọn Ngày thi Tốt nghiệp hợp lệ.",
      };
    }

    const cleanCccd = standardizeGradCccd(input.cccd);
    if (!cleanCccd || cleanCccd.length < 9) {
      return {
        success: false,
        error: "Số CCCD/CMND không hợp lệ (tối thiểu 9–12 chữ số).",
      };
    }

    const cleanName = String(input.name || "").trim();
    if (!cleanName) {
      return {
        success: false,
        error: "Vui lòng nhập Họ và tên học viên.",
      };
    }

    const cleanHang = String(input.hang || "B").trim();
    const cleanMaKhoa = String(input.maKhoa || "").trim();
    if (isMotoGraduationClass(cleanHang, cleanMaKhoa)) {
      return {
        success: false,
        error:
          "Danh sách Tốt nghiệp chỉ áp dụng cho học viên Ô tô của Trung tâm Đại Phát.",
      };
    }

    const shPool = await ensureGraduationCheckinSchema();
    await ensureGraduationStudentColumns(shPool);
    const dpPool = await getDbConnection(
      process.env.SQL_DATABASE || "dp_system"
    );

    // Tự động điền thông tin còn thiếu từ App_HocVien_V2 nếu có trong CSDL Tuyển sinh
    const hvRes = await dpPool
      .request()
      .input("cccd", sql.VarChar(30), cleanCccd)
      .input("maDk", sql.NVarChar(80), String(input.maDk || "").trim())
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(ISNULL(h.MaDK, N''))) AS MaDK,
          LTRIM(RTRIM(ISNULL(h.NgaySinh, ''))) AS NgaySinh,
          LTRIM(RTRIM(ISNULL(k.MaKhoa, ISNULL(h.MaKhoa, N'')))) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(ISNULL(k.MaKhoa, ISNULL(h.MaKhoa, N''))))) AS TenKhoa,
          LTRIM(RTRIM(ISNULL(h.GiaoVien, N''))) AS GiaoVien
        FROM dbo.App_HocVien_V2 h
        LEFT JOIN dbo.App_Khoa k
          ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        WHERE LTRIM(RTRIM(h.CCCD)) = @cccd
           OR (@maDk <> N'' AND LTRIM(RTRIM(h.MaDK)) = @maDk)
        ORDER BY h.NgayNhap DESC, h.MaDK DESC
      `)
      .catch(() => ({ recordset: [] as any[] }));

    const hv = hvRes.recordset[0];
    const cleanDobRaw = String(input.dob || hv?.NgaySinh || "").trim();
    const cleanDob = toDmyDash(cleanDobRaw, true) || cleanDobRaw;
    const finalMaDk = String(input.maDk || hv?.MaDK || "").trim();
    const finalMaKhoa = cleanMaKhoa || String(hv?.MaKhoa || "").trim();
    const finalTenKhoa = String(
      input.tenKhoa || hv?.TenKhoa || finalMaKhoa || ""
    ).trim();
    const finalGv = String(input.gv || hv?.GiaoVien || "").trim();

    if (isTienThanhGraduationCenter("Đại Phát", finalMaKhoa)) {
      return {
        success: false,
        error:
          "Khóa thuộc cơ sở Tiến Thành — không thuộc danh sách Tốt nghiệp Ô tô Đại Phát.",
      };
    }

    const candidateType: GraduationCandidateType =
      input.candidateType === "ABSENT" || input.candidateType === "FAILED"
        ? input.candidateType
        : "NEW";
    const isRetake = candidateType !== "NEW";
    const markEligible = input.markEligible !== false;

    // Đảm bảo có lịch thi TN trong exam_schedules để luôn hiện trong dropdown chọn kỳ thi
    const dmyDisplay = toDmyDash(examDateIso, true) || examDateIso;
    await shPool
      .request()
      .input("ed", sql.VarChar(20), examDateIso)
      .input("title", sql.NVarChar(200), `Kỳ thi Tốt nghiệp ${dmyDisplay}`)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM dbo.exam_schedules WHERE type = 'TN' AND exam_date = @ed)
          INSERT INTO dbo.exam_schedules (type, exam_date, title, location, student_count)
          VALUES ('TN', @ed, @title, N'Trung tâm Đại Phát', NULL);
      `)
      .catch(() => null);

    const requestedStt =
      input.stt && Number.isFinite(Number(input.stt)) && Number(input.stt) > 0
        ? Math.floor(Number(input.stt))
        : null;

    const originalCccd = input.originalCccd
      ? standardizeGradCccd(input.originalCccd) || input.originalCccd.trim()
      : "";

    if (originalCccd) {
      // SỬA HỌC VIÊN TRONG DANH SÁCH KỲ THI
      const curRes = await shPool
        .request()
        .input("orig", sql.VarChar(30), originalCccd)
        .query(
          `SELECT TOP 1 id, TRY_CAST(LTRIM(RTRIM(stt)) AS INT) AS cur_stt FROM dbo.graduation_students WHERE LTRIM(RTRIM(cccd)) = @orig`
        );

      if (curRes.recordset.length === 0) {
        return {
          success: false,
          error: `Không tìm thấy học viên CCCD ${originalCccd} để cập nhật.`,
        };
      }

      const curRow = curRes.recordset[0];
      if (cleanCccd !== originalCccd) {
        const dupRes = await shPool
          .request()
          .input("cccd", sql.VarChar(30), cleanCccd)
          .query(
            `SELECT TOP 1 id FROM dbo.graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccd`
          );
        if (dupRes.recordset.length > 0) {
          return {
            success: false,
            error: `Số CCCD mới (${cleanCccd}) đã tồn tại ở học viên khác trong hệ thống.`,
          };
        }
      }

      const currentSttNum = Number(curRow.cur_stt) || 0;
      let finalSttNum = requestedStt || currentSttNum;

      if (requestedStt && requestedStt !== currentSttNum) {
        // Nếu có học viên khác đang giữ STT đích thì hoán đổi 2 STT cho nhau
        const occupantRes = await shPool
          .request()
          .input("ed", sql.VarChar(20), examDateIso)
          .input("stt", sql.VarChar(20), String(requestedStt))
          .input("id", sql.Int, Number(curRow.id))
          .query(`
            SELECT TOP 1 id, LTRIM(RTRIM(cccd)) AS cccd
            FROM dbo.graduation_students
            WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) = @ed
              AND LTRIM(RTRIM(ISNULL(stt, ''))) = @stt
              AND id <> @id
          `);
        if (occupantRes.recordset.length > 0 && currentSttNum > 0) {
          const occ = occupantRes.recordset[0];
          await shPool
            .request()
            .input("id", sql.Int, Number(occ.id))
            .input("stt", sql.VarChar(20), String(currentSttNum))
            .query(`UPDATE dbo.graduation_students SET stt = @stt WHERE id = @id`);
          await shPool
            .request()
            .input("ed", sql.VarChar(20), examDateIso)
            .input("cccd", sql.VarChar(25), String(occ.cccd || ""))
            .input("stt", sql.Int, currentSttNum)
            .query(`
              UPDATE dbo.graduation_checkin_records
              SET stt = @stt, updated_at = GETDATE()
              WHERE exam_date = @ed AND cccd = @cccd
            `);
        }
        finalSttNum = requestedStt;
      }

      await shPool
        .request()
        .input("id", sql.Int, Number(curRow.id))
        .input("cccd", sql.VarChar(30), cleanCccd)
        .input("stt", sql.VarChar(20), finalSttNum > 0 ? String(finalSttNum) : "")
        .input("name", sql.NVarChar(200), cleanName)
        .input("dob", sql.VarChar(30), cleanDob)
        .input("hang", sql.VarChar(20), cleanHang)
        .input("ed", sql.VarChar(30), examDateIso)
        .input("maDk", sql.NVarChar(80), finalMaDk)
        .input("maKhoa", sql.NVarChar(80), finalMaKhoa)
        .input("tenKhoa", sql.NVarChar(150), finalTenKhoa)
        .input("gv", sql.NVarChar(200), finalGv)
        .input("isRetake", sql.Bit, isRetake ? 1 : 0)
        .input("candType", sql.VarChar(20), candidateType)
        .input("elig", sql.Bit, markEligible ? 1 : 0)
        .query(`
          UPDATE dbo.graduation_students
          SET cccd = @cccd,
              stt = CASE WHEN @stt <> '' THEN @stt ELSE stt END,
              name = @name,
              dob = @dob,
              hang = @hang,
              school = N'Đại Phát',
              exam_date = @ed,
              ma_dk = @maDk,
              ma_khoa = @maKhoa,
              ten_khoa = @tenKhoa,
              nguoi_phu_trach = @gv,
              is_retake = @isRetake,
              candidate_type = @candType,
              has_5_pdf_lt = CASE WHEN @elig = 1 THEN 1 ELSE has_5_pdf_lt END,
              has_file_dat = CASE WHEN @elig = 1 THEN 1 ELSE has_file_dat END,
              has_file_mp = CASE WHEN @elig = 1 THEN 1 ELSE has_file_mp END,
              has_xang_dau = CASE WHEN @elig = 1 THEN 1 ELSE has_xang_dau END,
              updated_at = GETDATE()
          WHERE id = @id
        `);

      // Đồng bộ bản ghi Check-in & Bill (nếu học viên đã quét trong ngày thi)
      await shPool
        .request()
        .input("ed", sql.VarChar(20), examDateIso)
        .input("origCccd", sql.VarChar(25), originalCccd)
        .input("newCccd", sql.VarChar(25), cleanCccd)
        .input("stt", sql.Int, finalSttNum > 0 ? finalSttNum : 0)
        .input("name", sql.NVarChar(160), cleanName.slice(0, 160))
        .input("dob", sql.VarChar(30), cleanDob)
        .input("hang", sql.VarChar(25), cleanHang)
        .input("maKhoa", sql.NVarChar(80), finalMaKhoa)
        .input("tenKhoa", sql.NVarChar(150), finalTenKhoa)
        .input("gv", sql.NVarChar(150), finalGv)
        .input("isRetake", sql.Bit, isRetake ? 1 : 0)
        .query(`
          UPDATE dbo.graduation_checkin_records
          SET cccd = @newCccd,
              stt = CASE WHEN @stt > 0 THEN @stt ELSE stt END,
              name = @name,
              dob = @dob,
              hang = @hang,
              ma_khoa = @maKhoa,
              ten_khoa = @tenKhoa,
              gv = @gv,
              is_retake = @isRetake,
              updated_at = GETDATE()
          WHERE exam_date = @ed AND LTRIM(RTRIM(cccd)) = @origCccd
        `);
    } else {
      // THÊM MỚI HOẶC ĐƯA HỌC VIÊN CÓ SẴN VÀO DANH SÁCH KỲ THI NGÀY NÀY
      const maxRes = await shPool
        .request()
        .input("ed", sql.VarChar(30), examDateIso)
        .query(`
          SELECT ISNULL(MAX(TRY_CAST(LTRIM(RTRIM(stt)) AS INT)), 0) AS max_stt
          FROM dbo.graduation_students
          WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) = @ed
        `);
      const nextStt = (Number(maxRes.recordset[0]?.max_stt) || 0) + 1;
      const targetSttNum = requestedStt || nextStt;

      const existRes = await shPool
        .request()
        .input("cccd", sql.VarChar(30), cleanCccd)
        .query(
          `SELECT TOP 1 id FROM dbo.graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccd`
        );

      // Nếu người dùng nhập STT đã có người khác giữ ở ngày thi này -> hoán đổi/đẩy người đó xuống cuối
      if (requestedStt) {
        const occRes = await shPool
          .request()
          .input("ed", sql.VarChar(20), examDateIso)
          .input("stt", sql.VarChar(20), String(requestedStt))
          .input("cccd", sql.VarChar(30), cleanCccd)
          .query(`
            SELECT TOP 1 id
            FROM dbo.graduation_students
            WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) = @ed
              AND LTRIM(RTRIM(ISNULL(stt, ''))) = @stt
              AND LTRIM(RTRIM(cccd)) <> @cccd
          `);
        if (occRes.recordset.length > 0) {
          await shPool
            .request()
            .input("id", sql.Int, Number(occRes.recordset[0].id))
            .input("stt", sql.VarChar(20), String(nextStt))
            .query(`UPDATE dbo.graduation_students SET stt = @stt WHERE id = @id`);
        }
      }

      if (existRes.recordset.length > 0) {
        await shPool
          .request()
          .input("id", sql.Int, Number(existRes.recordset[0].id))
          .input("stt", sql.VarChar(20), String(targetSttNum))
          .input("name", sql.NVarChar(200), cleanName)
          .input("dob", sql.VarChar(30), cleanDob)
          .input("hang", sql.VarChar(20), cleanHang)
          .input("ed", sql.VarChar(30), examDateIso)
          .input("maDk", sql.NVarChar(80), finalMaDk)
          .input("maKhoa", sql.NVarChar(80), finalMaKhoa)
          .input("tenKhoa", sql.NVarChar(150), finalTenKhoa)
          .input("gv", sql.NVarChar(200), finalGv)
          .input("isRetake", sql.Bit, isRetake ? 1 : 0)
          .input("candType", sql.VarChar(20), candidateType)
          .input("elig", sql.Bit, markEligible ? 1 : 0)
          .query(`
            UPDATE dbo.graduation_students
            SET stt = @stt,
                name = @name,
                dob = COALESCE(NULLIF(@dob, ''), dob),
                hang = @hang,
                school = N'Đại Phát',
                exam_date = @ed,
                ma_dk = COALESCE(NULLIF(@maDk, N''), ma_dk),
                ma_khoa = COALESCE(NULLIF(@maKhoa, N''), ma_khoa),
                ten_khoa = COALESCE(NULLIF(@tenKhoa, N''), ten_khoa),
                nguoi_phu_trach = COALESCE(NULLIF(@gv, N''), nguoi_phu_trach),
                is_retake = @isRetake,
                candidate_type = @candType,
                kq_final = CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(kq_final, N'')))) = N'ĐẠT' THEN kq_final ELSE N'' END,
                has_5_pdf_lt = CASE WHEN @elig = 1 THEN 1 ELSE has_5_pdf_lt END,
                has_file_dat = CASE WHEN @elig = 1 THEN 1 ELSE has_file_dat END,
                has_file_mp = CASE WHEN @elig = 1 THEN 1 ELSE has_file_mp END,
                has_xang_dau = CASE WHEN @elig = 1 THEN 1 ELSE has_xang_dau END,
                updated_at = GETDATE()
            WHERE id = @id
          `);
      } else {
        await shPool
          .request()
          .input("cccd", sql.VarChar(30), cleanCccd)
          .input("stt", sql.VarChar(20), String(targetSttNum))
          .input("name", sql.NVarChar(200), cleanName)
          .input("dob", sql.VarChar(30), cleanDob)
          .input("hang", sql.VarChar(20), cleanHang)
          .input("ed", sql.VarChar(30), examDateIso)
          .input("maDk", sql.NVarChar(80), finalMaDk)
          .input("maKhoa", sql.NVarChar(80), finalMaKhoa)
          .input("tenKhoa", sql.NVarChar(150), finalTenKhoa)
          .input("gv", sql.NVarChar(200), finalGv)
          .input("isRetake", sql.Bit, isRetake ? 1 : 0)
          .input("candType", sql.VarChar(20), candidateType)
          .input("elig", sql.Bit, markEligible ? 1 : 0)
          .query(`
            INSERT INTO dbo.graduation_students (
              cccd, stt, sbd, name, dob, school, hang, exam_date,
              ma_dk, ma_khoa, ten_khoa, nguoi_phu_trach,
              is_retake, candidate_type,
              has_5_pdf_lt, has_file_dat, has_file_mp, has_xang_dau
            )
            VALUES (
              @cccd, @stt, '', @name, @dob, N'Đại Phát', @hang, @ed,
              @maDk, @maKhoa, @tenKhoa, @gv,
              @isRetake, @candType,
              @elig, @elig, @elig, @elig
            )
          `);
      }
    }

    await resequenceGraduationExamDateSttInternal(shPool, examDateIso, false);

    await shPool
      .request()
      .input("ed", sql.VarChar(20), examDateIso)
      .input("cccd", sql.VarChar(25), cleanCccd)
      .input("name", sql.NVarChar(160), cleanName.slice(0, 160))
      .input("act", sql.VarChar(40), originalCccd ? "ROSTER_EDIT" : "ROSTER_ADD")
      .input(
        "det",
        sql.NVarChar(500),
        originalCccd
          ? `Điều chỉnh thông tin HV trong DS thi TN ${dmyDisplay} & đồng bộ 2 máy Check-in`
          : `Bổ sung HV vào DS thi TN ${dmyDisplay} & đồng bộ 2 máy Check-in`
      )
      .input("actor", sql.NVarChar(120), actor.slice(0, 120))
      .query(`
        INSERT INTO dbo.graduation_checkin_logs
          (exam_date, cccd, stt, student_name, action_type, detail, fee_delta, actor)
        VALUES
          (@ed, @cccd, 0, @name, @act, @det, 0, @actor)
      `)
      .catch(() => null);

    broadcastGraduationCheckinUpdate({
      examDateIso,
      action: "roster_sync",
      cccd: cleanCccd,
    });
    revalidateAllGradCheckinPaths();

    return {
      success: true,
      examDateIso,
      cccd: cleanCccd,
      message: originalCccd
        ? `Đã cập nhật thông tin "${cleanName}" và đồng bộ ngay sang 2 máy Check-in!`
        : `Đã thêm "${cleanName}" vào danh sách thi ngày ${dmyDisplay} và đồng bộ 2 máy Check-in!`,
    };
  } catch (err: any) {
    console.error("[CheckinRoster] saveCheckinRosterStudent error:", err);
    return {
      success: false,
      error: err?.message || "Không thể lưu thông tin học viên.",
    };
  }
}

export async function removeStudentsFromCheckinRoster(params: {
  examDate: string;
  cccds: string[];
  forceRemoveCheckedIn?: boolean;
}) {
  try {
    const user = await requireModulePermission([
      "checkin_tot_nghiep",
      "tot_nghiep",
    ]);
    const actor = user?.fullName || user?.username || "Cán bộ Check-in TN";

    const examDateIso = toIsoYmd(params.examDate, true);
    if (!examDateIso) {
      return { success: false, error: "Thiếu ngày thi Tốt nghiệp." };
    }

    const cleanCccds = Array.from(
      new Set(
        (params.cccds || [])
          .map((c) => standardizeGradCccd(c) || String(c || "").trim())
          .filter(Boolean)
      )
    );
    if (cleanCccds.length === 0) {
      return { success: false, error: "Chưa chọn học viên cần gỡ." };
    }

    const shPool = await ensureGraduationCheckinSchema();

    // Kiểm tra xem có học viên nào đã quét Check-in / in Bill trong ngày thi chưa
    let checkedInCount = 0;
    for (const c of cleanCccds) {
      const r = await shPool
        .request()
        .input("ed", sql.VarChar(20), examDateIso)
        .input("cccd", sql.VarChar(25), c)
        .query(`
          SELECT COUNT(*) AS cnt
          FROM dbo.graduation_checkin_records
          WHERE exam_date = @ed AND LTRIM(RTRIM(cccd)) = @cccd AND checked_in = 1
        `);
      if (Number(r.recordset[0]?.cnt) > 0) checkedInCount++;
    }

    if (checkedInCount > 0 && !params.forceRemoveCheckedIn) {
      return {
        success: false,
        requireConfirm: true,
        checkedInCount,
        message: `Có ${checkedInCount} học viên đã quét Check-in / in Biên lai trong ngày thi này. Bạn có chắc chắn muốn gỡ khỏi danh sách thi không?`,
      };
    }

    for (const c of cleanCccds) {
      await shPool
        .request()
        .input("cccd", sql.VarChar(30), c)
        .input("ed", sql.VarChar(30), examDateIso)
        .query(`
          UPDATE dbo.graduation_students
          SET exam_date = NULL, stt = '', updated_at = GETDATE()
          WHERE LTRIM(RTRIM(cccd)) = @cccd
            AND LTRIM(RTRIM(ISNULL(exam_date, ''))) = @ed
        `);

      if (params.forceRemoveCheckedIn) {
        await shPool
          .request()
          .input("ed", sql.VarChar(20), examDateIso)
          .input("cccd", sql.VarChar(25), c)
          .query(`
            DELETE FROM dbo.graduation_checkin_records
            WHERE exam_date = @ed AND LTRIM(RTRIM(cccd)) = @cccd
          `);
      }
    }

    await shPool
      .request()
      .input("ed", sql.VarChar(20), examDateIso)
      .input("cccd", sql.VarChar(25), cleanCccds[0])
      .input("name", sql.NVarChar(160), `${cleanCccds.length} học viên`)
      .input("act", sql.VarChar(40), "ROSTER_REMOVE")
      .input(
        "det",
        sql.NVarChar(500),
        `Gỡ ${cleanCccds.length} học viên khỏi DS thi TN & đồng bộ 2 máy Check-in`
      )
      .input("actor", sql.NVarChar(120), actor.slice(0, 120))
      .query(`
        INSERT INTO dbo.graduation_checkin_logs
          (exam_date, cccd, stt, student_name, action_type, detail, fee_delta, actor)
        VALUES
          (@ed, @cccd, 0, @name, @act, @det, 0, @actor)
      `)
      .catch(() => null);

    await resequenceGraduationExamDateSttInternal(shPool, examDateIso, false);
    broadcastGraduationCheckinUpdate({
      examDateIso,
      action: "roster_sync",
    });
    revalidateAllGradCheckinPaths();

    return {
      success: true,
      removed: cleanCccds.length,
      message: `Đã gỡ ${cleanCccds.length} học viên khỏi danh sách thi ngày ${toDmyDash(examDateIso) || examDateIso} và đồng bộ 2 máy Check-in.`,
    };
  } catch (err: any) {
    console.error("[CheckinRoster] removeStudentsFromCheckinRoster error:", err);
    return {
      success: false,
      error: err?.message || "Không thể gỡ học viên khỏi danh sách thi.",
    };
  }
}
