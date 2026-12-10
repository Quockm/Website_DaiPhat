import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requireModulePermission } from "@/lib/auth";
import {
  processUploadBaseExcel,
  processUploadGvExcel,
  processUploadMau06Excel,
  processUploadQrFiles,
  processUploadSbdExcel,
  processUploadSourceFiles,
} from "@/lib/testing-minutes";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const user = await requireModulePermission(["sat_hach"]);
    const actor = user?.fullName || user?.username || "Quản trị viên";
    const formData = await req.formData();
    const uploadType = String(formData.get("type") || "").trim();

    const rawFiles: File[] = [];
    for (const [key, val] of formData.entries()) {
      if (
        (key === "files" || key === "file") &&
        val instanceof File &&
        val.size > 0
      ) {
        rawFiles.push(val);
      }
    }

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { status: "error", message: "Chưa chọn tệp tải lên." },
        { status: 400 }
      );
    }

    const filePayloads = await Promise.all(
      rawFiles.map(async (f) => ({
        filename: f.name,
        buffer: Buffer.from(await f.arrayBuffer()),
      }))
    );

    let result: {
      status: "success" | "error";
      message: string;
      source_files?: string[];
    };

    switch (uploadType) {
      case "base": {
        const f = filePayloads[0];
        result = await processUploadBaseExcel(f.filename, f.buffer, actor);
        break;
      }
      case "sbd": {
        const f = filePayloads[0];
        result = await processUploadSbdExcel(f.filename, f.buffer, actor);
        break;
      }
      case "hphuong": {
        const f = filePayloads[0];
        result = await processUploadMau06Excel(f.filename, f.buffer, actor);
        break;
      }
      case "gv": {
        const f = filePayloads[0];
        result = await processUploadGvExcel(f.filename, f.buffer, actor);
        break;
      }
      case "xml": {
        result = await processUploadSourceFiles(filePayloads, actor);
        break;
      }
      case "qr_folder": {
        result = await processUploadQrFiles(filePayloads, actor);
        break;
      }
      default:
        return NextResponse.json(
          {
            status: "error",
            message: `Loại tải lên không hợp lệ: ${uploadType}`,
          },
          { status: 400 }
        );
    }

    if (result.status === "success") {
      revalidatePath("/exams/testing/minutes");
      revalidatePath("/exams/testing/students");
    }

    return NextResponse.json(result, {
      status: result.status === "success" ? 200 : 400,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        status: "error",
        message: error?.message || "Lỗi xử lý tệp tải lên.",
      },
      { status: 500 }
    );
  }
}
