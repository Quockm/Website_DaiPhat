import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  browseNasDirectory,
  getNasRoots,
  readNasFileHead,
  searchNasDeep,
} from "@/lib/nas-explorer";
import {
  attachNasDeviceCookie,
  buildNasAccessDeniedResponse,
  checkNasDeviceAccess,
  getPendingNasRequestCount,
} from "@/lib/nas-access-control";

export const dynamic = "force-dynamic";

const NAS_UPLOAD_ROLES = ["Admin", "Đào tạo", "Lưu trữ"];

function summarizeXmlBase64Blobs(rawXml: string): { text: string; collapsedCount: number } {
  let collapsedCount = 0;
  // Thu gọn chuỗi Base64 ảnh chân dung dài trong file XML BC1/BC2 để xem mượt không treo trình duyệt
  const cleaned = rawXml.replace(
    />([A-Za-z0-9+/=\r\n]{600,})</g,
    (_full, b64: string) => {
      collapsedCount++;
      const approxKb = Math.round((b64.length * 0.75) / 1024);
      return `>[Dữ liệu nhị phân / Ảnh Base64 đính kèm (~${approxKb} KB) — Tải tệp gốc để lấy nguyên bản]<`;
    }
  );
  return { text: cleaned, collapsedCount };
}

export async function GET(request: NextRequest) {
  let session;
  try {
    session = await requireAuth();
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Phiên đăng nhập đã hết hạn." },
      { status: 401 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const rootId = sp.get("root") || "backup";
  const subPath = sp.get("path") || "";
  const isPreview = sp.get("preview") === "1";
  const deepQuery = (sp.get("q") || "").trim();
  const isDeepSearch = sp.get("deep") === "1" && Boolean(deepQuery);

  // Kiểm tra quyền truy cập gắn chặt với Thiết bị (MAC-ID) + Địa chỉ IP đối với mọi tài khoản không phải Admin
  const access = await checkNasDeviceAccess(request, session, {
    recordActivity: !isPreview,
    activityDetail: subPath
      ? `Duyệt thư mục ${rootId}:/${subPath}`
      : `Truy cập ổ NAS (${rootId})`,
  });

  if (!access.authorized) {
    return buildNasAccessDeniedResponse(access, session);
  }

  const permissions = {
    role: session.role,
    canUpload: NAS_UPLOAD_ROLES.includes(session.role),
    canManage: session.role === "Admin",
  };

  const deviceAccess = {
    isAdmin: access.isAdmin,
    clientIp: access.identity.clientIp,
    deviceCode: access.identity.deviceCode,
    lanMac: access.identity.lanMac,
    deviceLabel: access.record?.deviceLabel || "",
    strictIpMatch: access.record?.strictIpMatch ?? true,
  };

  try {
    // 1. Chế độ đọc xem trước nhanh cho Excel / CSV / XML / Text
    if (isPreview) {
      const lowerPath = subPath.toLowerCase();
      const isExcel =
        lowerPath.endsWith(".xlsx") ||
        lowerPath.endsWith(".xls") ||
        lowerPath.endsWith(".csv");

      const maxBytes = isExcel ? 25 * 1024 * 1024 : 768 * 1024;
      const head = await readNasFileHead(rootId, subPath, maxBytes);

      if (isExcel) {
        if (head.truncated) {
          return attachNasDeviceCookie(
            NextResponse.json({
              ok: true,
              previewKind: "too_large",
              fileName: head.fileName,
              totalSize: head.totalSize,
              message:
                "Tệp Excel lớn hơn 25MB. Vui lòng bấm Tải xuống để mở trực tiếp bằng Microsoft Excel.",
            }),
            access.identity
          );
        }

        const XLSX = await import("xlsx");
        const workbook = XLSX.read(head.buffer, {
          type: "buffer",
          sheetRows: 250,
          cellDates: true,
        });

        const sheets = workbook.SheetNames.map((sheetName) => {
          const ws = workbook.Sheets[sheetName];
          const rows = XLSX.utils.sheet_to_json<any[]>(ws, {
            header: 1,
            raw: false,
            defval: "",
          });
          return {
            name: sheetName,
            rows: rows.slice(0, 250).map((r) =>
              Array.isArray(r) ? r.map((cell) => String(cell ?? "")) : []
            ),
            rowLimitReached: rows.length >= 250,
          };
        });

        return attachNasDeviceCookie(
          NextResponse.json({
            ok: true,
            previewKind: "excel",
            fileName: head.fileName,
            totalSize: head.totalSize,
            sheets,
          }),
          access.identity
        );
      }

      const rawText = head.buffer.toString("utf8");
      if (lowerPath.endsWith(".xml")) {
        const { text, collapsedCount } = summarizeXmlBase64Blobs(rawText);
        return attachNasDeviceCookie(
          NextResponse.json({
            ok: true,
            previewKind: "text",
            syntax: "xml",
            fileName: head.fileName,
            totalSize: head.totalSize,
            truncated: head.truncated,
            collapsedBase64Count: collapsedCount,
            content: text,
          }),
          access.identity
        );
      }

      return attachNasDeviceCookie(
        NextResponse.json({
          ok: true,
          previewKind: "text",
          syntax: "plain",
          fileName: head.fileName,
          totalSize: head.totalSize,
          truncated: head.truncated,
          collapsedBase64Count: 0,
          content: rawText,
        }),
        access.identity
      );
    }

    // 2. Chế độ tìm kiếm sâu trong các thư mục con
    if (isDeepSearch) {
      const searchData = await searchNasDeep(rootId, subPath, deepQuery, 120);
      return attachNasDeviceCookie(
        NextResponse.json({
          ok: true,
          mode: "deep_search",
          query: deepQuery,
          ...searchData,
          permissions,
          deviceAccess,
        }),
        access.identity
      );
    }

    // 3. Chế độ duyệt thư mục tiêu chuẩn
    const [data, pendingAccessCount] = await Promise.all([
      browseNasDirectory(rootId, subPath),
      session.role === "Admin" ? getPendingNasRequestCount() : Promise.resolve(0),
    ]);

    return attachNasDeviceCookie(
      NextResponse.json({
        ok: true,
        mode: "browse",
        ...data,
        permissions,
        deviceAccess,
        pendingAccessCount,
      }),
      access.identity
    );
  } catch (err: any) {
    const msg = err?.message || "Không thể kết nối tới ổ đĩa Synology NAS.";
    const isOffline =
      msg.includes("SSH Private Key") ||
      msg.includes("NAS_SFTP_HOST") ||
      msg.includes("Timed out") ||
      msg.includes("ECONNREFUSED") ||
      msg.includes("ETIMEDOUT") ||
      msg.includes("ENOTFOUND") ||
      msg.includes("connect");

    const pendingAccessCount =
      session.role === "Admin" ? await getPendingNasRequestCount() : 0;

    return attachNasDeviceCookie(
      NextResponse.json(
        {
          ok: false,
          offline: isOffline,
          roots: getNasRoots(),
          permissions,
          deviceAccess,
          pendingAccessCount,
          message: msg,
        },
        { status: isOffline ? 200 : 400 }
      ),
      access.identity
    );
  }
}
