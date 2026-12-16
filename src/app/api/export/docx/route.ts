import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";
import { assertTienThanhOtoCourseOwnership } from "@/lib/rbac-server";
import { buildOtoDocxBuffer } from "@/lib/exportOto";
import { recordPrintLog } from "@/actions/records";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const data = await req.json();
    if (isTienThanhOtoScopedRole(session.role)) {
      const mk = String(data?.ma_khoa || "").trim();
      if (mk && mk !== "KHOA_MOI" && mk !== "KHOA_OTO") {
        await assertTienThanhOtoCourseOwnership(mk);
      }
    }
    const buf = buildOtoDocxBuffer(data);

    if (data.ma_khoa) {
      await recordPrintLog({
        entityType: "COURSE",
        entityId: String(data.ma_khoa),
        docType: "GIAO_AN",
        docName: `${data.template} (Ô tô)`,
      });
    }

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
          `GiaoAn_${data.ma_khoa}.docx`
        )}`,
      },
    });
  } catch (err: any) {
    console.error("DOCX Export Error:", err);
    return NextResponse.json(
      { error: err.message || "Không thể xuất file DOCX." },
      { status: 500 }
    );
  }
}
