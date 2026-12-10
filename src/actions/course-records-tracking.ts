"use server";

import fs from "fs";
import path from "path";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";
import { toDmyDash } from "@/lib/date-utils";
import {
  DECISION_TEMPLATES,
  REQUIRED_DECISION_COUNT,
  type CourseChecklistInput,
  type CourseRecordsRow,
} from "@/lib/course-records-types";

let schemaEnsured = false;

async function ensureChecklistSchema(pool: sql.ConnectionPool) {
  if (schemaEnsured) return;
  await pool.request().query(`
    IF OBJECT_ID('dbo.App_Course_Records_Checklist', 'U') IS NULL
    BEGIN
      CREATE TABLE dbo.App_Course_Records_Checklist (
        MaKhoa NVARCHAR(100) NOT NULL PRIMARY KEY,
        HasBC1 BIT NOT NULL DEFAULT 0,
        HasBC2 BIT NOT NULL DEFAULT 0,
        QuyetDinhVerified BIT NOT NULL DEFAULT 0,
        GiaoAnVerified BIT NOT NULL DEFAULT 0,
        SoLenLopLT BIT NOT NULL DEFAULT 0,
        SoThucHanh BIT NOT NULL DEFAULT 0,
        SoDiemDanh BIT NOT NULL DEFAULT 0,
        SoCapChungChi BIT NOT NULL DEFAULT 0,
        HopDongVerified BIT NOT NULL DEFAULT 0,
        TheDaoTaoVerified BIT NOT NULL DEFAULT 0,
        GhiChu NVARCHAR(1000) NULL,
        UpdatedBy NVARCHAR(150) NULL,
        UpdatedAt DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END
  `);
  schemaEnsured = true;
}

function parseDmyDate(str: string): Date | null {
  if (!str || str === "-") return null;
  const clean = str.trim().split(/[T\s]/)[0];
  const parts = clean.split(/[-/]/);
  if (parts.length !== 3) return null;
  let y: number;
  let m: number;
  let d: number;
  if (parts[0].length === 4) {
    y = Number(parts[0]);
    m = Number(parts[1]);
    d = Number(parts[2]);
  } else {
    d = Number(parts[0]);
    m = Number(parts[1]);
    y = Number(parts[2]);
  }
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  return isNaN(dt.getTime()) ? null : dt;
}

function normalizeHangKey(rawHang: string, maKhoa: string, tenKhoa: string): string {
  const h = (rawHang || "").trim().toUpperCase();
  if (h) {
    if (["B-TD", "BSTD", "B1", "B11", "B01", "B.01"].includes(h)) return "B-TD";
    if (["B-SS", "BSS", "B2", "B"].includes(h)) return "B-SS";
    return h;
  }
  const combined = `${tenKhoa || ""} ${maKhoa || ""}`.toUpperCase();
  if (combined.includes("A1")) return "A1";
  if (/\bA\b|_A\b|-A\b/.test(combined) && !combined.includes("B") && !combined.includes("C")) {
    return "A";
  }
  if (combined.includes("B01") || combined.includes("B1") || combined.includes("B-TD")) {
    return "B-TD";
  }
  if (combined.includes("C1")) return "C1";
  if (combined.includes("C")) return "C";
  return "B-SS";
}

export async function getCourseRecordsTrackingData(): Promise<CourseRecordsRow[]> {
  await requireModulePermission(["theo_doi_so_sach", "dao_tao", "so_sach"]);

  const poolDp = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
  await ensureChecklistSchema(poolDp);

  const [coursesRes, hvRes, checklistRes] = await Promise.all([
    poolDp.request().query(`
      SELECT
        LTRIM(RTRIM(k.MaKhoa)) AS MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), LTRIM(RTRIM(k.MaKhoa))) AS TenKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), N'') AS Hang,
        LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(k.TrungTam)), N''), N'Đại Phát'))) AS TrungTam,
        LTRIM(RTRIM(ISNULL(NULLIF(LTRIM(RTRIM(k.TinhTrang)), N''), N'Đang đào tạo'))) AS TinhTrang,
        ISNULL(k.LuuLuong, 0) AS LuuLuong,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayHoc)), N''), ISNULL(LTRIM(RTRIM(k.NgayKhaiGiang)), N'')) AS KhaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(LTRIM(RTRIM(k.NgayBeGiang)), N'')) AS BeGiang,
        ISNULL(LTRIM(RTRIM(k.NgayTotNghiep)), N'') AS TotNghiep,
        ISNULL(LTRIM(RTRIM(k.NgaySatHach)), N'') AS SatHach,
        ISNULL(LTRIM(RTRIM(d.LtBD)), N'') AS LtBD,
        ISNULL(LTRIM(RTRIM(d.LtKT)), N'') AS LtKT,
        ISNULL(LTRIM(RTRIM(d.ShBD)), N'') AS ShBD,
        ISNULL(LTRIM(RTRIM(d.ShKT)), N'') AS ShKT,
        ISNULL(LTRIM(RTRIM(d.DatBD)), N'') AS DatBD,
        ISNULL(LTRIM(RTRIM(d.DatKT)), N'') AS DatKT,
        ISNULL(gv.cnt, 0) AS GvCount,
        ISNULL(xe.cnt, 0) AS XeCount
      FROM dbo.App_Khoa k
      LEFT JOIN dbo.App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = LTRIM(RTRIM(k.MaKhoa))
      LEFT JOIN (
        SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, COUNT(*) AS cnt
        FROM dbo.App_PhanCong_GV
        GROUP BY LTRIM(RTRIM(MaKhoa))
      ) gv ON gv.MaKhoa = LTRIM(RTRIM(k.MaKhoa))
      LEFT JOIN (
        SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa, COUNT(*) AS cnt
        FROM dbo.App_PhanCong_Xe
        GROUP BY LTRIM(RTRIM(MaKhoa))
      ) xe ON xe.MaKhoa = LTRIM(RTRIM(k.MaKhoa))
      WHERE k.MaKhoa IS NOT NULL
        AND LTRIM(RTRIM(k.MaKhoa)) <> N''
        AND LTRIM(RTRIM(k.MaKhoa)) <> N'HANG_CHO'
        AND LTRIM(RTRIM(k.MaKhoa)) <> N'79106K26B00XX'
      ORDER BY k.Id DESC
    `),
    poolDp.request().query(`
      SELECT
        LTRIM(RTRIM(MaKhoa)) AS MaKhoa,
        LTRIM(RTRIM(ISNULL(CCCD, N''))) AS CCCD
      FROM dbo.App_HocVien_V2
      WHERE MaKhoa IS NOT NULL
        AND LTRIM(RTRIM(MaKhoa)) <> N''
        AND LTRIM(RTRIM(MaKhoa)) <> N'HANG_CHO'
    `),
    poolDp.request().query(`
      SELECT
        LTRIM(RTRIM(MaKhoa)) AS MaKhoa,
        HasBC1,
        HasBC2,
        QuyetDinhVerified,
        GiaoAnVerified,
        SoLenLopLT,
        SoThucHanh,
        SoDiemDanh,
        SoCapChungChi,
        HopDongVerified,
        TheDaoTaoVerified,
        ISNULL(GhiChu, N'') AS GhiChu,
        ISNULL(UpdatedBy, N'') AS UpdatedBy,
        UpdatedAt
      FROM dbo.App_Course_Records_Checklist
    `),
  ]);

  // Đọc print_logs từ DP_SH_System (nếu sẵn sàng)
  const printedHopDongCccds = new Set<string>();
  const printedPhieuThuCccds = new Set<string>();
  const printedThanhLyCccds = new Set<string>();
  const courseGiaoAnPrintCount = new Map<string, number>();

  try {
    const poolSh = await getDbConnection("DP_SH_System");
    const logsRes = await poolSh.request().query(`
      SELECT
        entity_type,
        LTRIM(RTRIM(ISNULL(entity_id, N''))) AS entity_id,
        document_type
      FROM dbo.print_logs
    `);

    for (const row of logsRes.recordset) {
      const id = String(row.entity_id || "").trim();
      const docType = String(row.document_type || "").trim().toUpperCase();
      if (!id) continue;
      if (row.entity_type === "STUDENT") {
        if (docType === "HOP_DONG") printedHopDongCccds.add(id);
        else if (docType === "PHIEU_THU") printedPhieuThuCccds.add(id);
        else if (docType === "THANH_LY") printedThanhLyCccds.add(id);
      } else if (row.entity_type === "COURSE" && docType === "GIAO_AN") {
        courseGiaoAnPrintCount.set(id, (courseGiaoAnPrintCount.get(id) || 0) + 1);
      }
    }
  } catch (err) {
    console.warn("[CourseRecordsTracking] Không đọc được print_logs:", err);
  }

  // Gom thống kê học viên & hợp đồng theo từng khóa
  const statsByCourse = new Map<
    string,
    { siSo: number; hopDong: number; phieuThu: number; thanhLy: number }
  >();
  for (const h of hvRes.recordset) {
    const mk = String(h.MaKhoa || "").trim();
    if (!mk) continue;
    let cur = statsByCourse.get(mk);
    if (!cur) {
      cur = { siSo: 0, hopDong: 0, phieuThu: 0, thanhLy: 0 };
      statsByCourse.set(mk, cur);
    }
    cur.siSo += 1;
    const cccd = String(h.CCCD || "").trim();
    if (cccd) {
      if (printedHopDongCccds.has(cccd)) cur.hopDong += 1;
      if (printedPhieuThuCccds.has(cccd)) cur.phieuThu += 1;
      if (printedThanhLyCccds.has(cccd)) cur.thanhLy += 1;
    }
  }

  const checklistMap = new Map<string, any>();
  for (const row of checklistRes.recordset) {
    checklistMap.set(String(row.MaKhoa || "").trim(), row);
  }

  const uploadsRoot = path.join(process.cwd(), "public", "uploads");
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const soonWindowTs = todayStart + 14 * 86_400_000;

  const rows: CourseRecordsRow[] = coursesRes.recordset.map((r) => {
    const maKhoa = String(r.MaKhoa || "").trim();
    const tenKhoa = String(r.TenKhoa || maKhoa).trim();
    const hangKey = normalizeHangKey(r.Hang, maKhoa, tenKhoa);
    const isMoto = ["A1", "A", "A2"].includes(hangKey.toUpperCase());

    const khaiGiang = toDmyDash(r.KhaiGiang || "", true);
    const beGiang = toDmyDash(r.BeGiang || "", true);
    const totNghiep = toDmyDash(r.TotNghiep || "", true);
    const satHach = toDmyDash(r.SatHach || "", true);

    const kgDate = parseDmyDate(khaiGiang);
    const bgDate = parseDmyDate(beGiang);
    const kgTs = kgDate ? kgDate.getTime() : null;
    const bgTs = bgDate ? bgDate.getTime() : null;

    const rawStat = String(r.TinhTrang || "").trim();
    let phaseState: "UPCOMING" | "ACTIVE" | "GRADUATED" = "ACTIVE";
    if (
      (bgTs !== null && bgTs < todayStart) ||
      ["Đã bế giảng", "Đã sát hạch", "Hoàn thành"].includes(rawStat)
    ) {
      phaseState = "GRADUATED";
    } else if (
      (kgTs !== null && kgTs > todayStart) ||
      ["Chưa khai giảng", "Đang tuyển sinh", "Chờ duyệt"].includes(rawStat)
    ) {
      phaseState = "UPCOMING";
    }

    const byCode = statsByCourse.get(maKhoa);
    const byName =
      tenKhoa && tenKhoa !== maKhoa ? statsByCourse.get(tenKhoa) : undefined;
    const hvStats = {
      siSo: (byCode?.siSo || 0) + (byName?.siSo || 0),
      hopDong: (byCode?.hopDong || 0) + (byName?.hopDong || 0),
      phieuThu: (byCode?.phieuThu || 0) + (byName?.phieuThu || 0),
      thanhLy: (byCode?.thanhLy || 0) + (byName?.thanhLy || 0),
    };
    const siSo = hvStats.siSo;
    const luuLuong = Number(r.LuuLuong) || 0;
    const gvCount = Number(r.GvCount) || 0;
    const xeCount = Number(r.XeCount) || 0;
    const hasStages = Boolean(String(r.LtBD || "").trim() && String(r.ShBD || "").trim());

    // 1. Quét thư mục Quyết định khóa trên ổ lưu trữ
    const safeCode = maKhoa.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const qdDir = path.join(uploadsRoot, "Quyet_dinh", safeCode);
    let uploadedFileNames: string[] = [];
    if (fs.existsSync(qdDir)) {
      try {
        uploadedFileNames = fs
          .readdirSync(qdDir)
          .filter((name) => !name.startsWith("."));
      } catch {
        uploadedFileNames = [];
      }
    }

    const matchedDecisionIds: string[] = [];
    for (const tpl of DECISION_TEMPLATES) {
      const found = uploadedFileNames.some((fn) =>
        fn.toLowerCase().includes(tpl.id.toLowerCase())
      );
      if (found) matchedDecisionIds.push(tpl.id);
    }

    const requiredMatchedCount = DECISION_TEMPLATES.filter(
      (t) => !t.optional && matchedDecisionIds.includes(t.id)
    ).length;
    const decisionsCount = Math.min(
      REQUIRED_DECISION_COUNT,
      Math.max(requiredMatchedCount, uploadedFileNames.length)
    );
    const hasBaoCaoMoKhoaFile = matchedDecisionIds.includes("Bao_Cao_Mo_Khoa");
    const hasBc1FileUploaded = matchedDecisionIds.includes("BC1_Ho_So_Khoa");

    // 2. Quét bộ Giáo án ZIP trên ổ lưu trữ
    const zipPath = path.join(
      uploadsRoot,
      "Luu_Tru_Giao_an",
      isMoto ? "Giao_an_Moto" : "Giao_an_Oto",
      safeCode,
      `${safeCode}.zip`
    );
    const hasLessonPlanZip = fs.existsSync(zipPath);
    const giaoAnPrintCount = courseGiaoAnPrintCount.get(maKhoa) || 0;

    // 3. Đọc dữ liệu xác nhận thủ công từ App_Course_Records_Checklist
    const ck = checklistMap.get(maKhoa);
    const checklist = {
      hasBC1: Boolean(ck?.HasBC1) || hasBc1FileUploaded,
      hasBC2: Boolean(ck?.HasBC2),
      quyetDinhVerified: Boolean(ck?.QuyetDinhVerified),
      giaoAnVerified: Boolean(ck?.GiaoAnVerified),
      soLenLopLT: Boolean(ck?.SoLenLopLT),
      soThucHanh: Boolean(ck?.SoThucHanh),
      soDiemDanh: Boolean(ck?.SoDiemDanh),
      soCapChungChi: Boolean(ck?.SoCapChungChi),
      hopDongVerified: Boolean(ck?.HopDongVerified),
      theDaoTaoVerified: Boolean(ck?.TheDaoTaoVerified),
      ghiChu: String(ck?.GhiChu || ""),
      updatedBy: String(ck?.UpdatedBy || ""),
      updatedAt: ck?.UpdatedAt
        ? new Date(ck.UpdatedAt).toLocaleString("vi-VN")
        : "",
    };

    // 4. Đánh giá hoàn thành 6 nhóm hồ sơ - sổ sách cốt lõi của Khóa đào tạo
    const decisionsDone =
      decisionsCount >= REQUIRED_DECISION_COUNT || checklist.quyetDinhVerified;

    const reportsDoneCount =
      (hasBaoCaoMoKhoaFile || checklist.quyetDinhVerified ? 1 : 0) +
      (checklist.hasBC1 ? 1 : 0) +
      (checklist.hasBC2 ? 1 : 0);
    const reportsDone = checklist.hasBC1 && checklist.hasBC2;

    const hasAllocationOk = gvCount > 0 && (isMoto || xeCount > 0);
    const lessonPlanDone =
      checklist.giaoAnVerified ||
      (hasLessonPlanZip && hasAllocationOk) ||
      (giaoAnPrintCount > 0 && hasAllocationOk);

    const logbooksDoneCount =
      (checklist.soLenLopLT ? 1 : 0) +
      (checklist.soThucHanh ? 1 : 0) +
      (checklist.soDiemDanh ? 1 : 0) +
      (checklist.soCapChungChi ? 1 : 0);
    const logbooksDone = logbooksDoneCount === 4;

    const contractsDone =
      checklist.hopDongVerified || (siSo > 0 && hvStats.hopDong >= siSo);

    // Quy định: Chỉ khóa Ô tô mới tạo Thẻ đào tạo; khóa Mô tô (A1, A) được miễn trụ cột này (tính trên 5 trụ cột)
    const cardsDone = isMoto ? true : checklist.theDaoTaoVerified && siSo > 0;
    const totalPillarsCount = isMoto ? 5 : 6;

    const completedPillars =
      (decisionsDone ? 1 : 0) +
      (reportsDone ? 1 : 0) +
      (lessonPlanDone ? 1 : 0) +
      (logbooksDone ? 1 : 0) +
      (contractsDone ? 1 : 0) +
      (!isMoto && cardsDone ? 1 : 0);

    const completionPercent = Math.round((completedPillars / totalPillarsCount) * 100);

    const missingItems: string[] = [];
    if (!decisionsDone) {
      missingItems.push(`Quyết định & BC1 (${decisionsCount}/${REQUIRED_DECISION_COUNT})`);
    }
    if (!reportsDone) {
      const missingBc: string[] = [];
      if (!checklist.hasBC1) missingBc.push("BC1");
      if (!checklist.hasBC2) missingBc.push("BC2");
      missingItems.push(`Báo cáo (thiếu ${missingBc.join(", ")})`);
    }
    if (!lessonPlanDone) {
      if (!hasAllocationOk) {
        missingItems.push("Chưa phân công đủ Xe/GV");
      } else if (!hasLessonPlanZip) {
        missingItems.push("Giáo án (chưa lưu ZIP)");
      } else {
        missingItems.push("Giáo án");
      }
    }
    if (!logbooksDone) {
      missingItems.push(`Sổ sách (${logbooksDoneCount}/4 sổ)`);
    }
    if (!contractsDone) {
      missingItems.push(
        siSo > 0
          ? `Hợp đồng (${hvStats.hopDong}/${siSo} HV)`
          : "Chưa có DS Học viên"
      );
    }
    if (!isMoto && !cardsDone) {
      missingItems.push(siSo > 0 ? "Thẻ đào tạo" : "Thẻ ĐT (0 HV)");
    }

    const isComplete = completedPillars === totalPillarsCount;
    const isUrgentMissing =
      !isComplete &&
      (phaseState === "GRADUATED" || (bgTs !== null && bgTs <= soonWindowTs));

    return {
      maKhoa,
      tenKhoa,
      hang: hangKey,
      trungTam: r.TrungTam || "Đại Phát",
      tinhTrang: rawStat || "Đang đào tạo",
      phaseState,
      isMoto,
      khaiGiang,
      beGiang,
      totNghiep,
      satHach,
      kgTs,
      bgTs,
      siSo,
      luuLuong,
      gvCount,
      xeCount,
      hasStages,
      decisionsCount,
      uploadedDecisionFiles: uploadedFileNames.length,
      matchedDecisionIds,
      hasBaoCaoMoKhoaFile,
      hasLessonPlanZip,
      giaoAnPrintCount,
      contractsPrinted: hvStats.hopDong,
      receiptsPrinted: hvStats.phieuThu,
      liquidationsPrinted: hvStats.thanhLy,
      checklist,
      pillars: {
        decisionsDone,
        reportsDone,
        reportsDoneCount,
        lessonPlanDone,
        hasAllocationOk,
        logbooksDone,
        logbooksDoneCount,
        contractsDone,
        cardsDone,
      },
      completedPillars,
      completionPercent,
      isComplete,
      isUrgentMissing,
      missingItems,
    };
  });

  // Sắp xếp ưu tiên các khóa mới hơn (theo ngày khai giảng giảm dần, sau đó theo mã khóa)
  rows.sort((a, b) => {
    const aKg = a.kgTs ?? 0;
    const bKg = b.kgTs ?? 0;
    if (bKg !== aKg) return bKg - aKg;
    return b.maKhoa.localeCompare(a.maKhoa, "vi", { numeric: true });
  });

  return rows;
}

export async function saveCourseRecordsChecklist(input: CourseChecklistInput) {
  try {
    const session = await requireModulePermission([
      "theo_doi_so_sach",
      "dao_tao",
      "dao_tao_khoa",
      "so_sach",
    ]);

    const cleanMaKhoa = String(input.maKhoa || "").trim();
    if (!cleanMaKhoa) {
      return { success: false, error: "Thiếu mã khóa đào tạo." };
    }

    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await ensureChecklistSchema(pool);

    const actor = session.fullName || session.username || "Quản trị viên";

    await pool
      .request()
      .input("MaKhoa", sql.NVarChar(100), cleanMaKhoa)
      .input("HasBC1", sql.Bit, input.hasBC1 ? 1 : 0)
      .input("HasBC2", sql.Bit, input.hasBC2 ? 1 : 0)
      .input("QuyetDinhVerified", sql.Bit, input.quyetDinhVerified ? 1 : 0)
      .input("GiaoAnVerified", sql.Bit, input.giaoAnVerified ? 1 : 0)
      .input("SoLenLopLT", sql.Bit, input.soLenLopLT ? 1 : 0)
      .input("SoThucHanh", sql.Bit, input.soThucHanh ? 1 : 0)
      .input("SoDiemDanh", sql.Bit, input.soDiemDanh ? 1 : 0)
      .input("SoCapChungChi", sql.Bit, input.soCapChungChi ? 1 : 0)
      .input("HopDongVerified", sql.Bit, input.hopDongVerified ? 1 : 0)
      .input("TheDaoTaoVerified", sql.Bit, input.theDaoTaoVerified ? 1 : 0)
      .input("GhiChu", sql.NVarChar(1000), (input.ghiChu || "").trim())
      .input("UpdatedBy", sql.NVarChar(150), actor)
      .query(`
        MERGE dbo.App_Course_Records_Checklist AS target
        USING (SELECT @MaKhoa AS MaKhoa) AS src
        ON LTRIM(RTRIM(target.MaKhoa)) = src.MaKhoa
        WHEN MATCHED THEN
          UPDATE SET
            HasBC1 = @HasBC1,
            HasBC2 = @HasBC2,
            QuyetDinhVerified = @QuyetDinhVerified,
            GiaoAnVerified = @GiaoAnVerified,
            SoLenLopLT = @SoLenLopLT,
            SoThucHanh = @SoThucHanh,
            SoDiemDanh = @SoDiemDanh,
            SoCapChungChi = @SoCapChungChi,
            HopDongVerified = @HopDongVerified,
            TheDaoTaoVerified = @TheDaoTaoVerified,
            GhiChu = @GhiChu,
            UpdatedBy = @UpdatedBy,
            UpdatedAt = SYSDATETIME()
        WHEN NOT MATCHED THEN
          INSERT (
            MaKhoa, HasBC1, HasBC2, QuyetDinhVerified, GiaoAnVerified,
            SoLenLopLT, SoThucHanh, SoDiemDanh, SoCapChungChi,
            HopDongVerified, TheDaoTaoVerified, GhiChu, UpdatedBy, UpdatedAt
          )
          VALUES (
            @MaKhoa, @HasBC1, @HasBC2, @QuyetDinhVerified, @GiaoAnVerified,
            @SoLenLopLT, @SoThucHanh, @SoDiemDanh, @SoCapChungChi,
            @HopDongVerified, @TheDaoTaoVerified, @GhiChu, @UpdatedBy, SYSDATETIME()
          );
      `);

    revalidatePath("/courses/records-tracking");
    revalidatePath("/records/logbook");

    return {
      success: true,
      updatedBy: actor,
      updatedAt: new Date().toLocaleString("vi-VN"),
    };
  } catch (err: any) {
    console.error("[saveCourseRecordsChecklist] Error:", err);
    return {
      success: false,
      error: err?.message || "Không thể lưu trạng thái sổ sách khóa học.",
    };
  }
}
