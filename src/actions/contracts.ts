"use server";

import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";

export async function getCoursesForContracts() {
  try {
    await requireModulePermission(["so_sach", "tuyen_sinh", "dao_tao"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const result = await pool.request().query(`
      WITH AllCourseCodes AS (
        SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa FROM App_Khoa WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) != N'' AND LTRIM(RTRIM(MaKhoa)) != N'HANG_CHO'
        UNION
        SELECT DISTINCT LTRIM(RTRIM(MaKhoa)) AS MaKhoa FROM App_HocVien_V2 WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) != N'' AND LTRIM(RTRIM(MaKhoa)) != N'HANG_CHO'
      )
      SELECT
        c.MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(a.Hang)), N''), N'B') AS HangXe,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), a.NgayKhaiGiang) AS KhaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), N''), a.NgayBeGiang) AS BeGiang,
        (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = c.MaKhoa) AS SiSo
      FROM AllCourseCodes c
      LEFT JOIN App_Khoa a ON LTRIM(RTRIM(a.MaKhoa)) = c.MaKhoa
      LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = c.MaKhoa
      ORDER BY c.MaKhoa DESC
    `);

    return result.recordset;
  } catch (err) {
    console.error("Error fetching courses for contracts:", err);
    return [];
  }
}

export async function getStudentsByCourse(maKhoa: string) {
  try {
    await requireModulePermission(["so_sach", "tuyen_sinh", "dao_tao"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool.request().query(`
      IF COL_LENGTH('App_HocVien_V2', 'DiaChi') IS NULL
        ALTER TABLE App_HocVien_V2 ADD DiaChi NVARCHAR(500) NULL;
    `);

    const result = await pool
      .request()
      .input("MaKhoa", sql.NVarChar, maKhoa)
      .query(`
        SELECT 
          MaDK,
          HoTen,
          NgaySinh,
          CCCD,
          SDT,
          ISNULL(DiaChi, N'') AS DiaChi,
          ISNULL(TienThu, 0) AS HocPhi,
          N'' AS HoSoDaThu,
          MaKhoa
        FROM App_HocVien_V2
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        ORDER BY HoTen ASC
      `);

    const students = result.recordset;
    if (students.length === 0) return [];

    // Lấy trạng thái đã in (HOP_DONG, PHIEU_THU, THANH_LY) từ DP_SH_System.dbo.print_logs
    const printedMap = new Map<string, string[]>();
    try {
      const shPool = await getDbConnection("DP_SH_System");
      const logsRes = await shPool.request().query(`
        SELECT DISTINCT LTRIM(RTRIM(entity_id)) AS CCCD, document_type
        FROM print_logs
        WHERE entity_type = 'STUDENT'
      `);
      for (const row of logsRes.recordset) {
        if (!row.CCCD) continue;
        const arr = printedMap.get(row.CCCD) || [];
        if (!arr.includes(row.document_type)) arr.push(row.document_type);
        printedMap.set(row.CCCD, arr);
      }
    } catch (logErr) {
      console.warn("Could not read print_logs:", logErr);
    }

    return students.map((s) => ({
      ...s,
      printedDocs: printedMap.get(String(s.CCCD || "").trim()) || [],
    }));
  } catch (err) {
    console.error("Error fetching students by course:", err);
    return [];
  }
}

export async function updateContractStudentInfo(params: {
  maDK: string;
  sdt: string;
  diaChi: string;
  hocPhi: number;
}) {
  try {
    await requireModulePermission(["so_sach", "tuyen_sinh"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool.request().query(`
      IF COL_LENGTH('App_HocVien_V2', 'DiaChi') IS NULL
        ALTER TABLE App_HocVien_V2 ADD DiaChi NVARCHAR(500) NULL;
    `);

    await pool
      .request()
      .input("MaDK", sql.NVarChar, params.maDK)
      .input("SDT", sql.NVarChar(50), (params.sdt || "").trim())
      .input("DiaChi", sql.NVarChar(500), (params.diaChi || "").trim())
      .input("TienThu", sql.Float, Number(params.hocPhi) || 0)
      .query(`
        UPDATE App_HocVien_V2
        SET SDT = @SDT,
            DiaChi = @DiaChi,
            TienThu = @TienThu
        WHERE MaDK = @MaDK
      `);

    return { success: true };
  } catch (err: any) {
    console.error("Error updateContractStudentInfo:", err);
    return { success: false, error: err.message };
  }
}
