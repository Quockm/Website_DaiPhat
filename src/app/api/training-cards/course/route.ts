import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import {
  decodeXmlBuffer,
  listCoursesForTrainingCards,
  prepareCourseTrainingCards,
  saveManualStudentCardInfo,
  saveManualStudentJpg,
} from "@/lib/training-cards";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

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
      return NextResponse.json(
        {
          ok: true,
          ...listData,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const result = await prepareCourseTrainingCards({
      maKhoa,
      forceRefresh,
    });
    return NextResponse.json(
      {
        ok: true,
        ...result,
      },
      { headers: NO_STORE_HEADERS }
    );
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

    if (action === "upload_xml" || action === "upload_student_file") {
      const maKhoa = String(formData.get("maKhoa") || "").trim();
      const uploaded =
        action === "upload_student_file"
          ? formData.get("studentFile") || formData.get("xmlFile")
          : formData.get("xmlFile") || formData.get("studentFile");

      if (!(uploaded instanceof File)) {
        return NextResponse.json(
          {
            ok: false,
            message:
              "Vui lòng chọn tệp Danh sách học viên (.xls, .xlsx, .csv) hoặc tệp XML Báo cáo 1 hợp lệ.",
          },
          { status: 400 }
        );
      }

      const rawBuffer = Buffer.from(await uploaded.arrayBuffer());
      const lowerName = (uploaded.name || "").toLowerCase();
      const isXml =
        lowerName.endsWith(".xml") ||
        (action === "upload_xml" &&
          !lowerName.endsWith(".xls") &&
          !lowerName.endsWith(".xlsx") &&
          !lowerName.endsWith(".csv"));

      const result = isXml
        ? await prepareCourseTrainingCards({
            maKhoa,
            uploadedXmlText: decodeXmlBuffer(rawBuffer),
          })
        : await prepareCourseTrainingCards({
            maKhoa,
            uploadedStudentFile: {
              buffer: rawBuffer,
              fileName: uploaded.name || "DanhSachHocVien.xls",
            },
          });

      return NextResponse.json(
        {
          ok: true,
          ...result,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (action === "save_student_info") {
      const folderCode = String(formData.get("folderCode") || "").trim();
      const maDangKy = String(formData.get("maDangKy") || "").trim();
      const hoTen = String(formData.get("hoTen") || "").trim();
      const hang = String(formData.get("hang") || "").trim();
      const stt = Number(formData.get("stt") || 0);
      await saveManualStudentCardInfo({
        folderCode,
        maDangKy,
        stt,
        hoTen,
        hang,
      });
      return NextResponse.json({ ok: true });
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
