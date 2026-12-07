import { NextRequest, NextResponse } from "next/server";
import { requireRoles } from "@/lib/auth";
import {
  createNasDirectory,
  getNasRootById,
  uploadFilesToNas,
} from "@/lib/nas-explorer";
import {
  attachNasDeviceCookie,
  buildNasAccessDeniedResponse,
  checkNasDeviceAccess,
} from "@/lib/nas-access-control";

export const dynamic = "force-dynamic";

const NAS_UPLOAD_ROLES = ["Admin", "Đào tạo", "Lưu trữ"];

export async function POST(request: NextRequest) {
  let session;
  try {
    session = await requireRoles(NAS_UPLOAD_ROLES);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Tài khoản không có quyền tải tệp lên NAS." },
      { status: 403 }
    );
  }

  const access = await checkNasDeviceAccess(request, session, {
    recordActivity: true,
    activityDetail: "Ghi dữ liệu / tạo thư mục trên ổ NAS",
  });

  if (!access.authorized) {
    return buildNasAccessDeniedResponse(access, session);
  }

  try {
    const contentType = request.headers.get("content-type") || "";

    // 1. Tạo thư mục mới (JSON body)
    if (contentType.includes("application/json")) {
      const body = await request.json();
      const rootId = String(body.root || "backup");
      const parentPath = String(body.path || "");
      const folderName = String(body.folderName || "");
      const unlocked = Boolean(body.unlocked);

      const root = getNasRootById(rootId);
      if (root.protectedByDefault && !unlocked) {
        return attachNasDeviceCookie(
          NextResponse.json(
            {
              ok: false,
              message:
                "Phân vùng Backup Server D đang bật Khóa bảo vệ. Vui lòng bật 'Mở khóa thao tác ghi' trên thanh công cụ trước khi tạo thư mục.",
            },
            { status: 400 }
          ),
          access.identity
        );
      }

      const created = await createNasDirectory(rootId, parentPath, folderName);
      return attachNasDeviceCookie(
        NextResponse.json({
          ok: true,
          created,
          message: `Đã tạo thư mục '${created.name}' thành công.`,
        }),
        access.identity
      );
    }

    // 2. Upload nhiều tệp (Multipart FormData)
    const formData = await request.formData();
    const rootId = String(formData.get("root") || "backup");
    const folderPath = String(formData.get("path") || "");
    const unlocked = formData.get("unlocked") === "1";

    const root = getNasRootById(rootId);
    if (root.protectedByDefault && !unlocked) {
      return attachNasDeviceCookie(
        NextResponse.json(
          {
            ok: false,
            message:
              "Phân vùng Backup Server D đang bật Khóa bảo vệ. Vui lòng bật 'Mở khóa thao tác ghi' trên thanh công cụ trước khi tải tệp lên.",
          },
          { status: 400 }
        ),
        access.identity
      );
    }

    const rawFiles = formData.getAll("files");
    const files = rawFiles.filter((f): f is File => f instanceof File && f.size >= 0);

    const uploaded = await uploadFilesToNas(rootId, folderPath, files, false);
    return attachNasDeviceCookie(
      NextResponse.json({
        ok: true,
        uploaded,
        message: `Đã tải lên thành công ${uploaded.length} tệp vào ổ NAS.`,
      }),
      access.identity
    );
  } catch (err: any) {
    return attachNasDeviceCookie(
      NextResponse.json(
        { ok: false, message: err?.message || "Lỗi khi ghi dữ liệu lên ổ NAS." },
        { status: 400 }
      ),
      access.identity
    );
  }
}
