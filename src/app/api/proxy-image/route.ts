import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

function isAllowedUpstreamHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "drive.google.com" ||
    host === "lh3.googleusercontent.com" ||
    host.endsWith(".googleusercontent.com")
  );
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const rawUrl = req.nextUrl.searchParams.get("url");
  if (!rawUrl) {
    return new NextResponse("Missing url parameter", { status: 400 });
  }

  let parsedInput: URL;
  try {
    parsedInput = new URL(rawUrl);
  } catch {
    return new NextResponse("Invalid url parameter", { status: 400 });
  }

  // Chặn hoàn toàn SSRF tới localhost, LAN hoặc tên miền ngoài danh sách Google Drive / UserContent
  if (
    parsedInput.protocol !== "https:" ||
    !isAllowedUpstreamHost(parsedInput.hostname)
  ) {
    return new NextResponse("Disallowed image host", { status: 403 });
  }

  try {
    let fetchUrl = parsedInput.toString();

    if (parsedInput.hostname.toLowerCase() === "drive.google.com") {
      let fileId: string | null = null;
      const match = parsedInput.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/);
      if (match) {
        fileId = match[1];
      } else {
        fileId = parsedInput.searchParams.get("id");
      }

      if (fileId && /^[a-zA-Z0-9_-]+$/.test(fileId)) {
        fetchUrl = `https://drive.google.com/uc?id=${encodeURIComponent(fileId)}&export=download`;
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    let res: Response;
    try {
      res = await fetch(fetchUrl, { signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }

    if (!res.ok) {
      return new NextResponse("Failed to fetch image", { status: res.status });
    }

    const finalUrl = new URL(res.url);
    if (finalUrl.protocol !== "https:" || !isAllowedUpstreamHost(finalUrl.hostname)) {
      return new NextResponse("Disallowed redirect target", { status: 403 });
    }

    const rawContentType = (res.headers.get("content-type") || "").toLowerCase();
    if (
      rawContentType &&
      !rawContentType.startsWith("image/") &&
      !rawContentType.startsWith("application/octet-stream")
    ) {
      return new NextResponse("Upstream resource is not an image", { status: 415 });
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      return new NextResponse("Image too large", { status: 413 });
    }

    const safeImageMime = rawContentType.startsWith("image/svg")
      ? "application/octet-stream"
      : rawContentType.startsWith("image/")
        ? rawContentType
        : "image/jpeg";

    const headers = new Headers();
    headers.set("Content-Type", safeImageMime);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    headers.set("Cache-Control", "private, max-age=86400");

    return new NextResponse(buffer, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error("Proxy image error:", error);
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
