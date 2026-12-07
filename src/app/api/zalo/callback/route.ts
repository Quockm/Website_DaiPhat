import { NextRequest, NextResponse } from "next/server";
import { exchangeZaloAuthCode } from "@/actions/zalo";

function getPublicOrigin(request: NextRequest): string {
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(":", "") ||
    "https";
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    request.nextUrl.host;
  return `${proto}://${host}`;
}

/**
 * GET /api/zalo/callback
 * Nhận Authorization Code trả về từ Zalo OAuth v4 (?code=...&oa_id=...&state=...)
 * Tự động đổi sang AccessToken + RefreshToken và lưu vào bảng ZaloZNS_Config.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const errorParam = searchParams.get("error") || searchParams.get("error_reason");

  const origin = getPublicOrigin(request);
  const configUrl = new URL("/zalo-oa/config", origin);

  if (errorParam) {
    configUrl.searchParams.set("oauth", "error");
    configUrl.searchParams.set("msg", `Zalo từ chối cấp quyền: ${errorParam}`);
    return NextResponse.redirect(configUrl);
  }

  if (!code) {
    configUrl.searchParams.set("oauth", "error");
    configUrl.searchParams.set("msg", "Không nhận được mã ủy quyền (code) từ Zalo.");
    return NextResponse.redirect(configUrl);
  }

  const res = await exchangeZaloAuthCode(code);
  if (res.success) {
    configUrl.searchParams.set("oauth", "success");
    if (res.oaMessage) {
      configUrl.searchParams.set("msg", res.oaMessage);
    }
  } else {
    configUrl.searchParams.set("oauth", "error");
    configUrl.searchParams.set("msg", res.error || "Không thể đổi mã lấy Refresh Token.");
  }

  return NextResponse.redirect(configUrl);
}
