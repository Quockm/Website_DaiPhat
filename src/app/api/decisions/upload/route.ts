import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { deleteStorageFile, listStorageFiles, uploadFile } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;
    const courseId = formData.get("courseId") as string;
    const docId = formData.get("docId") as string;

    if (!file || !courseId || !docId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const safeCourseId = courseId.replace(/[^a-zA-Z0-9.\-_]/g, "_");
    const safeDocId = docId.replace(/[^a-zA-Z0-9.\-_]/g, "");
    const ext = path.extname(file.name) || ".pdf";
    const folderPath = `Quyet_dinh/${safeCourseId}`;

    // Xóa bản cũ cùng docId (nếu đổi đuôi file ví dụ từ .docx sang .pdf) để tránh trùng
    const existing = await listStorageFiles(folderPath);
    for (const oldFile of existing) {
      if (oldFile.name.startsWith(`${safeDocId}.`)) {
        await deleteStorageFile(oldFile.id).catch(() => {});
      }
    }

    const result = await uploadFile(file, folderPath, safeDocId, {
      exactFileName: `${safeDocId}${ext}`,
    });

    return NextResponse.json({
      success: true,
      file: {
        id: result.url,
        name: result.fileName,
        webViewLink: result.url,
      },
    });
  } catch (error: any) {
    console.error("Decision upload error:", error);
    return NextResponse.json({ error: "Tải file lên thất bại." }, { status: 500 });
  }
}
