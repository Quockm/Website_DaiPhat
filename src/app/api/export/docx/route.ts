import { NextRequest, NextResponse } from "next/server";
import { buildOtoDocxBuffer } from "@/lib/exportOto";
import { recordPrintLog } from "@/actions/records";

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();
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
