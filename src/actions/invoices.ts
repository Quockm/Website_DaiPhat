"use server";

import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { getSession, requireModulePermission, requireRoles } from "@/lib/auth";
import { toDmyDash, toIsoYmd } from "@/lib/date-utils";

export type EInvoiceRecord = {
  Id: number;
  NgayXuat: string;
  Thang: number | null;
  Nam: number | null;
  PhanLoai: "MOTO" | "OTO";
  HangDaoTao: string;
  MaKhoa: string | null;
  HoTen: string;
  NgaySinh: string | null;
  CCCD: string;
  DiaChi: string | null;
  SoTien: number;
  SoHoaDon: string | null;
  HinhThucXuat: string | null;
  LenhCKTrungTam: string | null;
  TrungTam: string;
  NguoiTao: string | null;
  GhiChu: string | null;
  CreatedAt: string;
  // Joined from App_HocVien_V2
  MatchedMaDK?: string | null;
  MatchedMaKhoa?: string | null;
  MatchedHang?: string | null;
};

export type InvoiceFilterParams = {
  phanLoai?: "ALL" | "MOTO" | "OTO";
  hangDaoTao?: string;
  monthYear?: string; // YYYY-MM
  fromDate?: string;  // YYYY-MM-DD
  toDate?: string;    // YYYY-MM-DD
  matchStatus?: "ALL" | "MATCHED" | "UNMATCHED";
  search?: string;
  page?: number;
  pageSize?: number;
};

function normalizeCccd12(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length >= 10 && digits.length < 12) {
    return digits.padStart(12, "0");
  }
  return digits.slice(0, 20);
}

function inferPhanLoai(hang: string | null | undefined, explicit?: string): "MOTO" | "OTO" {
  if (explicit === "MOTO" || explicit === "OTO") return explicit;
  const h = String(hang ?? "").trim().toUpperCase();
  if (h === "A" || h === "A1" || h === "A2" || h === "MOTO") return "MOTO";
  return "OTO";
}

let schemaEnsuredPromise: Promise<void> | null = null;

export async function ensureEInvoiceSchema(pool?: sql.ConnectionPool) {
  if (schemaEnsuredPromise) return schemaEnsuredPromise;
  schemaEnsuredPromise = (async () => {
    try {
      const db = pool || (await getDbConnection(process.env.SQL_DATABASE || "dp_system"));
      await db.request().query(`
        IF OBJECT_ID('dbo.App_HoaDon_DienTu', 'U') IS NULL
        BEGIN
          CREATE TABLE dbo.App_HoaDon_DienTu (
            Id INT IDENTITY(1,1) PRIMARY KEY,
            NgayXuat NVARCHAR(20) NULL,
            Thang INT NULL,
            Nam INT NULL,
            PhanLoai NVARCHAR(20) NOT NULL DEFAULT N'MOTO',
            HangDaoTao NVARCHAR(20) NULL,
            MaKhoa NVARCHAR(50) NULL,
            HoTen NVARCHAR(255) NOT NULL,
            NgaySinh NVARCHAR(20) NULL,
            CCCD NVARCHAR(20) NOT NULL,
            DiaChi NVARCHAR(500) NULL,
            SoTien BIGINT NOT NULL DEFAULT 0,
            SoHoaDon NVARCHAR(100) NULL,
            HinhThucXuat NVARCHAR(150) NULL,
            LenhCKTrungTam NVARCHAR(500) NULL,
            TrungTam NVARCHAR(100) NULL DEFAULT N'Đại Phát',
            NguoiTao NVARCHAR(150) NULL,
            GhiChu NVARCHAR(MAX) NULL,
            CreatedAt DATETIME NOT NULL DEFAULT GETDATE()
          );
          CREATE INDEX IX_App_HoaDon_DienTu_CCCD ON dbo.App_HoaDon_DienTu(CCCD);
          CREATE INDEX IX_App_HoaDon_DienTu_NgayXuat ON dbo.App_HoaDon_DienTu(NgayXuat);
          CREATE INDEX IX_App_HoaDon_DienTu_PhanLoai ON dbo.App_HoaDon_DienTu(PhanLoai, HangDaoTao);
        END;

        IF COL_LENGTH('App_HocVien_V2', 'DaXuatHDDT') IS NULL
          ALTER TABLE App_HocVien_V2 ADD DaXuatHDDT BIT NULL;
      `);
    } catch (e) {
      schemaEnsuredPromise = null;
      throw e;
    }
  })();
  return schemaEnsuredPromise;
}

function revalidateInvoiceAndStudentPaths() {
  revalidatePath("/invoices");
  revalidatePath("/students");
  revalidatePath("/admissions/students");
  revalidatePath("/admissions/moto");
  revalidatePath("/admissions/oto");
}

export async function getEInvoices(filters: InvoiceFilterParams = {}) {
  try {
    await requireModulePermission("hoa_don_dien_tu");
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureEInvoiceSchema(pool);

    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(500, Math.max(20, filters.pageSize || 100));
    const offset = (page - 1) * pageSize;

    const bindInputs = (req: sql.Request) => {
      if (filters.phanLoai && filters.phanLoai !== "ALL") {
        req.input("PhanLoai", sql.NVarChar, filters.phanLoai);
      }
      if (filters.hangDaoTao && filters.hangDaoTao !== "ALL") {
        req.input("HangDaoTao", sql.NVarChar, filters.hangDaoTao);
      }
      if (filters.monthYear && filters.monthYear !== "ALL") {
        const [yStr, mStr] = filters.monthYear.split("-");
        if (yStr && mStr) {
          req.input("FilterYear", sql.Int, parseInt(yStr, 10));
          req.input("FilterMonth", sql.Int, parseInt(mStr, 10));
          req.input("MonthPrefix", sql.NVarChar, `${yStr}-${mStr}%`);
        }
      }
      if (filters.fromDate) {
        const isoFrom = toIsoYmd(filters.fromDate);
        if (isoFrom) req.input("FromDate", sql.NVarChar, isoFrom);
      }
      if (filters.toDate) {
        const isoTo = toIsoYmd(filters.toDate);
        if (isoTo) req.input("ToDate", sql.NVarChar, isoTo);
      }
      if (filters.search && filters.search.trim()) {
        req.input("Search", sql.NVarChar, `%${filters.search.trim()}%`);
      }
      req.input("Offset", sql.Int, offset);
      req.input("PageSize", sql.Int, pageSize);
      return req;
    };

    let whereSql = `WHERE 1=1`;

    if (filters.phanLoai && filters.phanLoai !== "ALL") {
      whereSql += ` AND hd.PhanLoai = @PhanLoai`;
    }

    if (filters.hangDaoTao && filters.hangDaoTao !== "ALL") {
      whereSql += ` AND hd.HangDaoTao = @HangDaoTao`;
    }

    if (filters.monthYear && filters.monthYear !== "ALL") {
      const [yStr, mStr] = filters.monthYear.split("-");
      if (yStr && mStr) {
        whereSql += ` AND ((hd.Nam = @FilterYear AND hd.Thang = @FilterMonth) OR hd.NgayXuat LIKE @MonthPrefix)`;
      }
    }

    if (filters.fromDate && toIsoYmd(filters.fromDate)) {
      whereSql += ` AND hd.NgayXuat >= @FromDate`;
    }

    if (filters.toDate && toIsoYmd(filters.toDate)) {
      whereSql += ` AND hd.NgayXuat <= @ToDate`;
    }

    if (filters.matchStatus === "MATCHED") {
      whereSql += ` AND hv.MaDK IS NOT NULL`;
    } else if (filters.matchStatus === "UNMATCHED") {
      whereSql += ` AND hv.MaDK IS NULL`;
    }

    if (filters.search && filters.search.trim()) {
      whereSql += ` AND (
        hd.HoTen LIKE @Search
        OR hd.CCCD LIKE @Search
        OR hd.LenhCKTrungTam LIKE @Search
        OR hd.SoHoaDon LIKE @Search
        OR hd.MaKhoa LIKE @Search
        OR hv.MaKhoa LIKE @Search
      )`;
    }

    const baseJoin = `
      FROM dbo.App_HoaDon_DienTu hd
      OUTER APPLY (
        SELECT TOP 1
          h.MaDK,
          h.MaKhoa,
          h.HangDangKy
        FROM dbo.App_HocVien_V2 h
        WHERE h.CCCD = hd.CCCD
          AND hd.CCCD IS NOT NULL AND hd.CCCD != N''
        ORDER BY CASE WHEN h.MaKhoa = N'HANG_CHO' THEN 1 ELSE 0 END ASC, h.NgayNhap DESC
      ) hv
      LEFT JOIN dbo.App_Khoa k ON k.MaKhoa = hv.MaKhoa
      ${whereSql}
    `;

    const [statsRes, dataRes, monthsRes] = await Promise.all([
      bindInputs(pool.request()).query(`
        SELECT
          COUNT(*) AS totalCount,
          ISNULL(SUM(CAST(hd.SoTien AS BIGINT)), 0) AS totalAmount,
          SUM(CASE WHEN hd.PhanLoai = N'MOTO' THEN 1 ELSE 0 END) AS motoCount,
          ISNULL(SUM(CASE WHEN hd.PhanLoai = N'MOTO' THEN CAST(hd.SoTien AS BIGINT) ELSE 0 END), 0) AS motoAmount,
          SUM(CASE WHEN hd.PhanLoai = N'OTO' THEN 1 ELSE 0 END) AS otoCount,
          ISNULL(SUM(CASE WHEN hd.PhanLoai = N'OTO' THEN CAST(hd.SoTien AS BIGINT) ELSE 0 END), 0) AS otoAmount,
          SUM(CASE WHEN hv.MaDK IS NOT NULL THEN 1 ELSE 0 END) AS matchedCount
        ${baseJoin}
      `),
      bindInputs(pool.request()).query(`
        SELECT
          hd.Id,
          hd.NgayXuat,
          hd.Thang,
          hd.Nam,
          hd.PhanLoai,
          hd.HangDaoTao,
          hd.MaKhoa,
          hd.HoTen,
          hd.NgaySinh,
          hd.CCCD,
          hd.DiaChi,
          CAST(hd.SoTien AS FLOAT) AS SoTien,
          hd.SoHoaDon,
          hd.HinhThucXuat,
          hd.LenhCKTrungTam,
          ISNULL(hd.TrungTam, N'Đại Phát') AS TrungTam,
          hd.NguoiTao,
          hd.GhiChu,
          hd.CreatedAt,
          hv.MaDK AS MatchedMaDK,
          hv.MaKhoa AS MatchedMaKhoa,
          ISNULL(k.Hang, hv.HangDangKy) AS MatchedHang
        ${baseJoin}
        ORDER BY hd.NgayXuat DESC, hd.Id DESC
        OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY
      `),
      pool.request().query(`
        SELECT
          LEFT(NgayXuat, 7) AS ym,
          COUNT(*) AS cnt
        FROM dbo.App_HoaDon_DienTu
        WHERE NgayXuat IS NOT NULL AND LEN(NgayXuat) >= 7
        GROUP BY LEFT(NgayXuat, 7)
        ORDER BY ym DESC
      `),
    ]);

    const st = statsRes.recordset[0] || {};
    const totalCount = Number(st.totalCount) || 0;

    return {
      success: true,
      data: dataRes.recordset.map((r: any) => ({
        ...r,
        CreatedAt: r.CreatedAt ? new Date(r.CreatedAt).toISOString() : "",
      })) as EInvoiceRecord[],
      stats: {
        totalCount,
        totalAmount: Number(st.totalAmount) || 0,
        motoCount: Number(st.motoCount) || 0,
        motoAmount: Number(st.motoAmount) || 0,
        otoCount: Number(st.otoCount) || 0,
        otoAmount: Number(st.otoAmount) || 0,
        matchedCount: Number(st.matchedCount) || 0,
      },
      availableMonths: monthsRes.recordset.map((m: any) => ({
        ym: m.ym,
        count: Number(m.cnt) || 0,
      })),
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
      currentPage: page,
    };
  } catch (err: any) {
    console.error("Error getEInvoices:", err);
    return {
      success: false,
      error: err.message,
      data: [] as EInvoiceRecord[],
      stats: {
        totalCount: 0,
        totalAmount: 0,
        motoCount: 0,
        motoAmount: 0,
        otoCount: 0,
        otoAmount: 0,
        matchedCount: 0,
      },
      availableMonths: [] as { ym: string; count: number }[],
      totalPages: 1,
      currentPage: 1,
    };
  }
}

export async function lookupStudentByCccdForInvoice(rawCccd: string) {
  try {
    await requireModulePermission("hoa_don_dien_tu");
    const cccd = normalizeCccd12(rawCccd);
    if (!cccd) return { success: false, student: null };

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const res = await pool
      .request()
      .input("CCCD", sql.NVarChar, cccd)
      .query(`
        SELECT TOP 1
          h.MaDK,
          h.HoTen,
          h.NgaySinh,
          h.CCCD,
          h.DiaChi,
          h.MaKhoa,
          ISNULL(k.Hang, h.HangDangKy) AS Hang,
          ISNULL(k.TrungTam, ISNULL(h.TrungTamDangKy, N'Đại Phát')) AS TrungTam
        FROM dbo.App_HocVien_V2 h
        LEFT JOIN dbo.App_Khoa k ON h.MaKhoa = k.MaKhoa
        WHERE h.CCCD = @CCCD
        ORDER BY h.NgayNhap DESC
      `);

    if (res.recordset.length === 0) {
      return { success: true, student: null };
    }
    return { success: true, student: res.recordset[0] };
  } catch (err: any) {
    return { success: false, error: err.message, student: null };
  }
}

export async function upsertEInvoice(input: {
  id?: number;
  ngayXuat: string;
  phanLoai?: "MOTO" | "OTO";
  hangDaoTao: string;
  maKhoa?: string;
  hoTen: string;
  ngaySinh?: string;
  cccd: string;
  diaChi?: string;
  soTien: number;
  soHoaDon?: string;
  hinhThucXuat?: string;
  lenhCKTrungTam?: string;
  trungTam?: string;
  ghiChu?: string;
}) {
  try {
    await requireModulePermission("hoa_don_dien_tu");
    const session = await getSession();
    const nguoiTao = session?.fullName || session?.username || "Hệ thống";

    const cleanName = String(input.hoTen || "").trim().toUpperCase();
    const cleanCccd = normalizeCccd12(input.cccd);
    if (!cleanName || !cleanCccd) {
      return { success: false, error: "Vui lòng nhập đầy đủ Họ tên và Số CCCD!" };
    }

    const isoDate = toIsoYmd(input.ngayXuat) || new Date().toISOString().slice(0, 10);
    const [yStr, mStr] = isoDate.split("-");
    const nam = parseInt(yStr, 10) || new Date().getFullYear();
    const thang = parseInt(mStr, 10) || new Date().getMonth() + 1;
    const hang = String(input.hangDaoTao || "A1").trim().toUpperCase();
    const phanLoai = inferPhanLoai(hang, input.phanLoai);
    const dobSlash = input.ngaySinh ? toDmyDash(input.ngaySinh) : "";
    const soTien = Math.max(0, Math.round(Number(input.soTien) || 0));

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureEInvoiceSchema(pool);

    const req = pool.request();
    req.input("NgayXuat", sql.NVarChar, isoDate);
    req.input("Thang", sql.Int, thang);
    req.input("Nam", sql.Int, nam);
    req.input("PhanLoai", sql.NVarChar, phanLoai);
    req.input("HangDaoTao", sql.NVarChar, hang);
    req.input("MaKhoa", sql.NVarChar, input.maKhoa?.trim() || null);
    req.input("HoTen", sql.NVarChar, cleanName);
    req.input("NgaySinh", sql.NVarChar, dobSlash || null);
    req.input("CCCD", sql.NVarChar, cleanCccd);
    req.input("DiaChi", sql.NVarChar, input.diaChi?.trim() || null);
    req.input("SoTien", sql.BigInt, soTien);
    req.input("SoHoaDon", sql.NVarChar, input.soHoaDon?.trim() || null);
    req.input("HinhThucXuat", sql.NVarChar, input.hinhThucXuat?.trim() || null);
    req.input("LenhCKTrungTam", sql.NVarChar, input.lenhCKTrungTam?.trim() || null);
    req.input("TrungTam", sql.NVarChar, input.trungTam?.trim() || "Đại Phát");
    req.input("NguoiTao", sql.NVarChar, nguoiTao);
    req.input("GhiChu", sql.NVarChar, input.ghiChu?.trim() || null);

    if (input.id) {
      req.input("Id", sql.Int, input.id);
      await req.query(`
        UPDATE dbo.App_HoaDon_DienTu
        SET NgayXuat = @NgayXuat,
            Thang = @Thang,
            Nam = @Nam,
            PhanLoai = @PhanLoai,
            HangDaoTao = @HangDaoTao,
            MaKhoa = @MaKhoa,
            HoTen = @HoTen,
            NgaySinh = @NgaySinh,
            CCCD = @CCCD,
            DiaChi = @DiaChi,
            SoTien = @SoTien,
            SoHoaDon = @SoHoaDon,
            HinhThucXuat = @HinhThucXuat,
            LenhCKTrungTam = @LenhCKTrungTam,
            TrungTam = @TrungTam,
            GhiChu = @GhiChu
        WHERE Id = @Id
      `);
    } else {
      await req.query(`
        INSERT INTO dbo.App_HoaDon_DienTu (
          NgayXuat, Thang, Nam, PhanLoai, HangDaoTao, MaKhoa,
          HoTen, NgaySinh, CCCD, DiaChi, SoTien, SoHoaDon,
          HinhThucXuat, LenhCKTrungTam, TrungTam, NguoiTao, GhiChu
        )
        VALUES (
          @NgayXuat, @Thang, @Nam, @PhanLoai, @HangDaoTao, @MaKhoa,
          @HoTen, @NgaySinh, @CCCD, @DiaChi, @SoTien, @SoHoaDon,
          @HinhThucXuat, @LenhCKTrungTam, @TrungTam, @NguoiTao, @GhiChu
        )
      `);
    }

    // Tự động tick DaXuatHDDT = 1 và điền bù Địa chỉ còn trống cho học viên khớp CCCD
    await pool
      .request()
      .input("CCCD", sql.NVarChar, cleanCccd)
      .input("DiaChi", sql.NVarChar, input.diaChi?.trim() || null)
      .query(`
        UPDATE dbo.App_HocVien_V2
        SET DaXuatHDDT = 1,
            DiaChi = CASE
              WHEN (DiaChi IS NULL OR DiaChi = N'') AND @DiaChi IS NOT NULL AND @DiaChi != N''
              THEN @DiaChi
              ELSE DiaChi
            END
        WHERE CCCD = @CCCD
      `);

    revalidateInvoiceAndStudentPaths();
    return { success: true };
  } catch (err: any) {
    console.error("Error upsertEInvoice:", err);
    return { success: false, error: err.message };
  }
}

export async function deleteEInvoice(id: number) {
  try {
    await requireRoles(["Admin", "Kế toán", "Đào tạo"]);
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureEInvoiceSchema(pool);

    const recRes = await pool
      .request()
      .input("Id", sql.Int, id)
      .query(`SELECT CCCD FROM dbo.App_HoaDon_DienTu WHERE Id = @Id`);
    const cccd = recRes.recordset[0]?.CCCD;

    await pool
      .request()
      .input("Id", sql.Int, id)
      .query(`DELETE FROM dbo.App_HoaDon_DienTu WHERE Id = @Id`);

    if (cccd) {
      await pool
        .request()
        .input("CCCD", sql.NVarChar, cccd)
        .query(`
          IF NOT EXISTS (SELECT 1 FROM dbo.App_HoaDon_DienTu WHERE LTRIM(RTRIM(CCCD)) = LTRIM(RTRIM(@CCCD)))
          BEGIN
            UPDATE dbo.App_HocVien_V2
            SET DaXuatHDDT = 0
            WHERE LTRIM(RTRIM(CCCD)) = LTRIM(RTRIM(@CCCD))
          END
        `);
    }

    revalidateInvoiceAndStudentPaths();
    return { success: true };
  } catch (err: any) {
    console.error("Error deleteEInvoice:", err);
    return { success: false, error: err.message };
  }
}

export async function batchImportEInvoices(
  rows: Array<{
    ngayXuat: string;
    soTien: number;
    hangDaoTao: string;
    phanLoai?: "MOTO" | "OTO";
    maKhoa?: string;
    hoTen: string;
    ngaySinh?: string;
    cccd: string;
    diaChi?: string;
    soHoaDon?: string;
    hinhThucXuat?: string;
    lenhCKTrungTam?: string;
    trungTam?: string;
  }>
) {
  if (!rows || rows.length === 0) {
    return { success: false, error: "Không có dòng dữ liệu hợp lệ nào để import!" };
  }
  try {
    await requireModulePermission("hoa_don_dien_tu");
    const session = await getSession();
    const nguoiTao = session?.fullName || session?.username || "Import Excel";

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureEInvoiceSchema(pool);

    // Load existing keys (CCCD + NgayXuat + SoTien) to prevent accidental duplicates
    const existingRes = await pool.request().query(`
      SELECT LTRIM(RTRIM(CCCD)) AS CCCD, ISNULL(NgayXuat, '') AS NgayXuat, CAST(SoTien AS BIGINT) AS SoTien
      FROM dbo.App_HoaDon_DienTu
    `);
    const existingSet = new Set(
      existingRes.recordset.map((r: any) => `${r.CCCD}|${r.NgayXuat}|${r.SoTien}`)
    );

    let inserted = 0;
    let skipped = 0;

    for (const item of rows) {
      const cleanName = String(item.hoTen || "").trim().toUpperCase();
      const cleanCccd = normalizeCccd12(item.cccd);
      if (!cleanName || !cleanCccd) {
        skipped++;
        continue;
      }
      const isoDate = toIsoYmd(item.ngayXuat) || new Date().toISOString().slice(0, 10);
      const soTien = Math.max(0, Math.round(Number(item.soTien) || 0));
      const dedupKey = `${cleanCccd}|${isoDate}|${soTien}`;
      if (existingSet.has(dedupKey)) {
        skipped++;
        continue;
      }
      existingSet.add(dedupKey);

      const [yStr, mStr] = isoDate.split("-");
      const nam = parseInt(yStr, 10) || new Date().getFullYear();
      const thang = parseInt(mStr, 10) || new Date().getMonth() + 1;
      const hang = String(item.hangDaoTao || "A1").trim().toUpperCase();
      const phanLoai = inferPhanLoai(hang, item.phanLoai);
      const dobSlash = item.ngaySinh ? toDmyDash(item.ngaySinh) : "";

      await pool
        .request()
        .input("NgayXuat", sql.NVarChar, isoDate)
        .input("Thang", sql.Int, thang)
        .input("Nam", sql.Int, nam)
        .input("PhanLoai", sql.NVarChar, phanLoai)
        .input("HangDaoTao", sql.NVarChar, hang)
        .input("MaKhoa", sql.NVarChar, item.maKhoa?.trim() || null)
        .input("HoTen", sql.NVarChar, cleanName)
        .input("NgaySinh", sql.NVarChar, dobSlash || null)
        .input("CCCD", sql.NVarChar, cleanCccd)
        .input("DiaChi", sql.NVarChar, item.diaChi?.trim() || null)
        .input("SoTien", sql.BigInt, soTien)
        .input("SoHoaDon", sql.NVarChar, item.soHoaDon?.trim() || null)
        .input("HinhThucXuat", sql.NVarChar, item.hinhThucXuat?.trim() || null)
        .input("LenhCKTrungTam", sql.NVarChar, item.lenhCKTrungTam?.trim() || null)
        .input("TrungTam", sql.NVarChar, item.trungTam?.trim() || "Đại Phát")
        .input("NguoiTao", sql.NVarChar, nguoiTao)
        .query(`
          INSERT INTO dbo.App_HoaDon_DienTu (
            NgayXuat, Thang, Nam, PhanLoai, HangDaoTao, MaKhoa,
            HoTen, NgaySinh, CCCD, DiaChi, SoTien, SoHoaDon,
            HinhThucXuat, LenhCKTrungTam, TrungTam, NguoiTao
          )
          VALUES (
            @NgayXuat, @Thang, @Nam, @PhanLoai, @HangDaoTao, @MaKhoa,
            @HoTen, @NgaySinh, @CCCD, @DiaChi, @SoTien, @SoHoaDon,
            @HinhThucXuat, @LenhCKTrungTam, @TrungTam, @NguoiTao
          )
        `);
      inserted++;
    }

    await syncEInvoiceTicksToStudentsInternal(pool);
    revalidateInvoiceAndStudentPaths();
    return { success: true, inserted, skipped };
  } catch (err: any) {
    console.error("Error batchImportEInvoices:", err);
    return { success: false, error: err.message };
  }
}

async function syncEInvoiceTicksToStudentsInternal(pool: sql.ConnectionPool) {
  const res = await pool.request().query(`
    UPDATE h
    SET h.DaXuatHDDT = 1,
        h.DiaChi = CASE
          WHEN (h.DiaChi IS NULL OR h.DiaChi = N'')
               AND inv.DiaChi IS NOT NULL AND inv.DiaChi != N''
          THEN inv.DiaChi
          ELSE h.DiaChi
        END
    FROM dbo.App_HocVien_V2 h
    CROSS APPLY (
      SELECT TOP 1 DiaChi
      FROM dbo.App_HoaDon_DienTu hd
      WHERE hd.CCCD = h.CCCD
        AND hd.CCCD != N''
      ORDER BY CASE WHEN hd.DiaChi IS NOT NULL AND hd.DiaChi != N'' THEN 0 ELSE 1 END, hd.Id DESC
    ) inv;

    UPDATE hd
    SET hd.MaKhoa = hv.MaKhoa
    FROM dbo.App_HoaDon_DienTu hd
    CROSS APPLY (
      SELECT TOP 1 h.MaKhoa
      FROM dbo.App_HocVien_V2 h
      WHERE h.CCCD = hd.CCCD
        AND h.MaKhoa IS NOT NULL AND h.MaKhoa NOT IN (N'', N'HANG_CHO')
      ORDER BY h.NgayNhap DESC
    ) hv
    WHERE hd.MaKhoa IS NULL OR hd.MaKhoa = N'';
  `);
  return res.rowsAffected?.[0] || 0;
}

export async function syncEInvoicesWithStudents() {
  try {
    await requireModulePermission("hoa_don_dien_tu");
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureEInvoiceSchema(pool);
    const updatedCount = await syncEInvoiceTicksToStudentsInternal(pool);
    revalidateInvoiceAndStudentPaths();
    return { success: true, updatedCount };
  } catch (err: any) {
    console.error("Error syncEInvoicesWithStudents:", err);
    return { success: false, error: err.message };
  }
}
