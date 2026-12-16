"use server";

import fs from "fs";
import path from "path";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { getSession, requireAuth, requireModulePermission } from "@/lib/auth";
import {
  isTienThanhOtoScopedRole,
  TIEN_THANH_CENTER_NAME,
} from "@/lib/permissions";
import {
  assertTienThanhOtoCourseOwnership,
  assertTienThanhOtoStudentOwnership,
} from "@/lib/rbac-server";
import { revalidatePath } from "next/cache";
import { toDmyDash } from "@/lib/date-utils";

function formatDmy(val: any): string {
  if (!val) return "";
  return toDmyDash(val, true);
}

async function ensureRecordsColumns(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF COL_LENGTH('App_HocVien_V2', 'DiaChi') IS NULL
      ALTER TABLE App_HocVien_V2 ADD DiaChi NVARCHAR(500) NULL;
    IF COL_LENGTH('App_HocVien_V2', 'DatParsedJson') IS NULL
      ALTER TABLE App_HocVien_V2 ADD DatParsedJson NVARCHAR(MAX) NULL;
  `);
}

export interface DecisionCourseOption {
  maKhoa: string;
  tenKhoa: string;
  hang: string;
  khaiGiang: string;
  beGiang: string;
  siSo: number;
}

/**
 * Lấy danh sách đầy đủ khóa học cho Quyết định khóa (kết hợp App_Khoa & App_HocVien_V2, loại bỏ HANG_CHO)
 */
export async function getDecisionCourses(): Promise<DecisionCourseOption[]> {
  try {
    await requireModulePermission(["so_sach", "dao_tao", "theo_doi_so_sach"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const res = await pool.request().query(`
      WITH AllCourseCodes AS (
        SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa FROM App_Khoa WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) != N'' AND LTRIM(RTRIM(MaKhoa)) != N'HANG_CHO'
        UNION
        SELECT DISTINCT LTRIM(RTRIM(MaKhoa)) AS MaKhoa FROM App_HocVien_V2 WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) != N'' AND LTRIM(RTRIM(MaKhoa)) != N'HANG_CHO'
      )
      SELECT
        c.MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), c.MaKhoa) AS TenKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), N'') AS Hang,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayHoc)), N''), ISNULL(k.NgayKhaiGiang, N'')) AS KhaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(k.NgayBeGiang, N'')) AS BeGiang,
        (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = c.MaKhoa) AS SiSo
      FROM AllCourseCodes c
      LEFT JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = c.MaKhoa
      LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = c.MaKhoa
      ORDER BY c.MaKhoa DESC
    `);

    return res.recordset.map((r) => ({
      maKhoa: r.MaKhoa,
      tenKhoa: r.TenKhoa || r.MaKhoa,
      hang: r.Hang || "",
      khaiGiang: formatDmy(r.KhaiGiang),
      beGiang: formatDmy(r.BeGiang),
      siSo: Number(r.SiSo) || 0,
    }));
  } catch (err) {
    console.error("Error getDecisionCourses:", err);
    return [];
  }
}

/**
 * Lấy đầy đủ thông tin khóa học, phân công Giáo viên, Xe tập lái và file Giáo án đã lưu cho Mô tô / Ô tô
 */
export async function getLessonPlanCourseMeta(
  maKhoa: string,
  mode: "MOTO" | "OTO"
) {
  try {
    const session = await requireAuth();
    const isTienThanhOnly = isTienThanhOtoScopedRole(session.role);
    if (isTienThanhOnly) {
      if (mode !== "OTO") {
        throw new Error("Tài khoản Tiến Thành (Ô tô) chỉ được truy cập Giáo án Ô tô.");
      }
      await assertTienThanhOtoCourseOwnership(maKhoa);
    } else {
      await requireModulePermission(["so_sach", "dao_tao"]);
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureRecordsColumns(pool);

    const [khoaRes, assignedGvRes, assignedXeRes, allCarsRes] =
      await Promise.all([
        pool
          .request()
          .input("MaKhoa", sql.NVarChar, maKhoa)
          .query(`
            SELECT TOP 1
              k.*,
              ISNULL(d.NgayHoc, N'') AS DcNgayHoc,
              ISNULL(d.NgayKt, N'') AS DcNgayKt,
              ISNULL(d.LtBD, N'') AS LtBD,
              ISNULL(d.LtKT, N'') AS LtKT,
              ISNULL(d.ShBD, N'') AS ShBD,
              ISNULL(d.ShKT, N'') AS ShKT,
              ISNULL(d.DatBD, N'') AS DatBD,
              ISNULL(d.DatKT, N'') AS DatKT
            FROM App_Khoa k
            LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            WHERE LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
          `),
        pool
          .request()
          .input("MaKhoa", sql.NVarChar, maKhoa)
          .query(`
            SELECT g.HoTen
            FROM App_PhanCong_GV pg
            JOIN App_GiaoVien g ON LTRIM(RTRIM(pg.MaGV)) = CAST(g.Id AS NVARCHAR(50))
            WHERE LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
          `),
        pool
          .request()
          .input("MaKhoa", sql.NVarChar, maKhoa)
          .query(`
            SELECT LTRIM(RTRIM(BienSoXe)) AS BienSoXe
            FROM App_PhanCong_Xe
            WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
          `),
        pool.request().query(`
          SELECT DISTINCT LTRIM(RTRIM(BienSo)) AS BienSo, HangXe, HangDaoTao, ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') AS TrungTam
          FROM App_PhuongTien
          WHERE BienSo IS NOT NULL AND LTRIM(RTRIM(BienSo)) != N''
          ${isTienThanhOnly ? `AND ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') = N'${TIEN_THANH_CENTER_NAME}'` : ""}
          ORDER BY BienSo ASC
        `),
      ]);

    const k = khoaRes.recordset[0] || {};
    const safeCode = maKhoa.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const subFolder =
      mode === "MOTO"
        ? `Luu_Tru_Giao_an/Giao_an_Moto/${safeCode}`
        : `Luu_Tru_Giao_an/Giao_an_Oto/${safeCode}`;
    const localZipPath = path.join(
      process.cwd(),
      "public",
      "uploads",
      ...subFolder.split("/"),
      `${safeCode}.zip`
    );
    const hasSavedZip = fs.existsSync(localZipPath);
    const savedZipUrl = hasSavedZip
      ? `/api/files/${subFolder
          .split("/")
          .map(encodeURIComponent)
          .join("/")}/${encodeURIComponent(`${safeCode}.zip`)}`
      : null;

    return {
      tenKhoa: k.TenKhoa || maKhoa,
      khaiGiang: formatDmy(k.DcNgayHoc || k.NgayKhaiGiang),
      beGiang: formatDmy(k.DcNgayKt || k.NgayBeGiang),
      ngayThi: formatDmy(k.NgaySatHach || k.NgayTotNghiep),
      quyetDinh: k.SoQD || k.SoQuyetDinh || k.QuyetDinh || maKhoa,
      hang: k.Hang || "",
      ltBD: formatDmy(k.LtBD || k.DcNgayHoc || k.NgayKhaiGiang),
      ltKT: formatDmy(k.LtKT),
      shBD: formatDmy(k.ShBD),
      shKT: formatDmy(k.ShKT),
      datBD: formatDmy(k.DatBD),
      datKT: formatDmy(k.DatKT || k.DcNgayKt || k.NgayBeGiang),
      assignedTeachers: assignedGvRes.recordset.map((r) => r.HoTen).filter(Boolean),
      assignedCars: assignedXeRes.recordset.map((r) => r.BienSoXe).filter(Boolean),
      allCars: allCarsRes.recordset.map((r) => r.BienSo).filter(Boolean),
      savedZipUrl,
    };
  } catch (err) {
    console.error("Error getLessonPlanCourseMeta:", err);
    return null;
  }
}

/**
 * Lưu mốc thời gian 3 chặng (Lý thuyết, Sa hình, Đường trường DAT) của Giáo án Ô tô vào App_DieuChinh_Khoa
 */
export async function saveOtoCourseStages(params: {
  maKhoa: string;
  ltBD: string;
  ltKT: string;
  shBD: string;
  shKT: string;
  datBD: string;
  datKT: string;
}) {
  try {
    const session = await requireAuth();
    if (isTienThanhOtoScopedRole(session.role)) {
      await assertTienThanhOtoCourseOwnership(params.maKhoa);
    } else {
      await requireModulePermission(["so_sach", "dao_tao_khoa"]);
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const check = await pool
      .request()
      .input("MaKhoa", sql.NVarChar, params.maKhoa)
      .query(
        "SELECT TOP 1 MaKhoa FROM App_DieuChinh_Khoa WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))"
      );

    const req = pool
      .request()
      .input("MaKhoa", sql.NVarChar, params.maKhoa.trim())
      .input("LtBD", sql.NVarChar, toDmyDash(params.ltBD, true))
      .input("LtKT", sql.NVarChar, toDmyDash(params.ltKT, true))
      .input("ShBD", sql.NVarChar, toDmyDash(params.shBD, true))
      .input("ShKT", sql.NVarChar, toDmyDash(params.shKT, true))
      .input("DatBD", sql.NVarChar, toDmyDash(params.datBD, true))
      .input("DatKT", sql.NVarChar, toDmyDash(params.datKT, true));

    if (check.recordset.length > 0) {
      await req.query(`
        UPDATE App_DieuChinh_Khoa
        SET LtBD = @LtBD, LtKT = @LtKT, ShBD = @ShBD, ShKT = @ShKT, DatBD = @DatBD, DatKT = @DatKT
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);
    } else {
      await req.query(`
        INSERT INTO App_DieuChinh_Khoa (MaKhoa, NgayHoc, NgayKt, LtBD, LtKT, ShBD, ShKT, DatBD, DatKT)
        VALUES (@MaKhoa, @LtBD, @DatKT, @LtBD, @LtKT, @ShBD, @ShKT, @DatBD, @DatKT)
      `);
    }

    revalidatePath("/lesson-plans/oto");
    revalidatePath("/courses");
    return { success: true };
  } catch (err: any) {
    console.error("Error saveOtoCourseStages:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Lưu và đọc dữ liệu phiên DAT đã phân tích của từng học viên (không bị mất khi F5 trang)
 */
export async function saveStudentDatSessions(maDK: string, datRecord: any) {
  try {
    const session = await requireAuth();
    if (isTienThanhOtoScopedRole(session.role)) {
      await assertTienThanhOtoStudentOwnership(maDK);
    } else {
      await requireModulePermission(["so_sach", "dao_tao_khoa", "dao_tao"]);
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureRecordsColumns(pool);
    await pool
      .request()
      .input("MaDK", sql.NVarChar, maDK)
      .input("Json", sql.NVarChar(sql.MAX), JSON.stringify(datRecord || {}))
      .query(`UPDATE App_HocVien_V2 SET DatParsedJson = @Json WHERE MaDK = @MaDK`);
    return { success: true };
  } catch (err: any) {
    console.error("Error saveStudentDatSessions:", err);
    return { success: false, error: err.message };
  }
}

export async function getCourseStudentsWithDat(maKhoa: string) {
  try {
    const session = await requireAuth();
    if (isTienThanhOtoScopedRole(session.role)) {
      await assertTienThanhOtoCourseOwnership(maKhoa);
    } else {
      await requireModulePermission(["so_sach", "dao_tao", "tra_cuu_hoc_vien"]);
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureRecordsColumns(pool);
    const res = await pool
      .request()
      .input("MaKhoa", sql.NVarChar, maKhoa)
      .query(`
        SELECT MaDK, HoTen, NgaySinh, CCCD, SDT, ISNULL(DiaChi, N'') AS DiaChi, GiaoVien, DT_DAT, DatParsedJson
        FROM App_HocVien_V2
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        ORDER BY HoTen ASC
      `);
    return res.recordset;
  } catch (err) {
    console.error("Error getCourseStudentsWithDat:", err);
    return [];
  }
}

/**
 * Ghi nhận Nhật ký in ấn / xuất biểu mẫu kèm tên người dùng đăng nhập thực tế
 */
export async function recordPrintLog(params: {
  entityType: "STUDENT" | "COURSE";
  entityId: string;
  docType: string;
  docName: string;
}) {
  try {
    const session = await getSession();
    const actor =
      session?.fullName || session?.username || "Quản trị viên";
    const pool = await getDbConnection("DP_SH_System");
    await pool
      .request()
      .input("entityType", sql.VarChar(50), params.entityType)
      .input("entityId", sql.NVarChar(100), params.entityId)
      .input("docType", sql.VarChar(50), params.docType)
      .input("docName", sql.NVarChar(255), params.docName)
      .input("printedBy", sql.NVarChar(150), actor)
      .query(`
        INSERT INTO print_logs (entity_type, entity_id, document_type, document_name, printed_by, printed_at)
        VALUES (@entityType, @entityId, @docType, @docName, @printedBy, GETDATE())
      `);
  } catch (err) {
    console.error("Error recordPrintLog:", err);
  }
}

/**
 * Dữ liệu tổng hợp cho Tab 1 của Quản lý Sổ Sách: Tiến độ hồ sơ sổ sách theo từng Khóa học
 */
export async function getLogbookCourseOverview() {
  try {
    const courses = await getDecisionCourses();
    const poolSh = await getDbConnection("DP_SH_System");
    const poolDp = await getDbConnection(process.env.SQL_DATABASE || "dp_system");

    const printedRes = await poolSh.request().query(`
      SELECT DISTINCT entity_id AS CCCD
      FROM print_logs
      WHERE entity_type = 'STUDENT' AND document_type = 'HOP_DONG'
    `);
    const printedCccdSet = new Set<string>(
      printedRes.recordset.map((r) => String(r.CCCD || "").trim()).filter(Boolean)
    );

    const hvRes = await poolDp.request().query(`
      SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, LTRIM(RTRIM(CCCD)) AS CCCD
      FROM App_HocVien_V2
      WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) != N'' AND LTRIM(RTRIM(MaKhoa)) != N'HANG_CHO'
    `);

    const contractCountByCourse = new Map<string, number>();
    for (const row of hvRes.recordset) {
      if (row.CCCD && printedCccdSet.has(row.CCCD)) {
        contractCountByCourse.set(
          row.MaKhoa,
          (contractCountByCourse.get(row.MaKhoa) || 0) + 1
        );
      }
    }

    const uploadsRoot = path.join(process.cwd(), "public", "uploads");

    return courses.map((c) => {
      const safeCode = c.maKhoa.replace(/[^a-zA-Z0-9.\-_]/g, "_");
      const qdDir = path.join(uploadsRoot, "Quyet_dinh", safeCode);
      let decisionsCount = 0;
      if (fs.existsSync(qdDir)) {
        try {
          decisionsCount = fs
            .readdirSync(qdDir)
            .filter((n) => !n.startsWith(".")).length;
        } catch {
          decisionsCount = 0;
        }
      }

      const isMoto =
        c.hang.toUpperCase().startsWith("A") ||
        /\bA1?\b/i.test(c.maKhoa);
      const zipPath = path.join(
        uploadsRoot,
        "Luu_Tru_Giao_an",
        isMoto ? "Giao_an_Moto" : "Giao_an_Oto",
        safeCode,
        `${safeCode}.zip`
      );
      const hasLessonPlan = fs.existsSync(zipPath);

      return {
        ...c,
        isMoto,
        decisionsCount,
        hasLessonPlan,
        contractsPrinted: contractCountByCourse.get(c.maKhoa) || 0,
      };
    });
  } catch (err) {
    console.error("Error getLogbookCourseOverview:", err);
    return [];
  }
}
