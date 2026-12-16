"use server";

import { getDbConnection } from "@/lib/db";
import { requireAuth, requireModulePermission } from "@/lib/auth";
import {
  isMotoLicenseHang,
  isTienThanhOtoScopedRole,
  TIEN_THANH_CENTER_NAME,
} from "@/lib/permissions";
import { assertTienThanhOtoStudentOwnership } from "@/lib/rbac-server";
import sql from "mssql";
import { toDmyDash } from "@/lib/date-utils";
import { ensureEInvoiceSchema } from "./invoices";

export type StudentFilterParams = {
  hangXe?: string;
  trungTam?: string;
  tinhTrang?: string;
  loaiTaiKhoanNhap?: string;
  hddtStatus?: string;
  search?: string;
  limit?: number;
};

export async function getStudentsList(filters: StudentFilterParams) {
  try {
    await requireModulePermission(["tra_cuu_hoc_vien", "dao_tao", "tuyen_sinh"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureEInvoiceSchema(pool);

    const request = pool.request();

    let query = `
      SELECT TOP (@Limit)
        h.MaDK as id,
        h.HoTen,
        h.NgaySinh,
        h.CCCD,
        h.SDT as SoDienThoai,
        h.NgayNhap,
        h.GiaoVien,
        h.DauMoi,
        h.NguoiNop,
        h.TienThu,
        h.HinhThucThu,
        h.DaNop,
        h.ConNo,
        h.NguoiNhap,
        h.LoaiTaiKhoanNhap,
        h.MaKhoa,
        h.GhiChu,
        CASE
          WHEN ISNULL(h.DaXuatHDDT, 0) = 1 OR inv.Id IS NOT NULL THEN 1
          ELSE 0
        END as DaXuatHDDT,
        inv.NgayXuat as InvNgayXuat,
        CAST(inv.SoTien AS FLOAT) as InvSoTien,
        CASE
          WHEN h.MaKhoa = N'HANG_CHO' THEN N'Hàng chờ (Chưa phân khóa)'
          ELSE ISNULL(k.TenKhoa, h.MaKhoa)
        END as TenKhoa,
        ISNULL(k.Hang, h.HangDangKy) as hangXe,
        ISNULL(k.TrungTam, ISNULL(h.TrungTamDangKy, N'Đại Phát')) as TrungTam,
        CASE
          WHEN h.MaKhoa = N'HANG_CHO' THEN N'Hàng chờ'
          ELSE ISNULL(k.TinhTrang, N'Chưa khai giảng')
        END as status
      FROM App_HocVien_V2 h
      LEFT JOIN App_Khoa k ON h.MaKhoa = k.MaKhoa
      OUTER APPLY (
        SELECT TOP 1 hd.Id, hd.NgayXuat, hd.SoTien
        FROM dbo.App_HoaDon_DienTu hd
        WHERE hd.CCCD = h.CCCD
          AND h.CCCD IS NOT NULL AND h.CCCD != N''
        ORDER BY hd.Id DESC
      ) inv
      WHERE 1=1
    `;

    request.input('Limit', sql.Int, filters.limit || 500);

    if (filters.hangXe && filters.hangXe !== 'All') {
      if (filters.hangXe === 'B1/B-TD') {
        query += ` AND ISNULL(k.Hang, h.HangDangKy) IN ('B1', 'BSTD', 'B-TD')`;
      } else if (filters.hangXe === 'B2/B-SS') {
        query += ` AND ISNULL(k.Hang, h.HangDangKy) IN ('B2', 'BSS', 'B-SS')`;
      } else {
        query += ` AND ISNULL(k.Hang, h.HangDangKy) = @HangXe`;
        request.input('HangXe', sql.NVarChar, filters.hangXe);
      }
    }

    if (filters.trungTam && filters.trungTam !== 'All') {
      query += ` AND ISNULL(k.TrungTam, ISNULL(h.TrungTamDangKy, N'Đại Phát')) = @TrungTam`;
      request.input('TrungTam', sql.NVarChar, filters.trungTam);
    }

    if (filters.tinhTrang && filters.tinhTrang !== 'All') {
      if (filters.tinhTrang === 'Hàng chờ') {
        query += ` AND LTRIM(RTRIM(h.MaKhoa)) = N'HANG_CHO'`;
      } else {
        query += ` AND LTRIM(RTRIM(h.MaKhoa)) != N'HANG_CHO' AND ISNULL(k.TinhTrang, N'Chưa khai giảng') = @TinhTrang`;
        request.input('TinhTrang', sql.NVarChar, filters.tinhTrang);
      }
    }

    if (filters.loaiTaiKhoanNhap && filters.loaiTaiKhoanNhap !== 'All') {
      query += ` AND h.LoaiTaiKhoanNhap = @LoaiTK`;
      request.input('LoaiTK', sql.NVarChar, filters.loaiTaiKhoanNhap);
    }

    if (filters.hddtStatus && filters.hddtStatus !== 'All') {
      if (filters.hddtStatus === 'YES') {
        query += ` AND (ISNULL(h.DaXuatHDDT, 0) = 1 OR inv.Id IS NOT NULL)`;
      } else if (filters.hddtStatus === 'NO') {
        query += ` AND ISNULL(h.DaXuatHDDT, 0) = 0 AND inv.Id IS NULL`;
      }
    }

    if (filters.search) {
      query += ` AND (h.HoTen LIKE '%' + @Search + '%' OR h.CCCD LIKE '%' + @Search + '%' OR h.NguoiNhap LIKE '%' + @Search + '%' OR h.GhiChu LIKE '%' + @Search + '%')`;
      request.input('Search', sql.NVarChar, filters.search);
    }

    query += ` ORDER BY h.NgayNhap DESC`;

    const result = await request.query(query);

    return result.recordset.map(r => ({
      id: r.id,
      hoTen: r.HoTen,
      ngaySinh: r.NgaySinh ? toDmyDash(r.NgaySinh, true) : '',
      cccd: r.CCCD,
      soDienThoai: r.SoDienThoai,
      ngayNhap: r.NgayNhap,
      giaoVien: r.GiaoVien,
      dauMoi: r.DauMoi,
      nguoiNop: r.NguoiNop,
      nguoiNhap: r.NguoiNhap || null,
      loaiTaiKhoanNhap: r.LoaiTaiKhoanNhap || null,
      tienThu: r.TienThu,
      hinhThucThu: r.HinhThucThu,
      daNop: r.DaNop,
      conNo: r.ConNo,
      maKhoa: r.MaKhoa,
      ghiChu: r.GhiChu || '',
      tenKhoa: r.TenKhoa,
      hangXe: r.hangXe,
      trungTam: r.TrungTam,
      status: r.status,
      daXuatHDDT: Boolean(r.DaXuatHDDT),
      hddtInfo: r.InvNgayXuat
        ? `Ngày xuất: ${toDmyDash(r.InvNgayXuat, true)} · ${new Intl.NumberFormat('vi-VN').format(Number(r.InvSoTien) || 0)}đ`
        : r.DaXuatHDDT
        ? 'Đã tick xuất HĐĐT'
        : null,
    }));
  } catch (error) {
    console.error("Error fetching students list:", error);
    return [];
  }
}

export type StudentData = {
  MaDK: string;
  HoTen: string;
  NgaySinh: string;
  CCCD: string;
  MaKhoa: string;
  DaXuatHDDT?: number | null;
  HDDT_Info?: string | null;

  // Progress columns
  KT_XangDau: string | null;
  DT_LT_PhapLuat: string | null;
  DT_LT_KyThuat: string | null;
  DT_LT_DaoDuc: string | null;
  DT_LT_CauTao: string | null;
  DT_LT_MoPhong: string | null;
  DT_Cabin: string | null;
  DT_DAT: string | null;

  SoHopDong_Oto: string | null;
  NgayKyHD_Oto: string | null;
  SoTLHD_Oto: string | null;
  NgayKyTLHD_Oto: string | null;
  NgayThiDat_TN: string | null;
  NgayThiDat_SH: string | null;
  SoHieu_GPLX: string | null;
  SoVaoSo_GPLX: string | null;
  SoQDCap_GPLX: string | null;

  // Moto columns
  HS_HopDong: number | null;
  HS_KyTen: number | null;
  HS_DiemDanhLT: number | null;
  SH_KetQua: string | null;
  TrangThaiCapBang?: string | null;
  NgayTraBang?: string | null;
};

export async function updateStudentField(maDK: string, field: string, value: any) {
  try {
    const session = await requireAuth();
    if (isTienThanhOtoScopedRole(session.role)) {
      if (field !== "DT_DAT") {
        throw new Error("Tài khoản Tiến Thành (Ô tô) chỉ được cập nhật tệp DAT trên Giáo án Ô tô.");
      }
      await assertTienThanhOtoStudentOwnership(maDK);
    } else if (field === "DaXuatHDDT") {
      await requireModulePermission(["hoa_don_dien_tu", "dao_tao_khoa"]);
    } else {
      await requireModulePermission("dao_tao_khoa");
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureEInvoiceSchema(pool);

    const validFields = [
      'KT_XangDau', 'DT_LT_PhapLuat', 'DT_LT_KyThuat', 'DT_LT_DaoDuc', 'DT_LT_CauTao', 'DT_LT_MoPhong', 'DT_Cabin', 'DT_DAT',
      'SoHopDong_Oto', 'NgayKyHD_Oto', 'SoTLHD_Oto', 'NgayKyTLHD_Oto',
      'NgayThiDat_TN', 'NgayThiDat_SH', 'SoHieu_GPLX', 'SoVaoSo_GPLX', 'SoQDCap_GPLX',
      'HS_HopDong', 'HS_KyTen', 'HS_DiemDanhLT', 'SH_KetQua', 'DaXuatHDDT'
    ];

    if (!validFields.includes(field)) {
      throw new Error("Invalid field");
    }

    const request = pool.request();
    request.input('maDK', sql.NVarChar, maDK);

    const dateFields = ['NgayKyHD_Oto', 'NgayKyTLHD_Oto', 'NgayThiDat_TN', 'NgayThiDat_SH'];

    if (field === 'DaXuatHDDT') {
      request.input('val', sql.Bit, Boolean(value && value !== '0' && value !== 0) ? 1 : 0);
    } else if (value === null || value === '') {
      request.input('val', sql.NVarChar, null);
    } else if (typeof value === 'number') {
      request.input('val', sql.Float, value);
    } else if (dateFields.includes(field)) {
      request.input('val', sql.NVarChar, toDmyDash(String(value)));
    } else {
      request.input('val', sql.NVarChar, String(value));
    }

    await request.query(`UPDATE App_HocVien_V2 SET ${field} = @val WHERE MaDK = @maDK`);

    const checkFields = ['KT_XangDau', 'DT_LT_PhapLuat', 'DT_LT_KyThuat', 'DT_LT_DaoDuc', 'DT_LT_CauTao', 'DT_LT_MoPhong', 'DT_Cabin', 'DT_DAT'];
    if (checkFields.includes(field)) {
      const studentReq = pool.request();
      studentReq.input('maDKCheck', sql.NVarChar, maDK);
      const studentRes = await studentReq.query(`
        SELECT h.CCCD, h.HoTen, h.NgaySinh, h.HangDangKy, h.MaKhoa AS HvMaKhoa,
               k.Hang, k.MaKhoa, k.TrungTam,
               h.KT_XangDau, h.DT_LT_PhapLuat, h.DT_LT_KyThuat, h.DT_LT_DaoDuc, h.DT_LT_CauTao, h.DT_LT_MoPhong, h.DT_Cabin, h.DT_DAT
        FROM App_HocVien_V2 h
        OUTER APPLY (
          SELECT TOP 1 Hang, MaKhoa, TrungTam
          FROM App_Khoa k
          WHERE LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
             OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
          ORDER BY CASE WHEN LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa)) THEN 0 ELSE 1 END
        ) k
        WHERE h.MaDK = @maDKCheck
      `);

      if (studentRes.recordset.length > 0) {
        const student = studentRes.recordset[0];
        const { isMotoGraduationClass } = await import('@/lib/graduation-logic');
        const effectiveHang = student.Hang || student.HangDangKy || '';
        const effectiveKhoa = student.MaKhoa || student.HvMaKhoa || '';
        const isAuto = Boolean(effectiveKhoa) && !isMotoGraduationClass(effectiveHang, effectiveKhoa);

        if (
          isAuto &&
          student.CCCD &&
          student.KT_XangDau && student.DT_LT_PhapLuat &&
          student.DT_LT_KyThuat && student.DT_LT_DaoDuc &&
          student.DT_LT_CauTao && student.DT_LT_MoPhong &&
          student.DT_Cabin && student.DT_DAT
        ) {
          try {
            const shPool = await getDbConnection("DP_SH_System");
            const gradReq = shPool.request();
            gradReq.input('cccdGrad', sql.VarChar, String(student.CCCD).trim());

            const gradCheck = await gradReq.query(`SELECT id FROM graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccdGrad`);
            if (gradCheck.recordset.length > 0) {
              const updateGradReq = shPool.request();
              updateGradReq.input('cccdUpd', sql.VarChar, String(student.CCCD).trim());
              await updateGradReq.query(`
                UPDATE graduation_students
                SET has_5_pdf_lt = 1, has_file_dat = 1, has_file_mp = 1, has_xang_dau = 1, updated_at = GETDATE(), file_completion_date = CONVERT(VARCHAR(10), GETDATE(), 120)
                WHERE LTRIM(RTRIM(cccd)) = @cccdUpd
              `);
            } else {
              const insGradReq = shPool.request();
              insGradReq.input('cccdIns', sql.VarChar, String(student.CCCD || '').trim());
              insGradReq.input('nameIns', sql.NVarChar, student.HoTen || '');
              insGradReq.input('dobIns', sql.VarChar, student.NgaySinh || '');
              insGradReq.input('hangIns', sql.VarChar, effectiveHang || 'B');
              insGradReq.input('schoolIns', sql.NVarChar, student.TrungTam || 'Đại Phát');

              await insGradReq.query(`
                INSERT INTO graduation_students (cccd, name, dob, hang, school, has_5_pdf_lt, has_file_dat, has_file_mp, has_xang_dau, stt, sbd, exam_date, is_retake, file_completion_date)
                VALUES (@cccdIns, @nameIns, @dobIns, @hangIns, @schoolIns, 1, 1, 1, 1, '', '', '', 0, CONVERT(VARCHAR(10), GETDATE(), 120))
              `);
            }
          } catch (syncErr) {
            console.error("Lỗi đồng bộ sang graduation_students:", syncErr);
          }
        }
      }
    }

    return { success: true };
  } catch (err) {
    console.error("Error updating student:", err);
    return { success: false, error: String(err) };
  }
}

export async function updateAllTrainingProgress(maDK: string, completeAll: boolean) {
  try {
    await requireModulePermission("dao_tao_khoa");
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const val = completeAll ? "'1'" : "NULL";
    await pool.request()
      .input('maDK', sql.NVarChar, maDK)
      .query(`
        UPDATE App_HocVien_V2
        SET KT_XangDau = ${val},
            DT_LT_PhapLuat = ${val},
            DT_LT_KyThuat = ${val},
            DT_LT_DaoDuc = ${val},
            DT_LT_CauTao = ${val},
            DT_LT_MoPhong = ${val},
            DT_Cabin = ${val},
            DT_DAT = ${val}
        WHERE MaDK = @maDK
      `);

    const studentReq = pool.request();
    studentReq.input('maDKCheck', sql.NVarChar, maDK);
    const studentRes = await studentReq.query(`
      SELECT h.CCCD, h.HoTen, h.NgaySinh, h.HangDangKy, h.MaKhoa AS HvMaKhoa,
             k.Hang, k.MaKhoa, k.TrungTam
      FROM App_HocVien_V2 h
      OUTER APPLY (
        SELECT TOP 1 Hang, MaKhoa, TrungTam
        FROM App_Khoa k
        WHERE LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
           OR LTRIM(RTRIM(k.TenKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        ORDER BY CASE WHEN LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa)) THEN 0 ELSE 1 END
      ) k
      WHERE h.MaDK = @maDKCheck
    `);

    if (studentRes.recordset.length > 0) {
      const student = studentRes.recordset[0];
      const { isMotoGraduationClass } = await import('@/lib/graduation-logic');
      const effectiveHang = student.Hang || student.HangDangKy || '';
      const effectiveKhoa = student.MaKhoa || student.HvMaKhoa || '';
      const isAuto = Boolean(effectiveKhoa) && !isMotoGraduationClass(effectiveHang, effectiveKhoa);

      if (isAuto && student.CCCD) {
        try {
          const shPool = await getDbConnection("DP_SH_System");
          const bitVal = completeAll ? 1 : 0;
          const gradReq = shPool.request();
          gradReq.input('cccdGrad', sql.VarChar, String(student.CCCD).trim());

          const gradCheck = await gradReq.query(`SELECT id FROM graduation_students WHERE LTRIM(RTRIM(cccd)) = @cccdGrad`);
          if (gradCheck.recordset.length > 0) {
            const updateGradReq = shPool.request();
            updateGradReq.input('cccdUpd', sql.VarChar, String(student.CCCD).trim());
            await updateGradReq.query(`
              UPDATE graduation_students
              SET has_5_pdf_lt = ${bitVal}, has_file_dat = ${bitVal}, has_file_mp = ${bitVal}, has_xang_dau = ${bitVal}, updated_at = GETDATE()
              ${completeAll ? ", file_completion_date = CONVERT(VARCHAR(10), GETDATE(), 120)" : ""}
              WHERE LTRIM(RTRIM(cccd)) = @cccdUpd
            `);
          } else if (completeAll) {
            const insGradReq = shPool.request();
            insGradReq.input('cccdIns', sql.VarChar, String(student.CCCD || '').trim());
            insGradReq.input('nameIns', sql.NVarChar, student.HoTen || '');
            insGradReq.input('dobIns', sql.VarChar, student.NgaySinh || '');
            insGradReq.input('hangIns', sql.VarChar, effectiveHang || 'B');
            insGradReq.input('schoolIns', sql.NVarChar, student.TrungTam || 'Đại Phát');

            await insGradReq.query(`
              INSERT INTO graduation_students (cccd, name, dob, hang, school, has_5_pdf_lt, has_file_dat, has_file_mp, has_xang_dau, stt, sbd, exam_date, is_retake, file_completion_date)
              VALUES (@cccdIns, @nameIns, @dobIns, @hangIns, @schoolIns, 1, 1, 1, 1, '', '', '', 0, CONVERT(VARCHAR(10), GETDATE(), 120))
            `);
          }
        } catch (syncErr) {
          console.error("Lỗi đồng bộ sang graduation_students:", syncErr);
        }
      }
    }

    return { success: true };
  } catch (err) {
    console.error("Error updating all training progress:", err);
    return { success: false, error: String(err) };
  }
}

export async function getStudents(page = 1, pageSize = 100, course = "", search = "", category = "") {
  try {
    await requireModulePermission(["tra_cuu_hoc_vien", "dao_tao"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureEInvoiceSchema(pool);
    await pool.request().query(`
      IF COL_LENGTH('dbo.App_HocVien_V2', 'TrangThaiCapBang') IS NULL
        ALTER TABLE dbo.App_HocVien_V2 ADD TrangThaiCapBang NVARCHAR(30) NULL;
      IF COL_LENGTH('dbo.App_HocVien_V2', 'NgayTraBang') IS NULL
        ALTER TABLE dbo.App_HocVien_V2 ADD NgayTraBang NVARCHAR(30) NULL;
    `);

    let baseQuery = `
      FROM App_HocVien_V2 h
      LEFT JOIN App_Khoa k ON h.MaKhoa = k.MaKhoa
      WHERE ISNULL(h.MaKhoa, N'') != N'HANG_CHO'
    `;
    const buildReq = () => {
      const r = pool.request();
      if (course && course !== 'all') {
        r.input('course', sql.NVarChar, course);
      }
      if (search) {
        r.input('search', sql.NVarChar, `%${search}%`);
      }
      return r;
    };

    if (course && course !== 'all') {
      baseQuery += ` AND h.MaKhoa = @course`;
    } else if (category) {
      if (category === 'B01') {
        baseQuery += ` AND (ISNULL(k.Hang, h.HangDangKy) IN ('B01', 'B.01', 'B1', 'B11', 'B-TD', 'BSTD') OR h.MaKhoa LIKE '%B01%')`;
      } else if (category === 'B') {
        baseQuery += ` AND (ISNULL(k.Hang, h.HangDangKy) IN ('B', 'B2', 'B-SS', 'BSS') OR (k.Hang IS NULL AND h.HangDangKy IS NULL AND h.MaKhoa LIKE '%B%' AND h.MaKhoa NOT LIKE '%B01%'))`;
      } else if (category === 'C1') {
        baseQuery += ` AND (ISNULL(k.Hang, h.HangDangKy) IN ('C1', 'C', 'D', 'D2') OR h.MaKhoa LIKE '%C1%' OR h.MaKhoa LIKE '%C%')`;
      } else if (category === 'A1') {
        baseQuery += ` AND (ISNULL(k.Hang, h.HangDangKy) = 'A1' OR h.MaKhoa LIKE '%A1%')`;
      } else if (category === 'A') {
        baseQuery += ` AND (ISNULL(k.Hang, h.HangDangKy) = 'A' OR (h.MaKhoa LIKE '%A%' AND h.MaKhoa NOT LIKE '%A1%' AND h.MaKhoa NOT LIKE '%A2%'))`;
      }
    }

    if (search) {
      baseQuery += ` AND (h.HoTen LIKE @search OR h.CCCD LIKE @search OR h.MaDK LIKE @search)`;
    }

    const offset = (page - 1) * pageSize;

    const statsQuery = `
      SELECT
        COUNT(*) as Total,
        SUM(CASE WHEN
          (ISNULL(k.Hang, h.HangDangKy) NOT IN ('A', 'A1', 'A2') AND (h.MaKhoa LIKE '%B%' OR h.MaKhoa LIKE '%C%' OR k.Hang IS NOT NULL))
          AND h.KT_XangDau IS NOT NULL AND h.KT_XangDau != ''
          AND h.DT_LT_PhapLuat IS NOT NULL AND h.DT_LT_PhapLuat != ''
          AND h.DT_LT_KyThuat IS NOT NULL AND h.DT_LT_KyThuat != ''
          AND h.DT_LT_DaoDuc IS NOT NULL AND h.DT_LT_DaoDuc != ''
          AND h.DT_LT_CauTao IS NOT NULL AND h.DT_LT_CauTao != ''
          AND h.DT_LT_MoPhong IS NOT NULL AND h.DT_LT_MoPhong != ''
          AND h.DT_Cabin IS NOT NULL AND h.DT_Cabin != ''
          AND h.DT_DAT IS NOT NULL AND h.DT_DAT != ''
          THEN 1
          WHEN
          (ISNULL(k.Hang, h.HangDangKy) IN ('A', 'A1', 'A2') OR h.MaKhoa LIKE '%A%')
          AND h.HS_HopDong = 1 AND h.HS_KyTen = 1 AND h.HS_DiemDanhLT = 1
          THEN 1
          ELSE 0 END) as Completed
      ${baseQuery}
    `;

    const dataQuery = `
      WITH Paged AS (
        SELECT
          h.MaDK, h.HoTen, h.NgaySinh, h.CCCD, h.MaKhoa, h.DaXuatHDDT,
          h.KT_XangDau, h.DT_LT_PhapLuat, h.DT_LT_KyThuat, h.DT_LT_DaoDuc, h.DT_LT_CauTao, h.DT_LT_MoPhong, h.DT_Cabin, h.DT_DAT,
          h.SoHopDong_Oto, h.NgayKyHD_Oto, h.SoTLHD_Oto, h.NgayKyTLHD_Oto, h.NgayThiDat_TN, h.NgayThiDat_SH, h.SoHieu_GPLX, h.SoVaoSo_GPLX, h.SoQDCap_GPLX,
          h.HS_HopDong, h.HS_KyTen, h.HS_DiemDanhLT, h.SH_KetQua,
          h.TrangThaiCapBang, h.NgayTraBang
        ${baseQuery}
        ORDER BY h.HoTen ASC
        OFFSET ${offset} ROWS
        FETCH NEXT ${pageSize} ROWS ONLY
      )
      SELECT
        p.MaDK, p.HoTen, p.NgaySinh, p.CCCD, p.MaKhoa,
        CASE WHEN ISNULL(p.DaXuatHDDT, 0) = 1 OR inv.Id IS NOT NULL THEN 1 ELSE 0 END AS DaXuatHDDT,
        inv.NgayXuat AS InvNgayXuat,
        CAST(inv.SoTien AS FLOAT) AS InvSoTien,
        p.KT_XangDau, p.DT_LT_PhapLuat, p.DT_LT_KyThuat, p.DT_LT_DaoDuc, p.DT_LT_CauTao, p.DT_LT_MoPhong, p.DT_Cabin, p.DT_DAT,
        p.SoHopDong_Oto, p.NgayKyHD_Oto, p.SoTLHD_Oto, p.NgayKyTLHD_Oto, p.NgayThiDat_TN, p.NgayThiDat_SH, p.SoHieu_GPLX, p.SoVaoSo_GPLX, p.SoQDCap_GPLX,
        p.HS_HopDong, p.HS_KyTen, p.HS_DiemDanhLT, p.SH_KetQua,
        CASE
          WHEN NULLIF(LTRIM(RTRIM(ISNULL(p.TrangThaiCapBang, N''))), N'') IS NOT NULL THEN LTRIM(RTRIM(p.TrangThaiCapBang))
          WHEN NULLIF(LTRIM(RTRIM(ISNULL(p.NgayTraBang, N''))), N'') IS NOT NULL THEN N'DA_TRA_HV'
          WHEN NULLIF(LTRIM(RTRIM(ISNULL(p.SoHieu_GPLX, N''))), N'') IS NOT NULL THEN N'DA_VE_TT'
          WHEN UPPER(LTRIM(RTRIM(ISNULL(p.SH_KetQua, N'')))) IN (N'ĐẠT', N'DAT', N'ĐẬU', N'DAU')
            OR NULLIF(LTRIM(RTRIM(ISNULL(p.NgayThiDat_SH, N''))), N'') IS NOT NULL THEN N'CHO_CAP'
          ELSE NULL
        END AS TrangThaiCapBang,
        p.NgayTraBang
      FROM Paged p
      OUTER APPLY (
        SELECT TOP 1 hd.Id, hd.NgayXuat, hd.SoTien
        FROM dbo.App_HoaDon_DienTu hd
        WHERE hd.CCCD = p.CCCD
          AND p.CCCD IS NOT NULL AND p.CCCD != N''
        ORDER BY hd.Id DESC
      ) inv
    `;

    const [countResult, result] = await Promise.all([
      buildReq().query(statsQuery),
      buildReq().query(dataQuery),
    ]);
    const totalRecords = countResult.recordset[0].Total || 0;
    const completedRecords = countResult.recordset[0].Completed || 0;
    const incompleteRecords = totalRecords - completedRecords;

    return {
      data: result.recordset.map((r: any) => ({
        ...r,
        NgaySinh: r.NgaySinh ? toDmyDash(r.NgaySinh, true) : '',
        HDDT_Info: r.InvNgayXuat
          ? `Xuất HĐĐT: ${toDmyDash(r.InvNgayXuat, true)} · ${new Intl.NumberFormat('vi-VN').format(Number(r.InvSoTien) || 0)}đ`
          : r.DaXuatHDDT
          ? 'Đã tick xuất HĐĐT'
          : null,
      })) as StudentData[],
      totalRecords,
      completedRecords,
      incompleteRecords,
      totalPages: Math.ceil(totalRecords / pageSize),
      currentPage: page
    };
  } catch (err) {
    console.error("Error fetching students:", err);
    return { data: [], totalRecords: 0, completedRecords: 0, incompleteRecords: 0, totalPages: 0, currentPage: 1 };
  }
}

export async function getCourseList() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const result = await pool.request().query(`
      SELECT
        src.MaKhoa,
        ISNULL(k.TenKhoa, src.MaKhoa) AS TenKhoa,
        ISNULL(k.Hang, src.SampleHang) AS Hang,
        ISNULL(k.Id, 0) AS KhoaId
      FROM (
        SELECT MaKhoa, MAX(HangDangKy) AS SampleHang
        FROM App_HocVien_V2
        WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) != N'' AND LTRIM(RTRIM(MaKhoa)) != N'HANG_CHO'
        GROUP BY MaKhoa
      ) src
      LEFT JOIN App_Khoa k ON k.MaKhoa = src.MaKhoa
      ORDER BY KhoaId DESC, src.MaKhoa ASC
    `);
    return result.recordset.map((r: any) => {
      const mk = String(r.MaKhoa || '').trim();
      const tk = String(r.TenKhoa || '').trim();
      const label = tk && tk !== mk ? `${tk} (${mk})` : mk;
      return {
        maKhoa: mk,
        label,
        hang: String(r.Hang || '').trim().toUpperCase(),
      };
    });
  } catch (err) {
    console.error("Error fetching courses:", err);
    return [];
  }
}

export async function getAppKhoaInfo(maKhoa: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const request = pool.request();
    request.input('maKhoa', sql.NVarChar, maKhoa);

    const result = await request.query(`
      SELECT
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKhaiGiang)), N''), ISNULL(d.NgayHoc, N'')) as NgayKhaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayBeGiang)), N''), ISNULL(d.NgayKt, N'')) as NgayBeGiang,
        ISNULL(k.Hang, N'') as Hang,
        ISNULL(d.LtBD, N'') as LtBD,
        ISNULL(d.LtKT, N'') as LtKT,
        ISNULL(d.ShBD, N'') as ShBD,
        ISNULL(d.ShKT, N'') as ShKT,
        ISNULL(d.DatBD, N'') as DatBD,
        ISNULL(d.DatKT, N'') as DatKT
      FROM App_Khoa k
      LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      WHERE LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(@maKhoa))
    `);

    if (result.recordset.length > 0) {
      return result.recordset[0];
    }
    return null;
  } catch (err) {
    console.error("Error fetching Khoa info:", err);
    return null;
  }
}

export async function getCoursesWithCategory() {
  try {
    const session = await requireAuth();
    const isTienThanhOnly = isTienThanhOtoScopedRole(session.role);
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');

    if (isTienThanhOnly) {
      const ttRes = await pool
        .request()
        .input("TrungTam", sql.NVarChar, TIEN_THANH_CENTER_NAME)
        .query(`
          SELECT
            LTRIM(RTRIM(MaKhoa)) AS MaKhoa,
            ISNULL(NULLIF(LTRIM(RTRIM(Hang)), N''), N'B-SS') AS Hang
          FROM App_Khoa
          WHERE MaKhoa IS NOT NULL
            AND LTRIM(RTRIM(MaKhoa)) != N''
            AND LTRIM(RTRIM(MaKhoa)) != N'HANG_CHO'
            AND ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') = @TrungTam
          ORDER BY Id DESC
        `);
      const byCode = new Map<string, { MaKhoa: string; Hang: string }>();
      for (const r of ttRes.recordset) {
        const code = String(r.MaKhoa || "").trim();
        if (!code || byCode.has(code) || isMotoLicenseHang(r.Hang)) continue;
        byCode.set(code, { MaKhoa: code, Hang: r.Hang });
      }
      return Array.from(byCode.values());
    }

    const result = await pool.request().query(`
      SELECT DISTINCT LTRIM(RTRIM(k.MaKhoa)) AS MaKhoa, ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), N'B2') AS Hang
      FROM App_Khoa k
      WHERE k.MaKhoa IS NOT NULL AND LTRIM(RTRIM(k.MaKhoa)) != N'' AND LTRIM(RTRIM(k.MaKhoa)) != N'HANG_CHO'
      UNION
      SELECT DISTINCT LTRIM(RTRIM(h.MaKhoa)) AS MaKhoa, ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), N'B2') AS Hang
      FROM App_HocVien_V2 h
      LEFT JOIN App_Khoa k ON LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      WHERE h.MaKhoa IS NOT NULL AND LTRIM(RTRIM(h.MaKhoa)) != N'' AND LTRIM(RTRIM(h.MaKhoa)) != N'HANG_CHO'
    `);
    const byCode = new Map<string, { MaKhoa: string; Hang: string }>();
    for (const r of result.recordset) {
      const code = String(r.MaKhoa || "").trim();
      if (!code || byCode.has(code)) continue;
      byCode.set(code, {
        MaKhoa: code,
        Hang: r.Hang,
      });
    }
    return Array.from(byCode.values()).sort((a, b) =>
      b.MaKhoa.localeCompare(a.MaKhoa, "vi", { numeric: true })
    );
  } catch (err) {
    console.error("Error fetching courses with category:", err);
    return [];
  }
}

export async function getCourseInfo(maKhoa: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const request = pool.request();
    request.input('maKhoa', sql.NVarChar, maKhoa);

    const result = await request.query(`
      SELECT *
      FROM App_Khoa
      WHERE MaKhoa = @maKhoa
    `);

    if (result.recordset.length > 0) {
      const row = result.recordset[0];

      const formatDate = (date: any) => {
        if (!date) return "";
        try {
          const d = new Date(date);
          if (isNaN(d.getTime())) return "";
          return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear();
        } catch {
          return "";
        }
      };

      return {
        khai_giang: formatDate(row.NgayKhaiGiang),
        be_giang: formatDate(row.NgayBeGiang),
        dk_sat_hach: formatDate(row.NgayThi || row.NgaySatHach || row.NgayThiSH),
        quyet_dinh: row.SoQD || row.SoQuyetDinh || row.QuyetDinh || ""
      };
    }
    return null;
  } catch (err) {
    console.error("Error fetching getCourseInfo:", err);
    return null;
  }
}
