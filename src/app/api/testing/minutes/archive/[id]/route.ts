import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import { getTestingArchiveBlobById } from "@/lib/testing-minutes";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  ctx: RouteContext<"/api/testing/minutes/archive/[id]">
) {
  try {
    await requireModulePermission(["sat_hach"]);
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isInteger(numId) || numId <= 0) {
      return NextResponse.json(
        { status: "error", message: "ID lưu trữ không hợp lệ." },
        { status: 400 }
      );
    }

    const found = await getTestingArchiveBlobById(numId);
    if (!found) {
      return NextResponse.json(
        { status: "error", message: "Không tìm thấy tệp lưu trữ." },
        { status: 404 }
      );
    }

    const inline = req.nextUrl.searchParams.get("inline") === "1";
    const disposition = inline ? "inline" : "attachment";

    return new NextResponse(new Uint8Array(found.buffer), {
      status: 200,
      headers: {
        "Content-Type": found.mimeType,
        "Content-Disposition": `${disposition}; filename="${encodeURIComponent(
          found.fileName
        )}"; filename*=UTF-8''${encodeURIComponent(found.fileName)}`,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        status: "error",
        message: error?.message || "Lỗi tải tệp lưu trữ.",
      },
      { status: 500 }
    );
  }
}
