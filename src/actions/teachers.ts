"use server";

import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { requireAuth, requireModulePermission } from '@/lib/auth';
import {
  isTienThanhOtoScopedRole,
  TIEN_THANH_CENTER_NAME,
} from '@/lib/permissions';
import { revalidatePath } from "next/cache";
import { toDmyDash } from '@/lib/date-utils';

async function requireTeacherWriteAccess(): Promise<{ isTienThanhOnly: boolean }> {
  const session = await requireAuth();
  if (isTienThanhOtoScopedRole(session.role)) {
    return { isTienThanhOnly: true };
  }
  await requireModulePermission("giao_vien");
  return { isTienThanhOnly: false };
}

async function assertTienThanhTeacherId(pool: sql.ConnectionPool, teacherId: number): Promise<void> {
  const res = await pool
    .request()
    .input("Id", sql.Int, teacherId)
    .query(`
      SELECT TOP 1 ISNULL(LTRIM(RTRIM(TrungTam)), N'Đại Phát') AS TrungTam
      FROM dp_system.dbo.App_GiaoVien
      WHERE Id = @Id
    `);
  const row = res.recordset[0];
  if (!row || row.TrungTam !== TIEN_THANH_CENTER_NAME) {
    throw new Error("Tài khoản Tiến Thành chỉ được phép thao tác trên giáo viên thuộc Trung tâm Tiến Thành.");
  }
}

export type TeacherData = {
  NoiDKKCB?: string;
  TinhTrangBHXH?: boolean;
  Id: number;
  STT: number;
  HoTen: string;
  NgaySinh: string | null;
  CCCD: string | null;
  TrinhDo: string | null;
  HangGPLX: string | null;
  HangGVTH: string | null;
  SDT: string | null;
  NguoiPhuTrach: string | null;
  HanGPLX: string | null;
  Avatar: string | null;
  TrungTam: string | null;
  KhoaDangDaoTao?: string | null;
  UploadedDocs?: number;
  
  BanGiaoCCCD?: boolean;
  BanGiaoGPLX?: boolean;
  BanGiaoBangTN?: boolean;
  BanGiaoNVSP?: boolean;
  BanGiaoGVTH?: boolean;
  TrangThaiBanGiaoGV?: string | null;
  NgayBanGiaoGV?: string | null;
  NhanSuXacNhanGV?: boolean;
  
  DonXinViec_HR?: boolean;
  SoYeuLyLich_HR?: boolean;
  HopDongLaoDong_HR?: boolean;
  GiayKhamSucKhoe_HR?: boolean;
  BangTotNghiep_HR?: boolean;
  LoaiNhanSu?: string | null;
  
  // New HR & Training fields
  NhomGiaoVien?: string | null;
  HanCCCD?: string | null;
  TinhTrangHanCCCD?: string | null;
  HinhThucTuyenDung?: string | null;
  LoaiHopDong?: string | null;
  SoHopDong?: string | null;
  NgayBaoTangBHXH?: string | null;
  SoBHXH?: string | null;
  TrinhDoVanHoa?: string | null;
  TrinhDoChuyenMon?: string | null;
  TrinhDoSuPham?: string | null;
  BacNVSP?: string | null;
  NgayTrungTuyenGPLX?: string | null;
  TinhTrangHanGPLX?: string | null;
  HangGiaoVien?: string | null;
  HanSucKhoe?: string | null;
  TrangThaiBHXH?: string | null;
  NoiSinh?: string | null;
  DiaChiThuongTru?: string | null;
  NoiDangKyKhamChuaBenh?: string | null;
  MaSoThue?: string | null;
};

// Danh sách rút gọn (họ tên + SĐT) dùng cho các dropdown/combobox chọn giáo viên
export async function getTeachersForSelect(trungTam = "Đại Phát") {
  try {
    const session = await requireAuth();
    if (isTienThanhOtoScopedRole(session.role)) {
      trungTam = TIEN_THANH_CENTER_NAME;
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const request = pool.request();
    request.input('TrungTam', sql.NVarChar, trungTam);
    const result = await request.query(`
      SELECT Id, HoTen, SDT
      FROM dp_system.dbo.App_GiaoVien
      WHERE ISNULL(TrungTam, N'Đại Phát') = @TrungTam
        AND HoTen IS NOT NULL AND LTRIM(RTRIM(HoTen)) != ''
      ORDER BY HoTen ASC
    `);
    return { success: true, data: result.recordset as { Id: number; HoTen: string; SDT: string | null }[] };
  } catch (err: any) {
    console.error("Error fetching teachers for select:", err);
    return { success: false, error: err.message, data: [] };
  }
}

export async function getTeachers(page = 1, pageSize = 50, search = "", category = "", docStatus = "", trungTam = "Đại Phát", loaiNhanSu = "Giáo viên", handoverOnly = false, expiryStatus = "") {
  try {
    const session = await requireAuth();
    if (isTienThanhOtoScopedRole(session.role)) {
      trungTam = TIEN_THANH_CENTER_NAME;
      handoverOnly = false;
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    
    // Đếm tổng số
    const countRequest = pool.request();
    countRequest.input('Search', sql.NVarChar, `%${search}%`);
    countRequest.input('TrungTam', sql.NVarChar, trungTam);
    countRequest.input('LoaiNhanSu', sql.NVarChar, loaiNhanSu);
    let baseQuery = `
      FROM dp_system.dbo.App_GiaoVien g
      LEFT JOIN (
        SELECT GiaoVienId, COUNT(DISTINCT LoaiHoSo) as DocCount
        FROM dp_system.dbo.App_GiaoVien_HoSo
        WHERE LoaiHoSo != 'Avatar'
        GROUP BY GiaoVienId
      ) H ON g.Id = H.GiaoVienId
      WHERE 1=1
      ${trungTam !== 'all' ? `AND ISNULL(g.TrungTam, N'Đại Phát') = @TrungTam` : ''}
      ${loaiNhanSu !== 'all' ? `AND ISNULL(g.LoaiNhanSu, N'Giáo viên') = @LoaiNhanSu` : ''}
      AND (g.HoTen LIKE @Search OR g.CCCD LIKE @Search OR g.SDT LIKE @Search)
    `;
    
    if (handoverOnly) {
      baseQuery += ` AND g.TrangThaiBanGiaoGV = N'Đã bàn giao'`;
    }

    let countQuery = `
      SELECT 
        COUNT(*) as Total,
        SUM(CASE WHEN ISNULL(H.DocCount, 0) = 0 THEN 1 ELSE 0 END) as EmptyCount,
        SUM(CASE WHEN ISNULL(H.DocCount, 0) > 0 AND ISNULL(H.DocCount, 0) < 9 THEN 1 ELSE 0 END) as PartialCount,
        SUM(CASE WHEN ISNULL(H.DocCount, 0) >= 9 THEN 1 ELSE 0 END) as FullCount,
        SUM(CASE WHEN ISNULL(g.TrangThaiBanGiaoGV, '') = N'Đã bàn giao' THEN 1 ELSE 0 END) as HandoverCount,
        SUM(CASE WHEN ISNULL(g.NhanSuXacNhanGV, 0) = 1 THEN 1 ELSE 0 END) as ConfirmedCount
      ${baseQuery}
    `;
    
    if (category && category !== "all") {
      if (category === "Chưa nhập") {
        countQuery += ` AND (ISNULL(g.HangGVTH, '') = '' OR g.HangGVTH = N'Khác')`;
      } else {
        countRequest.input('Category', sql.NVarChar, category);
        countQuery += ` AND ISNULL(g.HangGVTH, '') = @Category`;
      }
    }

    if (docStatus === "empty") {
      countQuery += ` AND ISNULL(H.DocCount, 0) = 0`;
    } else if (docStatus === "partial") {
      countQuery += ` AND ISNULL(H.DocCount, 0) > 0 AND ISNULL(H.DocCount, 0) < 9`;
    } else if (docStatus === "full") {
      countQuery += ` AND ISNULL(H.DocCount, 0) >= 9`;
    }

    if (expiryStatus && expiryStatus !== "all") {
      const expiryClause = `
        AND g.HanGPLX IS NOT NULL AND g.HanGPLX <> ''
        AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) IS NOT NULL
      `;
      countQuery += expiryClause;
      
      if (expiryStatus === "expired") {
        countQuery += ` AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) < CAST(GETDATE() AS DATE)`;
      } else if (expiryStatus === "expiringSoon") {
        countQuery += ` AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) >= CAST(GETDATE() AS DATE) AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) <= DATEADD(month, 3, CAST(GETDATE() AS DATE))`;
      } else if (expiryStatus === "valid") {
        countQuery += ` AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) > DATEADD(month, 3, CAST(GETDATE() AS DATE))`;
      }
    }
    
    const countResult = await countRequest.query(countQuery);
    const totalRecords = countResult.recordset[0].Total || 0;
    const emptyCount = countResult.recordset[0].EmptyCount || 0;
    const partialCount = countResult.recordset[0].PartialCount || 0;
    const fullCount = countResult.recordset[0].FullCount || 0;
    const handoverCount = countResult.recordset[0].HandoverCount || 0;
    const confirmedCount = countResult.recordset[0].ConfirmedCount || 0;
    
    const offset = (page - 1) * pageSize;
    
    const dataRequest = pool.request();
    dataRequest.input('Search', sql.NVarChar, `%${search}%`);
    dataRequest.input('TrungTam', sql.NVarChar, trungTam);
    dataRequest.input('LoaiNhanSu', sql.NVarChar, loaiNhanSu);
    dataRequest.input('Offset', sql.Int, offset);
    dataRequest.input('Limit', sql.Int, pageSize);
    
    let dataQuery = `
      SELECT 
        g.Id,
        ROW_NUMBER() OVER(ORDER BY g.Id) as STT,
        g.HoTen,
        g.NgaySinh,
        g.CCCD,
        g.TrinhDo,
        g.HangGPLX,
        g.HangGVTH,
        g.SDT,
        g.NguoiPhuTrach,
        g.HanGPLX,
        g.Avatar,
        g.TrungTam,
        g.BanGiaoCCCD,
        g.BanGiaoGPLX,
        g.BanGiaoBangTN,
        g.BanGiaoNVSP,
        g.BanGiaoGVTH,
        g.TrangThaiBanGiaoGV,
        g.NgayBanGiaoGV,
        g.NhanSuXacNhanGV,
        g.DonXinViec_HR, 
        g.SoYeuLyLich_HR, 
        g.HopDongLaoDong_HR, 
        g.GiayKhamSucKhoe_HR,
        g.BangTotNghiep_HR,
        g.LoaiNhanSu,
        g.NhomGiaoVien, g.HanCCCD, g.TinhTrangHanCCCD, g.HinhThucTuyenDung,
        g.LoaiHopDong, g.SoHopDong, g.NgayBaoTangBHXH, g.SoBHXH,
        g.TrinhDoVanHoa, g.TrinhDoChuyenMon, g.TrinhDoSuPham, g.BacNVSP,
        g.NgayTrungTuyenGPLX, g.TinhTrangHanGPLX, g.HangGiaoVien, g.HanSucKhoe,
        g.TrangThaiBHXH, g.NoiSinh, g.DiaChiThuongTru, g.NoiDangKyKhamChuaBenh, g.MaSoThue,
        ISNULL(H.DocCount, 0) as UploadedDocs,
        khoa.KhoaDangDaoTao
      ${baseQuery.replace("WHERE 1=1", `OUTER APPLY (
        SELECT STUFF((
          SELECT N', ' + ISNULL(NULLIF(LTRIM(RTRIM(src.TenKhoa)), N''), src.MaKhoa)
          FROM (
            SELECT DISTINCT k.MaKhoa, k.TenKhoa,
              ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(LTRIM(RTRIM(k.NgayBeGiang)), N'')) AS NgayKetThuc
            FROM App_PhanCong_GV pg
            INNER JOIN App_Khoa k ON LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            WHERE LTRIM(RTRIM(pg.MaGV)) = CAST(g.Id AS NVARCHAR(50))
              AND k.TinhTrang IN (N'Đang hoạt động', N'Đang tuyển sinh', N'Đang đào tạo', N'Mới tạo')
          ) src
          WHERE src.NgayKetThuc = N''
            OR TRY_CONVERT(date, REPLACE(src.NgayKetThuc, '-', '/'), 103) IS NULL
            OR TRY_CONVERT(date, REPLACE(src.NgayKetThuc, '-', '/'), 103) >= CAST(GETDATE() AS DATE)
          FOR XML PATH('')
        ), 1, 2, N'') AS KhoaDangDaoTao
      ) khoa
      WHERE 1=1`)}
    `;
    
    if (category && category !== "all") {
      if (category === "Chưa nhập") {
        dataQuery += ` AND (ISNULL(g.HangGVTH, '') = '' OR g.HangGVTH = N'Khác')`;
      } else {
        dataRequest.input('Category', sql.NVarChar, category);
        dataQuery += ` AND ISNULL(g.HangGVTH, '') = @Category`;
      }
    }

    if (docStatus === "empty") {
      dataQuery += ` AND ISNULL(H.DocCount, 0) = 0`;
    } else if (docStatus === "partial") {
      dataQuery += ` AND ISNULL(H.DocCount, 0) > 0 AND ISNULL(H.DocCount, 0) < 9`;
    } else if (docStatus === "full") {
      dataQuery += ` AND ISNULL(H.DocCount, 0) >= 9`;
    }

    if (expiryStatus && expiryStatus !== "all") {
      const expiryClause = `
        AND g.HanGPLX IS NOT NULL AND g.HanGPLX <> ''
        AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) IS NOT NULL
      `;
      dataQuery += expiryClause;
      
      if (expiryStatus === "expired") {
        dataQuery += ` AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) < CAST(GETDATE() AS DATE)`;
      } else if (expiryStatus === "expiringSoon") {
        dataQuery += ` AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) >= CAST(GETDATE() AS DATE) AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) <= DATEADD(month, 3, CAST(GETDATE() AS DATE))`;
      } else if (expiryStatus === "valid") {
        dataQuery += ` AND TRY_CONVERT(date, REPLACE(g.HanGPLX, '-', '/'), 103) > DATEADD(month, 3, CAST(GETDATE() AS DATE))`;
      }
    }
    
    dataQuery += ` ORDER BY CASE WHEN NULLIF(LTRIM(RTRIM(ISNULL(khoa.KhoaDangDaoTao, N''))), N'') IS NULL THEN 1 ELSE 0 END, g.Id DESC OFFSET @Offset ROWS FETCH NEXT @Limit ROWS ONLY`;
    
    const result = await dataRequest.query(dataQuery);
    // pool.close(); // Managed by db.ts
    
    return {
      data: result.recordset as TeacherData[],
      totalRecords,
      totalPages: Math.ceil(totalRecords / pageSize),
      currentPage: page,
      emptyCount,
      partialCount,
      fullCount,
      handoverCount,
      confirmedCount
    };
  } catch (err) {
    console.error("Error fetching teachers:", err);
    return { data: [], totalRecords: 0, totalPages: 0, currentPage: 1, emptyCount: 0, partialCount: 0, fullCount: 0 };
  }
}

export async function updateTeacher(id: number, data: Partial<TeacherData>) {
  try {
    const { isTienThanhOnly } = await requireTeacherWriteAccess();
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    if (isTienThanhOnly) {
      await assertTienThanhTeacherId(pool, id);
      data = { ...data, TrungTam: TIEN_THANH_CENTER_NAME };
    }
    const request = pool.request();
    
    let setClauses: string[] = [];
    if (data.HoTen !== undefined) { setClauses.push("HoTen = @HoTen"); request.input('HoTen', sql.NVarChar, data.HoTen); }
    if (data.NgaySinh !== undefined) { setClauses.push("NgaySinh = @NgaySinh"); request.input('NgaySinh', sql.NVarChar, data.NgaySinh ? toDmyDash(data.NgaySinh) : null); }
    if (data.CCCD !== undefined) { setClauses.push("CCCD = @CCCD"); request.input('CCCD', sql.NVarChar, data.CCCD); }
    if (data.TrinhDo !== undefined) { setClauses.push("TrinhDo = @TrinhDo"); request.input('TrinhDo', sql.NVarChar, data.TrinhDo); }
    if (data.HangGPLX !== undefined) { setClauses.push("HangGPLX = @HangGPLX"); request.input('HangGPLX', sql.NVarChar, data.HangGPLX); }
    if (data.HangGVTH !== undefined) { setClauses.push("HangGVTH = @HangGVTH"); request.input('HangGVTH', sql.NVarChar, data.HangGVTH); }
    if (data.SDT !== undefined) { setClauses.push("SDT = @SDT"); request.input('SDT', sql.NVarChar, data.SDT); }
    if (data.NguoiPhuTrach !== undefined) { setClauses.push("NguoiPhuTrach = @NguoiPhuTrach"); request.input('NguoiPhuTrach', sql.NVarChar, data.NguoiPhuTrach); }
    if (data.HanGPLX !== undefined) { setClauses.push("HanGPLX = @HanGPLX"); request.input('HanGPLX', sql.NVarChar, data.HanGPLX ? toDmyDash(data.HanGPLX) : null); }
    if (data.TrungTam !== undefined) { setClauses.push("TrungTam = @TrungTam"); request.input('TrungTam', sql.NVarChar, data.TrungTam); }
    if (data.BanGiaoCCCD !== undefined) { setClauses.push("BanGiaoCCCD = @BanGiaoCCCD"); request.input('BanGiaoCCCD', sql.Bit, data.BanGiaoCCCD); }
    if (data.BanGiaoGPLX !== undefined) { setClauses.push("BanGiaoGPLX = @BanGiaoGPLX"); request.input('BanGiaoGPLX', sql.Bit, data.BanGiaoGPLX); }
    if (data.BanGiaoBangTN !== undefined) { setClauses.push("BanGiaoBangTN = @BanGiaoBangTN"); request.input('BanGiaoBangTN', sql.Bit, data.BanGiaoBangTN); }
    if (data.BanGiaoNVSP !== undefined) { setClauses.push("BanGiaoNVSP = @BanGiaoNVSP"); request.input('BanGiaoNVSP', sql.Bit, data.BanGiaoNVSP); }
    if (data.BanGiaoGVTH !== undefined) { setClauses.push("BanGiaoGVTH = @BanGiaoGVTH"); request.input('BanGiaoGVTH', sql.Bit, data.BanGiaoGVTH); }
    if (data.TrangThaiBanGiaoGV !== undefined) { setClauses.push("TrangThaiBanGiaoGV = @TrangThaiBanGiaoGV"); request.input('TrangThaiBanGiaoGV', sql.NVarChar, data.TrangThaiBanGiaoGV); }
    if (data.NgayBanGiaoGV !== undefined) { setClauses.push("NgayBanGiaoGV = @NgayBanGiaoGV"); request.input('NgayBanGiaoGV', sql.NVarChar, data.NgayBanGiaoGV ? toDmyDash(data.NgayBanGiaoGV) : null); }
    if (data.NhanSuXacNhanGV !== undefined) { setClauses.push("NhanSuXacNhanGV = @NhanSuXacNhanGV"); request.input('NhanSuXacNhanGV', sql.Bit, data.NhanSuXacNhanGV); }
    
    if (data.DonXinViec_HR !== undefined) { setClauses.push("DonXinViec_HR = @DonXinViec_HR"); request.input('DonXinViec_HR', sql.Bit, data.DonXinViec_HR); }
    if (data.SoYeuLyLich_HR !== undefined) { setClauses.push("SoYeuLyLich_HR = @SoYeuLyLich_HR"); request.input('SoYeuLyLich_HR', sql.Bit, data.SoYeuLyLich_HR); }
    if (data.HopDongLaoDong_HR !== undefined) { setClauses.push("HopDongLaoDong_HR = @HopDongLaoDong_HR"); request.input('HopDongLaoDong_HR', sql.Bit, data.HopDongLaoDong_HR); }
    if (data.GiayKhamSucKhoe_HR !== undefined) { setClauses.push("GiayKhamSucKhoe_HR = @GiayKhamSucKhoe_HR"); request.input('GiayKhamSucKhoe_HR', sql.Bit, data.GiayKhamSucKhoe_HR); }
    if (data.BangTotNghiep_HR !== undefined) { setClauses.push("BangTotNghiep_HR = @BangTotNghiep_HR"); request.input('BangTotNghiep_HR', sql.Bit, data.BangTotNghiep_HR); }

    // New HR & Training fields
    if (data.NhomGiaoVien !== undefined) { setClauses.push("NhomGiaoVien = @NhomGiaoVien"); request.input('NhomGiaoVien', sql.NVarChar, data.NhomGiaoVien); }
    if (data.HanCCCD !== undefined) { setClauses.push("HanCCCD = @HanCCCD"); request.input('HanCCCD', sql.NVarChar, data.HanCCCD ? toDmyDash(data.HanCCCD) : null); }
    if (data.TinhTrangHanCCCD !== undefined) { setClauses.push("TinhTrangHanCCCD = @TinhTrangHanCCCD"); request.input('TinhTrangHanCCCD', sql.NVarChar, data.TinhTrangHanCCCD); }
    if (data.HinhThucTuyenDung !== undefined) { setClauses.push("HinhThucTuyenDung = @HinhThucTuyenDung"); request.input('HinhThucTuyenDung', sql.NVarChar, data.HinhThucTuyenDung); }
    if (data.LoaiHopDong !== undefined) { setClauses.push("LoaiHopDong = @LoaiHopDong"); request.input('LoaiHopDong', sql.NVarChar, data.LoaiHopDong); }
    if (data.SoHopDong !== undefined) { setClauses.push("SoHopDong = @SoHopDong"); request.input('SoHopDong', sql.NVarChar, data.SoHopDong); }
    if (data.NgayBaoTangBHXH !== undefined) { setClauses.push("NgayBaoTangBHXH = @NgayBaoTangBHXH"); request.input('NgayBaoTangBHXH', sql.NVarChar, data.NgayBaoTangBHXH ? toDmyDash(data.NgayBaoTangBHXH) : null); }
    if (data.SoBHXH !== undefined) { setClauses.push("SoBHXH = @SoBHXH"); request.input('SoBHXH', sql.NVarChar, data.SoBHXH); }
    if (data.TrinhDoVanHoa !== undefined) { setClauses.push("TrinhDoVanHoa = @TrinhDoVanHoa"); request.input('TrinhDoVanHoa', sql.NVarChar, data.TrinhDoVanHoa); }
    if (data.TrinhDoChuyenMon !== undefined) { setClauses.push("TrinhDoChuyenMon = @TrinhDoChuyenMon"); request.input('TrinhDoChuyenMon', sql.NVarChar, data.TrinhDoChuyenMon); }
    if (data.TrinhDoSuPham !== undefined) { setClauses.push("TrinhDoSuPham = @TrinhDoSuPham"); request.input('TrinhDoSuPham', sql.NVarChar, data.TrinhDoSuPham); }
    if (data.BacNVSP !== undefined) { setClauses.push("BacNVSP = @BacNVSP"); request.input('BacNVSP', sql.NVarChar, data.BacNVSP); }
    if (data.NgayTrungTuyenGPLX !== undefined) { setClauses.push("NgayTrungTuyenGPLX = @NgayTrungTuyenGPLX"); request.input('NgayTrungTuyenGPLX', sql.NVarChar, data.NgayTrungTuyenGPLX ? toDmyDash(data.NgayTrungTuyenGPLX) : null); }
    if (data.TinhTrangHanGPLX !== undefined) { setClauses.push("TinhTrangHanGPLX = @TinhTrangHanGPLX"); request.input('TinhTrangHanGPLX', sql.NVarChar, data.TinhTrangHanGPLX); }
    if (data.HangGiaoVien !== undefined) { setClauses.push("HangGiaoVien = @HangGiaoVien"); request.input('HangGiaoVien', sql.NVarChar, data.HangGiaoVien); }
    if (data.HanSucKhoe !== undefined) { setClauses.push("HanSucKhoe = @HanSucKhoe"); request.input('HanSucKhoe', sql.NVarChar, data.HanSucKhoe ? toDmyDash(data.HanSucKhoe) : null); }
    if (data.TrangThaiBHXH !== undefined) { setClauses.push("TrangThaiBHXH = @TrangThaiBHXH"); request.input('TrangThaiBHXH', sql.NVarChar, data.TrangThaiBHXH); }
    if (data.NoiSinh !== undefined) { setClauses.push("NoiSinh = @NoiSinh"); request.input('NoiSinh', sql.NVarChar, data.NoiSinh); }
    if (data.DiaChiThuongTru !== undefined) { setClauses.push("DiaChiThuongTru = @DiaChiThuongTru"); request.input('DiaChiThuongTru', sql.NVarChar, data.DiaChiThuongTru); }
    if (data.NoiDangKyKhamChuaBenh !== undefined) { setClauses.push("NoiDangKyKhamChuaBenh = @NoiDangKyKhamChuaBenh"); request.input('NoiDangKyKhamChuaBenh', sql.NVarChar, data.NoiDangKyKhamChuaBenh); }
    if (data.MaSoThue !== undefined) { setClauses.push("MaSoThue = @MaSoThue"); request.input('MaSoThue', sql.NVarChar, data.MaSoThue); }
    
    if (setClauses.length === 0) return { success: true };
    
    request.input('Id', sql.Int, id);
    await request.query(`UPDATE dp_system.dbo.App_GiaoVien SET ${setClauses.join(', ')} WHERE Id = @Id`);
    
    const { invalidateExpiryNotificationsCache } = await import('@/lib/system-notifications');
    invalidateExpiryNotificationsCache();
    revalidatePath('/teachers');
    return { success: true };
  } catch (err: any) {
    console.error("Error updating teacher:", err);
    return { success: false, error: err.message };
  }
}

export async function getTeacherStats(trungTam = "Đại Phát") {
  try {
    const session = await requireAuth();
    if (isTienThanhOtoScopedRole(session.role)) {
      trungTam = TIEN_THANH_CENTER_NAME;
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const result = await pool.request()
      .input('TrungTam', sql.NVarChar, trungTam)
      .query(`
      SELECT HangGVTH, HanGPLX
      FROM dp_system.dbo.App_GiaoVien
      WHERE ISNULL(TrungTam, N'Đại Phát') = @TrungTam
    `);
    
    const stats: Record<string, number> = {
      "A": 0,
      "A1": 0,
      "B": 0,
      "B1": 0,
      "B2": 0,
      "C": 0,
      "C1": 0,
      "D2": 0,
      "Dm": 0,
      "E": 0,
      "GVLT": 0
    };
    let total = 0;
    
    let validCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;

    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const threeMonthsFromNow = new Date();
    threeMonthsFromNow.setMonth(now.getMonth() + 3);
    
    for (const row of result.recordset) {
      let cat = (row.HangGVTH || "Khác").trim();
      if (!cat) cat = "Khác";
      
      // If it's a completely unknown category not pre-initialized, we'll add it before "Khác"
      // But JS object order: inserting a new key appends it. So to ensure "Khác" is always last,
      // we can handle it after the loop.
      stats[cat] = (stats[cat] || 0) + 1;
      total += 1;

      if (row.HanGPLX) {
        const parts = row.HanGPLX.split(/[-/]/);
        if (parts.length === 3) {
          // Determine order based on typical formats. We assume DD/MM/YYYY or YYYY-MM-DD
          let day, month, year;
          if (parts[0].length === 4) {
            year = parseInt(parts[0]);
            month = parseInt(parts[1]);
            day = parseInt(parts[2]);
          } else {
            day = parseInt(parts[0]);
            month = parseInt(parts[1]);
            year = parseInt(parts[2]);
          }
          const expiryDate = new Date(year, month - 1, day);
          if (!isNaN(expiryDate.getTime())) {
             if (expiryDate < now) {
                expiredCount++;
             } else if (expiryDate <= threeMonthsFromNow) {
                expiringSoonCount++;
             } else {
                validCount++;
             }
          }
        }
      }
    }
    
    // Ensure "Chưa nhập" is always at the end
    const khacCount = stats["Khác"] || 0;
    delete stats["Khác"];
    stats["Chưa nhập"] = khacCount;

    // pool.close(); // Managed by db.ts
    return { total, details: stats, validCount, expiringSoonCount, expiredCount };
  } catch (err) {
    console.error("Error fetching teacher stats:", err);
    return { total: 0, details: {}, validCount: 0, expiringSoonCount: 0, expiredCount: 0 };
  }
}

export async function deleteTeacher(id: number) {
  try {
    const { isTienThanhOnly } = await requireTeacherWriteAccess();
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    if (isTienThanhOnly) {
      await assertTienThanhTeacherId(pool, id);
    }
    const request = pool.request();
    request.input('Id', sql.Int, id);
    await request.query(`DELETE FROM dp_system.dbo.App_GiaoVien WHERE Id = @Id`);
    const { invalidateExpiryNotificationsCache } = await import('@/lib/system-notifications');
    invalidateExpiryNotificationsCache();
    revalidatePath('/teachers');
    return { success: true };
  } catch (err: any) {
    console.error("Error deleting teacher:", err);
    return { success: false, error: err.message };
  }
}

export async function updateTeacherAvatar(id: number, avatarUrl: string) {
  try {
    const { isTienThanhOnly } = await requireTeacherWriteAccess();
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    if (isTienThanhOnly) {
      await assertTienThanhTeacherId(pool, id);
    }
    const request = pool.request();
    request.input('Id', sql.Int, id);
    request.input('Avatar', sql.NVarChar, avatarUrl);
    await request.query(`UPDATE dp_system.dbo.App_GiaoVien SET Avatar = @Avatar WHERE Id = @Id`);
    // pool.close(); // Managed by db.ts
    revalidatePath('/teachers');
    revalidatePath('/archive');
    return { success: true };
  } catch (err: any) {
    console.error("Error updating teacher avatar:", err);
    return { success: false, error: err.message };
  }
}

export async function addTeacher(data: Partial<TeacherData>) {
  try {
    const { isTienThanhOnly } = await requireTeacherWriteAccess();
    if (isTienThanhOnly) {
      data = { ...data, TrungTam: TIEN_THANH_CENTER_NAME };
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const request = pool.request();
    
    let columns: string[] = [];
    let values: string[] = [];
    
    const fields = [
      'HoTen', 'NgaySinh', 'CCCD', 'TrinhDo', 'HangGPLX', 'HangGVTH', 'SDT', 
      'NguoiPhuTrach', 'HanGPLX', 'TrungTam', 'NhomGiaoVien', 'HanCCCD', 
      'TinhTrangHanCCCD', 'HinhThucTuyenDung', 'LoaiHopDong', 'SoHopDong', 
      'NgayBaoTangBHXH', 'SoBHXH', 'TrinhDoVanHoa', 'TrinhDoChuyenMon', 
      'TrinhDoSuPham', 'BacNVSP', 'NgayTrungTuyenGPLX', 'TinhTrangHanGPLX', 
      'HangGiaoVien', 'HanSucKhoe', 'TrangThaiBHXH', 'NoiSinh', 
      'DiaChiThuongTru', 'NoiDangKyKhamChuaBenh', 'MaSoThue'
    ];
    
    // Default LoaiNhanSu for Teachers is Giáo viên
    columns.push('LoaiNhanSu');
    values.push('@LoaiNhanSu');
    request.input('LoaiNhanSu', sql.NVarChar, 'Giáo viên');

    const teacherDateFields = ['NgaySinh', 'HanGPLX', 'HanCCCD', 'NgayBaoTangBHXH', 'NgayTrungTuyenGPLX', 'HanSucKhoe'];
    for (const field of fields) {
      if ((data as any)[field] !== undefined) {
        columns.push(field);
        values.push('@' + field);
        const rawVal = (data as any)[field];
        request.input(field, teacherDateFields.includes(field) && rawVal ? toDmyDash(rawVal) : rawVal);
      }
    }
    
    const query = `INSERT INTO dp_system.dbo.App_GiaoVien (${columns.join(', ')}) VALUES (${values.join(', ')})`;
    await request.query(query);
    
    const { invalidateExpiryNotificationsCache } = await import('@/lib/system-notifications');
    invalidateExpiryNotificationsCache();
    revalidatePath('/teachers');
    return { success: true };
  } catch (err: any) {
    console.error('Error adding teacher:', err);
    return { success: false, error: err.message };
  }
}
