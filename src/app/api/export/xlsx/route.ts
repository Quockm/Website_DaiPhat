import { NextRequest, NextResponse } from "next/server";
import { buildOtoXlsxBuffer } from "@/lib/exportOto";
import { recordPrintLog } from "@/actions/records";

export async function POST(req: NextRequest) {
  try {
    const payload = await req.json();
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
