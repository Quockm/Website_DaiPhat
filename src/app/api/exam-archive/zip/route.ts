import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import {
  extractRelativePathFromUrl,
  listStorageFiles,
  readStorageFile,
} from "@/lib/storage";

export const dynamic = "force-dynamic";

const ALLOWED_CATS = new Set(["BC1", "TOT_NGHIEP", "BC2", "SAT_HACH"]);

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = (searchParams.get("category") || "").trim().toUpperCase();
    const targetId = (searchParams.get("targetId") || "").trim();

    if (!ALLOWED_CATS.has(category) || !targetId) {
      return NextResponse.json(
        { error: "Thiếu thông tin kỳ/khóa lưu trữ." },
        { status: 400 }
      );
    }

    const safeTarget = targetId.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const folderPath =
      category === "BC1"
        ? `Quyet_dinh/${safeTarget}`
        : `Luu_Tru_Ho_So_Thi/${category}/${safeTarget}`;
    const entries = await listStorageFiles(folderPath);

    if (entries.length === 0) {
      return NextResponse.json(
        { error: "Mục này chưa có tệp lưu trữ nào được tải lên." },
        { status: 404 }
      );
    }

    const zip = new JSZip();
    for (const item of entries) {
      const rel = extractRelativePathFromUrl(item.id);
      if (!rel) continue;
      const fileData = await readStorageFile(rel);
      if (fileData) {
        zip.file(item.name, fileData.buffer);
      }
    }

    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
    const fileName = encodeURIComponent(
      `${category}_${safeTarget}_LuuTru.zip`
    );

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${fileName}`,
      },
    });
  } catch (err) {
    console.error("Error zipping report archive:", err);
    return NextResponse.json(
      { error: "Lỗi đóng gói tệp ZIP." },
      { status: 500 }
    );
  }
}
