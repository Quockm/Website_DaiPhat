import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  listCoursesForTrainingCards,
  prepareCourseTrainingCards,
  saveManualStudentJpg,
} from "@/lib/training-cards";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireModulePermission("tao_the_dao_tao");
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Không có quyền truy cập." },
      { status: 403 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const maKhoa = (sp.get("maKhoa") || "").trim();
  const forceRefresh = sp.get("refresh") === "1";

  try {
    if (!maKhoa) {
      const listData = await listCoursesForTrainingCards();
      return NextResponse.json({
        ok: true,
        ...listData,
      });
    }

    const result = await prepareCourseTrainingCards({
      maKhoa,
      forceRefresh,
    });
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err: any) {
    console.error("[API TrainingCards Course] Error:", err);
    return NextResponse.json(
      {
        ok: false,
        message: err?.message || "Lỗi khi tải dữ liệu khóa học và ảnh từ NAS.",
      },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireModulePermission("tao_the_dao_tao");
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Không có quyền thực hiện." },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const action = String(formData.get("action") || "");

    if (action === "upload_xml") {
      const maKhoa = String(formData.get("maKhoa") || "").trim();
      const xmlFile = formData.get("xmlFile");
      if (!(xmlFile instanceof File)) {
        return NextResponse.json(
          { ok: false, message: "Vui lòng chọn tệp XML Báo cáo 1 hợp lệ." },
          { status: 400 }
        );
      }
      const xmlText = Buffer.from(await xmlFile.arrayBuffer()).toString("utf8");
      const result = await prepareCourseTrainingCards({
        maKhoa,
        uploadedXmlText: xmlText,
      });
      return NextResponse.json({
        ok: true,
        ...result,
      });
    }

    if (action === "upload_photo") {
      const folderCode = String(formData.get("folderCode") || "").trim();
      const studentKey = String(formData.get("studentKey") || "").trim();
      const photoFile = formData.get("photoFile");
      if (!folderCode || !studentKey || !(photoFile instanceof File)) {
        return NextResponse.json(
          { ok: false, message: "Thiếu thông tin học viên hoặc tệp ảnh." },
          { status: 400 }
        );
      }
      const buf = Buffer.from(await photoFile.arrayBuffer());
      const photoUrl = await saveManualStudentJpg(folderCode, studentKey, buf);
      return NextResponse.json({
        ok: true,
        photoUrl,
        message: "Đã chuyển đổi sang .JPG và cập nhật ảnh thẻ thành công!",
      });
    }

    return NextResponse.json(
      { ok: false, message: "Thao tác không hợp lệ." },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Lỗi xử lý tệp tải lên." },
      { status: 400 }
    );
  }
}
