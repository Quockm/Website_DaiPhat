import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  appendWordQrToDb,
  createQrTeacherShareLink,
  generateAllTeachersPdfZipBuffer,
  generateSelectedExcelBuffer,
  generateTeacherRosterPdfBuffer,
  loadQrGeneratorDbSnapshot,
  processStep1Files,
  syncStep1RowsToDb,
  updateQrStudentsSkipStatus,
  type UploadedFilePayload,
} from "@/lib/qr-generator";
import type { QrFeeStudentRow } from "@/lib/qr-generator-utils";

export const runtime = "nodejs";

function buildContentDisposition(fileName: string, mode: "inline" | "attachment"): string {
  const asciiFallback = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return `${mode}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

async function fileEntryToPayload(entry: FormDataEntryValue | null): Promise<UploadedFilePayload | null> {
  if (!entry || typeof entry === "string") return null;
  const arrBuf = await entry.arrayBuffer();
  if (!arrBuf || arrBuf.byteLength === 0) return null;
  return {
    filename: entry.name || "upload.bin",
    buffer: Buffer.from(arrBuf),
  };
}

export async function GET() {
  try {
    await requireModulePermission(["tao_ma_qr", "dao_tao"]);
    const snapshot = await loadQrGeneratorDbSnapshot();
    return NextResponse.json({
      status: "success",
      ...snapshot,
    });
  } catch (err: any) {
    const msg = err?.message || "Lỗi không xác định";
    const status = msg.includes("đăng nhập") ? 401 : msg.includes("phân quyền") ? 403 : 500;
    return NextResponse.json({ status: "error", message: msg }, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireModulePermission(["tao_ma_qr", "dao_tao"]);
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const action = String(formData.get("action") || "").trim();

      if (action === "parse_step1") {
        const file1 = await fileEntryToPayload(formData.get("file1"));
        const file2 = await fileEntryToPayload(formData.get("file2"));
        if (!file1 || !file2) {
          return NextResponse.json(
            {
              status: "error",
              message:
                "Vui lòng chọn đủ 2 file Danh Sách (1. DS Đầu vào Lệ phí + 2. DS Sát hạch Giáo viên/Đầu mối)!",
            },
            { status: 400 }
          );
        }

        const wordPayloads: UploadedFilePayload[] = [];
        const wordEntries = [
          ...formData.getAll("wordFiles"),
          ...(formData.get("wordFile") ? [formData.get("wordFile")!] : []),
        ];
        const seenNames = new Set<string>();
        for (const entry of wordEntries) {
          const p = await fileEntryToPayload(entry);
          if (p && !seenNames.has(`${p.filename}:${p.buffer.length}`)) {
            seenNames.add(`${p.filename}:${p.buffer.length}`);
            wordPayloads.push(p);
          }
        }

        const result = await processStep1Files({
          file1,
          file2,
          wordFiles: wordPayloads,
        });

        return NextResponse.json({
          status: "success",
          rows: result.rows,
          stats: result.stats,
        });
      }

      if (action === "append_word_qr") {
        const examSessionFilter = String(formData.get("examSessionFilter") || "").trim();
        const wordPayloads: UploadedFilePayload[] = [];
        const wordEntries = [
          ...formData.getAll("wordFiles"),
          ...(formData.get("wordFile") ? [formData.get("wordFile")!] : []),
        ];
        for (const entry of wordEntries) {
          const p = await fileEntryToPayload(entry);
          if (p) wordPayloads.push(p);
        }

        if (wordPayloads.length === 0) {
          return NextResponse.json(
            { status: "error", message: "Vui lòng chọn file Word (.docx) hoặc (.zip) chứa ảnh mã VietQR!" },
            { status: 400 }
          );
        }

        const res = await appendWordQrToDb({
          wordFiles: wordPayloads,
          examSessionFilter,
        });
        const snapshot = await loadQrGeneratorDbSnapshot();

        return NextResponse.json({
          status: "success",
          updatedCount: res.updatedCount,
          decodedImagesCount: res.decodedImagesCount,
          snapshot,
        });
      }

      return NextResponse.json(
        { status: "error", message: `Action multipart không hợp lệ: ${action}` },
        { status: 400 }
      );
    }

    const body = await request.json();
    const action = String(body?.action || "").trim();

    if (action === "save_db") {
      const rows = (Array.isArray(body?.rows) ? body.rows : []) as QrFeeStudentRow[];
      const res = await syncStep1RowsToDb(rows);
      const snapshot = await loadQrGeneratorDbSnapshot();
      return NextResponse.json({
        status: "success",
        savedCount: res.savedCount,
        snapshot,
      });
    }

    if (action === "update_skip_status") {
      const targets = Array.isArray(body?.targets) ? body.targets : [];
      const skipped = Boolean(body?.skipped);
      const res = await updateQrStudentsSkipStatus({ targets, skipped });
      return NextResponse.json({
        status: "success",
        updatedCount: res.updatedCount,
      });
    }

    if (action === "export_pdf") {
      const rows = (Array.isArray(body?.rows) ? body.rows : []) as QrFeeStudentRow[];
      const teacherLabel = String(body?.teacherLabel || "Tất cả");
      const examSession = String(body?.examSession || "Tất cả");
      const download = Boolean(body?.download);

      const pdf = await generateTeacherRosterPdfBuffer({
        rows,
        teacherLabel,
        examSession,
      });

      return new NextResponse(new Uint8Array(pdf.buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": buildContentDisposition(
            pdf.fileName,
            download ? "attachment" : "inline"
          ),
          "X-File-Name": encodeURIComponent(pdf.fileName),
          "X-Total-Qr-Amount": String(pdf.totalQrAmount),
        },
      });
    }

    if (action === "export_all_teachers_zip") {
      const rows = (Array.isArray(body?.rows) ? body.rows : []) as QrFeeStudentRow[];
      const examSession = String(body?.examSession || "");

      const zip = await generateAllTeachersPdfZipBuffer({
        rows,
        examSession,
      });

      return new NextResponse(new Uint8Array(zip.buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": buildContentDisposition(zip.fileName, "attachment"),
          "X-File-Name": encodeURIComponent(zip.fileName),
          "X-Teacher-Count": String(zip.teacherPdfCount),
          "X-Student-Count": String(zip.studentCount),
        },
      });
    }

    if (action === "export_excel") {
      const rows = (Array.isArray(body?.rows) ? body.rows : []) as QrFeeStudentRow[];
      const teacherLabel = String(body?.teacherLabel || "Tat_ca");
      const examSession = String(body?.examSession || "");

      const excel = await generateSelectedExcelBuffer({
        rows,
        teacherLabel,
        examSession,
      });

      return new NextResponse(new Uint8Array(excel.buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": buildContentDisposition(excel.fileName, "attachment"),
          "X-File-Name": encodeURIComponent(excel.fileName),
        },
      });
    }

    if (action === "create_share_link") {
      const rows = (Array.isArray(body?.rows) ? body.rows : []) as QrFeeStudentRow[];
      const teacherLabel = String(body?.teacherLabel || "Tất cả");
      const examSession = String(body?.examSession || "Tất cả");

      const link = await createQrTeacherShareLink({
        rows,
        teacherLabel,
        examSession,
        createdBy: session.fullName || session.username || "Hệ thống",
      });

      return NextResponse.json({
        status: "success",
        ...link,
      });
    }

    return NextResponse.json(
      { status: "error", message: `Action không hợp lệ: ${action}` },
      { status: 400 }
    );
  } catch (err: any) {
    const msg = err?.message || "Lỗi xử lý yêu cầu Tạo mã QR";
    const status = msg.includes("đăng nhập") ? 401 : msg.includes("phân quyền") ? 403 : 400;
    return NextResponse.json({ status: "error", message: msg }, { status });
  }
}
