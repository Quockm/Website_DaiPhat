import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { requireModulePermission } from "@/lib/auth";
import { withPooledNasSftp } from "@/lib/nas-explorer";
import {
  convertImageBufferToJpg,
  getCachedJpgPath,
} from "@/lib/training-cards";

export const dynamic = "force-dynamic";

function getBackupRootRemote(): string {
  const raw = (process.env.NAS_BACKUP_DIR || "/Backup_Server_D").trim();
  return ("/" + raw.replace(/\\/g, "/")).replace(/\/+/g, "/").replace(/\/$/, "") || "/Backup_Server_D";
}

export async function GET(request: NextRequest) {
  try {
    await requireModulePermission("tao_the_dao_tao");
  } catch {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const sp = request.nextUrl.searchParams;
  const folder = (sp.get("folder") || "").trim();
  const key = (sp.get("key") || "").trim();
  const isZip = sp.get("zip") === "1";

  if (!folder || /[/\\.]\./.test(folder)) {
    return new NextResponse("Invalid folder", { status: 400 });
  }

  // Xuất gói nén .zip toàn bộ ảnh .jpg đã chuyển đổi của khóa học
  if (isZip) {
    try {
      const sampleFile = getCachedJpgPath(folder, "__probe__");
      const cacheDir = path.dirname(sampleFile);
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      let count = 0;

      if (fs.existsSync(cacheDir)) {
        for (const entry of fs.readdirSync(cacheDir)) {
          if (!entry.toLowerCase().endsWith(".jpg") || entry.startsWith("__probe__")) {
            continue;
          }
          const full = path.join(cacheDir, entry);
          if (fs.statSync(full).isFile()) {
            zip.file(entry, fs.readFileSync(full));
            count++;
          }
        }
      }

      if (count === 0) {
        return NextResponse.json(
          { ok: false, message: "Chưa có ảnh .JPG nào được chuyển đổi cho khóa này." },
          { status: 404 }
        );
      }

      const zipBuf = await zip.generateAsync({
        type: "nodebuffer",
        compression: "DEFLATE",
        compressionOptions: { level: 5 },
      });

      const zipName = encodeURIComponent(`AnhThe_JPG_${folder}.zip`);
      return new NextResponse(new Uint8Array(zipBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Length": String(zipBuf.byteLength),
          "Content-Disposition": `attachment; filename*=UTF-8''${zipName}`,
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (err: any) {
      return NextResponse.json(
        { ok: false, message: err?.message || "Lỗi đóng gói ảnh JPG." },
        { status: 500 }
      );
    }
  }

  if (!key) {
    return new NextResponse("Missing photo key", { status: 400 });
  }

  try {
    const cachedPath = getCachedJpgPath(folder, key);
    if (fs.existsSync(cachedPath) && fs.statSync(cachedPath).size > 200) {
      const jpgBuf = fs.readFileSync(cachedPath);
      return new NextResponse(new Uint8Array(jpgBuf), {
        status: 200,
        headers: {
          "Content-Type": "image/jpeg",
          "Content-Length": String(jpgBuf.byteLength),
          "Cache-Control": "private, max-age=600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    // Fallback: Nếu tệp trong tmpdir vừa bị dọn -> kéo lại từ NAS ANH_CM và đổi .jp2 -> .jpg tức thời
    const backupRoot = getBackupRootRemote();
    const remoteCourseDir = path.posix.join(
      backupRoot,
      "GPLX_DATA/GPLX_ANH/CSDT/ANH_CM",
      folder
    );

    const jpgBuf = await withPooledNasSftp(async (sftp) => {
      for (const ext of [".jp2", ".JP2", ".jpg", ".JPG", ".jpeg", ".png"]) {
        const candidate = path.posix.join(remoteCourseDir, `${key}${ext}`);
        const exists = await sftp.exists(candidate);
        if (exists === "-") {
          const dl = await sftp.get(candidate);
          const raw = Buffer.isBuffer(dl) ? dl : Buffer.from(dl as any);
          return await convertImageBufferToJpg(raw);
        }
      }
      return null;
    });

    if (!jpgBuf) {
      return new NextResponse("Portrait not found", { status: 404 });
    }

    fs.writeFileSync(cachedPath, jpgBuf);
    return new NextResponse(new Uint8Array(jpgBuf), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": String(jpgBuf.byteLength),
        "Cache-Control": "private, max-age=600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("[API TrainingCards Photo] Error:", err);
    return new NextResponse("Error converting portrait", { status: 500 });
  }
}
