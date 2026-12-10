"use server";

import fs from "fs";
import path from "path";
import sql from "mssql";
import { revalidatePath } from "next/cache";
import { getDbConnection } from "@/lib/db";
import { requireModulePermission } from "@/lib/auth";
import { parseDateParts, toDmyDash, toIsoYmd } from "@/lib/date-utils";

export interface ExamArchiveTargetOption {
  id: string;
  label: string;
  subLabel: string;
  dateHint: string;
  isoDate?: string;
  hang: string;
  isMoto: boolean;
  periodKind?: "KHOA" | "TN" | "SH";
  count: number;
}

const ARCHIVE_PERMISSIONS = [
  "so_sach",
  "tot_nghiep",
  "sat_hach",
  "dao_tao",
  "theo_doi_so_sach",
];

function isMotoHang(hang?: string | null, code?: string | null): boolean {
  const h = String(hang || "").trim().toUpperCase();
  if (h.startsWith("A")) return true;
  const c = String(code || "").trim().toUpperCase();
  return (
    c.includes("A1") ||
    c.startsWith("79162") ||
    (/\bA\b|-A$|_A$/i.test(c) && !c.includes("B") && !c.includes("C"))
  );
}

function dmyToIso(dmy: string): string {
  const parts = dmy.split("-");
  if (parts.length === 3 && parts[2]?.length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dmy;
}

function scanLocalArchivedPeriodIds(subDir: string): string[] {
  try {
    const fullDir = path.join(
      process.cwd(),
      "public",
      "uploads",
      "Luu_Tru_Ho_So_Thi",
      subDir
    );
    if (!fs.existsSync(fullDir)) return [];
    return fs
      .readdirSync(fullDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("."))
      .map((d) => d.name);
  } catch {
    return [];
  }
}

export async function getExamArchiveTargets(): Promise<{
  bc1Targets: ExamArchiveTargetOption[];
  graduationTargets: ExamArchiveTargetOption[];
  bc2Targets: ExamArchiveTargetOption[];
  testingTargets: ExamArchiveTargetOption[];
}> {
  await requireModulePermission(ARCHIVE_PERMISSIONS);

  const [dpPool, shPool] = await Promise.all([
    getDbConnection(process.env.SQL_DATABASE || "dp_system"),
    getDbConnection("DP_SH_System"),
  ]);

  const [
    coursesRes,
    schedulesRes,
    gradStudentsRes,
    shStudentsRes,
    kqshRes,
  ] = await Promise.all([
    dpPool.request().query(`
      WITH AllCodes AS (
        SELECT LTRIM(RTRIM(MaKhoa)) AS MaKhoa
        FROM dbo.App_Khoa
        WHERE MaKhoa IS NOT NULL
          AND LTRIM(RTRIM(MaKhoa)) <> N''
          AND LTRIM(RTRIM(MaKhoa)) <> N'HANG_CHO'
          AND LTRIM(RTRIM(MaKhoa)) <> N'79106K26B00XX'
        UNION
        SELECT DISTINCT LTRIM(RTRIM(MaKhoa)) AS MaKhoa
        FROM dbo.App_HocVien_V2
        WHERE MaKhoa IS NOT NULL
          AND LTRIM(RTRIM(MaKhoa)) <> N''
          AND LTRIM(RTRIM(MaKhoa)) <> N'HANG_CHO'
      )
      SELECT
        c.MaKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.TenKhoa)), N''), c.MaKhoa) AS TenKhoa,
        ISNULL(NULLIF(LTRIM(RTRIM(k.Hang)), N''), N'') AS Hang,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayHoc)), N''), ISNULL(k.NgayKhaiGiang, N'')) AS KhaiGiang,
        ISNULL(NULLIF(LTRIM(RTRIM(d.NgayKt)), N''), ISNULL(k.NgayBeGiang, N'')) AS BeGiang,
        ISNULL(LTRIM(RTRIM(k.NgayTotNghiep)), N'') AS NgayTotNghiep,
        ISNULL(LTRIM(RTRIM(k.NgaySatHach)), N'') AS NgaySatHach,
        ISNULL(k.Id, 0) AS KhoaId,
        (SELECT COUNT(*) FROM dbo.App_HocVien_V2 h WHERE LTRIM(RTRIM(h.MaKhoa)) = c.MaKhoa) AS SiSo
      FROM AllCodes c
      LEFT JOIN dbo.App_Khoa k ON LTRIM(RTRIM(k.MaKhoa)) = c.MaKhoa
      LEFT JOIN dbo.App_DieuChinh_Khoa d ON LTRIM(RTRIM(d.MaKhoa)) = c.MaKhoa
      ORDER BY ISNULL(k.Id, 0) DESC, c.MaKhoa DESC
    `),
    shPool
      .request()
      .query(`
        SELECT
          UPPER(LTRIM(RTRIM(ISNULL(type, '')))) AS exam_type,
          LTRIM(RTRIM(ISNULL(exam_date, ''))) AS exam_date,
          LTRIM(RTRIM(ISNULL(title, N''))) AS title,
          ISNULL(student_count, 0) AS student_count
        FROM dbo.exam_schedules
        WHERE UPPER(LTRIM(RTRIM(ISNULL(type, '')))) IN ('TN', 'SH')
          AND LTRIM(RTRIM(ISNULL(exam_date, ''))) <> ''
        ORDER BY id DESC
      `)
      .catch((err) => {
        console.error("[exam-archive] exam_schedules query error:", err);
        return { recordset: [] as any[] };
      }),
    shPool
      .request()
      .query(`
        SELECT
          LTRIM(RTRIM(ISNULL(exam_date, ''))) AS exam_date,
          COUNT(*) AS cnt
        FROM dbo.graduation_students
        WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) <> ''
        GROUP BY LTRIM(RTRIM(ISNULL(exam_date, '')))
      `)
      .catch((err) => {
        console.error("[exam-archive] graduation_students query error:", err);
        return { recordset: [] as any[] };
      }),
    shPool
      .request()
      .query(`
        SELECT
          LTRIM(RTRIM(ISNULL(exam_date, ''))) AS exam_date,
          COUNT(*) AS cnt
        FROM dbo.students
        WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) <> ''
        GROUP BY LTRIM(RTRIM(ISNULL(exam_date, '')))
      `)
      .catch((err) => {
        console.error("[exam-archive] students query error:", err);
        return { recordset: [] as any[] };
      }),
    shPool
      .request()
      .query(`
        SELECT
          LTRIM(RTRIM(ISNULL(exam_date, ''))) AS exam_date,
          COUNT(*) AS cnt
        FROM dbo.kqsh_results
        WHERE LTRIM(RTRIM(ISNULL(exam_date, ''))) <> ''
        GROUP BY LTRIM(RTRIM(ISNULL(exam_date, '')))
      `)
      .catch(() => ({ recordset: [] as any[] })),
  ]);

  // 1. CHỈ có BC1 là lưu theo Khóa đào tạo (Ô tô & Mô tô)
  const bc1Targets: ExamArchiveTargetOption[] = [];
  const tnMap = new Map<
    string,
    { title: string; count: number; courseNames: string[] }
  >();
  const shMap = new Map<
    string,
    { title: string; count: number; courseNames: string[] }
  >();

  for (const r of coursesRes.recordset) {
    const mk = String(r.MaKhoa || "").trim();
    const tk = String(r.TenKhoa || mk).trim();
    const hang = String(r.Hang || "").trim();
    const moto = isMotoHang(hang, mk);
    const kg = toDmyDash(r.KhaiGiang || "", true);
    const bg = toDmyDash(r.BeGiang || "", true);
    const tnDmy = toDmyDash(r.NgayTotNghiep || "", true);
    const shDmy = toDmyDash(r.NgaySatHach || "", true);
    const siSo = Number(r.SiSo) || 0;

    bc1Targets.push({
      id: mk,
      label:
        tk && tk !== mk
          ? `${mk} (${tk}) — ${siSo} HV`
          : `${mk}${hang ? ` (${hang})` : ""} — ${siSo} HV`,
      subLabel: `Hạng ${hang || (moto ? "Mô tô" : "Ô tô")} • ${siSo} HV${
        kg ? ` • KG: ${kg}` : ""
      }${bg ? ` • BG: ${bg}` : ""}`,
      dateHint: kg || bg || "",
      isoDate: kg ? dmyToIso(kg) : "",
      hang,
      isMoto: moto,
      periodKind: "KHOA",
      count: siSo,
    });

    // Tốt nghiệp CHỈ áp dụng cho khóa Ô tô
    if (!moto && tnDmy) {
      const cur = tnMap.get(tnDmy) || { title: "", count: 0, courseNames: [] };
      if (tk && !cur.courseNames.includes(tk)) {
        cur.courseNames.push(tk);
      }
      cur.count += siSo;
      tnMap.set(tnDmy, cur);
    }

    if (shDmy) {
      const cur = shMap.get(shDmy) || { title: "", count: 0, courseNames: [] };
      if (tk && !cur.courseNames.includes(tk)) {
        cur.courseNames.push(tk);
      }
      cur.count += siSo;
      shMap.set(shDmy, cur);
    }
  }

  // Gộp lịch thi từ DP_SH_System.dbo.exam_schedules
  for (const row of schedulesRes.recordset) {
    const dmy = toDmyDash(String(row.exam_date || ""), true);
    if (!dmy) continue;
    const examType = String(row.exam_type || "").toUpperCase();
    const title = String(row.title || "").trim();
    const cnt = Number(row.student_count) || 0;

    if (examType === "TN") {
      const prev = tnMap.get(dmy) || { title: "", count: 0, courseNames: [] };
      tnMap.set(dmy, {
        title: prev.title || title,
        count: Math.max(prev.count, cnt),
        courseNames: prev.courseNames,
      });
    } else if (examType === "SH") {
      const prev = shMap.get(dmy) || { title: "", count: 0, courseNames: [] };
      shMap.set(dmy, {
        title: prev.title || title,
        count: Math.max(prev.count, cnt),
        courseNames: prev.courseNames,
      });
    }
  }

  // Gộp danh sách thí sinh Tốt nghiệp thực tế
  for (const row of gradStudentsRes.recordset) {
    const dmy = toDmyDash(String(row.exam_date || ""), true);
    if (!dmy) continue;
    const prev = tnMap.get(dmy) || { title: "", count: 0, courseNames: [] };
    tnMap.set(dmy, {
      ...prev,
      count: Math.max(prev.count, Number(row.cnt) || 0),
    });
  }

  // Gộp danh sách thí sinh Sát hạch & KQSH thực tế
  for (const row of [...shStudentsRes.recordset, ...kqshRes.recordset]) {
    const dmy = toDmyDash(String(row.exam_date || ""), true);
    if (!dmy) continue;
    const prev = shMap.get(dmy) || { title: "", count: 0, courseNames: [] };
    shMap.set(dmy, {
      ...prev,
      count: Math.max(prev.count, Number(row.cnt) || 0),
    });
  }

  // Gộp các thư mục kỳ thi đã từng lưu trữ trên ổ đĩa
  for (const dirName of [
    ...scanLocalArchivedPeriodIds("TOT_NGHIEP"),
    ...scanLocalArchivedPeriodIds("BC2"),
  ]) {
    if (dirName.startsWith("KY_TN_")) {
      const dmy = toDmyDash(dirName.slice("KY_TN_".length), true);
      if (dmy && !tnMap.has(dmy)) {
        tnMap.set(dmy, { title: "", count: 0, courseNames: [] });
      }
    }
  }
  for (const dirName of [
    ...scanLocalArchivedPeriodIds("SAT_HACH"),
    ...scanLocalArchivedPeriodIds("BC2"),
  ]) {
    if (dirName.startsWith("KY_SH_")) {
      const dmy = toDmyDash(dirName.slice("KY_SH_".length), true);
      if (dmy && !shMap.has(dmy)) {
        shMap.set(dmy, { title: "", count: 0, courseNames: [] });
      }
    }
  }

  // 2. Kỳ Tốt nghiệp (CHỈ lưu theo Kỳ Tốt nghiệp Ô tô)
  const sortedTnDates = Array.from(tnMap.entries()).sort((a, b) =>
    dmyToIso(b[0]).localeCompare(dmyToIso(a[0]))
  );
  const graduationTargets: ExamArchiveTargetOption[] = sortedTnDates.map(
    ([dmy, info]) => {
      const summaryTitle =
        info.title ||
        (info.courseNames.length > 0
          ? info.courseNames.slice(0, 3).join(", ") +
            (info.courseNames.length > 3
              ? ` +${info.courseNames.length - 3}`
              : "")
          : "");
      return {
        id: `KY_TN_${dmy}`,
        label: `Kỳ Tốt nghiệp ${dmy}${
          summaryTitle ? ` — ${summaryTitle}` : ""
        }${info.count ? ` (${info.count} HV)` : ""}`,
        subLabel: `Kỳ thi Tốt nghiệp Ô tô ngày ${dmy}${
          summaryTitle ? ` • ${summaryTitle}` : ""
        }${info.count ? ` • ${info.count} thí sinh` : ""}`,
        dateHint: dmy,
        isoDate: dmyToIso(dmy),
        hang: "OTO",
        isMoto: false,
        periodKind: "TN",
        count: info.count,
      };
    }
  );

  // 3. Kỳ Sát hạch (Lưu theo Kỳ Sát hạch)
  const sortedShDates = Array.from(shMap.entries()).sort((a, b) =>
    dmyToIso(b[0]).localeCompare(dmyToIso(a[0]))
  );
  const testingTargets: ExamArchiveTargetOption[] = sortedShDates.map(
    ([dmy, info]) => {
      const summaryTitle =
        info.title ||
        (info.courseNames.length > 0
          ? info.courseNames.slice(0, 3).join(", ") +
            (info.courseNames.length > 3
              ? ` +${info.courseNames.length - 3}`
              : "")
          : "");
      return {
        id: `KY_SH_${dmy}`,
        label: `Kỳ Sát hạch ${dmy}${
          summaryTitle ? ` — ${summaryTitle}` : ""
        }${info.count ? ` (${info.count} HV)` : ""}`,
        subLabel: `Kỳ thi Sát hạch ngày ${dmy}${
          summaryTitle ? ` • ${summaryTitle}` : ""
        }${info.count ? ` • ${info.count} thí sinh` : ""}`,
        dateHint: dmy,
        isoDate: dmyToIso(dmy),
        hang: "ALL",
        isMoto: false,
        periodKind: "SH",
        count: info.count,
      };
    }
  );

  // 4. BC2: Lưu dưới dạng Kỳ Tốt nghiệp và Kỳ Sát hạch (KHÔNG lưu theo khóa)
  const bc2Targets: ExamArchiveTargetOption[] = [
    ...testingTargets.map((item) => ({
      ...item,
      label: `[Kỳ Sát hạch] ${item.dateHint}${
        item.count ? ` (${item.count} HV)` : ""
      }`,
      subLabel: `Báo cáo 2 theo ${item.subLabel}`,
    })),
    ...graduationTargets.map((item) => ({
      ...item,
      label: `[Kỳ Tốt nghiệp] ${item.dateHint}${
        item.count ? ` (${item.count} HV)` : ""
      }`,
      subLabel: `Báo cáo 2 theo ${item.subLabel}`,
    })),
  ].sort((a, b) =>
    (b.isoDate || dmyToIso(b.dateHint)).localeCompare(
      a.isoDate || dmyToIso(a.dateHint)
    )
  );

  return {
    bc1Targets,
    graduationTargets,
    bc2Targets,
    testingTargets,
  };
}

/**
 * Tạo mới (và lưu cố định) một Kỳ Tốt nghiệp hoặc Kỳ Sát hạch để lưu trữ báo cáo
 */
export async function createExamArchivePeriod(params: {
  periodKind: "TN" | "SH";
  rawDate: string;
  title?: string;
}): Promise<{
  success: boolean;
  error?: string;
  target?: ExamArchiveTargetOption;
}> {
  try {
    await requireModulePermission(ARCHIVE_PERMISSIONS);
    const parsed = parseDateParts(params.rawDate || "");
    if (!parsed) {
      return {
        success: false,
        error: "Ngày kỳ thi không hợp lệ. Vui lòng nhập định dạng dd-mm-yyyy.",
      };
    }

    const dmy = toDmyDash(`${parsed.dd}-${parsed.mm}-${parsed.yyyy}`, false);
    const iso = toIsoYmd(dmy, false);
    const kind: "TN" | "SH" = params.periodKind === "TN" ? "TN" : "SH";
    const defaultTitle =
      (params.title || "").trim() ||
      (kind === "TN" ? `Kỳ Tốt nghiệp ${dmy}` : `Kỳ Sát hạch ${dmy}`);

    const shPool = await getDbConnection("DP_SH_System");
    const existing = await shPool
      .request()
      .input("type", sql.VarChar(20), kind)
      .input("iso", sql.VarChar(30), iso)
      .input("dmy", sql.VarChar(30), dmy)
      .query(`
        SELECT TOP 1 id, title
        FROM dbo.exam_schedules
        WHERE UPPER(LTRIM(RTRIM(ISNULL(type, '')))) = @type
          AND LTRIM(RTRIM(ISNULL(exam_date, ''))) IN (@iso, @dmy)
      `);

    if (existing.recordset.length === 0) {
      await shPool
        .request()
        .input("type", sql.VarChar(20), kind)
        .input("exam_date", sql.VarChar(30), iso)
        .input("title", sql.NVarChar(255), defaultTitle)
        .query(`
          INSERT INTO dbo.exam_schedules (type, exam_date, title)
          VALUES (@type, @exam_date, @title)
        `);
    }

    const id = `${kind === "TN" ? "KY_TN_" : "KY_SH_"}${dmy}`;
    try {
      const catDir = kind === "TN" ? "TOT_NGHIEP" : "SAT_HACH";
      for (const folder of [catDir, "BC2"]) {
        const localDir = path.join(
          process.cwd(),
          "public",
          "uploads",
          "Luu_Tru_Ho_So_Thi",
          folder,
          id
        );
        fs.mkdirSync(localDir, { recursive: true });
      }
    } catch {
      // Ignore directory pre-create errors
    }

    revalidatePath("/records/exam-archive");

    return {
      success: true,
      target: {
        id,
        label:
          kind === "TN"
            ? `Kỳ Tốt nghiệp ${dmy}${
                params.title?.trim() ? ` — ${params.title.trim()}` : ""
              }`
            : `Kỳ Sát hạch ${dmy}${
                params.title?.trim() ? ` — ${params.title.trim()}` : ""
              }`,
        subLabel:
          kind === "TN"
            ? `Kỳ thi Tốt nghiệp Ô tô ngày ${dmy}${
                params.title?.trim() ? ` • ${params.title.trim()}` : ""
              }`
            : `Kỳ thi Sát hạch ngày ${dmy}${
                params.title?.trim() ? ` • ${params.title.trim()}` : ""
              }`,
        dateHint: dmy,
        isoDate: iso,
        hang: kind === "TN" ? "OTO" : "ALL",
        isMoto: false,
        periodKind: kind,
        count: 0,
      },
    };
  } catch (err: any) {
    console.error("[exam-archive] createExamArchivePeriod error:", err);
    return {
      success: false,
      error: err?.message || "Không thể tạo kỳ lưu trữ mới.",
    };
  }
}
