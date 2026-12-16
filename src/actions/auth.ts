"use server";

import sql from "mssql";
import { getDbConnection } from "@/lib/db";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { login, requireRoles, SessionPayload } from "@/lib/auth";
import {
  getDefaultHomePathForRole,
  normalizeRole,
  ROLE_META,
} from "@/lib/permissions";
import {
  ensureServerActionDeviceIdentity,
  shouldUseSecureCookie,
} from "@/lib/device-identity";
import {
  PENDING_LOGIN_OTP_COOKIE,
  checkOrAutoBindAdminDevice,
  checkTrustedLoginDevice,
  createOrRefreshLoginOtpRequest,
  signPendingChallengeCookie,
} from "@/lib/login-device-guard";
import {
  sendAdminTelegramBlockedAlert,
  sendAdminTelegramBoundNotice,
  sendAdminTelegramLoginOtpRequest,
} from "@/lib/admin-telegram";

// Chống dò mật khẩu (Brute-force Rate Limiter): tối đa 5 lần sai trong 10 phút trên mỗi IP + Username
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const failedLoginMap = new Map<string, { count: number; firstAttemptAt: number }>();

async function getClientIp(): Promise<string> {
  try {
    const h = await headers();
    return (
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-real-ip")?.trim() ||
      "local"
    );
  } catch {
    return "local";
  }
}

export async function loginAction(formData: FormData) {
  const username = (formData.get("username") as string)?.trim();
  const password = formData.get("password") as string;

  if (!username || !password) {
    return {
      success: false,
      error: "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu!",
    };
  }

  const clientIp = await getClientIp();
  const bucketKey = `${clientIp}::${username.toLowerCase()}`;
  const now = Date.now();
  const existingBucket = failedLoginMap.get(bucketKey);

  if (existingBucket) {
    if (now - existingBucket.firstAttemptAt > LOGIN_WINDOW_MS) {
      failedLoginMap.delete(bucketKey);
    } else if (existingBucket.count >= MAX_FAILED_ATTEMPTS) {
      const waitMin = Math.max(
        1,
        Math.ceil((LOGIN_WINDOW_MS - (now - existingBucket.firstAttemptAt)) / 60000)
      );
      return {
        success: false,
        error: `Đăng nhập sai quá ${MAX_FAILED_ATTEMPTS} lần. Vui lòng thử lại sau ${waitMin} phút.`,
      };
    }
  }

  const recordFailure = () => {
    const cur = failedLoginMap.get(bucketKey);
    if (!cur || now - cur.firstAttemptAt > LOGIN_WINDOW_MS) {
      failedLoginMap.set(bucketKey, { count: 1, firstAttemptAt: now });
    } else {
      cur.count += 1;
    }
  };

  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    await pool.request().query(`
      IF COL_LENGTH('App_Users', 'BoPhanNhap') IS NULL
      ALTER TABLE App_Users ADD BoPhanNhap NVARCHAR(100) NULL
    `);

    const result = await pool
      .request()
      .input("Username", sql.NVarChar(100), username)
      .query(`SELECT * FROM App_Users WHERE Username = @Username AND IsActive = 1`);

    const user = result.recordset[0];
    if (!user) {
      recordFailure();
      return {
        success: false,
        error: "Tên đăng nhập hoặc mật khẩu không chính xác!",
      };
    }

    const isValid = await bcrypt.compare(password, user.PasswordHash);
    if (!isValid) {
      recordFailure();
      return {
        success: false,
        error: "Tên đăng nhập hoặc mật khẩu không chính xác!",
      };
    }

    failedLoginMap.delete(bucketKey);

    const normalizedRole = normalizeRole(user.Role);
    const inferredBoPhan =
      user.BoPhanNhap ||
      ROLE_META[normalizedRole]?.defaultBoPhan ||
      "Văn phòng";

    const sessionPayload: SessionPayload = {
      id: user.ID,
      username: user.Username,
      fullName: user.FullName,
      role: normalizedRole,
      boPhan: inferredBoPhan,
    };

    const identity = await ensureServerActionDeviceIdentity();

    // 1. Tài khoản Admin: khóa cứng máy Admin duy nhất (tự động khóa ở lần đăng nhập đầu tiên)
    if (normalizedRole === "Admin") {
      const adminCheck = await checkOrAutoBindAdminDevice({
        userId: user.ID,
        username: user.Username,
        fullName: user.FullName,
        boPhan: inferredBoPhan,
        identity,
      });

      if (!adminCheck.allowed) {
        void sendAdminTelegramBlockedAlert({
          username: user.Username,
          fullName: user.FullName,
          deviceCode: identity.deviceCode,
          lanMac: identity.lanMac,
          clientIp: identity.clientIp,
          deviceInfo: identity.userAgentSummary,
        }).catch((e) => console.error("[AdminLock] Telegram alert error:", e));

        return {
          success: false,
          error:
            "⛔ Tài khoản Admin chỉ được phép truy cập từ máy tính quản trị đã khóa cứng! Hệ thống đã gửi cảnh báo về Telegram Admin.",
        };
      }

      if (adminCheck.autoBound) {
        void sendAdminTelegramBoundNotice({
          username: user.Username,
          fullName: user.FullName,
          deviceCode: identity.deviceCode,
          lanMac: identity.lanMac,
          clientIp: identity.clientIp,
          deviceInfo: identity.userAgentSummary,
        }).catch((e) => console.error("[AdminLock] Telegram bind notice error:", e));
      }

      await login({
        ...sessionPayload,
        deviceHash: identity.tokenHash,
      });
      return {
        success: true,
        redirectTo: getDefaultHomePathForRole(normalizedRole),
      };
    }

    // 2. Tất cả tài khoản khác Admin: kiểm tra định danh máy tính (MAC-ID thiết bị)
    const trustState = await checkTrustedLoginDevice({
      userId: user.ID,
      deviceTokenHash: identity.tokenHash,
      clientIp: identity.clientIp,
      markLogin: true,
    });

    if (!trustState.guardEnabled || trustState.trusted) {
      await login({
        ...sessionPayload,
        deviceHash: identity.tokenHash,
      });
      return {
        success: true,
        redirectTo: getDefaultHomePathForRole(normalizedRole),
      };
    }

    // 3. Máy chưa tin cậy (đăng nhập lần đầu / đổi máy tính / đã bị thu hồi) -> Tạo yêu cầu OTP tới Admin
    const reqInfo = await createOrRefreshLoginOtpRequest({
      userId: user.ID,
      username: user.Username,
      fullName: user.FullName,
      userRole: normalizedRole,
      boPhan: inferredBoPhan,
      identity,
      forceResend: false,
    });

    if (reqInfo.shouldNotifyTelegram) {
      await sendAdminTelegramLoginOtpRequest({
        requestId: reqInfo.requestId,
        username: user.Username,
        fullName: user.FullName,
        userRole: normalizedRole,
        boPhan: inferredBoPhan,
        deviceCode: identity.deviceCode,
        lanMac: identity.lanMac,
        clientIp: identity.clientIp,
        deviceInfo: identity.userAgentSummary,
        isResend: false,
      }).catch((e) => console.error("[LoginOTP] Telegram notify error:", e));
    }

    const h = await headers().catch(() => null);
    const cookieStore = await cookies();
    const expMs = Date.now() + 25 * 60 * 1000; // Cookie chờ nhập OTP hiệu lực 25 phút
    const signedPending = signPendingChallengeCookie({
      requestId: reqInfo.requestId,
      userId: user.ID,
      username: user.Username,
      fullName: user.FullName,
      role: normalizedRole,
      boPhan: inferredBoPhan,
      tokenHash: identity.tokenHash,
      deviceCode: identity.deviceCode,
      expMs,
    });

    cookieStore.set(PENDING_LOGIN_OTP_COOKIE, signedPending, {
      expires: new Date(expMs),
      httpOnly: true,
      secure: shouldUseSecureCookie(h),
      sameSite: "lax",
      path: "/",
    });

    return {
      success: false,
      requireDeviceOtp: true,
      challenge: {
        requestId: reqInfo.requestId,
        username: user.Username,
        fullName: user.FullName,
        role: normalizedRole,
        deviceCode: identity.deviceCode,
        lanMac: identity.lanMac,
        clientIp: identity.clientIp,
        deviceInfo: identity.userAgentSummary,
        status: reqInfo.status,
        cooldownRemainingSec: reqInfo.cooldownRemainingSec,
      },
    };
  } catch (err: any) {
    console.error("Login error:", err);
    return {
      success: false,
      error: "Không thể xử lý đăng nhập lúc này. Vui lòng thử lại sau.",
    };
  }
}

/**
 * Xác minh mật khẩu thật của Admin đang đăng nhập trước khi mở khóa sửa cấu hình nhạy cảm
 */
export async function verifyAdminPassword(password: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const session = await requireRoles(["Admin"]);
    if (!password) {
      return { success: false, error: "Vui lòng nhập mật khẩu xác nhận." };
    }
    const pool = await getDbConnection(process.env.SQL_DATABASE || "dp_system");
    const res = await pool
      .request()
      .input("ID", sql.Int, session.id)
      .query("SELECT PasswordHash FROM App_Users WHERE ID = @ID AND IsActive = 1");

    const row = res.recordset[0];
    if (!row) {
      return { success: false, error: "Tài khoản không hợp lệ." };
    }
    const ok = await bcrypt.compare(password, row.PasswordHash);
    if (!ok) {
      return { success: false, error: "Mật khẩu Quản trị viên không chính xác!" };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Không có quyền thực hiện." };
  }
}
