import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireModulePermission } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";
import { assertTienThanhOtoCourseOwnership } from "@/lib/rbac-server";
import { renderContractDocxBuffer } from "@/lib/exportContracts";
import { buildOtoDocxBuffer, buildOtoXlsxBuffer } from "@/lib/exportOto";
import {
  generateMotoDocxBuffer,
  generateMotoXlsxBuffer,
} from "@/lib/exportMoto";
import {
  convertDocxBufferToA4Html,
  convertXlsxBufferToSheetsPreview,
} from "@/lib/docx-html-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let isTienThanhOnly = false;
  try {
    const session = await requireAuth();
    isTienThanhOnly = isTienThanhOtoScopedRole(session.role);
    if (!isTienThanhOnly) {
      await requireModulePermission([
        "so_sach",
        "tuyen_sinh",
        "dao_tao",
        "dao_tao_khoa",
        "hoa_don_dien_tu",
      ]);
    }
  } catch (err: any) {
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Bạn không có quyền xem trước biểu mẫu.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const kind = String(body?.kind || "").toUpperCase();
    const payload = body?.payload || {};

    if (isTienThanhOnly) {
      if (kind !== "OTO_DOCX" && kind !== "OTO_XLSX") {
        return NextResponse.json(
          {
            status: "error",
            message: "Tài khoản Tiến Thành (Ô tô) chỉ được xem trước Giáo án Ô tô.",
          },
          { status: 403 }
        );
      }
      const mk = String(payload?.ma_khoa || "").trim();
      if (mk && mk !== "KHOA_MOI" && mk !== "KHOA_OTO") {
        await assertTienThanhOtoCourseOwnership(mk);
      }
    }

    if (kind === "CONTRACT_DOCX") {
      const buf = renderContractDocxBuffer({
        template: payload.template,
        student: payload.student || {},
        extraData: payload.extraData || {},
      });
      const html = convertDocxBufferToA4Html(buf);
      return NextResponse.json({ status: "success", format: "DOCX", html });
    }

    if (kind === "OTO_DOCX") {
      const buf = buildOtoDocxBuffer(payload);
      const html = convertDocxBufferToA4Html(buf);
      return NextResponse.json({ status: "success", format: "DOCX", html });
    }

    if (kind === "OTO_XLSX") {
      const buf = await buildOtoXlsxBuffer(payload);
      const sheets = await convertXlsxBufferToSheetsPreview(buf, 15);
      return NextResponse.json({ status: "success", format: "XLSX", sheets });
    }

    if (kind === "MOTO_DOCX") {
      const buf = await generateMotoDocxBuffer(payload);
      const html = convertDocxBufferToA4Html(buf);
      return NextResponse.json({ status: "success", format: "DOCX", html });
    }

    if (kind === "MOTO_XLSX") {
      const buf = await generateMotoXlsxBuffer(payload);
      const sheets = await convertXlsxBufferToSheetsPreview(buf, 8);
      return NextResponse.json({ status: "success", format: "XLSX", sheets });
    }

    return NextResponse.json(
      { status: "error", message: `Loại biểu mẫu không hợp lệ: ${kind}` },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("Document preview error:", err);
    return NextResponse.json(
      {
        status: "error",
        message: err?.message || "Lỗi dựng bản xem trước biểu mẫu.",
      },
      { status: 500 }
    );
  }
}
