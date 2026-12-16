import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";
import { assertTienThanhOtoCourseOwnership } from "@/lib/rbac-server";
import { uploadFile } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const formData = await req.formData();
    const file = formData.get("file") as File;
    const objectId = formData.get("objectId") as string; // Teacher or Car ID / Name
    const docType = formData.get("docType") as string; // CCCD, GPLX, etc.
    const courseCode = String(formData.get("courseCode") || "").trim();

    if (isTienThanhOtoScopedRole(session.role)) {
      if (docType !== "DT_DAT" || !objectId?.startsWith("HV_")) {
        return NextResponse.json(
          { error: "Tài khoản Tiến Thành (Ô tô) chỉ được tải lên tệp DAT trong Giáo án Ô tô." },
          { status: 403 }
        );
      }
      await assertTienThanhOtoCourseOwnership(courseCode);
    }

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    // Xác định thư mục cha (Giáo viên / Nhân viên hay Xe hay Học viên)
    const isTeacher =
      objectId?.startsWith("GV_") || objectId?.startsWith("NV_") || false;
    const isStudent = objectId?.startsWith("HV_") || false;
    
    let parentFolder = isTeacher ? "Ho_so_Giao_vien" : "Ho_so_Phuong_tien";
    if (isStudent) {
      parentFolder = "Ho_so_Hoc_vien";
    }

    // Dùng không dấu để tránh lỗi font trên Windows
    const folderPath = `${parentFolder}/${objectId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const fileNamePrefix = `${objectId.replace(/[^a-zA-Z0-9_-]/g, '')}_${docType.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    // Upload using new storage module
    const result = await uploadFile(file, folderPath, fileNamePrefix);

    return NextResponse.json({
      success: true,
      fileId: result.url, // Using URL as ID for simpler tracking
      webViewLink: result.url,
      webContentLink: result.url,
      thumbnailLink: result.thumbnailUrl,
      isLocal: result.isLocal,
    });
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Tải file lên thất bại." }, { status: 500 });
  }
}

