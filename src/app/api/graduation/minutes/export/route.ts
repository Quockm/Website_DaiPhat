import { NextRequest, NextResponse } from "next/server";
import {
  getGraduationTheoryMaxConfig,
  listEligibleStudentsForGraduationMinutes,
  resolveStudentPortraitBuffer,
} from "@/lib/graduation-minutes";
import {
  buildGraduationMinutesZipPackage,
  buildMergedTemplateDocx,
  sanitizeTheoryMaxScoreConfig,
  type CourseLabelMode,
  type GraduationMinutesDocType,
  type GraduationMinutesOutputFormat,
  type GraduationMinutesStudentInput,
} from "@/lib/graduation-minutes-docx";
import { getDbConnection } from "@/lib/db";
import sql from "mssql";
import { recordPrintLog } from "@/actions/records";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawCccds: string[] = Array.isArray(body?.cccds)
      ? body.cccds.map((c: any) => String(c || "").trim()).filter(Boolean)
      : [];

    if (rawCccds.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 học viên để xuất Biên bản Tốt nghiệp." },
        { status: 400 }
      );
    }

    const docType: GraduationMinutesDocType =
      body?.docType === "THUC_HANH" || body?.docType === "CA_HAI"
        ? body.docType
        : "TONG_HOP";
    const outputFormat: GraduationMinutesOutputFormat =
      docType === "CA_HAI" || body?.outputFormat === "ZIP"
        ? "ZIP"
        : "MERGED_DOCX";
    const examDateDmy = String(body?.examDateDmy || "").trim();
    const fillTeacher = Boolean(body?.fillTeacher);
    const autoNumberSbd = Boolean(body?.autoNumberSbd);
    const courseLabelMode: CourseLabelMode =
      body?.courseLabelMode === "TEN_KHOA" ||
      body?.courseLabelMode === "MA_KHOA"
        ? body.courseLabelMode
        : "CA_HAI";

    const { students } = await listEligibleStudentsForGraduationMinutes();
    const byCccd = new Map(students.map((s) => [s.cccd, s]));
    const selectedRows = rawCccds
      .map((c) => byCccd.get(c))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (selectedRows.length === 0) {
      return NextResponse.json(
        { error: "Không tìm thấy học viên hợp lệ trong danh sách xét Tốt nghiệp." },
        { status: 404 }
      );
    }

    const needPhotos = docType === "TONG_HOP" || docType === "CA_HAI";
    const shPool = await getDbConnection("DP_SH_System").catch(() => null);

    // Nếu tất cả học viên đang xuất cùng thuộc 1 ngày thi TN và chưa có dbStt chuẩn, tự động lưu STT (1..N) vào CSDL để khớp 100% với Check-in & Bàn duyệt
    const preparedInputs: GraduationMinutesStudentInput[] = await Promise.all(
      selectedRows.map(async (row, idx) => {
        const photoBuffer = needPhotos
          ? await resolveStudentPortraitBuffer({
              cccd: row.cccd,
              maDk: row.maDk,
              fptMaDk: row.fptMaDk,
              maKhoa: row.maKhoa,
              nasFolderCode: row.nasFolderCode,
            })
          : null;

        const effectiveStt = row.dbStt > 0 ? row.dbStt : idx + 1;
        if (shPool && row.examDate && row.dbStt <= 0) {
          await shPool
            .request()
            .input("stt", sql.VarChar(20), String(effectiveStt))
            .input("cccd", sql.VarChar(30), row.cccd)
            .query(
              `UPDATE dbo.graduation_students SET stt = @stt WHERE LTRIM(RTRIM(cccd)) = @cccd AND ISNULL(LTRIM(RTRIM(stt)), '') = ''`
            )
            .catch(() => null);
        }

        return {
          stt: effectiveStt,
          cccd: row.cccd,
          maDk: row.fptMaDk || row.maDk,
          hoTen: row.hoTen,
          ngaySinh: row.ngaySinh,
          hang: row.hang,
          maKhoa: row.maKhoa,
          tenKhoa: row.tenKhoa,
          trungTam: row.trungTam,
          giaoVien: row.giaoVien,
          sbd: row.sbd,
          examDate: row.examDateDmy || row.examDate,
          photoBuffer,
        };
      })
    );

    const dbTheoryDefaults = await getGraduationTheoryMaxConfig();
    const effectiveTheoryMaxScores = body?.theoryMaxScores
      ? sanitizeTheoryMaxScoreConfig({
          ...dbTheoryDefaults,
          ...body.theoryMaxScores,
        })
      : dbTheoryDefaults;

    const renderOptions = {
      docType,
      examDateDmy,
      fillTeacher,
      autoNumberSbd,
      courseLabelMode,
      theoryMaxScores: effectiveTheoryMaxScores,
    };

    const dateSuffix = examDateDmy ? `_${examDateDmy}` : "";

    await recordPrintLog({
      entityType: selectedRows.length === 1 ? "STUDENT" : "COURSE",
      entityId:
        selectedRows.length === 1
          ? selectedRows[0].cccd
          : examDateDmy || selectedRows[0].maKhoa || "TOT_NGHIEP",
      docType: "BIEN_BAN_TOT_NGHIEP",
      docName: `Biên bản Tốt nghiệp (${docType} • ${selectedRows.length} HV)`,
    });

    if (outputFormat === "ZIP") {
      const zipBuffer = await buildGraduationMinutesZipPackage({
        students: preparedInputs,
        options: renderOptions,
      });
      const zipName = encodeURIComponent(
        `Bien_Ban_Tot_Nghiep_${docType}${dateSuffix}_(${selectedRows.length}_HV).zip`
      );
      return new NextResponse(new Uint8Array(zipBuffer), {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename*=UTF-8''${zipName}`,
        },
      });
    }

    const docxBuffer = await buildMergedTemplateDocx({
      templateKind: docType === "THUC_HANH" ? "THUC_HANH" : "TONG_HOP",
      students: preparedInputs,
      options: renderOptions,
    });

    const singleName =
      selectedRows.length === 1
        ? `Bien_Ban_TN_${selectedRows[0].hoTen.replace(/\s+/g, "_")}_${selectedRows[0].cccd}.docx`
        : `Bien_Ban_Tot_Nghiep_${
            docType === "THUC_HANH" ? "Thuc_Hanh" : "Tong_Hop_Co_Hinh"
          }${dateSuffix}_(${selectedRows.length}_HV).docx`;

    return new NextResponse(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
          singleName
        )}`,
      },
    });
  } catch (err: any) {
    console.error("[graduation-minutes/export] POST error:", err);
    return NextResponse.json(
      { error: err?.message || "Lỗi khi xuất file Biên bản Tốt nghiệp." },
      { status: 500 }
    );
  }
}
