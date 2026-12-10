"use server";

import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { getSession, requireModulePermission } from "@/lib/auth";
import { cleanCccd, isMotoTestingClass } from "@/lib/testing-logic";
import { toDmyDash } from "@/lib/date-utils";

export type LicenseStatus = "CHO_CAP" | "DA_VE_TT" | "DA_TRA_HV";

export interface LicenseStudentRow {
  cccd: string;
  sbd: string;
  name: string;
  dob: string;
  hang: string;
  isMoto: boolean;
  school: string;
  gv: string;
  examDate: string;
  passedExamDate: string;
  maKhoa: string;
  tenKhoa: string;
  maDk: string;
  sdt: string;
  daNop: number;
  conNo: number;
  licenseNumber: string;
  licenseStatus: LicenseStatus;
  licenseReceivedDate: string;
  licenseHandoverDate: string;
  licenseHandoverBy: string;
  licenseNote: string;
}

let licenseSchemaReady = false;

export async function ensureLicenseSchema(
  shPool?: sql.ConnectionPool,
  dpPool?: sql.ConnectionPool
) {
  if (licenseSchemaReady) return;
  const sPool = shPool || (await getDbConnection("DP_SH_System"));
  const dPool =
    dpPool ||
    (await getDbConnection(process.env.SQL_DATABASE || "dp_system"));

  await Promise.all([
    sPool.request().query(`
      IF COL_LENGTH('dbo.students', 'sh_status') IS NULL
        ALTER TABLE dbo.students ADD sh_status NVARCHAR(20) NULL;
      IF COL_LENGTH('dbo.students', 'passed_exam_date') IS NULL
        ALTER TABLE dbo.students ADD passed_exam_date NVARCHAR(20) NULL;
      IF COL_LENGTH('dbo.students', 'license_number') IS NULL
        ALTER TABLE dbo.students ADD license_number NVARCHAR(80) NULL;
      IF COL_LENGTH('dbo.students', 'license_status') IS NULL
        ALTER TABLE dbo.students ADD license_status NVARCHAR(30) NULL;
      IF COL_LENGTH('dbo.students', 'license_received_date') IS NULL
        ALTER TABLE dbo.students ADD license_received_date NVARCHAR(30) NULL;
      IF COL_LENGTH('dbo.students', 'license_handover_date') IS NULL
        ALTER TABLE dbo.students ADD license_handover_date NVARCHAR(30) NULL;
      IF COL_LENGTH('dbo.students', 'license_handover_by') IS NULL
        ALTER TABLE dbo.students ADD license_handover_by NVARCHAR(150) NULL;
      IF COL_LENGTH('dbo.students', 'license_note') IS NULL
        ALTER TABLE dbo.students ADD license_note NVARCHAR(500) NULL;
    `),
    dPool.request().query(`
      IF COL_LENGTH('dbo.App_HocVien_V2', 'TrangThaiCapBang') IS NULL
        ALTER TABLE dbo.App_HocVien_V2 ADD TrangThaiCapBang NVARCHAR(30) NULL;
      IF COL_LENGTH('dbo.App_HocVien_V2', 'NgayTraBang') IS NULL
        ALTER TABLE dbo.App_HocVien_V2 ADD NgayTraBang NVARCHAR(30) NULL;
    `),
  ]);

  licenseSchemaReady = true;
}

function normalizeLicenseStatus(
  rawStatus?: string | null,
  licenseNumber?: string | null,
  handoverDate?: string | null
): LicenseStatus {
  const s = String(rawStatus || "").trim().toUpperCase();
  if (s === "DA_TRA_HV" || Boolean(handoverDate && String(handoverDate).trim())) {
    return "DA_TRA_HV";
  }
  if (s === "DA_VE_TT" || Boolean(licenseNumber && String(licenseNumber).trim())) {
    return "DA_VE_TT";
  }
  return "CHO_CAP";
}

function todayDmyDash(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${now.getFullYear()}`;
}

export async function getLicenseIssuanceStudents(): Promise<{
  success: boolean;
  data: LicenseStudentRow[];
  canWrite: boolean;
  error?: string;
}> {
  try {
    const session = await requireModulePermission(["cap_bang", "sat_hach"]);
    // Kế toán xem & đối chiếu công nợ; Admin, Đào tạo, Khảo thí, Lưu trữ thao tác cập nhật/trả bằng
    const canWrite =
      session.role === "Admin" ||
      session.role === "Đào tạo" ||
      session.role === "Khảo thí" ||
      session.role === "Lưu trữ";

    const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
      /[^a-zA-Z0-9_]/g,
      ""
    );
    const [shPool, dpPool] = await Promise.all([
      getDbConnection("DP_SH_System"),
      getDbConnection(defaultDb),
    ]);
    await ensureLicenseSchema(shPool, dpPool);

    const res = await shPool.request().query(`
      SELECT
        LTRIM(RTRIM(ISNULL(s.cccd, ''))) AS cccd,
        ISNULL(s.sbd, '') AS sbd,
        ISNULL(NULLIF(LTRIM(RTRIM(s.name)), N''), ISNULL(hv.HoTen, N'')) AS name,
        ISNULL(NULLIF(LTRIM(RTRIM(s.dob)), ''), ISNULL(hv.NgaySinh, '')) AS dob,
        ISNULL(NULLIF(LTRIM(RTRIM(s.hang)), ''), ISNULL(hv.Hang, '')) AS hang,
        ISNULL(NULLIF(LTRIM(RTRIM(s.school)), N''), ISNULL(hv.TrungTam, N'Đại Phát')) AS school,
        ISNULL(NULLIF(LTRIM(RTRIM(s.gv)), N''), ISNULL(hv.GiaoVien, N'')) AS gv,
        ISNULL(s.exam_date, '') AS exam_date,
        ISNULL(NULLIF(LTRIM(RTRIM(s.passed_exam_date)), ''), ISNULL(s.exam_date, '')) AS passed_exam_date,
        ISNULL(hv.MaKhoa, N'') AS ma_khoa,
        ISNULL(hv.TenKhoa, N'') AS ten_khoa,
        ISNULL(NULLIF(LTRIM(RTRIM(s.ma_dk)), ''), ISNULL(hv.MaDK, '')) AS ma_dk,
        ISNULL(hv.SDT, N'') AS sdt,
        ISNULL(hv.DaNop, 0) AS da_nop,
        ISNULL(hv.ConNo, 0) AS con_no,
        COALESCE(NULLIF(LTRIM(RTRIM(s.license_number)), N''), NULLIF(LTRIM(RTRIM(hv.SoHieu_GPLX)), N''), N'') AS license_number,
        COALESCE(NULLIF(LTRIM(RTRIM(s.license_status)), N''), NULLIF(LTRIM(RTRIM(hv.TrangThaiCapBang)), N''), N'') AS license_status,
        ISNULL(s.license_received_date, N'') AS license_received_date,
        COALESCE(NULLIF(LTRIM(RTRIM(s.license_handover_date)), N''), NULLIF(LTRIM(RTRIM(hv.NgayTraBang)), N''), N'') AS license_handover_date,
        ISNULL(s.license_handover_by, N'') AS license_handover_by,
        ISNULL(s.license_note, N'') AS license_note
      FROM DP_SH_System.dbo.students s
      OUTER APPLY (
        SELECT TOP 1
          h.MaDK,
          h.HoTen,
          h.NgaySinh,
          h.SDT,
          h.GiaoVien,
          ISNULL(h.DaNop, 0) AS DaNop,
          ISNULL(h.ConNo, 0) AS ConNo,
          h.SoHieu_GPLX,
          h.TrangThaiCapBang,
          h.NgayTraBang,
          ISNULL(k.MaKhoa, h.MaKhoa) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), ISNULL(k.MaKhoa, h.MaKhoa)) AS TenKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), ISNULL(h.HangDangKy, N'')) AS Hang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), ISNULL(h.TrungTamDangKy, N'Đại Phát')) AS TrungTam
        FROM ${defaultDb}.dbo.App_HocVien_V2 h
        LEFT JOIN ${defaultDb}.dbo.App_Khoa k
          ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        WHERE LTRIM(RTRIM(h.CCCD)) = LTRIM(RTRIM(s.cccd))
        ORDER BY h.NgayNhap DESC, h.MaDK DESC
      ) hv
      WHERE LTRIM(RTRIM(ISNULL(s.cccd, ''))) <> ''
        AND (
          UPPER(LTRIM(RTRIM(ISNULL(s.sh_status, N'')))) = N'ĐẠT'
          OR (s.passed_exam_date IS NOT NULL AND LTRIM(RTRIM(s.passed_exam_date)) <> '')
          OR UPPER(LTRIM(RTRIM(ISNULL(s.kq_final, N'')))) IN (N'ĐẠT', N'DAT', N'ĐẬU', N'DAU')
        )
      ORDER BY ISNULL(NULLIF(LTRIM(RTRIM(s.passed_exam_date)), ''), ISNULL(s.exam_date, '')) DESC, s.name ASC
    `);

    const rows: LicenseStudentRow[] = res.recordset.map((r: any) => {
      const licNum = String(r.license_number || "").trim();
      const handoverDate = r.license_handover_date
        ? toDmyDash(String(r.license_handover_date), true)
        : "";
      const receivedDate = r.license_received_date
        ? toDmyDash(String(r.license_received_date), true)
        : "";
      const hang = String(r.hang || "").trim();
      return {
        cccd: String(r.cccd || "").trim(),
        sbd: String(r.sbd || "").trim(),
        name: String(r.name || "").trim(),
        dob: r.dob ? toDmyDash(String(r.dob), true) : "",
        hang,
        isMoto: isMotoTestingClass(hang),
        school: String(r.school || "Đại Phát").trim(),
        gv: String(r.gv || "").trim(),
        examDate: r.exam_date ? toDmyDash(String(r.exam_date), true) : "",
        passedExamDate: r.passed_exam_date
          ? toDmyDash(String(r.passed_exam_date), true)
          : "",
        maKhoa: String(r.ma_khoa || "").trim(),
        tenKhoa: String(r.ten_khoa || r.ma_khoa || "").trim(),
        maDk: String(r.ma_dk || "").trim(),
        sdt: String(r.sdt || "").trim(),
        daNop: Number(r.da_nop) || 0,
        conNo: Math.max(0, Number(r.con_no) || 0),
        licenseNumber: licNum,
        licenseStatus: normalizeLicenseStatus(
          r.license_status,
          licNum,
          handoverDate
        ),
        licenseReceivedDate: receivedDate,
        licenseHandoverDate: handoverDate,
        licenseHandoverBy: String(r.license_handover_by || "").trim(),
        licenseNote: String(r.license_note || "").trim(),
      };
    });

    return { success: true, data: rows, canWrite };
  } catch (error: any) {
    console.error("Error getLicenseIssuanceStudents:", error);
    return {
      success: false,
      data: [],
      canWrite: false,
      error: error.message || "Không thể tải danh sách cấp bằng GPLX.",
    };
  }
}

async function assertLicenseWritePermission() {
  const session = await requireModulePermission(["cap_bang", "sat_hach"]);
  if (session.role === "Kế toán") {
    throw new Error(
      "Phòng Kế toán chỉ xem và đối chiếu công nợ trên danh sách Cấp bằng GPLX."
    );
  }
  return session;
}

export async function updateStudentLicenseRecord(params: {
  cccd: string;
  licenseNumber?: string;
  licenseStatus: LicenseStatus;
  licenseReceivedDate?: string;
  licenseHandoverDate?: string;
  licenseHandoverBy?: string;
  licenseNote?: string;
  confirmDebtOverride?: boolean;
}) {
  try {
    const session = await assertLicenseWritePermission();
    const cccd = cleanCccd(params.cccd);
    if (!cccd) {
      return { success: false, error: "Số CCCD học viên không hợp lệ." };
    }

    const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
      /[^a-zA-Z0-9_]/g,
      ""
    );
    const [shPool, dpPool] = await Promise.all([
      getDbConnection("DP_SH_System"),
      getDbConnection(defaultDb),
    ]);
    await ensureLicenseSchema(shPool, dpPool);

    // Kiểm tra công nợ học phí trước khi chuyển sang Đã phát bằng cho học viên
    if (params.licenseStatus === "DA_TRA_HV" && !params.confirmDebtOverride) {
      const debtCheck = await dpPool
        .request()
        .input("cccd", sql.NVarChar(30), cccd)
        .query(`
          SELECT TOP 1 HoTen, ISNULL(ConNo, 0) AS ConNo
          FROM dbo.App_HocVien_V2
          WHERE LTRIM(RTRIM(CCCD)) = @cccd
          ORDER BY NgayNhap DESC
        `);
      const debt = Number(debtCheck.recordset[0]?.ConNo) || 0;
      if (debt > 0) {
        return {
          success: false,
          requiresDebtConfirm: true,
          debtAmount: debt,
          error: `Học viên còn nợ ${new Intl.NumberFormat("vi-VN").format(
            debt
          )}đ trên hệ thống. Vui lòng kiểm tra với Kế toán hoặc xác nhận ghi đè bàn giao.`,
        };
      }
    }

    const staffLabel =
      (params.licenseHandoverBy || "").trim() ||
      session.fullName ||
      session.username;
    const licNum = (params.licenseNumber || "").trim();
    const recDate =
      params.licenseReceivedDate?.trim()
        ? toDmyDash(params.licenseReceivedDate.trim(), true)
        : params.licenseStatus !== "CHO_CAP"
          ? todayDmyDash()
          : "";
    const handDate =
      params.licenseStatus === "DA_TRA_HV"
        ? params.licenseHandoverDate?.trim()
          ? toDmyDash(params.licenseHandoverDate.trim(), true)
          : todayDmyDash()
        : "";
    const handBy = params.licenseStatus === "DA_TRA_HV" ? staffLabel : "";
    const note = (params.licenseNote || "").trim();

    await shPool
      .request()
      .input("cccd", sql.VarChar(25), cccd)
      .input("licNum", sql.NVarChar(80), licNum || null)
      .input("status", sql.NVarChar(30), params.licenseStatus)
      .input("recDate", sql.NVarChar(30), recDate || null)
      .input("handDate", sql.NVarChar(30), handDate || null)
      .input("handBy", sql.NVarChar(150), handBy || null)
      .input("note", sql.NVarChar(500), note || null)
      .query(`
        UPDATE dbo.students
        SET license_number = COALESCE(@licNum, license_number),
            license_status = @status,
            license_received_date = @recDate,
            license_handover_date = @handDate,
            license_handover_by = @handBy,
            license_note = @note
        WHERE LTRIM(RTRIM(cccd)) = @cccd
      `);

    // Đồng bộ ngược sang App_HocVien_V2 để trang Theo dõi Học viên (/students) hiển thị tức thời
    await dpPool
      .request()
      .input("cccd", sql.NVarChar(30), cccd)
      .input("licNum", sql.NVarChar(80), licNum || null)
      .input("status", sql.NVarChar(30), params.licenseStatus)
      .input("handDate", sql.NVarChar(30), handDate || null)
      .query(`
        UPDATE dbo.App_HocVien_V2
        SET SoHieu_GPLX = COALESCE(@licNum, SoHieu_GPLX),
            TrangThaiCapBang = @status,
            NgayTraBang = @handDate
        WHERE LTRIM(RTRIM(CCCD)) = @cccd
      `);

    revalidatePath("/exams/testing/licenses");
    revalidatePath("/students");
    return { success: true };
  } catch (error: any) {
    console.error("Error updateStudentLicenseRecord:", error);
    return { success: false, error: error.message };
  }
}

export async function bulkUpdateLicenseStatus(params: {
  cccds: string[];
  licenseStatus: LicenseStatus;
  dateValue?: string;
  handoverBy?: string;
  confirmDebtOverride?: boolean;
}) {
  try {
    const session = await assertLicenseWritePermission();
    const cleanList = Array.from(
      new Set((params.cccds || []).map((c) => cleanCccd(c)).filter(Boolean))
    );
    if (cleanList.length === 0) {
      return { success: false, error: "Chưa chọn học viên nào." };
    }

    const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
      /[^a-zA-Z0-9_]/g,
      ""
    );
    const [shPool, dpPool] = await Promise.all([
      getDbConnection("DP_SH_System"),
      getDbConnection(defaultDb),
    ]);
    await ensureLicenseSchema(shPool, dpPool);

    const effectiveDate = params.dateValue?.trim()
      ? toDmyDash(params.dateValue.trim(), true)
      : todayDmyDash();
    const staffLabel =
      (params.handoverBy || "").trim() || session.fullName || session.username;

    let updated = 0;
    let skippedDebt = 0;

    for (const cccd of cleanList) {
      if (params.licenseStatus === "DA_TRA_HV" && !params.confirmDebtOverride) {
        const debtRes = await dpPool
          .request()
          .input("cccd", sql.NVarChar(30), cccd)
          .query(`
            SELECT TOP 1 ISNULL(ConNo, 0) AS ConNo
            FROM dbo.App_HocVien_V2
            WHERE LTRIM(RTRIM(CCCD)) = @cccd
            ORDER BY NgayNhap DESC
          `);
        if ((Number(debtRes.recordset[0]?.ConNo) || 0) > 0) {
          skippedDebt++;
          continue;
        }
      }

      if (params.licenseStatus === "DA_VE_TT") {
        await shPool
          .request()
          .input("cccd", sql.VarChar(25), cccd)
          .input("recDate", sql.NVarChar(30), effectiveDate)
          .query(`
            UPDATE dbo.students
            SET license_status = N'DA_VE_TT',
                license_received_date = COALESCE(NULLIF(license_received_date, N''), @recDate)
            WHERE LTRIM(RTRIM(cccd)) = @cccd
          `);
        await dpPool
          .request()
          .input("cccd", sql.NVarChar(30), cccd)
          .query(`
            UPDATE dbo.App_HocVien_V2
            SET TrangThaiCapBang = N'DA_VE_TT'
            WHERE LTRIM(RTRIM(CCCD)) = @cccd
          `);
      } else if (params.licenseStatus === "DA_TRA_HV") {
        await shPool
          .request()
          .input("cccd", sql.VarChar(25), cccd)
          .input("handDate", sql.NVarChar(30), effectiveDate)
          .input("handBy", sql.NVarChar(150), staffLabel)
          .query(`
            UPDATE dbo.students
            SET license_status = N'DA_TRA_HV',
                license_received_date = COALESCE(NULLIF(license_received_date, N''), @handDate),
                license_handover_date = @handDate,
                license_handover_by = @handBy
            WHERE LTRIM(RTRIM(cccd)) = @cccd
          `);
        await dpPool
          .request()
          .input("cccd", sql.NVarChar(30), cccd)
          .input("handDate", sql.NVarChar(30), effectiveDate)
          .query(`
            UPDATE dbo.App_HocVien_V2
            SET TrangThaiCapBang = N'DA_TRA_HV',
                NgayTraBang = @handDate
            WHERE LTRIM(RTRIM(CCCD)) = @cccd
          `);
      } else {
        await shPool
          .request()
          .input("cccd", sql.VarChar(25), cccd)
          .query(`
            UPDATE dbo.students
            SET license_status = N'CHO_CAP',
                license_handover_date = NULL,
                license_handover_by = NULL
            WHERE LTRIM(RTRIM(cccd)) = @cccd
          `);
        await dpPool
          .request()
          .input("cccd", sql.NVarChar(30), cccd)
          .query(`
            UPDATE dbo.App_HocVien_V2
            SET TrangThaiCapBang = N'CHO_CAP',
                NgayTraBang = NULL
            WHERE LTRIM(RTRIM(CCCD)) = @cccd
          `);
      }
      updated++;
    }

    revalidatePath("/exams/testing/licenses");
    revalidatePath("/students");
    return {
      success: true,
      updated,
      skippedDebt,
      message:
        skippedDebt > 0
          ? `Đã cập nhật ${updated} học viên (tạm bỏ qua ${skippedDebt} học viên đang còn nợ học phí — cần kiểm tra riêng).`
          : `Đã cập nhật trạng thái cấp bằng cho ${updated} học viên.`,
    };
  } catch (error: any) {
    console.error("Error bulkUpdateLicenseStatus:", error);
    return { success: false, error: error.message };
  }
}

export async function importLicenseNumbersBatch(
  rows: Array<{ cccd: string; licenseNumber: string; receivedDate?: string }>
) {
  try {
    await assertLicenseWritePermission();
    if (!rows || rows.length === 0) {
      return {
        success: false,
        error: "File không có dòng dữ liệu CCCD và Số GPLX hợp lệ.",
      };
    }

    const defaultDb = (process.env.SQL_DATABASE || "dp_system").replace(
      /[^a-zA-Z0-9_]/g,
      ""
    );
    const [shPool, dpPool] = await Promise.all([
      getDbConnection("DP_SH_System"),
      getDbConnection(defaultDb),
    ]);
    await ensureLicenseSchema(shPool, dpPool);

    const defDate = todayDmyDash();
    let matched = 0;

    for (const item of rows) {
      const cccd = cleanCccd(item.cccd);
      const lic = String(item.licenseNumber || "").trim();
      if (!cccd || !lic) continue;
      const recDate = item.receivedDate?.trim()
        ? toDmyDash(item.receivedDate.trim(), true)
        : defDate;

      const r = await shPool
        .request()
        .input("cccd", sql.VarChar(25), cccd)
        .input("lic", sql.NVarChar(80), lic)
        .input("recDate", sql.NVarChar(30), recDate)
        .query(`
          UPDATE dbo.students
          SET license_number = @lic,
              license_received_date = COALESCE(NULLIF(license_received_date, N''), @recDate),
              license_status = CASE
                WHEN license_status = N'DA_TRA_HV' THEN N'DA_TRA_HV'
                ELSE N'DA_VE_TT'
              END
          WHERE LTRIM(RTRIM(cccd)) = @cccd
        `);

      await dpPool
        .request()
        .input("cccd", sql.NVarChar(30), cccd)
        .input("lic", sql.NVarChar(80), lic)
        .query(`
          UPDATE dbo.App_HocVien_V2
          SET SoHieu_GPLX = @lic,
              TrangThaiCapBang = CASE
                WHEN TrangThaiCapBang = N'DA_TRA_HV' THEN N'DA_TRA_HV'
                ELSE N'DA_VE_TT'
              END
          WHERE LTRIM(RTRIM(CCCD)) = @cccd
        `);

      if ((r.rowsAffected?.[0] || 0) > 0) matched++;
    }

    revalidatePath("/exams/testing/licenses");
    revalidatePath("/students");
    return {
      success: true,
      matched,
      message: `Đã cập nhật Số GPLX & chuyển trạng thái 'Bằng đã về TT' cho ${matched} học viên.`,
    };
  } catch (error: any) {
    console.error("Error importLicenseNumbersBatch:", error);
    return { success: false, error: error.message };
  }
}
