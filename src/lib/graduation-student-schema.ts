import type sql from "mssql";

interface GradStudentSchemaState {
  ready?: boolean;
  promise?: Promise<void> | null;
}

const gState = globalThis as unknown as {
  __gradStudentColsState?: GradStudentSchemaState;
};

/**
 * Đảm bảo bảng DP_SH_System.dbo.graduation_students có đầy đủ các cột mở rộng
 * (Mã đăng ký, Mã khóa, Tên khóa, Nơi cư trú, Hạng GPLX đã có, Người phụ trách, Hợp đồng, TLHĐ, STT gốc).
 * Idempotent & cache theo process.
 */
export async function ensureGraduationStudentColumns(
  shPool: sql.ConnectionPool
): Promise<void> {
  if (!gState.__gradStudentColsState) {
    gState.__gradStudentColsState = { ready: false, promise: null };
  }
  const st = gState.__gradStudentColsState;
  if (st.ready) return;

  if (!st.promise) {
    st.promise = (async () => {
      await shPool.request().query(`
        IF COL_LENGTH('dbo.graduation_students', 'ma_dk') IS NULL
          ALTER TABLE dbo.graduation_students ADD ma_dk NVARCHAR(80) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'ma_khoa') IS NULL
          ALTER TABLE dbo.graduation_students ADD ma_khoa NVARCHAR(80) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'ten_khoa') IS NULL
          ALTER TABLE dbo.graduation_students ADD ten_khoa NVARCHAR(150) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'dia_chi') IS NULL
          ALTER TABLE dbo.graduation_students ADD dia_chi NVARCHAR(500) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'hang_gplx_da_co') IS NULL
          ALTER TABLE dbo.graduation_students ADD hang_gplx_da_co NVARCHAR(50) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'nguoi_phu_trach') IS NULL
          ALTER TABLE dbo.graduation_students ADD nguoi_phu_trach NVARCHAR(200) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'so_hop_dong') IS NULL
          ALTER TABLE dbo.graduation_students ADD so_hop_dong NVARCHAR(100) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'ngay_ky_hd') IS NULL
          ALTER TABLE dbo.graduation_students ADD ngay_ky_hd NVARCHAR(30) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'so_tlhd') IS NULL
          ALTER TABLE dbo.graduation_students ADD so_tlhd NVARCHAR(100) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'ngay_ky_tlhd') IS NULL
          ALTER TABLE dbo.graduation_students ADD ngay_ky_tlhd NVARCHAR(30) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'stt_goc') IS NULL
          ALTER TABLE dbo.graduation_students ADD stt_goc VARCHAR(20) NULL;
        IF COL_LENGTH('dbo.graduation_students', 'candidate_type') IS NULL
          ALTER TABLE dbo.graduation_students ADD candidate_type VARCHAR(20) NULL;

        ALTER TABLE dbo.graduation_students ALTER COLUMN name NVARCHAR(200) NULL;
        ALTER TABLE dbo.graduation_students ALTER COLUMN dob VARCHAR(30) NULL;
      `);
      st.ready = true;
    })().catch((err) => {
      st.promise = null;
      throw err;
    });
  }

  return st.promise;
}
