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
import { toDmyDash } from '@/lib/date-utils';

async function requireCourseManagementOrTienThanhOto() {
  const session = await requireAuth();
  if (isTienThanhOtoScopedRole(session.role)) {
    return { session, isTienThanhOtoOnly: true };
  }
  await requireModulePermission("dao_tao_khoa");
  return { session, isTienThanhOtoOnly: false };
}

export async function getConfigRates(_trungTam?: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const result = await pool.request().query("SELECT Hang, SoHocVienTrenXe FROM App_CauHinh_Khoa");

    const rates: Record<string, number> = {};
    for (const row of result.recordset) {
      rates[row.Hang] = row.SoHocVienTrenXe;
    }
    return rates;
  } catch (err) {
    console.error("Error fetching config rates:", err);
    return {};
  }
}

export async function getAvailableResources(hangKhoa: string, ngayKhaiGiang?: string, ngayBeGiang?: string, trungTam: string = 'Đại Phát') {
  try {
    const session = await getSession();
    if (session && isTienThanhOtoScopedRole(session.role)) {
      trungTam = TIEN_THANH_CENTER_NAME;
      if (isMotoLicenseHang(hangKhoa)) {
        return { cars: [], teachers: [] };
      }
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    
    const activeCourseFilter = `
      AND k.TinhTrang IN (N'Đang hoạt động', N'Đang đào tạo', N'Đang tuyển sinh')
      AND (
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(LTRIM(RTRIM(k.NgayBeGiang)), N'')) = N''
        OR TRY_CONVERT(date, REPLACE(ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), k.NgayBeGiang), '-', '/'), 103) IS NULL
        OR TRY_CONVERT(date, REPLACE(ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), k.NgayBeGiang), '-', '/'), 103) >= CAST(GETDATE() AS DATE)
      )
    `;

    const [carsResult, teachersResult] = await Promise.all([
      pool.request()
        .input('TrungTam', sql.NVarChar, trungTam)
        .query(`
        SELECT x.Id, x.BienSo, x.HangXe, x.HangDaoTao, x.LoaiXe, x.NhanHieu, x.ChuXe, x.IMEI,
               x.HanDangKiem, x.HanGPTL, x.HanPhiDAT, x.TrungTam,
               ac.TenKhoa as ActiveCourseName
        FROM App_PhuongTien x
        OUTER APPLY (
          SELECT TOP 1 ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), k.MaKhoa) as TenKhoa
          FROM App_PhanCong_Xe px
          JOIN App_Khoa k ON LTRIM(RTRIM(px.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
          LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
          WHERE LTRIM(RTRIM(px.BienSoXe)) = LTRIM(RTRIM(x.BienSo))
          ${activeCourseFilter}
        ) ac
        WHERE ISNULL(x.TrungTam, N'Đại Phát') = @TrungTam
          AND x.BienSo IS NOT NULL AND LTRIM(RTRIM(x.BienSo)) != ''
        ORDER BY x.Id ASC
      `),
      pool.request()
        .input('TrungTam', sql.NVarChar, trungTam)
        .query(`
        SELECT g.Id, g.HoTen, g.HangGPLX, g.HangGVTH, g.HanGPLX, g.SDT, g.TrungTam,
               ac.TenKhoa as ActiveCourseName
        FROM App_GiaoVien g
        OUTER APPLY (
          SELECT TOP 1 ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), k.MaKhoa) as TenKhoa
          FROM App_PhanCong_GV pg
          JOIN App_Khoa k ON LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
          LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
          WHERE LTRIM(RTRIM(pg.MaGV)) = CAST(g.Id AS NVARCHAR(50))
          ${activeCourseFilter}
        ) ac
        WHERE ISNULL(g.TrungTam, N'Đại Phát') = @TrungTam
          AND g.HoTen IS NOT NULL AND LTRIM(RTRIM(g.HoTen)) != ''
        ORDER BY g.HoTen ASC
      `),
    ]);
    
    // Deduplicate cars by normalized BienSo within the same center so UI keys never collide
    const carByPlate = new Map<string, any>();
    for (const c of carsResult.recordset) {
      const key = String(c.BienSo || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (!key) continue;
      const existing = carByPlate.get(key);
      if (!existing) {
        carByPlate.set(key, c);
      } else {
        // Keep richer metadata if duplicate row exists
        const merged = {
          ...existing,
          IMEI: existing.IMEI || c.IMEI,
          HanGPTL: existing.HanGPTL || c.HanGPTL,
          HanPhiDAT: existing.HanPhiDAT || c.HanPhiDAT,
          HangDaoTao: existing.HangDaoTao || c.HangDaoTao,
          HangXe: existing.HangXe || c.HangXe,
          NhanHieu: existing.NhanHieu || c.NhanHieu,
          ActiveCourseName: existing.ActiveCourseName || c.ActiveCourseName,
        };
        carByPlate.set(key, merged);
      }
    }

    return {
      cars: Array.from(carByPlate.values()).map(c => ({
        ...c,
        isCompatible: checkCarCompatibility(hangKhoa, c.HangXe, c.HangDaoTao, c.LoaiXe),
        isStd: checkCarCompatibility('B-TD', c.HangXe, c.HangDaoTao, c.LoaiXe),
      })),
      teachers: teachersResult.recordset
    };
  } catch (err) {
    console.error("Error fetching resources:", err);
    return { cars: [], teachers: [] };
  }
}

function checkCarCompatibility(courseHang: string, carHang?: string | null, carHangDaoTao?: string | null, carLoaiXe?: string | null) {
  const effectiveHang = (carHangDaoTao && carHangDaoTao.trim()) ? carHangDaoTao : (carHang || '');
  if (!effectiveHang) return true;
  const cH = effectiveHang.trim().toUpperCase();
  const cCourse = (courseHang || '').trim().toUpperCase();
  const cLoai = (carLoaiXe || '').trim().toUpperCase();
  
  if (cH === cCourse) return true;
  
  const normalizedCH = cH.replace(/[\s\(\)\-\.]/g, '');
  const normalizedCourse = cCourse.replace(/[\s\(\)\-\.]/g, '');
  if (normalizedCH === normalizedCourse) return true;
  
  // B-SS maps to B2, B số sàn
  if (normalizedCourse === 'BSS' || normalizedCourse === 'B2') {
    if (normalizedCH === 'BSS' || normalizedCH === 'B2' || normalizedCH === 'B') return true;
    if (cH.includes('SỐ SÀN') || cH.includes('SO SAN') || cLoai.includes('SỐ SÀN')) return true;
  }
  
  // B-TD maps to B1, B11, B.01, B số tự động
  if (normalizedCourse === 'BTD' || normalizedCourse === 'BSTD' || normalizedCourse === 'B1' || normalizedCourse === 'B11') {
    if (normalizedCH === 'BSTD' || normalizedCH === 'BTD' || normalizedCH === 'B1' || normalizedCH === 'B11' || normalizedCH === 'B01') return true;
    if (cH.includes('SỐ TỰ ĐỘNG') || cH.includes('SO TU DONG') || cLoai.includes('STĐ') || cLoai.includes('TỰ ĐỘNG')) return true;
  }

  // D maps to D / D5
  if (normalizedCourse === 'D' && (normalizedCH === 'D' || normalizedCH === 'D5')) return true;
  
  return false;
}

export async function createCourse(data: {
  MaKhoa: string;
  TenKhoa: string;
  Hang: string;
  NgayKhaiGiang: string;
  NgayBeGiang: string;
  NgayTotNghiep: string;
  NgaySatHach: string;
  TrungTam: string;
  LuuLuong: number;
  cars: string[];
  teachers: number[];
  TongNgay?: string;
  LtBD?: string;
  LtKT?: string;
  ShBD?: string;
  ShKT?: string;
  CbBD?: string;
  CbKT?: string;
  DatBD?: string;
  DatKT?: string;
  GhiChu?: string;
}) {
  const formatToDMY = (dateStr: string | undefined) =>
    toDmyDash(dateStr || "", true);

  try {
    const { isTienThanhOtoOnly } = await requireCourseManagementOrTienThanhOto();
    const cleanMaKhoa = (data.MaKhoa || '').trim();
    const cleanTenKhoa = (data.TenKhoa || '').trim();
    if (!cleanMaKhoa || !cleanTenKhoa) {
      return { success: false, error: "Vui lòng nhập đầy đủ Mã khóa và Tên khóa." };
    }
    if (isTienThanhOtoOnly && isMotoLicenseHang(data.Hang)) {
      return {
        success: false,
        error: "Tài khoản này chỉ được phép tạo khóa Ô tô cho Trung tâm Tiến Thành!",
      };
    }
    const effectiveTrungTam = isTienThanhOtoOnly
      ? TIEN_THANH_CENTER_NAME
      : (data.TrungTam || 'Đại Phát').trim();

    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');

    let allowedCars = Array.isArray(data.cars) ? data.cars : [];
    let allowedTeachers = Array.isArray(data.teachers) ? data.teachers : [];

    if (isTienThanhOtoOnly) {
      if (allowedCars.length > 0) {
        const carCheck = await pool
          .request()
          .input('TT', sql.NVarChar, TIEN_THANH_CENTER_NAME)
          .query(
            `SELECT LTRIM(RTRIM(BienSo)) AS BienSo FROM App_PhuongTien WHERE ISNULL(TrungTam, N'Đại Phát') = @TT AND BienSo IS NOT NULL`
          );
        const validPlates = new Set(
          carCheck.recordset.map((r: any) => String(r.BienSo || '').trim())
        );
        allowedCars = allowedCars.filter((bs) => validPlates.has(String(bs || '').trim()));
      }
      if (allowedTeachers.length > 0) {
        const gvCheck = await pool
          .request()
          .input('TT', sql.NVarChar, TIEN_THANH_CENTER_NAME)
          .query(
            `SELECT Id FROM App_GiaoVien WHERE ISNULL(TrungTam, N'Đại Phát') = @TT`
          );
        const validTeacherIds = new Set(
          gvCheck.recordset.map((r: any) => Number(r.Id))
        );
        allowedTeachers = allowedTeachers.filter((id) => validTeacherIds.has(Number(id)));
      }
    }
    const dupRes = await pool.request()
      .input('CheckMaKhoa', sql.NVarChar, cleanMaKhoa)
      .query(`
        SELECT COUNT(*) as cnt
        FROM (
          SELECT MaKhoa FROM App_Khoa WHERE LTRIM(RTRIM(MaKhoa)) = @CheckMaKhoa
          UNION
          SELECT MaKhoa FROM App_DieuChinh_Khoa WHERE LTRIM(RTRIM(MaKhoa)) = @CheckMaKhoa
        ) t
      `);
    if ((dupRes.recordset[0]?.cnt || 0) > 0) {
      return { success: false, error: `Mã khóa '${cleanMaKhoa}' đã tồn tại trong hệ thống. Vui lòng chọn mã khóa khác!` };
    }

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    
    try {
      const request = new sql.Request(transaction);
      
      const initialTinhTrang = isTienThanhOtoOnly ? 'Đang tuyển sinh' : 'Chờ duyệt';
      const initialDuyetXe = isTienThanhOtoOnly && allowedCars.length > 0 ? 1 : 0;
      const initialDuyetGv = isTienThanhOtoOnly && allowedTeachers.length > 0 ? 1 : 0;

      // 1. Insert App_Khoa
      request.input('MaKhoa', sql.NVarChar, cleanMaKhoa);
      request.input('TenKhoa', sql.NVarChar, cleanTenKhoa);
      request.input('Hang', sql.NVarChar, data.Hang);
      request.input('LuuLuong', sql.Int, data.LuuLuong);
      request.input('NgayKhaiGiang', sql.NVarChar, formatToDMY(data.NgayKhaiGiang));
      request.input('NgayBeGiang', sql.NVarChar, formatToDMY(data.NgayBeGiang));
      request.input('NgayTotNghiep', sql.NVarChar, formatToDMY(data.NgayTotNghiep));
      request.input('NgaySatHach', sql.NVarChar, formatToDMY(data.NgaySatHach));
      request.input('TinhTrang', sql.NVarChar, initialTinhTrang);
      request.input('TrungTam', sql.NVarChar, effectiveTrungTam);
      request.input('GhiChu', sql.NVarChar, data.GhiChu || '');
      request.input('DuyetXe', sql.Bit, initialDuyetXe);
      request.input('DuyetGV', sql.Bit, initialDuyetGv);
      
      await request.query(`
        INSERT INTO App_Khoa (MaKhoa, TenKhoa, Hang, LuuLuong, NgayKhaiGiang, NgayBeGiang, NgayTotNghiep, NgaySatHach, TinhTrang, TrungTam, GhiChu, DuyetXe, DuyetGV, DuyetHoSo, CreatedAt)
        VALUES (@MaKhoa, @TenKhoa, @Hang, @LuuLuong, @NgayKhaiGiang, @NgayBeGiang, @NgayTotNghiep, @NgaySatHach, @TinhTrang, @TrungTam, @GhiChu, @DuyetXe, @DuyetGV, 0, GETDATE())
      `);
      
      // 2. Insert App_DieuChinh_Khoa (Schedule details)
      request.input('TongNgay', sql.NVarChar, data.TongNgay || '');
      request.input('LtBD', sql.NVarChar, formatToDMY(data.LtBD));
      request.input('LtKT', sql.NVarChar, formatToDMY(data.LtKT));
      request.input('ShBD', sql.NVarChar, formatToDMY(data.ShBD));
      request.input('ShKT', sql.NVarChar, formatToDMY(data.ShKT));
      request.input('CbBD', sql.NVarChar, formatToDMY(data.CbBD));
      request.input('CbKT', sql.NVarChar, formatToDMY(data.CbKT));
      request.input('DatBD', sql.NVarChar, formatToDMY(data.DatBD));
      request.input('DatKT', sql.NVarChar, formatToDMY(data.DatKT));
      
      await request.query(`
        INSERT INTO App_DieuChinh_Khoa (MaKhoa, NgayHoc, NgayKt, TongNgay, LtBD, LtKT, ShBD, ShKT, CbBD, CbKT, DatBD, DatKT)
        VALUES (@MaKhoa, @NgayKhaiGiang, @NgayBeGiang, @TongNgay, @LtBD, @LtKT, @ShBD, @ShKT, @CbBD, @CbKT, @DatBD, @DatKT)
      `);
      
      // 3. Insert App_PhanCong_Xe
      for (const car of allowedCars) {
        const carReq = new sql.Request(transaction);
        carReq.input('MaKhoa', sql.NVarChar, cleanMaKhoa);
        carReq.input('BienSoXe', sql.NVarChar, car);
        await carReq.query(`INSERT INTO App_PhanCong_Xe (MaKhoa, BienSoXe) VALUES (@MaKhoa, @BienSoXe)`);
      }
      
      // 4. Insert App_PhanCong_GV
      for (const gv of allowedTeachers) {
        const gvReq = new sql.Request(transaction);
        gvReq.input('MaKhoa', sql.NVarChar, cleanMaKhoa);
        gvReq.input('MaGV', sql.NVarChar, gv.toString());
        await gvReq.query(`INSERT INTO App_PhanCong_GV (MaKhoa, MaGV) VALUES (@MaKhoa, @MaGV)`);
      }
      await transaction.commit();

      const { emitSystemNotification } = await import('@/lib/system-notifications');
      await emitSystemNotification({
        category: 'new_course',
        title: `Khóa đào tạo mới: ${cleanTenKhoa} (Hạng ${data.Hang})`,
        message: `Khóa ${cleanTenKhoa} [${cleanMaKhoa}] tại cơ sở ${effectiveTrungTam} vừa được khởi tạo (${data.LuuLuong} HV).`,
        linkUrl: '/courses/approval',
        moduleIds: ['dao_tao_khoa', 'dao_tao'],
      });

      const isMotoCourse = data.Hang === 'A1' || data.Hang === 'A' || data.Hang === 'A2';
      await emitSystemNotification({
        category: 'new_course',
        title: `Tạo nhóm Zalo & gắn link: ${cleanTenKhoa} (Hạng ${data.Hang})`,
        message: `Khóa ${cleanTenKhoa} [${cleanMaKhoa}] tại cơ sở ${effectiveTrungTam} vừa được mở. Phòng Tuyển sinh vui lòng tạo nhóm Zalo lớp và gắn link tại trang Tuyển sinh ${isMotoCourse ? 'Mô tô' : 'Ô tô'}.`,
        linkUrl: isMotoCourse
          ? `/admissions/moto?course=${encodeURIComponent(cleanMaKhoa)}`
          : `/admissions/oto?course=${encodeURIComponent(cleanMaKhoa)}`,
        moduleIds: ['tuyen_sinh'],
      });

      revalidatePath('/');
      revalidatePath('/courses');
      revalidatePath('/courses/approval');
      revalidatePath('/admissions/list');
      revalidatePath('/admissions/moto');
      revalidatePath('/admissions/oto');
      revalidatePath('/allocations');
      return { success: true, hang: data.Hang };
    } catch (err) {
      await transaction.rollback();
      // pool.close(); // Managed by db.ts
      throw err;
    }
  } catch (err: any) {
    console.error("Error creating course:", err);
    return { success: false, error: err.message };
  }
}

export async function updateCourseScheduleAndInfo(data: {
  MaKhoa: string;
  TenKhoa: string;
  Hang: string;
  TrungTam: string;
  LuuLuong: number;
  TinhTrang?: string;
  NgayKhaiGiang: string;
  NgayBeGiang: string;
  NgayTotNghiep?: string;
  NgaySatHach?: string;
  TongNgay?: string;
  LtBD?: string;
  LtKT?: string;
  ShBD?: string;
  ShKT?: string;
  CbBD?: string;
  CbKT?: string;
  DatBD?: string;
  DatKT?: string;
  GhiChu?: string;
}) {
  const formatToDMY = (dateStr: string | undefined) =>
    toDmyDash(dateStr || "", true);

  try {
    const { isTienThanhOtoOnly } = await requireCourseManagementOrTienThanhOto();
    const cleanMaKhoa = (data.MaKhoa || "").trim();
    const cleanTenKhoa = (data.TenKhoa || "").trim() || cleanMaKhoa;
    if (!cleanMaKhoa) {
      return { success: false, error: "Không xác định được Mã khóa cần cập nhật." };
    }
    if (isTienThanhOtoOnly && isMotoLicenseHang(data.Hang)) {
      return {
        success: false,
        error: "Tài khoản này chỉ được phép cập nhật khóa Ô tô của Trung tâm Tiến Thành!",
      };
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    if (isTienThanhOtoOnly) {
      const targetCheck = await pool
        .request()
        .input("CheckMaKhoa", sql.NVarChar, cleanMaKhoa)
        .query(`
          SELECT TOP 1
            LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(TrungTam)), N''), N'Đại Phát'))) AS TrungTam,
            LTRIM(RTRIM(ISNULL(Hang, N''))) AS Hang
          FROM App_Khoa
          WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@CheckMaKhoa))
        `);
      const targetRow = targetCheck.recordset[0];
      if (
        !targetRow ||
        targetRow.TrungTam !== TIEN_THANH_CENTER_NAME ||
        isMotoLicenseHang(targetRow.Hang)
      ) {
        return {
          success: false,
          error: "Bạn chỉ được phép điều chỉnh ngày của các khóa Ô tô thuộc Trung tâm Tiến Thành!",
        };
      }
    }

    const effectiveTrungTam = isTienThanhOtoOnly
      ? TIEN_THANH_CENTER_NAME
      : (data.TrungTam || "Đại Phát").trim();
    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      const req = new sql.Request(transaction);
      const kg = formatToDMY(data.NgayKhaiGiang);
      const bg = formatToDMY(data.NgayBeGiang);
      const tn = formatToDMY(data.NgayTotNghiep);
      const shExam = formatToDMY(data.NgaySatHach);
      const ltBd = formatToDMY(data.LtBD);
      const ltKt = formatToDMY(data.LtKT);
      const shBd = formatToDMY(data.ShBD);
      const shKt = formatToDMY(data.ShKT);
      const cbBd = formatToDMY(data.CbBD);
      const cbKt = formatToDMY(data.CbKT);
      const datBd = formatToDMY(data.DatBD);
      const datKt = formatToDMY(data.DatKT);

      req.input("MaKhoa", sql.NVarChar, cleanMaKhoa);
      req.input("TenKhoa", sql.NVarChar, cleanTenKhoa);
      req.input("Hang", sql.NVarChar, (data.Hang || "B-SS").trim());
      req.input("LuuLuong", sql.Int, Math.max(0, Number(data.LuuLuong) || 0));
      req.input("TrungTam", sql.NVarChar, effectiveTrungTam);
      req.input("NgayKhaiGiang", sql.NVarChar, kg);
      req.input("NgayBeGiang", sql.NVarChar, bg);
      req.input("NgayTotNghiep", sql.NVarChar, tn);
      req.input("NgaySatHach", sql.NVarChar, shExam);
      req.input("GhiChu", sql.NVarChar, data.GhiChu ?? "");
      req.input("HasTinhTrang", sql.Bit, data.TinhTrang ? 1 : 0);
      req.input("TinhTrang", sql.NVarChar, data.TinhTrang || "");

      await req.query(`
        UPDATE App_Khoa
        SET TenKhoa = @TenKhoa,
            Hang = @Hang,
            LuuLuong = @LuuLuong,
            TrungTam = @TrungTam,
            NgayKhaiGiang = @NgayKhaiGiang,
            NgayBeGiang = @NgayBeGiang,
            NgayTotNghiep = @NgayTotNghiep,
            NgaySatHach = @NgaySatHach,
            GhiChu = @GhiChu,
            TinhTrang = CASE WHEN @HasTinhTrang = 1 THEN @TinhTrang ELSE TinhTrang END
        WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);

      const schedReq = new sql.Request(transaction);
      schedReq.input("MaKhoa", sql.NVarChar, cleanMaKhoa);
      schedReq.input("NgayHoc", sql.NVarChar, kg);
      schedReq.input("NgayKt", sql.NVarChar, bg);
      schedReq.input("TongNgay", sql.NVarChar, String(data.TongNgay || "").trim());
      schedReq.input("LtBD", sql.NVarChar, ltBd);
      schedReq.input("LtKT", sql.NVarChar, ltKt);
      schedReq.input("ShBD", sql.NVarChar, shBd);
      schedReq.input("ShKT", sql.NVarChar, shKt);
      schedReq.input("CbBD", sql.NVarChar, cbBd);
      schedReq.input("CbKT", sql.NVarChar, cbKt);
      schedReq.input("DatBD", sql.NVarChar, datBd);
      schedReq.input("DatKT", sql.NVarChar, datKt);

      await schedReq.query(`
        IF EXISTS (SELECT 1 FROM App_DieuChinh_Khoa WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa)))
        BEGIN
          UPDATE App_DieuChinh_Khoa
          SET NgayHoc = @NgayHoc,
              NgayKt = @NgayKt,
              TongNgay = @TongNgay,
              LtBD = @LtBD,
              LtKT = @LtKT,
              ShBD = @ShBD,
              ShKT = @ShKT,
              CbBD = @CbBD,
              CbKT = @CbKT,
              DatBD = @DatBD,
              DatKT = @DatKT
          WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        END
        ELSE
        BEGIN
          INSERT INTO App_DieuChinh_Khoa
            (MaKhoa, NgayHoc, NgayKt, TongNgay, LtBD, LtKT, ShBD, ShKT, CbBD, CbKT, DatBD, DatKT)
          VALUES
            (@MaKhoa, @NgayHoc, @NgayKt, @TongNgay, @LtBD, @LtKT, @ShBD, @ShKT, @CbBD, @CbKT, @DatBD, @DatKT)
        END
      `);

      await transaction.commit();

      revalidatePath("/");
      revalidatePath("/courses");
      revalidatePath(`/courses/${encodeURIComponent(cleanMaKhoa)}`);
      revalidatePath("/courses/approval");
      revalidatePath("/calendar");
      return { success: true };
    } catch (txErr) {
      await transaction.rollback();
      throw txErr;
    }
  } catch (err: any) {
    console.error("Error updateCourseScheduleAndInfo:", err);
    return {
      success: false,
      error: err?.message || "Không thể cập nhật thông tin và lịch ngày khóa đào tạo.",
    };
  }
}

function parseDateStr(dateStr: string | null | undefined): number | null {
  if (!dateStr || dateStr.trim() === '' || dateStr === '-') return null;
  const normalized = dateStr.replace(/\//g, '-');
  const parts = normalized.split('-');
  if (parts.length === 3) {
    if (parseInt(parts[0]) > 1000) {
      // yyyy-mm-dd
      return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2])).getTime();
    } else {
      // dd-mm-yyyy
      return new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0])).getTime();
    }
  }
  return null;
}

function determineCourseStatus(r: any): string {
  const now = new Date().getTime();
  
  const inRange = (bd: string | null, kt: string | null) => {
    const start = parseDateStr(bd);
    const end = parseDateStr(kt);
    if (!start || !end) return false;
    const endOfDay = end + 24 * 60 * 60 * 1000 - 1;
    return now >= start && now <= endOfDay;
  };

  const isLt = inRange(r.LtBD, r.LtKT);
  const isCb = inRange(r.CbBD, r.CbKT);
  const isDat = inRange(r.DatBD, r.DatKT);
  const isSh = inRange(r.ShBD, r.ShKT);

  const statuses: string[] = [];
  if (isLt) statuses.push("Lý thuyết");
  if (isCb) statuses.push("Cabin");
  if (isDat) statuses.push("DAT");
  if (isSh) statuses.push("Sa hình");

  if (statuses.length > 0) {
    return "Đang học " + statuses.join(" & ");
  }

  const khaiGiang = parseDateStr(r.khaiGiang);
  const beGiang = parseDateStr(r.beGiang);
  const rawStatus = (r.status || "").trim();

  if (beGiang && now > (beGiang + 24 * 60 * 60 * 1000 - 1)) {
    return "Đã bế giảng";
  }

  if (khaiGiang && now < khaiGiang) {
    if (rawStatus === "Đang tuyển sinh") return "Đang tuyển sinh";
    if (rawStatus === "Chờ duyệt") return "Chờ duyệt";
    return "Chưa khai giảng";
  }

  if (!rawStatus || rawStatus === "Đang hoạt động") {
    return "Đang đào tạo";
  }
  return rawStatus;
}

export async function getCourses(trungTam?: string) {
  try {
    const session = await getSession();
    const isTienThanhOtoOnly = Boolean(
      session && isTienThanhOtoScopedRole(session.role)
    );
    if (isTienThanhOtoOnly) {
      trungTam = TIEN_THANH_CENTER_NAME;
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    
    let queryStr = `
      SELECT 
        LTRIM(RTRIM(a.MaKhoa)) as id,
        LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TenKhoa)), N''), a.MaKhoa))) as name,
        LTRIM(RTRIM(ISNULL(
          NULLIF(LTRIM(RTRIM(a.Hang)), N''),
          CASE
            WHEN a.MaKhoa LIKE '%A1%' THEN N'A1'
            WHEN a.MaKhoa LIKE '%A%' AND a.MaKhoa NOT LIKE '%B%' AND a.MaKhoa NOT LIKE '%C%' THEN N'A'
            WHEN a.MaKhoa LIKE '%B01%' OR a.MaKhoa LIKE '%B1%' THEN N'B-TD'
            WHEN a.MaKhoa LIKE '%C1%' THEN N'C1'
            ELSE N'B-SS'
          END
        ))) as hangXe,
        ISNULL(xe.cnt, 0) as allocatedXe,
        ISNULL(a.SoXeKeHoach, 0) as soXeKeHoach,
        ISNULL(gv.cnt, 0) as gv,
        ISNULL(hv.cnt, 0) as soHocVienDaNhap,
        ISNULL(a.LuuLuong, 0) as hv,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(a.NgayKhaiGiang)), N'')) as khaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), N''), ISNULL(LTRIM(RTRIM(a.NgayBeGiang)), N'')) as beGiang,
        ISNULL(LTRIM(RTRIM(a.NgayTotNghiep)), N'') as totNghiep,
        ISNULL(LTRIM(RTRIM(a.NgaySatHach)), N'') as satHach,
        ISNULL(NULLIF(LTRIM(RTRIM(a.TinhTrang)), N''), N'Đang hoạt động') as status,
        ISNULL(a.GhiChu, N'') as ghiChu,
        ISNULL(k.TongNgay, N'') as tongNgay,
        CASE 
          WHEN LTRIM(RTRIM(ISNULL(a.Hang, N''))) IN ('A1', 'A', 'A2')
            OR (NULLIF(LTRIM(RTRIM(a.Hang)), N'') IS NULL AND a.MaKhoa LIKE '%A%' AND a.MaKhoa NOT LIKE '%B%' AND a.MaKhoa NOT LIKE '%C%')
          THEN 'MOTO'
          ELSE 'OTO'
        END as type,
        k.LtBD, k.LtKT,
        k.ShBD, k.ShKT,
        k.CbBD, k.CbKT,
        k.DatBD, k.DatKT,
        LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát'))) as TrungTam
      FROM App_Khoa a
      LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      LEFT JOIN (SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, COUNT(*) AS cnt FROM App_PhanCong_Xe GROUP BY LTRIM(RTRIM(MaKhoa))) xe ON xe.MaKhoa = LTRIM(RTRIM(a.MaKhoa))
      LEFT JOIN (SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, COUNT(*) AS cnt FROM App_PhanCong_GV GROUP BY LTRIM(RTRIM(MaKhoa))) gv ON gv.MaKhoa = LTRIM(RTRIM(a.MaKhoa))
      LEFT JOIN (SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, COUNT(*) AS cnt FROM App_HocVien_V2 WHERE MaKhoa IS NOT NULL AND LTRIM(RTRIM(MaKhoa)) <> 'HANG_CHO' GROUP BY LTRIM(RTRIM(MaKhoa))) hv ON hv.MaKhoa = LTRIM(RTRIM(a.MaKhoa))
      WHERE LTRIM(RTRIM(ISNULL(a.MaKhoa, N''))) <> N'79106K26B00XX'
    `;

    const request = pool.request();
    if (trungTam) {
      queryStr += ` AND LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát'))) = @TrungTam`;
      request.input('TrungTam', sql.NVarChar, trungTam.trim());
    }
    if (isTienThanhOtoOnly) {
      queryStr += ` AND LTRIM(RTRIM(ISNULL(a.Hang, N''))) NOT IN (N'A1', N'A', N'A2')`;
    }

    const result = await request.query(queryStr);
    
    const mapped = result.recordset.map(r => {
      const khaiGiang = toDmyDash(r.khaiGiang || '', true);
      const beGiang = toDmyDash(r.beGiang || '', true);
      const totNghiep = toDmyDash(r.totNghiep || '', true);
      const satHach = toDmyDash(r.satHach || '', true);
      const ltBd = toDmyDash(r.LtBD || '', true);
      const ltKt = toDmyDash(r.LtKT || '', true);
      const shBd = toDmyDash(r.ShBD || '', true);
      const shKt = toDmyDash(r.ShKT || '', true);
      const cbBd = toDmyDash(r.CbBD || '', true);
      const cbKt = toDmyDash(r.CbKT || '', true);
      const datBd = toDmyDash(r.DatBD || '', true);
      const datKt = toDmyDash(r.DatKT || '', true);

      const allocatedXe = Number(r.allocatedXe) || 0;
      const soXeKeHoach = Number(r.soXeKeHoach) || 0;

      return {
        id: r.id,
        name: r.name,
        hangXe: r.hangXe,
        xe: allocatedXe > 0 ? allocatedXe : soXeKeHoach,
        allocatedXe,
        soXeKeHoach,
        gv: Number(r.gv) || 0,
        hv: Number(r.hv) || 0,
        soHocVienDaNhap: Number(r.soHocVienDaNhap) || 0,
        khaiGiang,
        beGiang,
        totNghiep,
        satHach,
        rawStatus: r.status || 'Đang hoạt động',
        ghiChu: r.ghiChu || '',
        tongNgay: r.tongNgay || '',
        status: determineCourseStatus({
          ...r,
          khaiGiang,
          beGiang,
          LtBD: ltBd,
          LtKT: ltKt,
          ShBD: shBd,
          ShKT: shKt,
          CbBD: cbBd,
          CbKT: cbKt,
          DatBD: datBd,
          DatKT: datKt,
        }),
        type: r.type,
        lt: { bd: ltBd, kt: ltKt },
        sh: { bd: shBd, kt: shKt },
        cb: { bd: cbBd, kt: cbKt },
        dat: { bd: datBd, kt: datKt },
        trungTam: r.TrungTam,
      };
    });
    if (isTienThanhOtoOnly) {
      return mapped.filter(
        (c) => c.trungTam === TIEN_THANH_CENTER_NAME && c.type === 'OTO'
      );
    }
    return mapped;
  } catch (err) {
    console.error("Error fetching courses:", err);
    return [];
  }
}

export async function getCourseDetails(courseId: string) {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    
    // Fetch course details + full schedule dates
    const courseResult = await pool.request()
      .input('MaKhoa', sql.NVarChar, courseId)
      .query(`
        SELECT 
          LTRIM(RTRIM(a.MaKhoa)) as MaKH,
          ISNULL(NULLIF(LTRIM(RTRIM(a.TenKhoa)), N''), LTRIM(RTRIM(a.MaKhoa))) as TenKH,
          LTRIM(RTRIM(ISNULL(a.Hang, N'B-SS'))) as HangXe,
          ISNULL(a.LuuLuong, 0) as LuuLuong,
          LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát'))) as TrungTam,
          LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TinhTrang)), N''), N'Đang hoạt động'))) as TinhTrang,
          ISNULL(a.GhiChu, N'') as GhiChu,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(a.NgayKhaiGiang)), N'')) as KhaiGiang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), N''), ISNULL(LTRIM(RTRIM(a.NgayBeGiang)), N'')) as BeGiang,
          ISNULL(LTRIM(RTRIM(a.NgayTotNghiep)), N'') as TotNghiep,
          ISNULL(LTRIM(RTRIM(a.NgaySatHach)), N'') as SatHach,
          ISNULL(LTRIM(RTRIM(k.TongNgay)), N'') as TongNgay,
          ISNULL(LTRIM(RTRIM(k.LtBD)), N'') as LtBD,
          ISNULL(LTRIM(RTRIM(k.LtKT)), N'') as LtKT,
          ISNULL(LTRIM(RTRIM(k.ShBD)), N'') as ShBD,
          ISNULL(LTRIM(RTRIM(k.ShKT)), N'') as ShKT,
          ISNULL(LTRIM(RTRIM(k.CbBD)), N'') as CbBD,
          ISNULL(LTRIM(RTRIM(k.CbKT)), N'') as CbKT,
          ISNULL(LTRIM(RTRIM(k.DatBD)), N'') as DatBD,
          ISNULL(LTRIM(RTRIM(k.DatKT)), N'') as DatKT
        FROM App_Khoa a
        LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
        WHERE LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
      `);
      
    if (courseResult.recordset.length === 0) return null;
    
    const rawCourse = courseResult.recordset[0];
    const session = await getSession();
    if (
      session &&
      isTienThanhOtoScopedRole(session.role) &&
      (rawCourse.TrungTam !== TIEN_THANH_CENTER_NAME ||
        isMotoLicenseHang(rawCourse.HangXe))
    ) {
      return null;
    }
    const course = {
      ...rawCourse,
      KhaiGiang: toDmyDash(rawCourse.KhaiGiang || '', true),
      BeGiang: toDmyDash(rawCourse.BeGiang || '', true),
      TotNghiep: toDmyDash(rawCourse.TotNghiep || '', true),
      SatHach: toDmyDash(rawCourse.SatHach || '', true),
      LtBD: toDmyDash(rawCourse.LtBD || '', true),
      LtKT: toDmyDash(rawCourse.LtKT || '', true),
      ShBD: toDmyDash(rawCourse.ShBD || '', true),
      ShKT: toDmyDash(rawCourse.ShKT || '', true),
      CbBD: toDmyDash(rawCourse.CbBD || '', true),
      CbKT: toDmyDash(rawCourse.CbKT || '', true),
      DatBD: toDmyDash(rawCourse.DatBD || '', true),
      DatKT: toDmyDash(rawCourse.DatKT || '', true),
    };

    // Fetch teachers, cars and students in parallel (independent queries)
    const [teachersResult, carsResult, studentsResult] = await Promise.all([
      pool.request()
        .input('MaKhoa', sql.NVarChar, courseId)
        .query(`
          SELECT g.Id, g.HoTen, g.NgaySinh, g.CCCD, g.HangGPLX, g.SDT, g.HanGPLX
          FROM App_PhanCong_GV pg
          JOIN App_GiaoVien g ON pg.MaGV = CAST(g.Id AS VARCHAR)
          WHERE LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool.request()
        .input('MaKhoa', sql.NVarChar, courseId)
        .query(`
          SELECT x.BienSo, x.HangXe, x.HangDaoTao, x.NhanHieu, x.ChuXe, x.HanPhiDAT, x.HanGPTL
          FROM App_PhanCong_Xe px
          JOIN App_PhuongTien x ON LTRIM(RTRIM(px.BienSoXe)) = LTRIM(RTRIM(x.BienSo))
          WHERE LTRIM(RTRIM(px.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool.request()
        .input('MaKhoa', sql.NVarChar, courseId)
        .query(`
          SELECT HoTen, NgaySinh, CCCD, SDT, MaDK, DauMoi
          FROM App_HocVien_V2
          WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `)
        .catch((e) => {
          console.error("Error fetching students for course details:", e);
          return { recordset: [] as any[] };
        }),
    ]);

    return {
      course,
      teachers: teachersResult.recordset.map(t => ({
        id: t.Id,
        name: t.HoTen,
        type: t.HangGPLX || '-',
        hanGplx: t.HanGPLX || '-'
      })),
      cars: carsResult.recordset.map(c => ({
        id: c.BienSo,
        type: c.HangDaoTao || c.HangXe || '-',
        brand: c.NhanHieu || '-',
        chuXe: c.ChuXe || '-',
        hanPhiDAT: c.HanPhiDAT || '-',
        hanGpxtl: c.HanGPTL || '-'
      })),
      students: studentsResult.recordset.map(s => ({
        name: s.HoTen,
        dob: s.NgaySinh || '-',
        sdt: s.SDT || '-',
        cccd: s.CCCD || '-',
        type: course.HangXe || '-',
        maDk: s.MaDK || '-',
        dauMoi: s.DauMoi || '-'
      }))
    };
  } catch (err) {
    console.error("Error fetching course details:", err);
    return null;
  }
}

export async function getCurrentCapacity(trungTam: string = 'Đại Phát', hang: string = '') {
  try {
    const session = await getSession();
    if (session && isTienThanhOtoScopedRole(session.role)) {
      trungTam = TIEN_THANH_CENTER_NAME;
      if (hang === 'A1' || hang === 'A' || hang === 'MOTO') {
        return 0;
      }
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    
    let condition = "LTRIM(RTRIM(ISNULL(a.Hang, N''))) NOT IN ('A1', 'A', 'A2')"; // Default for OTO
    if (hang === 'A1') {
      condition = "LTRIM(RTRIM(ISNULL(a.Hang, N''))) = 'A1'";
    } else if (hang === 'A') {
      condition = "LTRIM(RTRIM(ISNULL(a.Hang, N''))) = 'A'";
    } else if (hang === 'MOTO') {
      condition = "LTRIM(RTRIM(ISNULL(a.Hang, N''))) IN ('A1', 'A', 'A2')";
    } else if (hang === 'D2') {
      condition = "LTRIM(RTRIM(ISNULL(a.Hang, N''))) = 'D2'";
    }

    const result = await pool.request()
      .input('TrungTam', sql.NVarChar, trungTam.trim())
      .query(`
        SELECT 
          LTRIM(RTRIM(a.MaKhoa)) as id,
          ISNULL(a.LuuLuong, 0) as hv,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(a.NgayKhaiGiang)), N'')) as khaiGiang,
          ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), N''), ISNULL(LTRIM(RTRIM(a.NgayBeGiang)), N'')) as beGiang,
          LTRIM(RTRIM(ISNULL(a.TinhTrang, N'Đang hoạt động'))) as status
        FROM App_Khoa a
        LEFT JOIN App_DieuChinh_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
        WHERE ${condition}
          AND LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát'))) = @TrungTam
          AND LTRIM(RTRIM(ISNULL(a.MaKhoa, N''))) <> N'79106K26B00XX'
      `);
    
    const now = new Date().getTime();
    const closedStatuses = new Set(['Đã bế giảng', 'Đã sát hạch', 'Hoàn thành', 'Chờ duyệt']);
    
    let total = 0;
    for (const r of result.recordset) {
      if (closedStatuses.has(r.status)) continue;

      // Lưu lượng chỉ tính khi khóa đã bắt đầu khai giảng (now >= khaiGiang)
      const kg = parseDateStr(r.khaiGiang);
      if (!kg || now < kg) continue;

      // Và chưa vượt qua ngày bế giảng
      const bg = parseDateStr(r.beGiang);
      if (bg && now > (bg + 24 * 60 * 60 * 1000 - 1)) continue;

      total += Number(r.hv) || 0;
    }
    
    return total;
  } catch (err) {
    console.error("Error fetching current capacity:", err);
    return 0;
  }
}

export async function getDashboardStats(trungTam: string = 'Đại Phát') {
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const activeCourseEndCheck = `
      AND k.TinhTrang IN (N'Đang hoạt động', N'Đang đào tạo', N'Đang tuyển sinh')
      AND (
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(LTRIM(RTRIM(k.NgayBeGiang)), N'')) = N''
        OR TRY_CONVERT(date, REPLACE(ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), k.NgayBeGiang), '-', '/'), 103) IS NULL
        OR TRY_CONVERT(date, REPLACE(ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), k.NgayBeGiang), '-', '/'), 103) >= CAST(GETDATE() AS DATE)
      )
    `;

    const result = await pool.request()
      .input('TrungTam', sql.NVarChar, trungTam.trim())
      .query(`
        SELECT
          (SELECT COUNT(*) FROM App_PhuongTien x
            WHERE LTRIM(RTRIM(ISNULL(x.TrungTam, N'Đại Phát'))) = @TrungTam
              AND LTRIM(RTRIM(ISNULL(x.BienSo, N''))) <> N''
              AND LTRIM(RTRIM(ISNULL(x.HangXe, N''))) NOT IN (N'A', N'A1', N'A2')) AS otoTotalCars,
          (SELECT COUNT(*) FROM App_PhuongTien x
            WHERE LTRIM(RTRIM(ISNULL(x.TrungTam, N'Đại Phát'))) = @TrungTam
              AND LTRIM(RTRIM(ISNULL(x.BienSo, N''))) <> N''
              AND LTRIM(RTRIM(ISNULL(x.HangXe, N''))) IN (N'A', N'A1', N'A2')) AS motoTotalCars,
          (SELECT COUNT(DISTINCT x.Id)
            FROM App_PhuongTien x
            JOIN App_PhanCong_Xe px ON LTRIM(RTRIM(px.BienSoXe)) = LTRIM(RTRIM(x.BienSo))
            JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(px.MaKhoa))
            LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            WHERE LTRIM(RTRIM(ISNULL(x.TrungTam, N'Đại Phát'))) = @TrungTam
              AND LTRIM(RTRIM(ISNULL(x.HangXe, N''))) NOT IN (N'A', N'A1', N'A2')
              AND LTRIM(RTRIM(ISNULL(k.Hang, N''))) NOT IN (N'A', N'A1', N'A2')
              ${activeCourseEndCheck}) AS otoAllocatedCars,
          (SELECT COUNT(DISTINCT x.Id)
            FROM App_PhuongTien x
            JOIN App_PhanCong_Xe px ON LTRIM(RTRIM(px.BienSoXe)) = LTRIM(RTRIM(x.BienSo))
            JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(px.MaKhoa))
            LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            WHERE LTRIM(RTRIM(ISNULL(x.TrungTam, N'Đại Phát'))) = @TrungTam
              AND LTRIM(RTRIM(ISNULL(x.HangXe, N''))) IN (N'A', N'A1', N'A2')
              AND LTRIM(RTRIM(ISNULL(k.Hang, N''))) IN (N'A', N'A1', N'A2')
              ${activeCourseEndCheck}) AS motoAllocatedCars,
          (SELECT COUNT(*) FROM App_GiaoVien g
            WHERE LTRIM(RTRIM(ISNULL(g.TrungTam, N'Đại Phát'))) = @TrungTam
              AND LTRIM(RTRIM(ISNULL(g.HoTen, N''))) <> N''
              AND LTRIM(RTRIM(ISNULL(g.HangGPLX, N''))) NOT IN (N'A', N'A1', N'A2')) AS otoTotalTeachers,
          (SELECT COUNT(*) FROM App_GiaoVien g
            WHERE LTRIM(RTRIM(ISNULL(g.TrungTam, N'Đại Phát'))) = @TrungTam
              AND LTRIM(RTRIM(ISNULL(g.HoTen, N''))) <> N''
              AND (
                LTRIM(RTRIM(ISNULL(g.HangGPLX, N''))) IN (N'A', N'A1', N'A2')
                OR LTRIM(RTRIM(ISNULL(g.NhomGiaoVien, N''))) IN (N'MOTO', N'A/B')
              )) AS motoTotalTeachers,
          (SELECT COUNT(DISTINCT g.Id)
            FROM App_GiaoVien g
            JOIN App_PhanCong_GV pg ON LTRIM(RTRIM(pg.MaGV)) = CAST(g.Id AS NVARCHAR(50))
            JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(pg.MaKhoa))
            LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            WHERE LTRIM(RTRIM(ISNULL(g.TrungTam, N'Đại Phát'))) = @TrungTam
              AND LTRIM(RTRIM(ISNULL(g.HangGPLX, N''))) NOT IN (N'A', N'A1', N'A2')
              AND LTRIM(RTRIM(ISNULL(k.Hang, N''))) NOT IN (N'A', N'A1', N'A2')
              ${activeCourseEndCheck}) AS otoAllocatedTeachers,
          (SELECT COUNT(DISTINCT g.Id)
            FROM App_GiaoVien g
            JOIN App_PhanCong_GV pg ON LTRIM(RTRIM(pg.MaGV)) = CAST(g.Id AS NVARCHAR(50))
            JOIN App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(pg.MaKhoa))
            LEFT JOIN App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
            WHERE LTRIM(RTRIM(ISNULL(g.TrungTam, N'Đại Phát'))) = @TrungTam
              AND (
                LTRIM(RTRIM(ISNULL(g.HangGPLX, N''))) IN (N'A', N'A1', N'A2')
                OR LTRIM(RTRIM(ISNULL(g.NhomGiaoVien, N''))) IN (N'MOTO', N'A/B')
              )
              AND LTRIM(RTRIM(ISNULL(k.Hang, N''))) IN (N'A', N'A1', N'A2')
              ${activeCourseEndCheck}) AS motoAllocatedTeachers
      `);

    const row = result.recordset[0] || {};
    const otoTotalCars = Number(row.otoTotalCars) || 0;
    const motoTotalCars = Number(row.motoTotalCars) || 0;
    const otoAllocatedCars = Number(row.otoAllocatedCars) || 0;
    const motoAllocatedCars = Number(row.motoAllocatedCars) || 0;
    const otoTotalTeachers = Number(row.otoTotalTeachers) || 0;
    const motoTotalTeachers = Number(row.motoTotalTeachers) || 0;
    const otoAllocatedTeachers = Number(row.otoAllocatedTeachers) || 0;
    const motoAllocatedTeachers = Number(row.motoAllocatedTeachers) || 0;

    return {
      totalCars: otoTotalCars + motoTotalCars,
      totalTeachers: otoTotalTeachers + motoTotalTeachers,
      otoTotalCars,
      motoTotalCars,
      otoAllocatedCars,
      motoAllocatedCars,
      otoTotalTeachers,
      motoTotalTeachers,
      otoAllocatedTeachers,
      motoAllocatedTeachers,
    };
  } catch (e) {
    return {
      totalCars: 0,
      totalTeachers: 0,
      otoTotalCars: 0,
      motoTotalCars: 0,
      otoAllocatedCars: 0,
      motoAllocatedCars: 0,
      otoTotalTeachers: 0,
      motoTotalTeachers: 0,
      otoAllocatedTeachers: 0,
      motoAllocatedTeachers: 0,
    };
  }
}

