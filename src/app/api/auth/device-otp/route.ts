import { NextRequest, NextResponse } from "next/server";
import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import { encrypt } from "@/lib/auth";
import {
  getDefaultHomePathForRole,
  normalizeRole,
  ROLE_META,
} from "@/lib/permissions";
import {
  attachDeviceCookieToResponse,
  resolveRequestDeviceIdentity,
  shouldUseSecureCookie,
} from "@/lib/device-identity";
import {
  PENDING_LOGIN_OTP_COOKIE,
  createOrRefreshLoginOtpRequest,
  getChallengeLiveStatus,
  verifyPendingChallengeCookie,
  verifyStaffDeviceOtp,
} from "@/lib/login-device-guard";
import { sendAdminTelegramLoginOtpRequest } from "@/lib/admin-telegram";

function clearPendingCookie(
  res: NextResponse,
  request: NextRequest
): NextResponse {
  res.cookies.set({
    name: PENDING_LOGIN_OTP_COOKIE,
    value: "",
    expires: new Date(0),
    httpOnly: true,
    secure: shouldUseSecureCookie(request.headers),
    sameSite: "lax",
    path: "/",
  });
  return res;
}

/**
 * GET /api/auth/device-otp
 * Trả trạng thái trực tiếp của yêu cầu cấp OTP đang chờ trên trình duyệt này
 */
export async function GET(request: NextRequest) {
  const rawChallenge = request.cookies.get(PENDING_LOGIN_OTP_COOKIE)?.value;
  const challenge = verifyPendingChallengeCookie(rawChallenge);
  if (!challenge) {
    return NextResponse.json({ active: false });
  }

  const identity = await resolveRequestDeviceIdentity(request);
  if (identity.tokenHash !== challenge.tokenHash) {
    return clearPendingCookie(
      NextResponse.json({ active: false, reason: "DEVICE_MISMATCH" }),
      request
    );
  }

  const live = await getChallengeLiveStatus({
    requestId: challenge.requestId,
    userId: challenge.userId,
    deviceTokenHash: identity.tokenHash,
  });

  if (!live.found) {
    return clearPendingCookie(NextResponse.json({ active: false }), request);
  }

  const res = NextResponse.json({
    active: true,
    challenge: {
      requestId: challenge.requestId,
      username: challenge.username,
      fullName: challenge.fullName,
      role: challenge.role,
      deviceCode: challenge.deviceCode,
      lanMac: identity.lanMac,
      clientIp: identity.clientIp,
      deviceInfo: identity.userAgentSummary,
      status: live.status,
      otpValid: live.otpValid,
      otpExpiresAtDisplay: live.otpExpiresAtDisplay,
      reviewedBy: live.reviewedBy,
      reviewNote: live.reviewNote,
      cooldownRemainingSec: live.cooldownRemainingSec,
    },
  });

  return attachDeviceCookieToResponse(res, identity, request.headers);
}

/**
 * POST /api/auth/device-otp
 * body: { action: "verify" | "resend" | "cancel", otpCode?: string }
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || "");

  if (action === "cancel") {
    return clearPendingCookie(NextResponse.json({ success: true }), request);
  }

  const rawChallenge = request.cookies.get(PENDING_LOGIN_OTP_COOKIE)?.value;
  const challenge = verifyPendingChallengeCookie(rawChallenge);
  if (!challenge) {
    return NextResponse.json(
      {
        success: false,
        expiredChallenge: true,
        error:
          "Phiên chờ xác thực OTP đã hết hạn. Vui lòng nhập lại tài khoản và mật khẩu.",
      },
      { status: 400 }
    );
  }

  const identity = await resolveRequestDeviceIdentity(request);
  if (identity.tokenHash !== challenge.tokenHash) {
    return clearPendingCookie(
      NextResponse.json(
        {
          success: false,
          expiredChallenge: true,
          error: "Định danh thiết bị đã thay đổi. Vui lòng đăng nhập lại.",
        },
        { status: 400 }
      ),
      request
    );
  }

  if (action === "resend") {
    const reqInfo = await createOrRefreshLoginOtpRequest({
      userId: challenge.userId,
      username: challenge.username,
      fullName: challenge.fullName,
      userRole: challenge.role,
      boPhan: challenge.boPhan,
      identity,
      forceResend: true,
    });

    if (!reqInfo.shouldNotifyTelegram && reqInfo.cooldownRemainingSec > 0) {
      return NextResponse.json(
        {
          success: false,
          cooldownRemainingSec: reqInfo.cooldownRemainingSec,
          error: `Vui lòng đợi ${reqInfo.cooldownRemainingSec} giây trước khi gửi lại thông báo cho Admin.`,
        },
        { status: 429 }
      );
    }

    const teleRes = await sendAdminTelegramLoginOtpRequest({
      requestId: reqInfo.requestId,
      username: challenge.username,
      fullName: challenge.fullName,
      userRole: challenge.role,
      boPhan: challenge.boPhan,
      deviceCode: identity.deviceCode,
      lanMac: identity.lanMac,
      clientIp: identity.clientIp,
      deviceInfo: identity.userAgentSummary,
      isResend: true,
    }).catch((err) => ({ sent: false, error: String(err?.message || err) }));

    return attachDeviceCookieToResponse(
      NextResponse.json({
        success: true,
        telegramSent: teleRes.sent,
        status: reqInfo.status,
        cooldownRemainingSec: 60,
        message: "Đã gửi lại yêu cầu xin cấp OTP tới Admin!",
      }),
      identity,
      request.headers
    );
  }

  if (action === "verify" || action === "claim_trusted") {
    if (action === "claim_trusted") {
      const live = await getChallengeLiveStatus({
        requestId: challenge.requestId,
        userId: challenge.userId,
        deviceTokenHash: identity.tokenHash,
      });
      if (!live.found || live.status !== "TRUSTED") {
        return NextResponse.json(
          { success: false, error: "Thiết bị chưa ở trạng thái tin cậy." },
          { status: 400 }
        );
      }
    } else {
      const otpCodeInput = String(body?.otpCode || "");
      const verifyRes = await verifyStaffDeviceOtp({
        requestId: challenge.requestId,
        userId: challenge.userId,
        deviceTokenHash: identity.tokenHash,
        otpCodeInput,
        clientIp: identity.clientIp,
      });

      if (!verifyRes.success) {
        return NextResponse.json(
          {
            success: false,
            error: verifyRes.error,
            remainingAttempts: verifyRes.remainingAttempts,
          },
          { status: 400 }
        );
      }
    }

    // Kiểm tra lại tài khoản còn IsActive = 1 trong App_Users trước khi cấp JWT session
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const userRes = await pool
      .request()
      .input("ID", sql.Int, challenge.userId)
      .query(
        `SELECT ID, Username, FullName, Role, BoPhanNhap, IsActive FROM dbo.App_Users WHERE ID = @ID`
      );
    const liveUser = userRes.recordset[0];
    if (!liveUser || !liveUser.IsActive) {
      return clearPendingCookie(
        NextResponse.json(
          {
            success: false,
            expiredChallenge: true,
            error: "Tài khoản này đã bị khóa.",
          },
          { status: 403 }
        ),
        request
      );
    }

    const liveRole = normalizeRole(liveUser.Role);
    const liveBoPhan =
      liveUser.BoPhanNhap ||
      challenge.boPhan ||
      ROLE_META[liveRole]?.defaultBoPhan ||
      "Văn phòng";

    const jwtToken = await encrypt({
      id: Number(liveUser.ID),
      username: liveUser.Username,
      fullName: liveUser.FullName,
      role: liveRole,
      boPhan: liveBoPhan,
      deviceHash: identity.tokenHash,
    });

    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const res = NextResponse.json({
      success: true,
      redirectTo: getDefaultHomePathForRole(liveRole),
      message: "Xác thực OTP thành công! Thiết bị đã được lưu tin cậy.",
    });

    res.cookies.set({
      name: "session",
      value: jwtToken,
      expires,
      httpOnly: true,
      secure: shouldUseSecureCookie(request.headers),
      sameSite: "lax",
      path: "/",
    });

    clearPendingCookie(res, request);
    return attachDeviceCookieToResponse(res, identity, request.headers);
  }

  return NextResponse.json(
    { success: false, error: "Hành động không hợp lệ." },
    { status: 400 }
  );
}
