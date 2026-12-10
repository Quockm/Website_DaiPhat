import { NextRequest, NextResponse } from "next/server";
import { getQrSharePdfByToken } from "@/lib/qr-generator";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const item = await getQrSharePdfByToken(token);
    if (!item) {
      return new NextResponse("Không tìm thấy hoặc đường dẫn chia sẻ PDF đã hết hạn.", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const forceDownload = request.nextUrl.searchParams.get("download") === "1";
    const asciiFallback = item.fileName
      .replace(/[^\x20-\x7E]/g, "_")
      .replace(/"/g, "");
    const disposition = `${forceDownload ? "attachment" : "inline"}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(item.fileName)}`;

    return new NextResponse(new Uint8Array(item.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": disposition,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (err: any) {
    return new NextResponse(
      `Lỗi tải file PDF chia sẻ: ${err?.message || "Không xác định"}`,
      {
        status: 500,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }
    );
  }
}
