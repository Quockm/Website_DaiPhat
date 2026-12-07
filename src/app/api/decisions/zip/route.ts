import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { listStorageFiles, readStorageFile, extractRelativePathFromUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const courseId = (searchParams.get("courseId") || "").trim();
    if (!courseId) {
      return NextResponse.json({ error: "Missing courseId" }, { status: 400 });
    }

    const safeCourseId = courseId.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const entries = await listStorageFiles(`Quyet_dinh/${safeCourseId}`);
    if (entries.length === 0) {
      return NextResponse.json(
        { error: "Khóa này chưa có hồ sơ quyết định nào được tải lên." },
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
    const fileName = encodeURIComponent(`${safeCourseId}_HoSo_QuyetDinh.zip`);

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${fileName}`,
      },
    });
  } catch (err: any) {
    console.error("Error zipping decisions:", err);
    return NextResponse.json({ error: "Lỗi đóng gói ZIP" }, { status: 500 });
  }
}
