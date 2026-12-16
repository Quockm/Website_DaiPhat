import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { requireAuth } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";
import { assertTienThanhOtoCourseOwnership } from "@/lib/rbac-server";
import { buildOtoDocxBuffer, buildOtoXlsxBuffer } from "@/lib/exportOto";
import { uploadBuffer } from "@/lib/storage";
import { recordPrintLog } from "@/actions/records";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const payload = await req.json();
    const maKhoa = String(payload.ma_khoa || "").trim();
    if (isTienThanhOtoScopedRole(session.role)) {
      await assertTienThanhOtoCourseOwnership(maKhoa);
    }
    if (!maKhoa || !payload.wordTemplate || !payload.excelTemplate) {
      return NextResponse.json(
        { error: "Thiếu mã khóa hoặc biểu mẫu Word / Excel" },
        { status: 400 }
      );
    }

    const safeMaKhoa = maKhoa.replace(/[^a-zA-Z0-9.\-_]/g, "_");

    const docxBuffer = buildOtoDocxBuffer({
      ...payload,
      template: payload.wordTemplate,
    });
    const xlsxBuffer = await buildOtoXlsxBuffer({
      ...payload,
      template: payload.excelTemplate,
    });

    const zip = new JSZip();
    zip.file(`GiaoAn_${maKhoa}.docx`, docxBuffer);
    zip.file(`SoTheoDoi_${maKhoa}.xlsx`, xlsxBuffer);

    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });

    try {
      await uploadBuffer(
        zipBuffer,
        `Luu_Tru_Giao_an/Giao_an_Oto/${safeMaKhoa}`,
        `${safeMaKhoa}.zip`
      );
    } catch (nasErr: any) {
      console.error("NAS save error for Oto ZIP:", nasErr?.message || nasErr);
    }

    await recordPrintLog({
      entityType: "COURSE",
      entityId: maKhoa,
      docType: "GIAO_AN",
      docName: `TronBo_Oto_${maKhoa}.zip`,
    });

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
          `${safeMaKhoa}.zip`
        )}`,
      },
    });
  } catch (err: any) {
    console.error("Oto ZIP export error:", err);
    return NextResponse.json(
      { error: err.message || "Lỗi đóng gói ZIP Giáo án Ô tô" },
      { status: 500 }
    );
  }
}
