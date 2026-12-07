import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { openNasFileStream } from "@/lib/nas-explorer";
import {
  attachNasDeviceCookie,
  buildNasAccessDeniedResponse,
  checkNasDeviceAccess,
} from "@/lib/nas-access-control";

export const dynamic = "force-dynamic";

const INLINE_SAFE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/bmp",
  "application/pdf",
  "text/plain; charset=utf-8",
  "video/mp4",
]);

export async function GET(request: NextRequest) {
  let session;
  try {
    session = await requireAuth();
  } catch {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const rootId = sp.get("root") || "backup";
  const subPath = sp.get("path") || "";
  const forceDownload = sp.get("download") === "1";

  const access = await checkNasDeviceAccess(request, session, {
    recordActivity: true,
    activityDetail: `${forceDownload ? "Tải xuống" : "Xem"} tệp ${rootId}:/${subPath}`,
  });

  if (!access.authorized) {
    return buildNasAccessDeniedResponse(access, session);
  }

  try {
    const rangeHeader = request.headers.get("range");
    const fileStream = await openNasFileStream(rootId, subPath, rangeHeader);

    const isInline = !forceDownload && INLINE_SAFE_MIMES.has(fileStream.mimeType);
    const disposition = isInline ? "inline" : "attachment";
    const encodedName = encodeURIComponent(fileStream.fileName);

    const headers = new Headers();
    headers.set("Content-Type", fileStream.mimeType);
    headers.set("Content-Length", String(fileStream.contentLength));
    headers.set("Accept-Ranges", "bytes");
    if (fileStream.contentRange) {
      headers.set("Content-Range", fileStream.contentRange);
    }
    headers.set(
      "Content-Disposition",
      `${disposition}; filename*=UTF-8''${encodedName}`
    );
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "SAMEORIGIN");
    headers.set("Cache-Control", "private, max-age=300");

    const res = new NextResponse(fileStream.stream, {
      status: fileStream.status,
      headers,
    });
    return attachNasDeviceCookie(res, access.identity);
  } catch (err: any) {
    console.error("[API NAS Stream] Lỗi truyền tải tệp:", err?.message || err);
    return NextResponse.json(
      { ok: false, message: err?.message || "Không thể đọc tệp từ ổ NAS." },
      { status: 404 }
    );
  }
}
