import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { requireAuth, requireModulePermission } from "@/lib/auth";
import {
  isTienThanhOtoScopedRole,
  TIEN_THANH_CENTER_NAME,
} from "@/lib/permissions";
import { parseDateParts, toDmyDash, toDmySlash } from "@/lib/date-utils";
import {
  buildDecisionNumberString,
  extractShortCourseLabel,
  generateCourseDecisionDocxBuffer,
  normalizeCourseDecisionHang,
  type CourseDecisionAllocationRow,
  type CourseDecisionPayload,
} from "@/lib/course-decision-docx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normPersonName(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeFileSlug(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

async function ensureCourseDecisionTable(pool: sql.ConnectionPool) {
  await pool.request().query(`
    IF OBJECT_ID('dbo.App_QuyetDinh_MoKhoa', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_QuyetDinh_MoKhoa (
        MaKhoa NVARCHAR(80) NOT NULL PRIMARY KEY,
        TrungTam NVARCHAR(80) NULL,
        SoThuTuQD NVARCHAR(40) NULL,
        SoQuyetDinhFull NVARCHAR(160) NULL,
        KhoaShort NVARCHAR(60) NULL,
        HangDisplay NVARCHAR(30) NULL,
        HangCodeForNumber NVARCHAR(30) NULL,
        DiaDanh NVARCHAR(100) NULL,
        NgayKy VARCHAR(30) NULL,
        NguoiLap NVARCHAR(150) NULL,
        NguoiPheDuyet NVARCHAR(150) NULL,
        AllocationsJson NVARCHAR(MAX) NULL,
        UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
      );
    END
  `);
}

function buildSmartAllocations(params: {
  cars: Array<{ bienSo: string; chuXe: string }>;
  teachers: Array<{ id: string; hoTen: string }>;
  luuLuong: number;
  savedAllocations?: CourseDecisionAllocationRow[] | null;
}): CourseDecisionAllocationRow[] {
  const { cars, teachers, luuLuong, savedAllocations } = params;

  // Nếu đã có bảng phân bổ lưu trước đó và khớp danh sách biển số xe hiện tại thì giữ nguyên
  if (savedAllocations && savedAllocations.length > 0) {
    const currentPlates = new Set(cars.map((c) => c.bienSo));
    const savedPlates = savedAllocations
      .map((r) => r.bienSoXe)
      .filter((x) => x && x !== "---");
    if (
      cars.length === 0 ||
      (savedPlates.length === cars.length &&
        savedPlates.every((p) => currentPlates.has(p)))
    ) {
      return savedAllocations.map((r, idx) => ({
        stt: idx + 1,
        bienSoXe: r.bienSoXe || "",
        maGv: r.maGv || "",
        giaoVien: r.giaoVien || "",
        chiTieu: Math.max(0, Number(r.chiTieu) || 0),
      }));
    }
  }

  const rowCount = Math.max(cars.length, teachers.length);
  if (rowCount === 0) return [];

  // Bước 1: Ưu tiên ghép Chủ xe trùng tên Giáo viên được chọn trong khóa
  const usedTeacherIdx = new Set<number>();
  const pairedTeacherForCar = new Map<number, { id: string; hoTen: string }>();

  cars.forEach((car, carIdx) => {
    const ownerNorm = normPersonName(car.chuXe);
    if (!ownerNorm) return;
    const matchIdx = teachers.findIndex(
      (t, tIdx) =>
        !usedTeacherIdx.has(tIdx) && normPersonName(t.hoTen) === ownerNorm
    );
    if (matchIdx !== -1) {
      usedTeacherIdx.add(matchIdx);
      pairedTeacherForCar.set(carIdx, teachers[matchIdx]);
    }
  });

  // Bước 2: Ghép tuần tự các Giáo viên còn lại vào các Xe còn lại
  const remainingTeachers = teachers.filter(
    (_, idx) => !usedTeacherIdx.has(idx)
  );
  let remCursor = 0;

  const baseQuota = rowCount > 0 ? Math.floor(luuLuong / rowCount) : 0;
  const extraCount = rowCount > 0 ? luuLuong % rowCount : 0;

  const rows: CourseDecisionAllocationRow[] = [];
  for (let i = 0; i < rowCount; i++) {
    const car = cars[i];
    let teacher = pairedTeacherForCar.get(i);
    if (!teacher && remCursor < remainingTeachers.length) {
      teacher = remainingTeachers[remCursor++];
    }
    const quota =
      luuLuong > 0 ? baseQuota + (i < extraCount ? 1 : 0) : 0;

    rows.push({
      stt: i + 1,
      bienSoXe: car?.bienSo || "",
      maGv: teacher?.id || "",
      giaoVien: teacher?.hoTen || "",
      chiTieu: quota,
    });
  }

  return rows;
}

async function loadCourseDecisionSnapshot(
  maKhoa: string,
  actorFullName?: string
) {
  const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureCourseDecisionTable(pool);

  const [courseRes, carsRes, teachersRes, ratesRes, savedRes] =
    await Promise.all([
      pool
        .request()
        .input("MaKhoa", sql.NVarChar, maKhoa)
        .query(`
          SELECT TOP 1
            LTRIM(RTRIM(a.MaKhoa)) AS MaKhoa,
            ISNULL(NULLIF(LTRIM(RTRIM(a.TenKhoa)), N''), LTRIM(RTRIM(a.MaKhoa))) AS TenKhoa,
            LTRIM(RTRIM(ISNULL(a.Hang, N'B-SS'))) AS Hang,
            ISNULL(a.LuuLuong, 0) AS LuuLuong,
            LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(a.TrungTam)), N''), N'Đại Phát'))) AS TrungTam,
            ISNULL(NULLIF(LTRIM(RTRIM(k.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(a.NgayKhaiGiang)), N'')) AS NgayKhaiGiang,
            ISNULL(NULLIF(LTRIM(RTRIM(k.NgayKt)), N''), ISNULL(LTRIM(RTRIM(a.NgayBeGiang)), N'')) AS NgayBeGiang,
            a.CreatedAt
          FROM dbo.App_Khoa a
          LEFT JOIN dbo.App_DieuChinh_Khoa k
            ON LTRIM(RTRIM(k.MaKhoa)) = LTRIM(RTRIM(a.MaKhoa))
          WHERE LTRIM(RTRIM(a.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool
        .request()
        .input("MaKhoa", sql.NVarChar, maKhoa)
        .query(`
          SELECT
            LTRIM(RTRIM(px.BienSoXe)) AS BienSo,
            ISNULL(LTRIM(RTRIM(x.ChuXe)), N'') AS ChuXe,
            ISNULL(LTRIM(RTRIM(x.HangDaoTao)), ISNULL(LTRIM(RTRIM(x.HangXe)), N'')) AS HangXe
          FROM dbo.App_PhanCong_Xe px
          LEFT JOIN dbo.App_PhuongTien x
            ON LTRIM(RTRIM(x.BienSo)) = LTRIM(RTRIM(px.BienSoXe))
          WHERE LTRIM(RTRIM(px.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool
        .request()
        .input("MaKhoa", sql.NVarChar, maKhoa)
        .query(`
          SELECT
            CAST(g.Id AS NVARCHAR(50)) AS MaGV,
            LTRIM(RTRIM(ISNULL(g.HoTen, N''))) AS HoTen,
            LTRIM(RTRIM(ISNULL(g.HangGPLX, N''))) AS HangGPLX
          FROM dbo.App_PhanCong_GV pg
          INNER JOIN dbo.App_GiaoVien g
            ON LTRIM(RTRIM(pg.MaGV)) = CAST(g.Id AS NVARCHAR(50))
          WHERE LTRIM(RTRIM(pg.MaKhoa)) = LTRIM(RTRIM(@MaKhoa))
        `),
      pool
        .request()
        .query(`SELECT Hang, SoHocVienTrenXe FROM dbo.App_CauHinh_Khoa`)
        .catch(() => ({ recordset: [] as any[] })),
      pool
        .request()
        .input("MaKhoa", sql.NVarChar, maKhoa)
        .query(
          `SELECT TOP 1 * FROM dbo.App_QuyetDinh_MoKhoa WHERE LTRIM(RTRIM(MaKhoa)) = LTRIM(RTRIM(@MaKhoa))`
        ),
    ]);

  if (courseRes.recordset.length === 0) {
    return null;
  }

  const c = courseRes.recordset[0];
  const rates: Record<string, number> = {};
  for (const r of ratesRes.recordset) {
    rates[String(r.Hang || "").trim()] = Number(r.SoHocVienTrenXe) || 5;
  }

  const hangNorm = normalizeCourseDecisionHang(c.Hang);
  const luuLuong = Math.max(0, Number(c.LuuLuong) || 0);
  const rate =
    rates[c.Hang] ||
    (["C1", "C", "D2", "D"].includes(String(c.Hang).toUpperCase()) ? 8 : 5);
  const requiredCount =
    hangNorm.isMoto || luuLuong <= 0 ? 0 : Math.ceil(luuLuong / rate);
  const requiredCarCount = hangNorm.isMoto ? 0 : requiredCount;
  const requiredTeacherCount = hangNorm.isMoto ? 0 : requiredCount;

  // Deduplicate cars by BienSo preserving allocation order
  const seenPlates = new Set<string>();
  const cars: Array<{ bienSo: string; chuXe: string; hangXe: string }> = [];
  for (const row of carsRes.recordset) {
    const bs = String(row.BienSo || "").trim();
    if (!bs || seenPlates.has(bs)) continue;
    seenPlates.add(bs);
    cars.push({
      bienSo: bs,
      chuXe: String(row.ChuXe || "").trim(),
      hangXe: String(row.HangXe || "").trim(),
    });
  }

  const seenTeachers = new Set<string>();
  const teachers: Array<{ id: string; hoTen: string; hangGplx: string }> = [];
  for (const row of teachersRes.recordset) {
    const id = String(row.MaGV || "").trim();
    if (!id || seenTeachers.has(id)) continue;
    seenTeachers.add(id);
    teachers.push({
      id,
      hoTen: String(row.HoTen || "").trim(),
      hangGplx: String(row.HangGPLX || "").trim(),
    });
  }

  const isEnoughResources = hangNorm.isMoto
    ? teachers.length > 0 || luuLuong > 0
    : requiredCount > 0 &&
      cars.length >= requiredCarCount &&
      teachers.length >= requiredTeacherCount;

  // Lấy người ký gần nhất của cùng Trung tâm để gợi ý nhanh
  const lastSignerRes = await pool
    .request()
    .input("TT", sql.NVarChar, c.TrungTam)
    .query(`
      SELECT TOP 1 NguoiLap, NguoiPheDuyet
      FROM dbo.App_QuyetDinh_MoKhoa
      WHERE TrungTam = @TT
        AND (ISNULL(NguoiLap, N'') <> N'' OR ISNULL(NguoiPheDuyet, N'') <> N'')
      ORDER BY UpdatedAt DESC
    `)
    .catch(() => ({ recordset: [] as any[] }));

  const lastSigner = lastSignerRes.recordset[0] || {};
  const saved = savedRes.recordset[0] || null;
  let savedAllocations: CourseDecisionAllocationRow[] | null = null;
  if (saved?.AllocationsJson) {
    try {
      const parsed = JSON.parse(saved.AllocationsJson);
      if (Array.isArray(parsed)) savedAllocations = parsed;
    } catch {
      savedAllocations = null;
    }
  }

  const allocations = buildSmartAllocations({
    cars,
    teachers,
    luuLuong,
    savedAllocations,
  });

  const todayDmy = toDmyDash(new Date(), true);
  const createdDmy = c.CreatedAt ? toDmyDash(c.CreatedAt, true) : todayDmy;
  const ngayKy = saved?.NgayKy || createdDmy || todayDmy;
  const kgParts = parseDateParts(c.NgayKhaiGiang) || parseDateParts(ngayKy);
  const namKeHoach = kgParts?.yyyy || String(new Date().getFullYear());
  const khoaShort =
    saved?.KhoaShort || extractShortCourseLabel(c.TenKhoa, c.MaKhoa);
  const hangDisplay = saved?.HangDisplay || hangNorm.hangDisplay;
  const hangCodeForNumber =
    saved?.HangCodeForNumber || hangNorm.hangCodeForNumber;
  const soThuTuQd = saved?.SoThuTuQD || ".....";

  const defaultCreator =
    actorFullName &&
    !["admin", "quản trị viên", "quan tri vien"].includes(
      actorFullName.trim().toLowerCase()
    )
      ? actorFullName.trim()
      : "Nguyễn Thị Lánh";

  const payload: CourseDecisionPayload = {
    maKhoa: c.MaKhoa,
    tenKhoa: c.TenKhoa,
    khoaShort,
    trungTam: c.TrungTam,
    hangRaw: c.Hang,
    hangCodeForNumber,
    hangDisplay,
    soThuTuQd,
    soQuyetDinhFull:
      saved?.SoQuyetDinhFull ||
      buildDecisionNumberString({
        soThuTuQd,
        hangCodeForNumber,
        khoaShort,
        trungTam: c.TrungTam,
        nam: namKeHoach,
      }),
    diaDanh: saved?.DiaDanh || "TP.Hồ Chí Minh",
    ngayKy: toDmySlash(ngayKy) || ngayKy,
    namKeHoach,
    ngayKhaiGiang: toDmySlash(c.NgayKhaiGiang) || c.NgayKhaiGiang || "",
    ngayBeGiang: toDmySlash(c.NgayBeGiang) || c.NgayBeGiang || "",
    luuLuong,
    nguoiLap: saved?.NguoiLap || lastSigner.NguoiLap || defaultCreator,
    nguoiPheDuyet:
      saved?.NguoiPheDuyet ||
      lastSigner.NguoiPheDuyet ||
      "Nguyễn Thị Thúy Bình",
    allocations,
  };

  return {
    isEnoughResources,
    isMoto: hangNorm.isMoto,
    rate,
    requiredCarCount,
    requiredTeacherCount,
    assignedCarCount: cars.length,
    assignedTeacherCount: teachers.length,
    cars,
    teachers,
    payload,
  };
}

async function authorizeCourseDecisionRequest() {
  const session = await requireAuth();
  if (isTienThanhOtoScopedRole(session.role)) {
    return { user: session, isTienThanhOtoOnly: true };
  }
  const user = await requireModulePermission([
    "dao_tao_khoa",
    "dao_tao",
    "so_sach",
    "tuyen_sinh",
  ]);
  return { user, isTienThanhOtoOnly: false };
}

export async function GET(req: NextRequest) {
  let actorName = "";
  let isTienThanhOtoOnly = false;
  try {
    const auth = await authorizeCourseDecisionRequest();
    actorName = auth.user?.fullName || "";
    isTienThanhOtoOnly = auth.isTienThanhOtoOnly;
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Bạn không có quyền truy cập Quyết định mở khóa.",
      },
      { status: 403 }
    );
  }

  try {
    const maKhoa = (req.nextUrl.searchParams.get("maKhoa") || "").trim();
    if (!maKhoa) {
      return NextResponse.json(
        { status: "error", message: "Thiếu tham số maKhoa." },
        { status: 400 }
      );
    }

    const snap = await loadCourseDecisionSnapshot(maKhoa, actorName);
    if (!snap) {
      return NextResponse.json(
        { status: "error", message: `Không tìm thấy khóa học '${maKhoa}'.` },
        { status: 404 }
      );
    }
    if (
      isTienThanhOtoOnly &&
      (snap.isMoto || snap.payload.trungTam !== TIEN_THANH_CENTER_NAME)
    ) {
      return NextResponse.json(
        {
          status: "error",
          message:
            "Tài khoản này chỉ được phép xuất Quyết định mở khóa Ô tô của Trung tâm Tiến Thành.",
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ status: "success", ...snap });
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Lỗi tải dữ liệu Quyết định mở khóa.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  let actorName = "";
  let isTienThanhOtoOnly = false;
  try {
    const auth = await authorizeCourseDecisionRequest();
    actorName = auth.user?.fullName || "";
    isTienThanhOtoOnly = auth.isTienThanhOtoOnly;
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Bạn không có quyền xuất Quyết định mở khóa.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const maKhoa = String(body?.maKhoa || body?.payload?.maKhoa || "").trim();
    if (!maKhoa) {
      return NextResponse.json(
        { status: "error", message: "Thiếu Mã khóa cần xuất Quyết định." },
        { status: 400 }
      );
    }

    const snap = await loadCourseDecisionSnapshot(maKhoa, actorName);
    if (!snap) {
      return NextResponse.json(
        { status: "error", message: `Không tìm thấy khóa học '${maKhoa}'.` },
        { status: 404 }
      );
    }
    if (
      isTienThanhOtoOnly &&
      (snap.isMoto || snap.payload.trungTam !== TIEN_THANH_CENTER_NAME)
    ) {
      return NextResponse.json(
        {
          status: "error",
          message:
            "Tài khoản này chỉ được phép xuất Quyết định mở khóa Ô tô của Trung tâm Tiến Thành.",
        },
        { status: 403 }
      );
    }

    const custom = (body?.payload || {}) as Partial<CourseDecisionPayload>;
    const mergedAllocations: CourseDecisionAllocationRow[] =
      Array.isArray(custom.allocations) && custom.allocations.length > 0
        ? custom.allocations.map((r, idx) => ({
            stt: idx + 1,
            bienSoXe: String(r.bienSoXe || "").trim(),
            maGv: String(r.maGv || "").trim(),
            giaoVien: String(r.giaoVien || "").trim(),
            chiTieu: Math.max(0, Math.round(Number(r.chiTieu) || 0)),
          }))
        : snap.payload.allocations;

    const hangCodeForNumber =
      String(
        custom.hangCodeForNumber ?? snap.payload.hangCodeForNumber
      ).trim() || "B";
    const khoaShort =
      String(custom.khoaShort ?? snap.payload.khoaShort).trim() ||
      snap.payload.khoaShort;
    const soThuTuQd =
      String(custom.soThuTuQd ?? snap.payload.soThuTuQd).trim() || ".....";
    const namKeHoach =
      String(custom.namKeHoach ?? snap.payload.namKeHoach).trim() || "2026";
    const trungTam = isTienThanhOtoOnly
      ? TIEN_THANH_CENTER_NAME
      : String(custom.trungTam ?? snap.payload.trungTam).trim() || "Đại Phát";

    const finalPayload: CourseDecisionPayload = {
      ...snap.payload,
      ...custom,
      maKhoa: snap.payload.maKhoa,
      trungTam,
      khoaShort,
      hangCodeForNumber,
      hangDisplay:
        String(custom.hangDisplay ?? snap.payload.hangDisplay).trim() || "B",
      soThuTuQd,
      namKeHoach,
      soQuyetDinhFull:
        String(custom.soQuyetDinhFull || "").trim() ||
        buildDecisionNumberString({
          soThuTuQd,
          hangCodeForNumber,
          khoaShort,
          trungTam,
          nam: namKeHoach,
        }),
      diaDanh:
        String(custom.diaDanh ?? snap.payload.diaDanh).trim() ||
        "TP.Hồ Chí Minh",
      ngayKy: String(custom.ngayKy ?? snap.payload.ngayKy).trim(),
      ngayKhaiGiang: String(
        custom.ngayKhaiGiang ?? snap.payload.ngayKhaiGiang
      ).trim(),
      ngayBeGiang: String(
        custom.ngayBeGiang ?? snap.payload.ngayBeGiang
      ).trim(),
      luuLuong:
        custom.luuLuong !== undefined
          ? Math.max(0, Math.round(Number(custom.luuLuong) || 0))
          : snap.payload.luuLuong,
      nguoiLap: String(custom.nguoiLap ?? snap.payload.nguoiLap).trim(),
      nguoiPheDuyet: String(
        custom.nguoiPheDuyet ?? snap.payload.nguoiPheDuyet
      ).trim(),
      allocations: mergedAllocations,
    };

    // Lưu cấu hình & bảng ghép cặp Xe - GV - Chỉ tiêu vào SQL để dùng lại cho các lần mở sau
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool
      .request()
      .input("mk", sql.NVarChar(80), finalPayload.maKhoa)
      .input("tt", sql.NVarChar(80), finalPayload.trungTam)
      .input("seq", sql.NVarChar(40), finalPayload.soThuTuQd)
      .input("fullNo", sql.NVarChar(160), finalPayload.soQuyetDinhFull || "")
      .input("ks", sql.NVarChar(60), finalPayload.khoaShort)
      .input("hd", sql.NVarChar(30), finalPayload.hangDisplay)
      .input("hc", sql.NVarChar(30), finalPayload.hangCodeForNumber)
      .input("dd", sql.NVarChar(100), finalPayload.diaDanh)
      .input("nk", sql.VarChar(30), finalPayload.ngayKy)
      .input("nl", sql.NVarChar(150), finalPayload.nguoiLap)
      .input("npd", sql.NVarChar(150), finalPayload.nguoiPheDuyet)
      .input(
        "alloc",
        sql.NVarChar(sql.MAX),
        JSON.stringify(finalPayload.allocations)
      )
      .query(`
        MERGE dbo.App_QuyetDinh_MoKhoa AS t
        USING (SELECT @mk AS MaKhoa) AS s
        ON LTRIM(RTRIM(t.MaKhoa)) = LTRIM(RTRIM(s.MaKhoa))
        WHEN MATCHED THEN
          UPDATE SET
            TrungTam = @tt,
            SoThuTuQD = @seq,
            SoQuyetDinhFull = @fullNo,
            KhoaShort = @ks,
            HangDisplay = @hd,
            HangCodeForNumber = @hc,
            DiaDanh = @dd,
            NgayKy = @nk,
            NguoiLap = @nl,
            NguoiPheDuyet = @npd,
            AllocationsJson = @alloc,
            UpdatedAt = GETDATE()
        WHEN NOT MATCHED THEN
          INSERT (
            MaKhoa, TrungTam, SoThuTuQD, SoQuyetDinhFull, KhoaShort,
            HangDisplay, HangCodeForNumber, DiaDanh, NgayKy,
            NguoiLap, NguoiPheDuyet, AllocationsJson, UpdatedAt
          )
          VALUES (
            @mk, @tt, @seq, @fullNo, @ks,
            @hd, @hc, @dd, @nk,
            @nl, @npd, @alloc, GETDATE()
          );
      `);

    if (body?.saveOnly) {
      return NextResponse.json({
        status: "success",
        payload: finalPayload,
      });
    }

    const docxBuffer = generateCourseDecisionDocxBuffer(finalPayload);
    const fileName = `Quyet_Dinh_Ke_Hoach_Dao_Tao_${sanitizeFileSlug(
      finalPayload.khoaShort
    )}_${sanitizeFileSlug(finalPayload.maKhoa)}.docx`;

    return new Response(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(
          fileName
        )}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Lỗi sinh file Word Quyết định mở khóa.",
      },
      { status: 500 }
    );
  }
}
