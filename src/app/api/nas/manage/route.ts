import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRoles } from "@/lib/auth";
import {
  buildNasMultiZip,
  deleteNasEntries,
  getNasRootById,
  renameNasEntry,
} from "@/lib/nas-explorer";
import {
  attachNasDeviceCookie,
  buildNasAccessDeniedResponse,
  checkNasDeviceAccess,
} from "@/lib/nas-access-control";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let session;
  try {
    session = await requireAuth();
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Phiên đăng nhập không hợp lệ." },
      { status: 401 }
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Yêu cầu không hợp lệ." }, { status: 400 });
  }

  const action = String(body?.action || "");
  const rootId = String(body?.root || "backup");
  const unlocked = Boolean(body?.unlocked);

  const access = await checkNasDeviceAccess(request, session, {
    recordActivity: true,
    activityDetail: `Thao tác ${action} trên ổ NAS (${rootId})`,
  });

  if (!access.authorized) {
    return buildNasAccessDeniedResponse(access, session);
  }

  try {
    // 1. Nén & tải xuống nhiều mục dưới dạng .zip (cho thiết bị đã được duyệt quyền NAS)
    if (action === "zip") {
      const paths = Array.isArray(body?.paths)
        ? body.paths.map((p: any) => String(p || "")).filter(Boolean)
        : [];

      const { zipBuffer, suggestedName } = await buildNasMultiZip(rootId, paths);
      const encodedName = encodeURIComponent(suggestedName);

      const res = new NextResponse(new Uint8Array(zipBuffer), {
        status: 200,
        headers: {
          "Content-Type": "application/zip",
          "Content-Length": String(zipBuffer.byteLength),
          "Content-Disposition": `attachment; filename*=UTF-8''${encodedName}`,
          "X-Content-Type-Options": "nosniff",
        },
      });
      return attachNasDeviceCookie(res, access.identity);
    }

    // 2. Đổi tên hoặc Xóa — CHỈ dành riêng cho Admin
    await requireRoles(["Admin"]);

    const root = getNasRootById(rootId);
    if (root.protectedByDefault && !unlocked) {
      return attachNasDeviceCookie(
        NextResponse.json(
          {
            ok: false,
            message:
              "Phân vùng Backup Server D đang bật Khóa bảo vệ chống xóa nhầm. Vui lòng mở khóa trước khi đổi tên hoặc xóa.",
          },
          { status: 400 }
        ),
        access.identity
      );
    }

    if (action === "rename") {
      const subPath = String(body?.path || "");
      const newName = String(body?.newName || "");
      const res = await renameNasEntry(rootId, subPath, newName);
      return attachNasDeviceCookie(
        NextResponse.json({
          ok: true,
          ...res,
          message: `Đã đổi tên thành '${res.newName}'.`,
        }),
        access.identity
      );
    }

    if (action === "delete") {
      const paths = Array.isArray(body?.paths)
        ? body.paths.map((p: any) => String(p || "")).filter(Boolean)
        : [];
      const res = await deleteNasEntries(rootId, paths);
      return attachNasDeviceCookie(
        NextResponse.json({
          ok: true,
          ...res,
          message: `Đã xóa ${res.deletedCount} mục trên ổ NAS.`,
        }),
        access.identity
      );
    }

    return attachNasDeviceCookie(
      NextResponse.json(
        { ok: false, message: "Thao tác không được hỗ trợ." },
        { status: 400 }
      ),
      access.identity
    );
  } catch (err: any) {
    const status = err?.message?.includes("phân quyền") || err?.message?.includes("đăng nhập") ? 403 : 400;
    return attachNasDeviceCookie(
      NextResponse.json(
        { ok: false, message: err?.message || "Không thể thực hiện thao tác trên ổ NAS." },
        { status }
      ),
      access.identity
    );
  }
}
