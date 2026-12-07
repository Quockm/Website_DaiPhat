import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getSession } from "@/lib/auth";

const PORTRAITS_ROOT = path.resolve(
  "E:\\QRCODE DP\\daiphat-qrcode-web\\frontend\\images\\portraits"
);
const ALLOWED_IMAGE_EXTS: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  const session = await getSession();
  if (!session) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const { filename } = await params;
  const safeBaseName = path.basename(filename || "");

  if (
    !safeBaseName ||
    safeBaseName !== filename ||
    !/^[a-zA-Z0-9._-]+$/.test(safeBaseName)
  ) {
    return new NextResponse("Invalid filename", { status: 400 });
  }

  const ext = path.extname(safeBaseName).toLowerCase();
  const contentType = ALLOWED_IMAGE_EXTS[ext];
  if (!contentType) {
    return new NextResponse("Unsupported image format", { status: 400 });
  }

  const resolvedPath = path.resolve(PORTRAITS_ROOT, safeBaseName);
  if (!resolvedPath.startsWith(PORTRAITS_ROOT + path.sep)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  try {
    if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
      const fileBuffer = fs.readFileSync(resolvedPath);
      return new NextResponse(fileBuffer, {
        headers: {
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=3600",
        },
      });
    }
    return new NextResponse("Image not found", { status: 404 });
  } catch {
    return new NextResponse("Error reading image", { status: 500 });
  }
}
