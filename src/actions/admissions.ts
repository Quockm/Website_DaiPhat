"use server";

import { revalidatePath } from 'next/cache';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession, requireAuth, requireModulePermission } from '@/lib/auth';
import {
  isMotoLicenseHang,
  isTienThanhOtoScopedRole,
  TIEN_THANH_CENTER_NAME,
} from '@/lib/permissions';
import { getConfigRates } from './courses';
import { getFeeNorms } from './settings';
import { toDmyDash } from '@/lib/date-utils';

const WAITING_QUEUE_CODE = 'HANG_CHO';

async function requireAdmissionOrTienThanhOto(extraModules: string[] = []) {
  const session = await requireAuth();
  if (isTienThanhOtoScopedRole(session.role)) {
    return { session, isTienThanhOtoOnly: true };
  }
  await requireModulePermission(["tuyen_sinh", ...extraModules]);
  return { session, isTienThanhOtoOnly: false };
}

async function ensureAdmissionColumns(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF COL_LENGTH('App_HocVien_V2', 'NguoiNhap') IS NULL
      ALTER TABLE App_HocVien_V2 ADD NguoiNhap NVARCHAR(255) NULL;
    IF COL_LENGTH('App_HocVien_V2', 'LoaiTaiKhoanNhap') IS NULL
      ALTER TABLE App_HocVien_V2 ADD LoaiTaiKhoanNhap NVARCHAR(100) NULL;
    IF COL_LENGTH('App_HocVien_V2', 'HangDangKy') IS NULL
      ALTER TABLE App_HocVien_V2 ADD HangDangKy NVARCHAR(20) NULL;
    IF COL_LENGTH('App_HocVien_V2', 'TrungTamDangKy') IS NULL
      ALTER TABLE App_HocVien_V2 ADD TrungTamDangKy NVARCHAR(100) NULL;
    IF COL_LENGTH('App_Users', 'BoPhanNhap') IS NULL
      ALTER TABLE App_Users ADD BoPhanNhap NVARCHAR(100) NULL;
  `);
}

export async function getCurrentAdmissionRecorder() {
  try {
    const session = await getSession();
    if (!session) {
      return {
        nguoiNhap: 'Chưa xác định',
        loaiTaiKhoanNhap: 'Tuyển sinh Văn phòng',
        role: 'Guest',
      };
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureAdmissionColumns(pool);

    const uRes = await pool
      .request()
      .input('UID', sql.Int, session.id)
      .query(`SELECT TOP 1 FullName, Role, BoPhanNhap FROM App_Users WHERE ID = @UID`);

    if (uRes.recordset.length > 0) {
      const u = uRes.recordset[0];
      const loai =
        u.BoPhanNhap ||
        (u.Role === 'Tuyển sinh Sân' ? 'Tuyển sinh Sân' : 'Tuyển sinh Văn phòng');
      return {
        nguoiNhap: u.FullName || session.fullName || session.username,
        loaiTaiKhoanNhap: loai,
        role: u.Role || session.role,
      };
    }

    return {
      nguoiNhap: session.fullName || session.username,
      loaiTaiKhoanNhap:
        session.boPhan ||
        (session.role === 'Tuyển sinh Sân' ? 'Tuyển sinh Sân' : 'Tuyển sinh Văn phòng'),
      role: session.role,
    };
  } catch (err) {
    return {
      nguoiNhap: 'Hệ thống',
      loaiTaiKhoanNhap: 'Tuyển sinh Văn phòng',
      role: 'Admin',
    };
  }
}

export interface AdmissionStudent {
  stt: number;
  name: string;
  dob: string;
  phone: string;
  cccd: string;
  teacher: string;
  ngayNop: string;
  hocPhi: number;
  mucPhi: number;
  thieu: number;
  hinhThuc: string;
  ghiChu: string;
}

export interface AdmissionCourse {
  name: string;
  category: string;
  students: AdmissionStudent[];
}

export async function getAdmissionsData(): Promise<AdmissionCourse[]> {
  return [];
}

function parseFlexibleDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr || dateStr === '-') return null;
  const normalized = dateStr.trim().replace(/\//g, '-');
  const parts = normalized.split('-');
  if (parts.length !== 3) return null;
  if (parseInt(parts[0]) > 1000) {
    return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  }
  return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
}

function extractMonthYearKey(dateStr: string | null | undefined): string {
  if (!dateStr || dateStr === '-') return '';
  const cleaned = dateStr.trim().split(' ')[0].replace(/\//g, '-');
  const parts = cleaned.split('-');
  if (parts.length !== 3) return '';
  if (parts[0].length === 4) {
    return `${parts[0]}-${parts[1].padStart(2, '0')}`;
  }
  if (parts[2].length === 4) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}`;
  }
  return '';
}

export async function getCoursesForAdmissions(type: 'MOTO' | 'OTO') {
  try {
    const session = await getSession();
    const isTienThanhOtoOnly = Boolean(
      session && isTienThanhOtoScopedRole(session.role)
    );
    if (isTienThanhOtoOnly && type !== 'OTO') {
      return [];
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const [result, zaloGroupRes] = await Promise.all([
      pool.request().query(`
      SELECT 
        a.MaKhoa as id,
        ISNULL(a.TenKhoa, a.MaKhoa) as name,
        a.Hang as hangXe,
        ISNULL(hv.cnt, 0) as soHocVienDaNhap,
        ISNULL(xe.cnt, 0) as soXe,
        ISNULL(gv.cnt, 0) as soGV,
        ISNULL(a.LuuLuong, 0) as luuLuong,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), a.NgayKhaiGiang) as khaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), a.NgayBeGiang) as beGiang,
        ISNULL(a.NgaySatHach, '') as satHach,
        ISNULL(a.TinhTrang, N'Chưa khai giảng') as status,
        CASE 
          WHEN a.Hang IN ('A1', 'A') THEN 'MOTO'
          ELSE 'OTO'
        END as type,
        ISNULL(a.TrungTam, N'Đại Phát') as trungTam
      FROM App_Khoa a
      LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      LEFT JOIN (
        SELECT LTRIM(RTRIM(MaKhoa)) as mk, COUNT(*) as cnt
        FROM App_HocVien_V2
        GROUP BY LTRIM(RTRIM(MaKhoa))
      ) hv ON LTRIM(RTRIM(a.MaKhoa)) = hv.mk
      LEFT JOIN (
        SELECT LTRIM(RTRIM(MaKhoa)) as mk, COUNT(*) as cnt
        FROM App_PhanCong_Xe
        GROUP BY LTRIM(RTRIM(MaKhoa))
      ) xe ON LTRIM(RTRIM(a.MaKhoa)) = xe.mk
      LEFT JOIN (
        SELECT LTRIM(RTRIM(MaKhoa)) as mk, COUNT(*) as cnt
        FROM App_PhanCong_GV
        GROUP BY LTRIM(RTRIM(MaKhoa))
      ) gv ON LTRIM(RTRIM(a.MaKhoa)) = gv.mk
      ORDER BY a.Id DESC
    `),
      pool.request().query(`
      IF OBJECT_ID('dbo.ZaloOA_CourseGroups', 'U') IS NOT NULL
      BEGIN
        SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, GroupName, GroupLink
        FROM dbo.ZaloOA_CourseGroups
        WHERE Status = N'ACTIVE'
          AND NULLIF(LTRIM(RTRIM(GroupLink)), N'') IS NOT NULL
      END
    `),
    ]);

    const zaloGroupMap = new Map<string, { name: string | null; link: string | null }>();
    if (Array.isArray(zaloGroupRes?.recordset)) {
      for (const zg of zaloGroupRes.recordset) {
        const key = String(zg.MaKhoa || '').trim().toUpperCase();
        if (key) {
          zaloGroupMap.set(key, {
            name: zg.GroupName ? String(zg.GroupName).trim() : null,
            link: zg.GroupLink ? String(zg.GroupLink).trim() : null,
          });
        }
      }
    }
    
    const today = new Date().setHours(0, 0, 0, 0);

    return result.recordset
      .filter(r => {
        if (r.type !== type) return false;
        if (
          isTienThanhOtoOnly &&
          String(r.trungTam || '').trim() !== TIEN_THANH_CENTER_NAME
        ) {
          return false;
        }

        // Khóa đã chốt sang "Đang đào tạo" (Phòng Đào tạo quản lý) -> không hiển thị để nhập hồ sơ trên Tuyển sinh (cả Ô tô & Mô tô, 2 trung tâm)
        if (String(r.status || '').trim() === 'Đang đào tạo') return false;

        // MOTO đào tạo liên tục nên trả về toàn bộ các khóa để lọc theo tháng & xem sĩ số từng khóa
        if (type === 'MOTO') {
          return true;
        }
        
        // OTO: Exclude courses that are waiting for approval or are finished
        if (r.status === 'Chờ duyệt' || r.status === 'Đã bế giảng' || r.status === 'Đã sát hạch') return false;
        
        // OTO: Filter out completed courses (beGiang is in the past)
        const bgDate = parseFlexibleDate(r.beGiang)?.getTime();
        if (bgDate && bgDate < today) return false;
        
        return true;
      })
      .map(r => {
        const entered = r.soHocVienDaNhap || 0;
        const cap = r.luuLuong || 0;
        const isFull = cap > 0 && entered >= cap;
        const monthKey = extractMonthYearKey(r.khaiGiang) || extractMonthYearKey(r.beGiang);
        const sortTs = parseFlexibleDate(r.khaiGiang)?.getTime() || parseFlexibleDate(r.beGiang)?.getTime() || 0;
        const zg = zaloGroupMap.get(String(r.id || '').trim().toUpperCase());
        return {
          id: r.id,
          name: r.name,
          hangXe: r.hangXe,
          soHocVienDaNhap: entered,
          soXe: r.soXe || 0,
          soGV: r.soGV || 0,
          luuLuong: cap,
          khaiGiang: r.khaiGiang,
          beGiang: r.beGiang,
          satHach: r.satHach,
          status: r.status,
          trungTam: r.trungTam,
          monthKey,
          sortTs,
          isFull,
          zaloGroupLink: zg?.link || null,
          zaloGroupName: zg?.name || null,
        };
      })
      .sort((a, b) => {
        if (type === 'MOTO') {
          return b.sortTs - a.sortTs;
        }
        if (a.isFull !== b.isFull) return a.isFull ? 1 : -1;
        return b.sortTs - a.sortTs;
      });
  } catch (err: any) {
    console.error("Error fetching courses for admissions:", err);
    return [];
  }
}

export async function getCourseDetailsForAdmissions(maKhoa: string) {
  try {
    const session = await getSession();
    const isTienThanhOtoOnly = Boolean(
      session && isTienThanhOtoScopedRole(session.role)
    );
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureAdmissionColumns(pool);

    const centerRes = await pool
      .request()
      .input('MaKhoa', sql.NVarChar, maKhoa)
      .query(`SELECT TOP 1 ISNULL(NULLIF(LTRIM(RTRIM(TrungTam)), N''), N'Đại Phát') AS TrungTam, LTRIM(RTRIM(ISNULL(Hang, N''))) AS Hang FROM App_Khoa WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))`);
    const courseCenter: string = centerRes.recordset[0]?.TrungTam || 'Đại Phát';
    const courseHang: string = centerRes.recordset[0]?.Hang || '';

    if (
      isTienThanhOtoOnly &&
      (!centerRes.recordset[0] ||
        courseCenter !== TIEN_THANH_CENTER_NAME ||
        isMotoLicenseHang(courseHang))
    ) {
      return { students: [], teachers: [], cars: [], rates: {}, feeNorms: {} };
    }
    
    const [studentsRes, teachersRes, carsRes, rates, feeNorms] = await Promise.all([
      pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT MaDK as Id, HoTen, NgaySinh, CCCD, SDT as SoDienThoai, NgayNhap, 
                 LTRIM(RTRIM(GiaoVien)) as GiaoVien, LTRIM(RTRIM(DauMoi)) as DauMoi, 
                 NguoiNop, TienThu, HinhThucThu, DaNop, ConNo,
                 NguoiNhap, LoaiTaiKhoanNhap
          FROM App_HocVien_V2
          WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
          ORDER BY NgayNhap ASC, MaDK ASC
        `),
      pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT pg.MaGV as id, ISNULL(g.HoTen, N'Chưa có tên GV') as name
          FROM App_PhanCong_GV pg
          LEFT JOIN App_GiaoVien g ON LTRIM(RTRIM(pg.MaGV)) = LTRIM(RTRIM(CAST(g.Id AS NVARCHAR(50))))
          WHERE LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT px.BienSoXe as bienSo, ISNULL(x.ChuXe, N'Chưa có chủ xe') as chuXe
          FROM App_PhanCong_Xe px
          LEFT JOIN App_PhuongTien x ON LTRIM(RTRIM(px.BienSoXe)) = LTRIM(RTRIM(x.BienSo))
          WHERE LTRIM(RTRIM(px.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      getConfigRates(courseCenter),
      getFeeNorms(courseCenter),
    ]);

    return {
      students: studentsRes.recordset.map(r => ({
        id: r.Id,
        hoTen: r.HoTen,
        ngaySinh: r.NgaySinh,
        cccd: r.CCCD,
        soDienThoai: r.SoDienThoai,
        ngayNhap: r.NgayNhap,
        giaoVien: r.GiaoVien,
        dauMoi: r.DauMoi,
        nguoiNop: r.NguoiNop,
        tienThu: r.TienThu,
        hinhThucThu: r.HinhThucThu,
        daNop: r.DaNop,
        conNo: r.ConNo,
        nguoiNhap: r.NguoiNhap || null,
        loaiTaiKhoanNhap: r.LoaiTaiKhoanNhap || null,
      })),
      teachers: teachersRes.recordset.map(r => ({
        id: r.id?.trim(),
        name: r.name?.trim()
      })),
      cars: carsRes.recordset.map(r => ({
        bienSo: r.bienSo?.trim(),
        chuXe: r.chuXe?.trim()
      })),
      rates,
      feeNorms
    };
  } catch (err: any) {
    console.error("Error getting details", err);
    return { students: [], teachers: [], cars: [], rates: {}, feeNorms: {} };
  }
}

export async function addStudent(data: {
  maKhoa: string;
  hoTen: string;
  ngaySinh: string;
  cccd: string;
  soDienThoai: string;
  giaoVien?: string;
  nguoiNop?: string;
  tienThu?: string;
  hinhThucThu?: string;
  daNop?: number;
  conNo?: number;
  dauMoi?: string;
}) {
  try {
    const { isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto();
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureAdmissionColumns(pool);
    const recorder = await getCurrentAdmissionRecorder();

    // Kiểm tra trạng thái khóa & lưu lượng còn có thể nhập
    const courseCheck = await pool.request()
      .input('CheckKhoa', sql.NVarChar, data.maKhoa)
      .input('CheckCCCD', sql.NVarChar, data.cccd.trim())
      .query(`
        SELECT TOP 1
          ISNULL(a.TinhTrang, N'') as TinhTrang,
          ISNULL(a.Hang, N'') as Hang,
          ISNULL(a.TrungTam, N'Đại Phát') as TrungTam,
          ISNULL(a.LuuLuong, 0) as LuuLuong,
          (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))) as CurrentCount,
          (SELECT COUNT(*) FROM App_HocVien_V2 h2 WHERE LTRIM(RTRIM(h2.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa)) AND LTRIM(RTRIM(h2.CCCD)) = @CheckCCCD) as DupCCCD
        FROM App_Khoa a
        WHERE LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(@CheckKhoa))
      `);

    if (courseCheck.recordset.length === 0) {
      return { success: false, error: "Không tìm thấy thông tin khóa đào tạo!" };
    }

    const cInfo = courseCheck.recordset[0];
    const isMoto = cInfo.Hang === 'A1' || cInfo.Hang === 'A';
    if (
      isTienThanhOtoOnly &&
      (isMoto ||
        isMotoLicenseHang(cInfo.Hang) ||
        String(cInfo.TrungTam || '').trim() !== TIEN_THANH_CENTER_NAME)
    ) {
      return {
        success: false,
        error: 'Tài khoản này chỉ được phép nhập hồ sơ Ô tô cho Trung tâm Tiến Thành!',
      };
    }
    if (isMoto && cInfo.TinhTrang !== 'Đang tuyển sinh') {
      return {
        success: false,
        error: `Khóa đang ở trạng thái "${cInfo.TinhTrang}". Chỉ được phép nhập học viên khi khóa ở trạng thái "Đang tuyển sinh"!`,
      };
    }
    if (!isMoto && cInfo.TinhTrang !== 'Đang tuyển sinh' && cInfo.TinhTrang !== 'Mới tạo') {
      return {
        success: false,
        error: `Khóa đang ở trạng thái "${cInfo.TinhTrang}", không thể nhập thêm học viên!`,
      };
    }
    if (cInfo.LuuLuong > 0 && cInfo.CurrentCount >= cInfo.LuuLuong) {
      return {
        success: false,
        error: `Khóa đã đủ lưu lượng tối đa (${cInfo.CurrentCount}/${cInfo.LuuLuong} học viên), không thể nhập thêm!`,
      };
    }
    if (cInfo.DupCCCD > 0) {
      return {
        success: false,
        error: `Số CCCD "${data.cccd.trim()}" đã tồn tại trong khóa này!`,
      };
    }

    const request = new sql.Request(pool);
    
    const now = new Date();
    const pad = (n: number, w: number) => n.toString().padStart(w, '0');
    const rand = Math.floor(Math.random() * 90 + 10);
    const maDK = `WEB-${now.getFullYear()}${pad(now.getMonth()+1, 2)}${pad(now.getDate(), 2)}${pad(now.getHours(), 2)}${pad(now.getMinutes(), 2)}${pad(now.getSeconds(), 2)}${pad(now.getMilliseconds(), 3)}-${rand}`;
    
    request.input('MaDK', sql.NVarChar, maDK);
    request.input('MaKhoa', sql.NVarChar, data.maKhoa);
    request.input('HoTen', sql.NVarChar, data.hoTen.trim());
    request.input('NgaySinh', sql.NVarChar, toDmyDash(data.ngaySinh));
    request.input('CCCD', sql.NVarChar, data.cccd.trim());
    request.input('SoDienThoai', sql.NVarChar, data.soDienThoai.trim());
    request.input('GiaoVien', sql.NVarChar, data.giaoVien || '');
    request.input('NguoiNop', sql.NVarChar, data.nguoiNop || '');
    request.input('TienThu', sql.NVarChar, data.tienThu || '');
    request.input('HinhThucThu', sql.NVarChar, data.hinhThucThu || '');
    request.input('DaNop', sql.Int, data.daNop || 0);
    request.input('ConNo', sql.Int, data.conNo || 0);
    request.input('DauMoi', sql.NVarChar, data.dauMoi || '');
    request.input('NguoiNhap', sql.NVarChar, recorder.nguoiNhap);
    request.input('LoaiTaiKhoanNhap', sql.NVarChar, recorder.loaiTaiKhoanNhap);
    request.input('HangDangKy', sql.NVarChar, cInfo.Hang || '');
    request.input('TrungTamDangKy', sql.NVarChar, cInfo.TrungTam || 'Đại Phát');
    
    await request.query(`
      INSERT INTO App_HocVien_V2 (
        MaDK, MaKhoa, HoTen, NgaySinh, CCCD, SDT, GiaoVien, DauMoi, NguoiNop,
        TienThu, HinhThucThu, NgayNhap, DaNop, ConNo,
        NguoiNhap, LoaiTaiKhoanNhap, HangDangKy, TrungTamDangKy
      )
      VALUES (
        @MaDK, @MaKhoa, @HoTen, @NgaySinh, @CCCD, @SoDienThoai, @GiaoVien, @DauMoi, @NguoiNop,
        @TienThu, @HinhThucThu, GETDATE(), @DaNop, @ConNo,
        @NguoiNhap, @LoaiTaiKhoanNhap, @HangDangKy, @TrungTamDangKy
      )
    `);
    
    await request.query(`
      UPDATE App_Khoa 
      SET TinhTrang = N'Đang tuyển sinh' 
      WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa)) AND TinhTrang = N'Mới tạo'
    `);
    
    revalidatePath('/courses');
    revalidatePath('/admissions/moto');
    revalidatePath('/admissions/oto');
    revalidatePath('/admissions/list');
    revalidatePath('/admissions/students');
    
    return { success: true };
  } catch (err: any) {
    console.error("Error adding student:", err);
    return { success: false, error: err.message };
  }
}

export async function updateAdmissionStudent(data: {
  maDK: string;
  hoTen: string;
  ngaySinh: string;
  cccd: string;
  soDienThoai: string;
  nguoiNop?: string;
  tienThu?: string;
  hinhThucThu?: string;
  daNop?: number;
  conNo?: number;
  ghiChu?: string;
}) {
  try {
    const { session, isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto([
      "dao_tao_khoa",
    ]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const stRes = await pool.request()
      .input('CheckMaDK', sql.NVarChar, data.maDK)
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(ISNULL(h.MaKhoa, N''))) as MaKhoa,
          ISNULL(h.HoTen, N'') as OldHoTen,
          ISNULL(h.NgaySinh, N'') as OldNgaySinh,
          ISNULL(h.CCCD, N'') as OldCCCD,
          ISNULL(h.SDT, N'') as OldSDT,
          ISNULL(k.Hang, N'') as Hang,
          ISNULL(k.TinhTrang, N'') as TinhTrang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), ISNULL(NULLIF(LTRIM(RTRIM(h.TrungTamDangKy)), N''), N'Đại Phát')) as EffectiveTrungTam,
          ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), ISNULL(h.HangDangKy, N'')) as EffectiveHang
        FROM App_HocVien_V2 h
        LEFT JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        WHERE h.MaDK = @CheckMaDK
      `);

    if (isTienThanhOtoOnly) {
      const target = stRes.recordset[0];
      if (
        !target ||
        target.EffectiveTrungTam !== TIEN_THANH_CENTER_NAME ||
        isMotoLicenseHang(target.EffectiveHang)
      ) {
        return {
          success: false,
          error: 'Tài khoản này chỉ được phép cập nhật hồ sơ Ô tô của Trung tâm Tiến Thành!',
        };
      }
    }

    let lockIdentityFieldsForAccountant = false;
    if (stRes.recordset.length > 0) {
      const row = stRes.recordset[0];
      const isQueue = row.MaKhoa === WAITING_QUEUE_CODE;
      const isOpenAdmission = row.TinhTrang === 'Đang tuyển sinh' || row.TinhTrang === 'Mới tạo';
      const isTrainingManager = session.role === 'Admin' || session.role === 'Đào tạo';
      const isAccountant = session.role === 'Kế toán';

      if (!isQueue && !isOpenAdmission && !isTrainingManager) {
        if (isAccountant) {
          // Kế toán chỉ được cập nhật thu học phí / công nợ / ghi chú khi khóa đã sang Đào tạo quản lý
          lockIdentityFieldsForAccountant = true;
        } else {
          return {
            success: false,
            error: `Khóa đã bàn giao sang Phòng Đào tạo quản lý (${row.TinhTrang || 'Đã chốt'}), bộ phận Tuyển sinh không được phép chỉnh sửa học viên!`,
          };
        }
      }
    }

    const existingRow = stRes.recordset[0];
    const nextHoTen = lockIdentityFieldsForAccountant && existingRow ? existingRow.OldHoTen : data.hoTen.trim();
    const nextNgaySinh = lockIdentityFieldsForAccountant && existingRow ? existingRow.OldNgaySinh : toDmyDash(data.ngaySinh);
    const nextCccd = lockIdentityFieldsForAccountant && existingRow ? existingRow.OldCCCD : data.cccd.trim();
    const nextSdt = lockIdentityFieldsForAccountant && existingRow ? existingRow.OldSDT : data.soDienThoai.trim();

    await pool.request()
      .input('MaDK', sql.NVarChar, data.maDK)
      .input('HoTen', sql.NVarChar, nextHoTen)
      .input('NgaySinh', sql.NVarChar, nextNgaySinh)
      .input('CCCD', sql.NVarChar, nextCccd)
      .input('SDT', sql.NVarChar, nextSdt)
      .input('NguoiNop', sql.NVarChar, data.nguoiNop || '')
      .input('TienThu', sql.NVarChar, data.tienThu || '')
      .input('HinhThucThu', sql.NVarChar, data.hinhThucThu || '')
      .input('DaNop', sql.Int, data.daNop || 0)
      .input('ConNo', sql.Int, data.conNo || 0)
      .input('HasGhiChu', sql.Bit, data.ghiChu !== undefined ? 1 : 0)
      .input('GhiChu', sql.NVarChar, data.ghiChu ?? '')
      .query(`
        UPDATE App_HocVien_V2
        SET HoTen = @HoTen,
            NgaySinh = @NgaySinh,
            CCCD = @CCCD,
            SDT = @SDT,
            NguoiNop = @NguoiNop,
            TienThu = @TienThu,
            HinhThucThu = @HinhThucThu,
            DaNop = @DaNop,
            ConNo = @ConNo,
            GhiChu = CASE WHEN @HasGhiChu = 1 THEN @GhiChu ELSE GhiChu END
        WHERE MaDK = @MaDK
      `);

    revalidatePath('/admissions/queue');
    revalidatePath('/admissions/moto');
    revalidatePath('/admissions/oto');
    revalidatePath('/admissions/list');
    revalidatePath('/admissions/students');
    revalidatePath('/courses');
    revalidatePath('/courses/approval');
    return { success: true };
  } catch (err: any) {
    console.error("Error updating admission student:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteAdmissionStudent(maDK: string) {
  try {
    const { session, isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto([
      "dao_tao_khoa",
    ]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const stRes = await pool.request()
      .input('CheckMaDK', sql.NVarChar, maDK)
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(ISNULL(h.MaKhoa, N''))) as MaKhoa,
          ISNULL(k.Hang, N'') as Hang,
          ISNULL(k.TinhTrang, N'') as TinhTrang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), ISNULL(NULLIF(LTRIM(RTRIM(h.TrungTamDangKy)), N''), N'Đại Phát')) as EffectiveTrungTam,
          ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), ISNULL(h.HangDangKy, N'')) as EffectiveHang
        FROM App_HocVien_V2 h
        LEFT JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(h.MaKhoa))
        WHERE h.MaDK = @CheckMaDK
      `);
    if (isTienThanhOtoOnly) {
      const target = stRes.recordset[0];
      if (
        !target ||
        target.EffectiveTrungTam !== TIEN_THANH_CENTER_NAME ||
        isMotoLicenseHang(target.EffectiveHang)
      ) {
        return {
          success: false,
          error: 'Tài khoản này chỉ được phép xóa hồ sơ Ô tô của Trung tâm Tiến Thành!',
        };
      }
    }
    if (stRes.recordset.length > 0) {
      const { MaKhoa, TinhTrang } = stRes.recordset[0];
      const isQueue = MaKhoa === WAITING_QUEUE_CODE;
      const isOpenAdmission = TinhTrang === 'Đang tuyển sinh' || TinhTrang === 'Mới tạo';
      const isTrainingManager = session.role === 'Admin' || session.role === 'Đào tạo';
      if (!isQueue && !isOpenAdmission && !isTrainingManager) {
        return {
          success: false,
          error: `Khóa đã bàn giao sang Phòng Đào tạo quản lý (${TinhTrang || 'Đã chốt'}), không được phép xóa học viên!`,
        };
      }
    }

    await pool.request()
      .input('MaDK', sql.NVarChar, maDK)
      .query(`DELETE FROM App_HocVien_V2 WHERE MaDK = @MaDK`);

    revalidatePath('/admissions/moto');
    revalidatePath('/admissions/oto');
    revalidatePath('/admissions/list');
    revalidatePath('/admissions/students');
    revalidatePath('/courses');
    revalidatePath('/courses/approval');
    return { success: true };
  } catch (err: any) {
    console.error("Error deleting admission student:", err);
    return { success: false, error: err.message };
  }
}

export async function getNewlyCreatedCourses() {
  try {
    const session = await getSession();
    const isTienThanhOtoOnly = Boolean(
      session && isTienThanhOtoScopedRole(session.role)
    );
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const req = pool.request();
    let whereExtra = '';
    if (isTienThanhOtoOnly) {
      req.input('TrungTamTT', sql.NVarChar, TIEN_THANH_CENTER_NAME);
      whereExtra = ` AND ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát') = @TrungTamTT AND ISNULL(a.Hang, N'') NOT IN (N'A1', N'A', N'A2')`;
    }
    const result = await req.query(`
      SELECT 
        a.MaKhoa as id,
        ISNULL(a.TenKhoa, a.MaKhoa) as name,
        a.Hang as hangXe,
        (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))) as soHocVienDaNhap,
        ISNULL(a.LuuLuong, 0) as luuLuong,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), a.NgayKhaiGiang) as khaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), a.NgayBeGiang) as beGiang,
        ISNULL(a.NgaySatHach, '') as satHach,
        ISNULL(a.TinhTrang, N'Mới tạo') as status,
        ISNULL(a.TrungTam, N'Đại Phát') as trungTam,
        ISNULL(a.DuyetXe, 0) as duyetXe,
        ISNULL(a.DuyetGV, 0) as duyetGV
      FROM App_Khoa a
      LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
      WHERE a.TinhTrang IN (N'Mới tạo', N'Đang tuyển sinh', N'Chờ duyệt')${whereExtra}
    `);
    
    const todayStart = new Date().setHours(0, 0, 0, 0);
    const nowMs = new Date().getTime();

    return result.recordset
      .filter(r => {
        // Hide historical courses whose closing date has already passed
        const bgDate = parseFlexibleDate(r.beGiang)?.getTime();
        if (bgDate && bgDate < todayStart) return false;
        return true;
      })
      .map(r => ({
        id: r.id,
        name: r.name,
        hangXe: r.hangXe,
        soHocVienDaNhap: r.soHocVienDaNhap || 0,
        luuLuong: r.luuLuong,
        khaiGiang: r.khaiGiang,
        status: r.status,
        trungTam: r.trungTam || 'Đại Phát',
        duyetXe: Boolean(r.duyetXe),
        duyetGV: Boolean(r.duyetGV),
        isPendingApproval: r.status === 'Chờ duyệt' || r.status === 'Mới tạo',
        distance: parseFlexibleDate(r.khaiGiang) ? Math.abs(parseFlexibleDate(r.khaiGiang)!.getTime() - nowMs) : Infinity
      }))
      .sort((a, b) => {
        if (a.isPendingApproval !== b.isPendingApproval) {
          return a.isPendingApproval ? -1 : 1;
        }
        return a.distance - b.distance;
      });
  } catch (err) {
    console.error("Error fetching newly created courses:", err);
    return [];
  }
}

export async function submitCourseForApproval(maKhoa: string) {
  try {
    const { session, isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto();
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const infoRes = await pool
      .request()
      .input('MaKhoa', sql.NVarChar, maKhoa)
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(MaKhoa)) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(TenKhoa)), N''), LTRIM(RTRIM(MaKhoa))) AS TenKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(TrungTam)), N''), N'Đại Phát') AS TrungTam,
          ISNULL(Hang, N'') AS Hang,
          ISNULL(LuuLuong, 0) AS LuuLuong,
          (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(App_Khoa.MaKhoa))) AS HvCount
        FROM App_Khoa
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);
    const row = infoRes.recordset[0];
    if (!row) {
      return { success: false, error: 'Không tìm thấy khóa học!' };
    }
    if (
      isTienThanhOtoOnly &&
      (row.TrungTam !== TIEN_THANH_CENTER_NAME || isMotoLicenseHang(row.Hang))
    ) {
      return {
        success: false,
        error: 'Tài khoản này chỉ được phép gửi duyệt khóa Ô tô của Trung tâm Tiến Thành!',
      };
    }
    await pool.request()
      .input('MaKhoa', sql.NVarChar, maKhoa)
      .query(`
        UPDATE App_Khoa 
        SET TinhTrang = N'Chờ duyệt' 
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);

    const { emitSystemNotification } = await import('@/lib/system-notifications');
    const actorName = session.fullName || session.username || 'Bộ phận Tuyển sinh';
    await emitSystemNotification({
      category: 'pending_review',
      title: `Trình duyệt khóa tuyển sinh: ${row.TenKhoa} (Hạng ${row.Hang})`,
      message: `${actorName} vừa gửi trình duyệt khóa ${row.TenKhoa} [${row.MaKhoa}] (${row.HvCount}/${row.LuuLuong} HV) tại cơ sở ${row.TrungTam}. Đề nghị Phòng Đào tạo & Ban Giám đốc kiểm tra xét duyệt.`,
      linkUrl: '/courses/approval',
      moduleIds: ['dao_tao_khoa'],
      actorName,
    });

    revalidatePath('/admissions/moto');
    revalidatePath('/admissions/oto');
    revalidatePath('/admissions/list');
    revalidatePath('/admissions/approval');
    revalidatePath('/courses/approval');
    revalidatePath('/courses');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function urgeCourseApproval(
  maKhoa?: string,
  options?: { autoSubmitIfEnrolling?: boolean }
) {
  try {
    const { session, isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto([
      'dao_tao_khoa',
      'dao_tao',
    ]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const {
      emitSystemNotification,
      ensureSystemNotificationSchema,
    } = await import('@/lib/system-notifications');
    await ensureSystemNotificationSchema(pool);

    const actorName = session.fullName || session.username || 'Bộ phận Tuyển sinh';
    const actorDept = session.boPhan ? `${actorName} (${session.boPhan})` : actorName;

    // Chế độ hối duyệt hàng loạt các khóa đang chờ duyệt
    if (!maKhoa || maKhoa === 'ALL_PENDING') {
      const req = pool.request();
      let extra = '';
      if (isTienThanhOtoOnly) {
        req.input('TT', sql.NVarChar, TIEN_THANH_CENTER_NAME);
        extra = ` AND ISNULL(NULLIF(LTRIM(RTRIM(TrungTam)), N''), N'Đại Phát') = @TT AND ISNULL(Hang, N'') NOT IN (N'A1', N'A', N'A2')`;
      }
      const pendingRes = await req.query(`
        SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa,
               ISNULL(NULLIF(LTRIM(RTRIM(TenKhoa)), N''), LTRIM(RTRIM(MaKhoa))) AS TenKhoa,
               ISNULL(Hang, N'') AS Hang,
               ISNULL(TrungTam, N'Đại Phát') AS TrungTam
        FROM App_Khoa
        WHERE TinhTrang IN (N'Chờ duyệt', N'Mới tạo')${extra}
        ORDER BY Id DESC
      `);
      const list = pendingRes.recordset;
      if (list.length === 0) {
        return {
          success: false,
          error: 'Hiện không có khóa nào đang ở trạng thái Chờ duyệt.',
        };
      }

      const recentCheck = await pool.request().query(`
        SELECT TOP 1 Id
        FROM dbo.App_System_Notifications
        WHERE Category = 'pending_review'
          AND Title LIKE N'%Hối duyệt%'
          AND Message LIKE N'%tổng hợp%'
          AND CreatedAt >= DATEADD(minute, -2, GETDATE())
      `);
      if (recentCheck.recordset.length > 0) {
        return {
          success: true,
          alreadyUrgedRecently: true,
          message:
            'Đã gửi nhắc duyệt tổng hợp cách đây ít phút. Phòng Đào tạo & Ban Giám đốc đã nhận được thông báo!',
        };
      }

      const sample = list
        .slice(0, 4)
        .map((c: any) => `${c.TenKhoa} (${c.Hang})`)
        .join(', ');

      await emitSystemNotification({
        category: 'pending_review',
        title: `🔔 Hối duyệt ${list.length} khóa tuyển sinh đang chờ phê duyệt`,
        message: `${actorDept} gửi nhắc tổng hợp đề nghị Phòng Đào tạo & Ban Giám đốc ưu tiên xét duyệt ${list.length} khóa: ${sample}${
          list.length > 4 ? '...' : ''
        }.`,
        linkUrl: '/courses/approval',
        moduleIds: ['dao_tao_khoa'],
        actorName,
      });

      return {
        success: true,
        message: `Đã gửi thông báo hối duyệt ${list.length} khóa tới Phòng Đào tạo & Ban Giám đốc!`,
      };
    }

    // Hối duyệt 1 khóa cụ thể
    const cleanId = maKhoa.trim();
    const courseRes = await pool
      .request()
      .input('MaKhoa', sql.NVarChar, cleanId)
      .query(`
        SELECT TOP 1
          LTRIM(RTRIM(a.MaKhoa)) AS MaKhoa,
          ISNULL(NULLIF(LTRIM(RTRIM(a.TenKhoa)), N''), LTRIM(RTRIM(a.MaKhoa))) AS TenKhoa,
          ISNULL(a.Hang, N'') AS Hang,
          ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát') AS TrungTam,
          ISNULL(a.TinhTrang, N'Chờ duyệt') AS TinhTrang,
          ISNULL(a.LuuLuong, 0) AS LuuLuong,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), ISNULL(a.NgayKhaiGiang, N'')) AS KhaiGiang,
          (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))) AS HvCount
        FROM App_Khoa a
        LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
        WHERE LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);

    if (courseRes.recordset.length === 0) {
      return { success: false, error: 'Không tìm thấy khóa học cần hối duyệt!' };
    }

    const row = courseRes.recordset[0];
    if (
      isTienThanhOtoOnly &&
      (row.TrungTam !== TIEN_THANH_CENTER_NAME || isMotoLicenseHang(row.Hang))
    ) {
      return {
        success: false,
        error: 'Tài khoản này chỉ được phép thao tác trên khóa Ô tô của Trung tâm Tiến Thành!',
      };
    }

    let currentStatus = String(row.TinhTrang || '').trim();
    if (
      options?.autoSubmitIfEnrolling &&
      currentStatus === 'Đang tuyển sinh' &&
      Number(row.HvCount || 0) > 0
    ) {
      await pool
        .request()
        .input('MaKhoa', sql.NVarChar, cleanId)
        .query(`
          UPDATE App_Khoa
          SET TinhTrang = N'Chờ duyệt'
          WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `);
      currentStatus = 'Chờ duyệt';
      revalidatePath('/admissions/list');
      revalidatePath('/admissions/oto');
      revalidatePath('/admissions/moto');
      revalidatePath('/courses/approval');
      revalidatePath('/courses');
    }

    // Chống spam bấm liên tục trong 2 phút cho cùng 1 mã khóa
    const recentSingle = await pool
      .request()
      .input('Tag', sql.NVarChar, `%[${row.MaKhoa}]%`)
      .query(`
        SELECT TOP 1 Id
        FROM dbo.App_System_Notifications
        WHERE Category = 'pending_review'
          AND Title LIKE N'%Hối duyệt%'
          AND Message LIKE @Tag
          AND CreatedAt >= DATEADD(minute, -2, GETDATE())
      `);

    if (recentSingle.recordset.length > 0) {
      return {
        success: true,
        alreadyUrgedRecently: true,
        message: `Khóa "${row.TenKhoa}" vừa được gửi hối duyệt cách đây ít phút. Phòng Đào tạo & Ban Giám đốc đã nhận được thông báo!`,
      };
    }

    const hvCount = Number(row.HvCount || 0);
    const luuLuong = Number(row.LuuLuong || 0);
    const isPending = currentStatus === 'Chờ duyệt' || currentStatus === 'Mới tạo';
    const stageLabel = isPending
      ? hvCount > 0
        ? 'Chờ duyệt chốt hồ sơ đào tạo'
        : 'Chờ duyệt mở khóa tuyển sinh'
      : 'Đề nghị kiểm tra & duyệt khóa tuyển sinh';
    const kgText = row.KhaiGiang ? toDmyDash(row.KhaiGiang, true) : '';

    await emitSystemNotification({
      category: 'pending_review',
      title: `🔔 Hối duyệt khóa tuyển sinh: ${row.TenKhoa} (Hạng ${row.Hang})`,
      message: `${actorDept} đề nghị Phòng Đào tạo & Ban Giám đốc ưu tiên duyệt khóa ${row.TenKhoa} [${row.MaKhoa}] — ${stageLabel} (${hvCount}/${luuLuong} HV${
        kgText ? ` • KG: ${kgText}` : ''
      }) tại cơ sở ${row.TrungTam}.`,
      linkUrl: isPending
        ? '/courses/approval'
        : `/courses/${encodeURIComponent(row.MaKhoa)}`,
      moduleIds: ['dao_tao_khoa'],
      actorName,
    });

    return {
      success: true,
      transitionedToPending: currentStatus === 'Chờ duyệt',
      message: `Đã gửi thông báo hối duyệt khóa "${row.TenKhoa}" tới Phòng Đào tạo & Ban Giám đốc!`,
    };
  } catch (err: any) {
    console.error('Error urgeCourseApproval:', err);
    return {
      success: false,
      error: err?.message || 'Không thể gửi thông báo hối duyệt.',
    };
  }
}

export async function getPendingApprovalCourses() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const result = await pool.request().query(`
      SELECT 
        a.MaKhoa as id,
        ISNULL(a.TenKhoa, a.MaKhoa) as name,
        a.Hang as hangXe,
        (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))) as soHocVienDaNhap,
        ISNULL(a.LuuLuong, 0) as luuLuong,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), a.NgayKhaiGiang) as khaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), a.NgayBeGiang) as beGiang,
        ISNULL(a.NgaySatHach, '') as satHach,
        ISNULL(a.TinhTrang, N'Chờ duyệt') as status,
        ISNULL(a.TrungTam, N'Đại Phát') as trungTam,
        ISNULL(a.DuyetXe, 0) as duyetXe,
        ISNULL(a.DuyetGV, 0) as duyetGV,
        ISNULL(a.DuyetHoSo, 0) as duyetHoSo
      FROM App_Khoa a
      LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
      WHERE a.TinhTrang IN (N'Chờ duyệt', N'Mới tạo')
      ORDER BY a.Id DESC
    `);
    return result.recordset.map(r => ({
      id: r.id,
      name: r.name,
      hangXe: r.hangXe,
      soHocVienDaNhap: r.soHocVienDaNhap || 0,
      luuLuong: r.luuLuong,
      khaiGiang: r.khaiGiang,
      status: r.status,
      trungTam: r.trungTam,
      duyetXe: r.duyetXe,
      duyetGV: r.duyetGV,
      duyetHoSo: r.duyetHoSo
    }));
  } catch (err) {
    console.error("Error fetching pending courses:", err);
    return [];
  }
}

export async function approveCourse(maKhoa: string) {
  try {
    await requireModulePermission("dao_tao_khoa");
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    
    const checkRes = await pool.request()
      .input('MaKhoa', sql.NVarChar, maKhoa)
      .query(`
        SELECT 
          ISNULL(Hang, '') as hangXe,
          ISNULL(DuyetXe, 0) as dx,
          ISNULL(DuyetGV, 0) as dg,
          ISNULL(DuyetHoSo, 0) as dh,
          (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(App_Khoa.MaKhoa))) as hvCount
        FROM App_Khoa
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);
      
    let nextStatus = 'Đang tuyển sinh';
    let markHoSo = false;
    let isMotoCourse = false;

    if (checkRes.recordset.length > 0) {
      const { hangXe, dx, dg, hvCount } = checkRes.recordset[0];
      const isMoto = hangXe === 'A' || hangXe === 'A1';
      isMotoCourse = isMoto;
      
      if (!isMoto && (!dx || !dg)) {
        throw new Error("Vui lòng duyệt đầy đủ Xe và Giáo viên trước khi phê duyệt khóa.");
      }

      // Chặng 2: khóa đã có học viên được trình duyệt -> chốt sang 'Đang đào tạo'
      // Chặng 1: khóa mới tạo chưa nhập học viên -> mở sang 'Đang tuyển sinh'
      if ((hvCount || 0) > 0) {
        nextStatus = 'Đang đào tạo';
        markHoSo = true;
      } else {
        nextStatus = 'Đang tuyển sinh';
      }
    }

    let missingCccdCount = 0;
    if (nextStatus === 'Đang đào tạo') {
      const missRes = await pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT COUNT(*) AS cnt
          FROM App_HocVien_V2
          WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
            AND (CCCD IS NULL OR LTRIM(RTRIM(CCCD)) = N'')
        `);
      missingCccdCount = Number(missRes.recordset[0]?.cnt) || 0;
    }

    await pool.request()
      .input('MaKhoa', sql.NVarChar, maKhoa)
      .input('NextStatus', sql.NVarChar, nextStatus)
      .input('MarkHoSo', sql.Bit, markHoSo ? 1 : 0)
      .query(`
        UPDATE App_Khoa 
        SET TinhTrang = @NextStatus,
            DuyetHoSo = CASE WHEN @MarkHoSo = 1 THEN 1 ELSE DuyetHoSo END
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);

    const warningSuffix =
      missingCccdCount > 0
        ? ` (Lưu ý: còn ${missingCccdCount} học viên chưa bổ sung số CCCD — cần cập nhật trước kỳ thi).`
        : '';

    const { emitSystemNotification } = await import('@/lib/system-notifications');
    await emitSystemNotification({
      category: 'pending_review',
      title: `Đã phê duyệt khóa ${maKhoa} → ${nextStatus}`,
      message: `Khóa đào tạo [${maKhoa}] đã được phê duyệt chuyển sang trạng thái '${nextStatus}'.${warningSuffix}`,
      linkUrl: `/courses/${encodeURIComponent(maKhoa.trim())}`,
      moduleIds: ['dao_tao_khoa', 'dao_tao', 'tuyen_sinh'],
    });

    if (nextStatus === 'Đang tuyển sinh') {
      const cleanMk = maKhoa.trim();
      const hasZaloRes = await pool
        .request()
        .input('MaKhoa', sql.NVarChar(100), cleanMk)
        .query(`
          IF OBJECT_ID('dbo.ZaloOA_CourseGroups', 'U') IS NOT NULL
            SELECT TOP 1 GroupLink FROM dbo.ZaloOA_CourseGroups
            WHERE LTRIM(RTRIM(MaKhoa)) = @MaKhoa
              AND Status = N'ACTIVE'
              AND NULLIF(LTRIM(RTRIM(GroupLink)), N'') IS NOT NULL
        `);
      const alreadyLinked = (hasZaloRes?.recordset?.length || 0) > 0;
      if (!alreadyLinked) {
        await emitSystemNotification({
          category: 'new_course',
          title: `Cần tạo nhóm Zalo & gắn link: ${cleanMk}`,
          message: `Khóa [${cleanMk}] vừa được duyệt mở tuyển sinh. Phòng Tuyển sinh vui lòng tạo nhóm Zalo lớp và bấm nút "Gắn link Zalo" trên trang Tuyển sinh ${isMotoCourse ? 'Mô tô' : 'Ô tô'}.`,
          linkUrl: isMotoCourse
            ? `/admissions/moto?course=${encodeURIComponent(cleanMk)}`
            : `/admissions/oto?course=${encodeURIComponent(cleanMk)}`,
          moduleIds: ['tuyen_sinh'],
        });
      }
    }

    revalidatePath('/');
    revalidatePath('/admissions/approval');
    revalidatePath('/courses/approval');
    revalidatePath('/admissions/list');
    revalidatePath('/admissions/moto');
    revalidatePath('/admissions/oto');
    revalidatePath('/courses');
    return { success: true, nextStatus, missingCccdCount };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getApprovalDetails(maKhoa: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    
    const [courseRes, carsRes, teachersRes, studentsRes] = await Promise.all([
      pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT 
            a.MaKhoa as id,
            ISNULL(a.TenKhoa, a.MaKhoa) as name,
            a.Hang as hangXe,
            ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), a.NgayKhaiGiang) as khaiGiang,
            ISNULL(a.TrungTam, N'Đại Phát') as trungTam,
            ISNULL(a.LuuLuong, 0) as luuLuong,
            ISNULL(a.DuyetXe, 0) as duyetXe,
            ISNULL(a.DuyetGV, 0) as duyetGV,
            ISNULL(a.DuyetHoSo, 0) as duyetHoSo
          FROM App_Khoa a
          LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
          WHERE LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT x.BienSo, x.HangXe, x.HangDaoTao, x.NhanHieu, x.HanGPTL, x.ChuXe, x.LoaiXe, x.HanDangKiem, x.HanPhiDAT
          FROM App_PhanCong_Xe px
          JOIN App_PhuongTien x ON LTRIM(RTRIM(px.BienSoXe)) = LTRIM(RTRIM(x.BienSo))
          WHERE LTRIM(RTRIM(px.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT g.HoTen, g.HangGPLX, g.HanGPLX, g.SDT, g.NgaySinh, g.CCCD, g.HangGVTH
          FROM App_PhanCong_GV pg
          JOIN App_GiaoVien g ON LTRIM(RTRIM(pg.MaGV)) = LTRIM(RTRIM(CAST(g.Id AS NVARCHAR(50))))
          WHERE LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool.request()
        .input('MaKhoa', sql.NVarChar, maKhoa)
        .query(`
          SELECT MaDK, HoTen, NgaySinh, CCCD, SDT, DauMoi, GiaoVien, NguoiNop
          FROM App_HocVien_V2
          WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
          ORDER BY NgayNhap ASC, MaDK ASC
        `),
    ]);
      
    const course = courseRes.recordset[0] || null;
    const cars = carsRes.recordset.map(r => ({
      bienSo: r.BienSo,
      hangXe: r.HangDaoTao || r.HangXe,
      nhanHieu: r.NhanHieu,
      hanGPTL: r.HanGPTL,
      chuXe: r.ChuXe,
      loaiXe: r.LoaiXe,
      hanDangKiem: r.HanDangKiem,
      hanPhiDAT: r.HanPhiDAT
    }));
    const teachers = teachersRes.recordset.map(r => ({
      hoTen: r.HoTen,
      hangGPLX: r.HangGPLX,
      hanGPLX: r.HanGPLX,
      sdt: r.SDT,
      ngaySinh: r.NgaySinh,
      cccd: r.CCCD,
      hangGVTH: r.HangGVTH
    }));
    const students = studentsRes.recordset.map(r => ({
      id: r.MaDK,
      maDK: r.MaDK,
      hoTen: r.HoTen,
      ngaySinh: r.NgaySinh,
      cccd: r.CCCD,
      soDienThoai: r.SDT,
      sdt: r.SDT,
      dauMoi: r.DauMoi,
      giaoVien: r.GiaoVien,
      nguoiNop: r.NguoiNop
    }));

    return { course, cars, teachers, students };
  } catch (err) {
    console.error("Error getApprovalDetails:", err);
    return { course: null, cars: [], teachers: [], students: [] };
  }
}

export async function updateSubApproval(maKhoa: string, type: 'XE' | 'GV' | 'HOSO') {
  try {
    await requireModulePermission("dao_tao_khoa");
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    let col = 'DuyetXe';
    if (type === 'GV') col = 'DuyetGV';
    if (type === 'HOSO') col = 'DuyetHoSo';

    await pool.request()
      .input('MaKhoa', sql.NVarChar, maKhoa)
      .query(`
        UPDATE App_Khoa 
        SET ${col} = 1 
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);
    revalidatePath(`/admissions/approval/${maKhoa}`);
    revalidatePath('/courses/approval');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function getApprovedCourses() {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const result = await pool.request().query(`
      SELECT 
        a.MaKhoa as id,
        ISNULL(a.TenKhoa, a.MaKhoa) as name,
        a.Hang as hangXe,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), ''), a.NgayKhaiGiang) as khaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), ''), a.NgayBeGiang) as beGiang,
        ISNULL(a.TrungTam, N'Đại Phát') as trungTam,
        ISNULL(a.TinhTrang, N'Đang đào tạo') as status,
        ISNULL(a.LuuLuong, 0) as luuLuong,
        (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))) as soHocVienDaNhap
      FROM App_Khoa a
      LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
      WHERE a.TinhTrang IN (N'Đang đào tạo', N'Đang tuyển sinh', N'Đang hoạt động')
      ORDER BY a.Id DESC
    `);
    
    const todayStart = new Date().setHours(0, 0, 0, 0);

    return result.recordset
      .filter(r => {
        if (r.status === 'Đang đào tạo') return true;
        const bgDate = parseFlexibleDate(r.beGiang)?.getTime();
        if (bgDate && bgDate < todayStart) return false;
        return true;
      })
      .map(r => ({
        id: r.id,
        name: r.name,
        hangXe: r.hangXe,
        khaiGiang: r.khaiGiang,
        trungTam: r.trungTam,
        status: r.status,
        luuLuong: r.luuLuong,
        soHocVienDaNhap: r.soHocVienDaNhap || 0,
        type: (r.hangXe === 'A' || r.hangXe === 'A1') ? 'MOTO' : 'OTO'
      }));
  } catch (err) {
    console.error("Error fetching approved courses:", err);
    return [];
  }
}

export async function getNguoiNopSuggestions() {
  try {
    const session = await getSession();
    const isTienThanhOtoOnly = Boolean(
      session && isTienThanhOtoScopedRole(session.role)
    );
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    if (isTienThanhOtoOnly) {
      const res = await pool
        .request()
        .input('TT', sql.NVarChar, TIEN_THANH_CENTER_NAME)
        .query(`
          SELECT DISTINCT ISNULL(HoTen, '') as name FROM App_GiaoVien WHERE ISNULL(HoTen, '') != '' AND ISNULL(TrungTam, N'Đại Phát') = @TT
          UNION
          SELECT DISTINCT ISNULL(ChuXe, '') FROM App_PhuongTien WHERE ISNULL(ChuXe, '') != '' AND ISNULL(TrungTam, N'Đại Phát') = @TT
        `);
      return res.recordset.map((r) => r.name);
    }
    const res = await pool.request().query(`
      SELECT DISTINCT ISNULL(HoTen, '') as name FROM App_GiaoVien WHERE ISNULL(HoTen, '') != ''
      UNION
      SELECT DISTINCT ISNULL(ChuXe, '') FROM App_PhuongTien WHERE ISNULL(ChuXe, '') != ''
      UNION
      SELECT DISTINCT ISNULL(HoTen, '') FROM App_DauMoi WHERE ISNULL(HoTen, '') != ''
    `);
    return res.recordset.map(r => r.name);
  } catch(e) {
    return [];
  }
}

// =========================================================================
// HÀNG CHỜ CHƯA PHÂN KHÓA (WAITING QUEUE - 'HANG_CHO') & ĐỔ VÀO KHÓA
// =========================================================================

export async function getWaitingListStudents(trungTam?: string, hangXe?: string) {
  try {
    const { isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto();
    if (isTienThanhOtoOnly) {
      trungTam = TIEN_THANH_CENTER_NAME;
      if (hangXe && isMotoLicenseHang(hangXe)) {
        return [];
      }
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureAdmissionColumns(pool);

    const req = pool.request().input('QueueCode', sql.NVarChar, WAITING_QUEUE_CODE);
    let query = `
      SELECT MaDK as Id, HoTen, NgaySinh, CCCD, SDT as SoDienThoai, NgayNhap,
             NguoiNop, TienThu, HinhThucThu, DaNop, ConNo,
             ISNULL(HangDangKy, N'A1') as HangDangKy,
             ISNULL(TrungTamDangKy, N'Đại Phát') as TrungTamDangKy,
             NguoiNhap, LoaiTaiKhoanNhap, ISNULL(GhiChu, N'') as GhiChu
      FROM App_HocVien_V2
      WHERE LTRIM(RTRIM(MaKhoa)) = @QueueCode
    `;
    if (trungTam && trungTam !== 'ALL') {
      req.input('TrungTam', sql.NVarChar, trungTam);
      query += ` AND ISNULL(TrungTamDangKy, N'Đại Phát') = @TrungTam`;
    }
    if (hangXe && hangXe !== 'ALL') {
      req.input('HangXe', sql.NVarChar, hangXe);
      query += ` AND ISNULL(HangDangKy, N'A1') = @HangXe`;
    }
    if (isTienThanhOtoOnly) {
      query += ` AND ISNULL(HangDangKy, N'A1') NOT IN (N'A1', N'A', N'A2')`;
    }
    query += ` ORDER BY NgayNhap ASC, MaDK ASC`;

    const res = await req.query(query);
    return res.recordset.map((r) => ({
      id: r.Id,
      hoTen: r.HoTen,
      ngaySinh: r.NgaySinh ? toDmyDash(r.NgaySinh, true) : '',
      cccd: r.CCCD,
      soDienThoai: r.SoDienThoai,
      ngayNhap: r.NgayNhap ? new Date(r.NgayNhap).toISOString() : '',
      nguoiNop: r.NguoiNop || '',
      tienThu: r.TienThu || '',
      hinhThucThu: r.HinhThucThu || '',
      daNop: r.DaNop || 0,
      conNo: r.ConNo || 0,
      hangDangKy: r.HangDangKy || 'A1',
      trungTamDangKy: r.TrungTamDangKy || 'Đại Phát',
      nguoiNhap: r.NguoiNhap || null,
      loaiTaiKhoanNhap: r.LoaiTaiKhoanNhap || null,
      ghiChu: r.GhiChu || '',
    }));
  } catch (err) {
    console.error('Error getWaitingListStudents:', err);
    return [];
  }
}

export async function addWaitingStudent(data: {
  trungTam: string;
  hangXe: string;
  hoTen: string;
  ngaySinh: string;
  cccd: string;
  soDienThoai: string;
  nguoiNop?: string;
  ghiChu?: string;
  tienThu?: string;
  hinhThucThu?: string;
  daNop?: number;
  conNo?: number;
}) {
  if (!data.hoTen?.trim() || !data.ngaySinh?.trim() || !data.cccd?.trim() || !data.soDienThoai?.trim()) {
    return { success: false, error: 'Vui lòng nhập đầy đủ Họ tên, Ngày sinh, SĐT và Số CCCD!' };
  }
  try {
    const { isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto();
    if (isTienThanhOtoOnly) {
      if (isMotoLicenseHang(data.hangXe)) {
        return {
          success: false,
          error: 'Tài khoản này chỉ được phép nhập hồ sơ Ô tô cho Trung tâm Tiến Thành!',
        };
      }
      data = { ...data, trungTam: TIEN_THANH_CENTER_NAME };
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureAdmissionColumns(pool);
    const recorder = await getCurrentAdmissionRecorder();
    const feeNorms = await getFeeNorms(data.trungTam);
    const effectiveFee = (feeNorms?.[data.hangXe] || 0) > 0 ? feeNorms[data.hangXe] : 1;
    const isPaid = data.tienThu === 'Đã thanh toán';

    const dup = await pool
      .request()
      .input('QueueCode', sql.NVarChar, WAITING_QUEUE_CODE)
      .input('CCCD', sql.NVarChar, data.cccd.trim())
      .input('HangXe', sql.NVarChar, data.hangXe)
      .query(`
        SELECT COUNT(*) as cnt
        FROM App_HocVien_V2
        WHERE LTRIM(RTRIM(MaKhoa)) = @QueueCode
          AND LTRIM(RTRIM(CCCD)) = @CCCD
          AND ISNULL(HangDangKy, N'A1') = @HangXe
      `);
    if ((dup.recordset[0]?.cnt || 0) > 0) {
      return { success: false, error: `Số CCCD "${data.cccd.trim()}" đã có sẵn trong Hàng chờ hạng ${data.hangXe}!` };
    }

    const now = new Date();
    const pad = (n: number, w: number) => n.toString().padStart(w, '0');
    const rand = Math.floor(Math.random() * 90 + 10);
    const maDK = `WEB-${now.getFullYear()}${pad(now.getMonth() + 1, 2)}${pad(now.getDate(), 2)}${pad(
      now.getHours(),
      2
    )}${pad(now.getMinutes(), 2)}${pad(now.getSeconds(), 2)}${pad(now.getMilliseconds(), 3)}-${rand}`;

    await pool
      .request()
      .input('MaDK', sql.NVarChar, maDK)
      .input('MaKhoa', sql.NVarChar, WAITING_QUEUE_CODE)
      .input('HoTen', sql.NVarChar, data.hoTen.trim())
      .input('NgaySinh', sql.NVarChar, toDmyDash(data.ngaySinh))
      .input('CCCD', sql.NVarChar, data.cccd.trim())
      .input('SoDienThoai', sql.NVarChar, data.soDienThoai.trim())
      .input('NguoiNop', sql.NVarChar, data.nguoiNop?.trim() || '')
      .input('GhiChu', sql.NVarChar, data.ghiChu?.trim() || '')
      .input('TienThu', sql.NVarChar, isPaid ? 'Đã thanh toán' : '')
      .input('HinhThucThu', sql.NVarChar, data.hinhThucThu || '')
      .input('DaNop', sql.Int, isPaid ? effectiveFee : 0)
      .input('ConNo', sql.Int, isPaid ? 0 : effectiveFee)
      .input('NguoiNhap', sql.NVarChar, recorder.nguoiNhap)
      .input('LoaiTaiKhoanNhap', sql.NVarChar, recorder.loaiTaiKhoanNhap)
      .input('HangDangKy', sql.NVarChar, data.hangXe)
      .input('TrungTamDangKy', sql.NVarChar, data.trungTam || 'Đại Phát')
      .query(`
        INSERT INTO App_HocVien_V2 (
          MaDK, MaKhoa, HoTen, NgaySinh, CCCD, SDT, GiaoVien, DauMoi, NguoiNop,
          TienThu, HinhThucThu, NgayNhap, DaNop, ConNo,
          NguoiNhap, LoaiTaiKhoanNhap, HangDangKy, TrungTamDangKy, GhiChu
        )
        VALUES (
          @MaDK, @MaKhoa, @HoTen, @NgaySinh, @CCCD, @SoDienThoai, N'', N'', @NguoiNop,
          @TienThu, @HinhThucThu, GETDATE(), @DaNop, @ConNo,
          @NguoiNhap, @LoaiTaiKhoanNhap, @HangDangKy, @TrungTamDangKy, @GhiChu
        )
      `);

    revalidatePath('/admissions/queue');
    revalidatePath('/admissions/moto');
    revalidatePath('/admissions/students');
    return { success: true };
  } catch (err: any) {
    console.error('Error addWaitingStudent:', err);
    return { success: false, error: err.message };
  }
}

function isSameHangGroup(studentHang: string, courseHang: string): boolean {
  const s = (studentHang || '').trim().toUpperCase();
  const c = (courseHang || '').trim().toUpperCase();
  if (!s || !c || s === c) return true;
  const btd = ['B-TD', 'B1', 'B11', 'B.01', 'B01', 'BSTD'];
  const bss = ['B-SS', 'B2', 'B', 'BSS'];
  if (btd.includes(s) && btd.includes(c)) return true;
  if (bss.includes(s) && bss.includes(c)) return true;
  return false;
}

export async function assignWaitingStudentsToCourse(
  targetMaKhoa: string,
  maDKList: string[],
  opts?: { dauMoi?: string; giaoVien?: string }
) {
  const cleanIds = Array.from(new Set((maDKList || []).map((x) => x.trim()).filter(Boolean)));
  if (!targetMaKhoa?.trim() || cleanIds.length === 0) {
    return { success: false, error: 'Vui lòng chọn khóa đích và ít nhất 1 học viên từ Hàng chờ!' };
  }

  try {
    const { isTienThanhOtoOnly } = await requireAdmissionOrTienThanhOto();
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    await ensureAdmissionColumns(pool);

    const courseRes = await pool
      .request()
      .input('MaKhoa', sql.NVarChar, targetMaKhoa.trim())
      .query(`
        SELECT TOP 1
          a.MaKhoa,
          ISNULL(a.TenKhoa, a.MaKhoa) as TenKhoa,
          ISNULL(a.Hang, N'') as Hang,
          ISNULL(a.TrungTam, N'Đại Phát') as TrungTam,
          ISNULL(a.TinhTrang, N'') as TinhTrang,
          ISNULL(a.LuuLuong, 0) as LuuLuong,
          (SELECT COUNT(*) FROM App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))) as CurrentCount,
          (
            SELECT TOP 1 ISNULL(g.HoTen, N'')
            FROM App_PhanCong_GV pg
            LEFT JOIN App_GiaoVien g ON LTRIM(RTRIM(pg.MaGV)) = LTRIM(RTRIM(CAST(g.Id AS NVARCHAR(50))))
            WHERE LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
          ) as DefaultGV
        FROM App_Khoa a
        WHERE LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);

    if (courseRes.recordset.length === 0) {
      return { success: false, error: 'Không tìm thấy khóa đào tạo đích!' };
    }

    const cInfo = courseRes.recordset[0];
    const isMoto = cInfo.Hang === 'A1' || cInfo.Hang === 'A';
    if (
      isTienThanhOtoOnly &&
      (isMoto ||
        isMotoLicenseHang(cInfo.Hang) ||
        String(cInfo.TrungTam || '').trim() !== TIEN_THANH_CENTER_NAME)
    ) {
      return {
        success: false,
        error: 'Tài khoản này chỉ được phép đổ học viên vào khóa Ô tô của Trung tâm Tiến Thành!',
      };
    }
    if (isMoto && cInfo.TinhTrang !== 'Đang tuyển sinh') {
      return {
        success: false,
        error: `Khóa "${cInfo.TenKhoa}" đang ở trạng thái "${cInfo.TinhTrang}". Chỉ được phép đổ học viên vào khóa đang ở trạng thái "Đang tuyển sinh"!`,
      };
    }
    if (!isMoto && cInfo.TinhTrang !== 'Đang tuyển sinh' && cInfo.TinhTrang !== 'Mới tạo') {
      return {
        success: false,
        error: `Khóa "${cInfo.TenKhoa}" đang ở trạng thái "${cInfo.TinhTrang}", không thể đổ thêm học viên!`,
      };
    }

    if (cInfo.LuuLuong > 0) {
      const remaining = Math.max(0, cInfo.LuuLuong - cInfo.CurrentCount);
      if (cleanIds.length > remaining) {
        return {
          success: false,
          error: `Khóa "${cInfo.TenKhoa}" chỉ còn nhận thêm được ${remaining} học viên (bạn đang chọn ${cleanIds.length} hồ sơ)!`,
        };
      }
    }

    // Kiểm tra trùng CCCD giữa danh sách chọn và học viên đã có trong khóa đích
    const existingCccdRes = await pool
      .request()
      .input('MaKhoa', sql.NVarChar, targetMaKhoa.trim())
      .query(`SELECT LTRIM(RTRIM(CCCD)) as CCCD FROM App_HocVien_V2 WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))`);
    const existingSet = new Set(existingCccdRes.recordset.map((r) => String(r.CCCD || '').trim()));

    const chosenGV = opts?.giaoVien?.trim() || cInfo.DefaultGV || '';
    const chosenDauMoi = opts?.dauMoi?.trim() || '';

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      let moved = 0;
      for (const maDK of cleanIds) {
        const checkRow = await new sql.Request(transaction)
          .input('MaDK', sql.NVarChar, maDK)
          .input('QueueCode', sql.NVarChar, WAITING_QUEUE_CODE)
          .query(`
            SELECT TOP 1 CCCD, HoTen, ISNULL(HangDangKy, N'') as HangDangKy, ISNULL(TrungTamDangKy, N'Đại Phát') as TrungTamDangKy
            FROM App_HocVien_V2
            WHERE MaDK = @MaDK AND LTRIM(RTRIM(MaKhoa)) = @QueueCode
          `);
        if (checkRow.recordset.length === 0) continue;

        const st = checkRow.recordset[0];
        if (
          isTienThanhOtoOnly &&
          (String(st.TrungTamDangKy || '').trim() !== TIEN_THANH_CENTER_NAME ||
            isMotoLicenseHang(st.HangDangKy))
        ) {
          continue;
        }
        const stCccd = String(st.CCCD || '').trim();
        if (stCccd && existingSet.has(stCccd)) {
          await transaction.rollback();
          return {
            success: false,
            error: `Học viên "${st.HoTen}" (CCCD ${stCccd}) đã tồn tại sẵn trong khóa "${cInfo.TenKhoa}"!`,
          };
        }
        if (!isSameHangGroup(st.HangDangKy, cInfo.Hang)) {
          await transaction.rollback();
          return {
            success: false,
            error: `Học viên "${st.HoTen}" đăng ký Hạng ${st.HangDangKy}, không khớp với khóa Hạng ${cInfo.Hang}!`,
          };
        }

        await new sql.Request(transaction)
          .input('MaDK', sql.NVarChar, maDK)
          .input('TargetKhoa', sql.NVarChar, cInfo.MaKhoa)
          .input('Hang', sql.NVarChar, cInfo.Hang)
          .input('TrungTam', sql.NVarChar, cInfo.TrungTam)
          .input('ChosenGV', sql.NVarChar, chosenGV)
          .input('ChosenDauMoi', sql.NVarChar, chosenDauMoi)
          .query(`
            UPDATE App_HocVien_V2
            SET MaKhoa = @TargetKhoa,
                HangDangKy = @Hang,
                TrungTamDangKy = @TrungTam,
                DauMoi = CASE WHEN @ChosenDauMoi != N'' THEN @ChosenDauMoi ELSE DauMoi END,
                GiaoVien = CASE WHEN @ChosenGV != N'' THEN @ChosenGV ELSE GiaoVien END
            WHERE MaDK = @MaDK
          `);
        if (stCccd) existingSet.add(stCccd);
        moved += 1;
      }

      await transaction.commit();
      revalidatePath('/admissions/queue');
      revalidatePath('/admissions/moto');
      revalidatePath('/admissions/oto');
      revalidatePath('/admissions/list');
      revalidatePath('/admissions/students');
      revalidatePath('/courses');
      return { success: true, movedCount: moved };
    } catch (txErr) {
      await transaction.rollback();
      throw txErr;
    }
  } catch (err: any) {
    console.error('Error assignWaitingStudentsToCourse:', err);
    return { success: false, error: err.message };
  }
}
