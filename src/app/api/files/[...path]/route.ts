import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isTienThanhOtoScopedRole } from "@/lib/permissions";
import { assertTienThanhOtoCourseOwnership } from "@/lib/rbac-server";
import { readStorageFile, sanitizeRelativePath } from "@/lib/storage";

const INLINE_SAFE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain; charset=utf-8",
]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const session = await getSession();
  if (!session) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  try {
    const { path: pathSegments } = await params;
    if (!pathSegments || pathSegments.length === 0) {
      return new NextResponse("Missing file path", { status: 400 });
    }

    const decodedSegments = pathSegments.map((seg) => decodeURIComponent(seg));
    const relativePath = sanitizeRelativePath(decodedSegments.join("/"));

    if (isTienThanhOtoScopedRole(session.role)) {
      if (
        relativePath.startsWith("Luu_Tru_Giao_an/Giao_an_Oto/") &&
        decodedSegments[2]
      ) {
        await assertTienThanhOtoCourseOwnership(decodedSegments[2]);
      } else if (!relativePath.startsWith("Ho_so_Hoc_vien/")) {
        return new NextResponse("Forbidden", { status: 403 });
      }
    }

    const fileData = await readStorageFile(relativePath);
    if (!fileData) {
      return new NextResponse("Không tìm thấy tệp tin trên hệ thống lưu trữ.", { status: 404 });
    }

    const forceDownload =
      request.nextUrl.searchParams.get("download") === "1" ||
      !INLINE_SAFE_MIMES.has(fileData.mimeType);
    const dispositionType = forceDownload ? "attachment" : "inline";
    const encodedName = encodeURIComponent(fileData.fileName);

    const headers = new Headers();
    headers.set("Content-Type", fileData.mimeType);
    headers.set("Content-Length", String(fileData.buffer.byteLength));
    headers.set("Content-Disposition", `${dispositionType}; filename*=UTF-8''${encodedName}`);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "SAMEORIGIN");
    headers.set("Cache-Control", "private, max-age=3600");

    return new NextResponse(new Uint8Array(fileData.buffer), {
      status: 200,
      headers,
    });
  } catch (error: any) {
    console.error("[API Files] Error serving file:", error);
    return new NextResponse("Invalid or inaccessible file path", { status: 400 });
  }
}
