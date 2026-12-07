import { NextRequest, NextResponse } from "next/server";
import { uploadFile } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const files = formData.getAll("file") as File[];
    const docType = (formData.get("docType") as string) || "cong_van";

    const targetFolderName = docType === "quyet_dinh" ? "Quyet_dinh_chung" : "Cong_van_chung";
    const folderPath = `Luu_Tru_Cong_van/${targetFolderName}`;

    if (!files || files.length === 0) {
      return NextResponse.json({ error: "No files provided" }, { status: 400 });
    }

    const uploadedFiles: any[] = [];

    for (const file of files) {
      const result = await uploadFile(file, folderPath, "cv", {
        preserveOriginalName: true,
      });

      uploadedFiles.push({
        id: result.url,
        name: file.name,
        webViewLink: result.url,
        createdTime: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      files: uploadedFiles,
    });
  } catch (error: any) {
    console.error("Document upload error:", error);
    return NextResponse.json({ error: "Tải file lên thất bại." }, { status: 500 });
  }
}
