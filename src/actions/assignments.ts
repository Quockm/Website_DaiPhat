'use server';

import { getDbConnection } from '@/lib/db';
import sql from 'mssql';

export type AssignmentCourse = {
  id: string;
  name: string;
  hv: number;
  type: string;
  trungTam?: string;
};

export type AssignmentTeacher = {
  id: string;
  name: string;
  type: string;
  khoas: string[];
  trungTam: string;
};

export type AssignmentCar = {
  id: string; // BienSo
  type: string; // HangXe
  khoas: string[];
  trungTam: string;
};

export async function getAssignmentData() {
  try {
    const poolDp = await getDbConnection('dp_system');
    
    // 1. Get Courses directly from dp_system (App_Khoa)
    const coursesResult = await poolDp.request().query(`
      SELECT 
        LTRIM(RTRIM(k.MaKhoa)) AS MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(k.MaKhoa))) AS TenKH,
        ISNULL(k.Hang, N'UNKNOWN') AS HangXe,
        ISNULL(k.TrungTam, N'Đại Phát') AS TrungTam,
        (SELECT COUNT(*) FROM App_HocVien_V2 hv WHERE hv.MaKhoa = k.MaKhoa) AS cnt,
        ISNULL(k.LuuLuong, 0) AS SlHv
      FROM App_Khoa k
      WHERE ISNULL(k.Hang, N'') NOT LIKE '%A%'
        AND (
          k.NgayBeGiang IS NULL
          OR LTRIM(RTRIM(k.NgayBeGiang)) = N''
          OR TRY_CONVERT(date, REPLACE(k.NgayBeGiang, '-', '/'), 103) IS NULL
          OR TRY_CONVERT(date, REPLACE(k.NgayBeGiang, '-', '/'), 103) >= CAST(GETDATE() AS DATE)
        )
      ORDER BY k.CreatedAt DESC
    `);
    
    const courses: AssignmentCourse[] = coursesResult.recordset.map(row => ({
      id: row.MaKhoa,
      name: row.TenKH,
      hv: row.cnt || row.SlHv || 0,
      type: row.HangXe || 'UNKNOWN',
      trungTam: row.TrungTam || 'Đại Phát'
    }));

    // 3. Get Teachers
    const teachersResult = await poolDp.request().query(`
      SELECT STT as Id, HoTen, HangGPLX, Khoa, TrungTam 
      FROM App_GiaoVien 
      WHERE HoTen IS NOT NULL AND HoTen != ''
      ORDER BY HoTen
    `);
    const teachers: AssignmentTeacher[] = teachersResult.recordset.map(row => ({
      id: row.Id ? row.Id.toString() : row.HoTen, // using name as fallback if Id is empty
      name: row.HoTen,
      type: row.HangGPLX || 'N/A',
      khoas: row.Khoa ? row.Khoa.toString().split(',').map((k: string) => k.trim()).filter((k: string) => k) : [],
      trungTam: row.TrungTam || 'Đại Phát'
    }));

    // 4. Get Cars
    const carsResult = await poolDp.request().query(`
      SELECT BienSo, HangXe, DangDiKhoa, TrungTam 
      FROM App_PhuongTien 
      WHERE BienSo IS NOT NULL AND BienSo != ''
      ORDER BY BienSo
    `);
    const cars: AssignmentCar[] = carsResult.recordset.map(row => ({
      id: row.BienSo,
      type: row.HangXe || 'N/A',
      khoas: row.DangDiKhoa ? row.DangDiKhoa.toString().split(',').map((k: string) => k.trim()).filter((k: string) => k) : [],
      trungTam: row.TrungTam || 'Đại Phát'
    }));

    return { courses, teachers, cars };
  } catch (error) {
    console.error('Error fetching assignment data:', error);
    throw new Error('Could not fetch assignment data');
  }
}

export async function saveAssignment(courseId: string, teacherIds: string[], carIds: string[]) {
  const poolDp = await getDbConnection('dp_system');
  const transaction = new sql.Transaction(poolDp);
  await transaction.begin();

  try {
    // Process Teachers
    // First, get all teachers
    const allTeachers = await new sql.Request(transaction).query("SELECT STT as Id, HoTen, Khoa FROM App_GiaoVien");

    for (const row of allTeachers.recordset) {
      const id = row.Id ? row.Id.toString() : row.HoTen;
      let khoas = row.Khoa ? row.Khoa.toString().split(',').map((k: string) => k.trim()).filter((k: string) => k) : [];

      const isSelected = teacherIds.includes(id);
      const hasCourse = khoas.includes(courseId);

      let changed = false;
      if (isSelected && !hasCourse) {
        khoas.push(courseId);
        changed = true;
      } else if (!isSelected && hasCourse) {
        khoas = khoas.filter((k: string) => k !== courseId);
        changed = true;
      }

      if (changed) {
        const newKhoaStr = khoas.join(', ');
        await new sql.Request(transaction)
          .input('khoa', sql.NVarChar, newKhoaStr)
          .input('hoten', sql.NVarChar, row.HoTen)
          .query("UPDATE App_GiaoVien SET Khoa = @khoa WHERE HoTen = @hoten");
      }
    }

    // Process Cars
    const allCars = await new sql.Request(transaction).query("SELECT BienSo, DangDiKhoa FROM App_PhuongTien");

    for (const row of allCars.recordset) {
      const id = row.BienSo;
      let khoas = row.DangDiKhoa ? row.DangDiKhoa.toString().split(',').map((k: string) => k.trim()).filter((k: string) => k) : [];

      const isSelected = carIds.includes(id);
      const hasCourse = khoas.includes(courseId);

      let changed = false;
      if (isSelected && !hasCourse) {
        khoas.push(courseId);
        changed = true;
      } else if (!isSelected && hasCourse) {
        khoas = khoas.filter((k: string) => k !== courseId);
        changed = true;
      }

      if (changed) {
        const newKhoaStr = khoas.join(', ');
        await new sql.Request(transaction)
          .input('khoa', sql.NVarChar, newKhoaStr)
          .input('bienso', sql.NVarChar, id)
          .query("UPDATE App_PhuongTien SET DangDiKhoa = @khoa WHERE BienSo = @bienso");
      }
    }

    await transaction.commit();
    return { success: true };
  } catch (error) {
    await transaction.rollback();
    console.error('Error saving assignment:', error);
    throw new Error('Could not save assignment');
  }
}
