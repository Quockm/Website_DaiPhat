import { NextRequest, NextResponse } from "next/server";
import { updateSessionEdge as updateSession } from "@/lib/auth-edge";
import { canAccessApiPath, canAccessPath } from "@/lib/permissions";
import { getLiveRbacMatrix } from "@/lib/rbac-server";
import {
  DEVICE_COOKIE_NAME,
  verifyAndHashDeviceCookieEdge,
} from "@/lib/device-identity-edge";
import { isSessionDeviceStillTrusted } from "@/lib/login-device-guard";

const PUBLIC_PAGE_PREFIXES = [
  "/login",
  "/share",
  "/s/",
  "/zalo_verifier",
  "/fonts/",
];

const PUBLIC_EXACT_ASSETS = new Set([
  "/favicon.ico",
  "/logodp.png",
  "/logodp.jpg",
]);

const PUBLIC_API_PREFIXES = [
  "/api/zalo/webhook",
  "/api/zalo/process-queue",
  "/api/logout",
  "/api/auth/device-otp",
];

function withSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set(
    "Permissions-Policy",
    "camera=(self), microphone=(), geolocation=()"
  );
  return res;
}

function clearSessionCookieOnResponse(res: NextResponse): NextResponse {
  res.cookies.set({
    name: "session",
    value: "",
    expires: new Date(0),
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  return res;
}

async function verifyDeviceTrustForSession(
  request: NextRequest,
  user: { id: number; role: string; deviceHash?: string }
): Promise<boolean> {
  if (user.role === "Admin") return true;
  const rawDeviceCookie = request.cookies.get(DEVICE_COOKIE_NAME)?.value;
  const browserDeviceHash = await verifyAndHashDeviceCookieEdge(rawDeviceCookie);
  return await isSessionDeviceStillTrusted(
    user.id,
    browserDeviceHash,
    user.deviceHash
  );
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // 0. Quét mã QR xe tập sân (/s/car/[code]) -> Điều hướng thẳng về trang Bảng Lịch Tập Sân mở Popup chọn GV Check-in / Check-out
  if (path.startsWith("/s/car/")) {
    const rawCarCode = path.slice("/s/car/".length).split("/")[0]?.trim() || "";
    if (rawCarCode) {
      const authState = await updateSession(request);
      if (authState) {
        const deviceOk = await verifyDeviceTrustForSession(
          request,
          authState.user
        );
        if (deviceOk) {
          const target = new URL("/yard-practice", request.url);
          target.searchParams.set("scan_qr", rawCarCode);
          return withSecurityHeaders(NextResponse.redirect(target));
        }
      }
    }
  }

  // 1. Tài nguyên thương hiệu công khai cho trang đăng nhập / xác minh tên miền Zalo
  if (
    PUBLIC_EXACT_ASSETS.has(path) ||
    PUBLIC_PAGE_PREFIXES.some((prefix) => path !== "/login" && path.startsWith(prefix))
  ) {
    return withSecurityHeaders(NextResponse.next());
  }

  // 2. Xử lý riêng các API công khai có cơ chế xác thực riêng (Webhook Zalo, Worker Secret, Logout, OTP Thiết bị)
  if (PUBLIC_API_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return withSecurityHeaders(NextResponse.next());
  }

  // 3. Trang đăng nhập
  if (path === "/login") {
    const authState = await updateSession(request);
    if (authState && request.method === "GET") {
      const deviceOk = await verifyDeviceTrustForSession(request, authState.user);
      if (deviceOk) {
        return withSecurityHeaders(
          NextResponse.redirect(new URL("/", request.url))
        );
      }
      // Nếu phiên cũ thuộc máy chưa xác thực OTP hoặc đã bị thu hồi -> xóa session cũ để hiện trang đăng nhập
      return withSecurityHeaders(clearSessionCookieOnResponse(NextResponse.next()));
    }
    return withSecurityHeaders(NextResponse.next());
  }

  // 4. Kiểm tra phiên đăng nhập, khóa thiết bị OTP và Ma trận Phân quyền động (RBAC)
  const authState = await updateSession(request);

  if (authState) {
    const deviceOk = await verifyDeviceTrustForSession(request, authState.user);
    if (!deviceOk) {
      if (path.startsWith("/api/")) {
        return withSecurityHeaders(
          clearSessionCookieOnResponse(
            NextResponse.json(
              {
                error:
                  "Thiết bị chưa được xác thực OTP hoặc đã bị Admin thu hồi quyền truy cập.",
                code: "DEVICE_NOT_TRUSTED",
              },
              { status: 401 }
            )
          )
        );
      }
      if (path.startsWith("/uploads/") || path.startsWith("/templates/")) {
        return withSecurityHeaders(
          clearSessionCookieOnResponse(new NextResponse("Unauthorized", { status: 401 }))
        );
      }
      if (request.headers.has("next-action")) {
        // Server Action tự bắt trong requireAuth() để trả lỗi rõ ràng về Client
        return withSecurityHeaders(NextResponse.next());
      }
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("reason", "device_untrusted");
      return withSecurityHeaders(
        clearSessionCookieOnResponse(NextResponse.redirect(loginUrl))
      );
    }
  }

  if (path.startsWith("/api/")) {
    if (!authState) {
      return withSecurityHeaders(
        NextResponse.json(
          { error: "Chưa đăng nhập hoặc phiên làm việc đã hết hạn." },
          { status: 401 }
        )
      );
    }
    const rbacMatrix =
      authState.user.role === "Admin" ? null : await getLiveRbacMatrix();
    if (!canAccessApiPath(authState.user.role, path, rbacMatrix)) {
      return withSecurityHeaders(
        NextResponse.json(
          { error: "Tài khoản không có quyền truy cập API này." },
          { status: 403 }
        )
      );
    }
    return withSecurityHeaders(authState.response);
  }

  if (!authState) {
    if (path.startsWith("/uploads/") || path.startsWith("/templates/")) {
      return withSecurityHeaders(new NextResponse("Unauthorized", { status: 401 }));
    }
    return withSecurityHeaders(
      NextResponse.redirect(new URL("/login", request.url))
    );
  }

  // 5. Kiểm tra phân quyền RBAC trên đường dẫn trang (kèm query ?tab=... cho /archive)
  if (!path.startsWith("/uploads/") && !path.startsWith("/templates/")) {
    const fullPathWithSearch = `${path}${request.nextUrl.search || ""}`;
    const rbacMatrix =
      authState.user.role === "Admin" ? null : await getLiveRbacMatrix();

    if (!canAccessPath(authState.user.role, fullPathWithSearch, rbacMatrix)) {
      if (request.headers.has("next-action")) {
        return withSecurityHeaders(authState.response);
      }
      const deniedUrl = new URL("/forbidden", request.url);
      deniedUrl.searchParams.set("from", path);
      return withSecurityHeaders(NextResponse.redirect(deniedUrl));
    }
    if (path.startsWith("/exams/testing/point")) {
      return withSecurityHeaders(
        NextResponse.redirect(new URL("/exams/testing/scores", request.url))
      );
    }
  }

  return withSecurityHeaders(authState.response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
