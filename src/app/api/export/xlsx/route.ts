import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";
import { assertTienThanhOtoCourseOwnership } from "@/lib/rbac-server";
import { buildOtoXlsxBuffer } from "@/lib/exportOto";
import { recordPrintLog } from "@/actions/records";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const payload = await req.json();
    if (isTienThanhOtoScopedRole(session.role)) {
      const mk = String(payload?.ma_khoa || "").trim();
      if (mk && mk !== "KHOA_MOI" && mk !== "KHOA_OTO") {
        await assertTienThanhOtoCourseOwnership(mk);
      }
    }
    const buffer = await buildOtoXlsxBuffer(payload);

    if (payload.ma_khoa) {
      await recordPrintLog({
        entityType: "COURSE",
        entityId: String(payload.ma_khoa),
        docType: "GIAO_AN",
        docName: `SoTheoDoi_${payload.ma_khoa}.xlsx`,
      });
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(
          `SoTheoDoi_${payload.ma_khoa}.xlsx`
        )}`,
      },
    });
  } catch (err: any) {
    console.error("XLSX Export Error:", err);
    return NextResponse.json(
      { error: err.message || "Không thể xuất file Excel." },
      { status: 500 }
    );
  }
}
